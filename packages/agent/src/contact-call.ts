import { toE164 } from "@klikn/shared";
import { dialNumberTwiml, type TwilioPort } from "./twilio-port.js";

export interface ContactDialerOptions {
  twilio: TwilioPort;
  fromNumber: string;
  actionUrl: string;
  dailyLimit?: number;
}

export class ContactDialer {
  private readonly daily = new Map<string, number>();

  constructor(private readonly options: ContactDialerOptions) {}

  async dial(userPhone: string, userCallSid: string, toNumber: string): Promise<void> {
    this.assertDailyLimit(userPhone);
    const twiml = dialNumberTwiml(toE164(toNumber), this.options.actionUrl, 25);
    await this.options.twilio.updateCallTwiml(userCallSid, twiml);
  }

  async smsEmergency(toNumber: string, body: string): Promise<void> {
    try {
      await this.options.twilio.sendSms({
        to: toE164(toNumber),
        from: toE164(this.options.fromNumber),
        body,
      });
    } catch {
      // Best-effort SMS: a failed text must not block the emergency call.
    }
  }

  private assertDailyLimit(phone: string): void {
    const key = `${phone}:${new Date().toISOString().slice(0, 10)}`;
    const used = this.daily.get(key) ?? 0;
    const limit = this.options.dailyLimit ?? 10;
    if (used >= limit) {
      throw new Error("daily outbound call limit reached");
    }
    this.daily.set(key, used + 1);
  }
}
