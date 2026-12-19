import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  SchedulerClient,
} from "@aws-sdk/client-scheduler";
import { MemorySchedulePort, type ScheduleInput, type SchedulePort } from "@klikn/agent";
import { withRetry } from "@klikn/shared";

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
      { timeoutMs: 5000, retries: 2 },
    );
  }

  async remove(name: string): Promise<void> {
    await withRetry(
      () =>
        this.client.send(
          new DeleteScheduleCommand({
            Name: name,
            GroupName: this.groupName,
          }),
        ),
      { timeoutMs: 5000, retries: 2 },
    );
  }
}

export function createSchedulePort(): SchedulePort {
  const group = process.env.REMINDER_SCHEDULE_GROUP;
  const worker = process.env.REMINDER_WORKER_ARN;
  const role = process.env.REMINDER_SCHEDULER_ROLE_ARN;
  const region = process.env.APP_REGION;
  if (!group || !worker || !role || !region || process.env.NODE_ENV === "test") {
    return new MemorySchedulePort();
  }
  return new EventBridgeSchedulePort(region, group, worker, role);
}
