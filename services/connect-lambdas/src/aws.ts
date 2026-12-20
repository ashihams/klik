import {
  ConnectClient,
  DescribeContactCommand,
  StartOutboundVoiceContactCommand,
  StopContactCommand,
} from "@aws-sdk/client-connect";
import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  SchedulerClient,
} from "@aws-sdk/client-scheduler";
import { SendTaskSuccessCommand, SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import type {
  ScheduleInput,
  SchedulePort,
  StartVendorCallInput,
  TelephonyPort,
} from "@klikn/agent";
import { withRetry } from "@klikn/shared";

const CALL_RETRY = { timeoutMs: 5000, retries: 2 };

export interface OutboundCallInput {
  flowId: string;
  to: string;
  attributes: Record<string, string>;
  clientToken?: string;
}

/** Amazon Connect calls on the Terraform-created instance and claimed number. */
export class ConnectCalls {
  private readonly client: ConnectClient;

  constructor(
    region: string,
    private readonly instanceId: string,
    private readonly sourcePhoneNumber: string,
  ) {
    this.client = new ConnectClient({ region });
  }

  async startOutbound(input: OutboundCallInput): Promise<string> {
    const result = await withRetry(
      () =>
        this.client.send(
          new StartOutboundVoiceContactCommand({
            InstanceId: this.instanceId,
            ContactFlowId: input.flowId,
            DestinationPhoneNumber: input.to,
            SourcePhoneNumber: this.sourcePhoneNumber,
            Attributes: input.attributes,
            ClientToken: input.clientToken,
          }),
        ),
      CALL_RETRY,
    );
    if (!result.ContactId) throw new Error("Connect returned no contact id");
    return result.ContactId;
  }

  async stop(contactId: string): Promise<void> {
    await withRetry(
      () =>
        this.client.send(
          new StopContactCommand({ InstanceId: this.instanceId, ContactId: contactId }),
        ),
      { timeoutMs: 3000, retries: 1 },
    );
  }

  /** True while the contact has not disconnected. */
  async isActive(contactId: string): Promise<boolean> {
    try {
      const result = await withRetry(
        () =>
          this.client.send(
            new DescribeContactCommand({ InstanceId: this.instanceId, ContactId: contactId }),
          ),
        { timeoutMs: 3000, retries: 1 },
      );
      return !result.Contact?.DisconnectTimestamp;
    } catch {
      return true;
    }
  }
}

export class ConnectTelephony implements TelephonyPort {
  constructor(
    private readonly calls: ConnectCalls,
    private readonly vendorFlowId: () => Promise<string>,
  ) {}

  async startVendorCall(input: StartVendorCallInput): Promise<string> {
    const flowId = await this.vendorFlowId();
    if (!flowId) throw new Error("vendor flow is not deployed");
    return this.calls.startOutbound({
      flowId,
      to: input.to,
      attributes: { checkId: input.checkId, language: input.language },
      clientToken: `${input.checkId}-${Date.now()}`.slice(0, 500),
    });
  }

  async stopContact(contactId: string): Promise<void> {
    await this.calls.stop(contactId);
  }
}

/**
 * Starts the call-cap state machine: it waits `seconds`, then stops the contact.
 * Enforces DEMO_MAX_BRIDGE_SECONDS and VENDOR_QA_MAX_SECONDS.
 */
export class CallCap {
  private readonly client: SFNClient;

  constructor(
    region: string,
    private readonly stateMachineArn: string,
    private readonly instanceId: string,
  ) {
    this.client = new SFNClient({ region });
  }

  async arm(contactId: string, seconds: number): Promise<void> {
    await withRetry(
      () =>
        this.client.send(
          new StartExecutionCommand({
            stateMachineArn: this.stateMachineArn,
            name: `cap-${contactId}-${Date.now()}`.slice(0, 80),
            input: JSON.stringify({ instanceId: this.instanceId, contactId, seconds }),
          }),
        ),
      CALL_RETRY,
    );
  }
}

export class EventBridgeSchedulePort implements SchedulePort {
  private readonly client: SchedulerClient;

  constructor(
    region: string,
    private readonly groupName: string,
    private readonly workerArn: string,
    private readonly roleArn: string,
  ) {
    this.client = new SchedulerClient({ region });
  }

  async create(input: ScheduleInput): Promise<void> {
    await withRetry(
      () =>
        this.client.send(
          new CreateScheduleCommand({
            Name: input.name,
            GroupName: this.groupName,
            ScheduleExpression: input.at,
            ScheduleExpressionTimezone: input.timeZone,
            FlexibleTimeWindow: { Mode: "OFF" },
            ActionAfterCompletion: "DELETE",
            Target: {
              Arn: this.workerArn,
              RoleArn: this.roleArn,
              Input: JSON.stringify({ phone: input.phone, reminderId: input.reminderId }),
            },
          }),
        ),
      CALL_RETRY,
    );
  }

  async remove(name: string): Promise<void> {
    await withRetry(
      () => this.client.send(new DeleteScheduleCommand({ Name: name, GroupName: this.groupName })),
      CALL_RETRY,
    );
  }
}

export async function completeTask(
  region: string,
  taskToken: string | undefined,
  confirmed: boolean,
): Promise<void> {
  if (!taskToken) return;
  const client = new SFNClient({ region });
  try {
    await withRetry(
      () =>
        client.send(
          new SendTaskSuccessCommand({ taskToken, output: JSON.stringify({ confirmed }) }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
  } catch {
    // A timeout in the state machine may already have closed this token.
  }
}

/**
 * Reads an SSM String parameter once per Lambda container. Empty or "unset"
 * values are not cached, so a value written by a later apply is picked up.
 */
export class ParameterValue {
  private readonly client: SSMClient;
  private cached = "";

  constructor(
    region: string,
    private readonly name: string,
  ) {
    this.client = new SSMClient({ region });
  }

  async get(): Promise<string> {
    if (this.cached || !this.name) return this.cached;
    const result = await withRetry(
      () => this.client.send(new GetParameterCommand({ Name: this.name })),
      { timeoutMs: 2000, retries: 2 },
    );
    const value = result.Parameter?.Value ?? "";
    this.cached = value === "unset" ? "" : value;
    return this.cached;
  }
}

/** Reads the kill switch parameter, cached for 30 seconds per Lambda container. */
export class KillSwitch {
  private readonly client: SSMClient;
  private cached: { value: boolean; at: number } | undefined;

  constructor(
    region: string,
    private readonly name: string,
  ) {
    this.client = new SSMClient({ region });
  }

  async isOn(): Promise<boolean> {
    if (!this.name) return false;
    if (this.cached && Date.now() - this.cached.at < 30_000) return this.cached.value;
    try {
      const result = await withRetry(
        () => this.client.send(new GetParameterCommand({ Name: this.name })),
        { timeoutMs: 2000, retries: 1 },
      );
      const value = result.Parameter?.Value === "true";
      this.cached = { value, at: Date.now() };
      return value;
    } catch {
      return this.cached?.value ?? false;
    }
  }
}
