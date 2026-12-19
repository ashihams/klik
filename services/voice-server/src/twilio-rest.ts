import { withRetry } from "@klikn/shared";
import twilio from "twilio";
import {
  vendorStreamTwiml,
  type CreateVendorCallInput,
  type SendSmsInput,
  type TwilioPort,
} from "@klikn/agent";

export class TwilioRest implements TwilioPort {
  private readonly client: ReturnType<typeof twilio>;

  constructor(accountSid: string, authToken: string) {
    this.client = twilio(accountSid, authToken);
  }

  async createVendorCall(input: CreateVendorCallInput): Promise<string> {
    const call = await withRetry(
      () =>
        this.client.calls.create({
          to: input.to,
          from: input.from,
          twiml: vendorStreamTwiml(input.streamUrl, input.checkId),
          statusCallback: input.statusCallback,
          statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
          timeout: input.timeoutSec,
          machineDetection: "Enable",
        }),
      { timeoutMs: 8000, retries: 2 },
    );
    return call.sid;
  }

  async updateCallTwiml(callSid: string, twiml: string): Promise<void> {
    await withRetry(() => this.client.calls(callSid).update({ twiml }), {
      timeoutMs: 8000,
      retries: 2,
    });
  }

  async hangup(callSid: string): Promise<void> {
    await withRetry(() => this.client.calls(callSid).update({ status: "completed" }), {
      timeoutMs: 8000,
      retries: 2,
    });
  }

  async sendSms(input: SendSmsInput): Promise<void> {
    await withRetry(
      () =>
        this.client.messages.create({
          to: input.to,
          from: input.from,
          body: input.body,
        }),
      { timeoutMs: 8000, retries: 2 },
    );
  }
}
