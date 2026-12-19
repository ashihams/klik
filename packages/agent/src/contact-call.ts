import { toE164 } from "@klikn/shared";
import { MemoryRateLimiter, type RateLimiter } from "./rate-limit.js";
import { dialNumberTwiml, type TwilioPort } from "./twilio-port.js";

export interface ContactDialerOptions {
  twilio: TwilioPort;
  fromNumber: string;
  actionUrl: string;
  dailyLimit?: number;
  rateLimiter?: RateLimiter;
  timeZone?: string;
}

export class ContactDialer {
  private readonly daily: RateLimiter;

  constructor(private readonly options: ContactDialerOptions) {
    this.daily = options.rateLimiter ?? new MemoryRateLimiter(options.timeZone ?? "Asia/Kolkata");
  }

  async dial(userPhone: string, userCallSid: string, toNumber: string): Promise<void> {
    await this.assertDailyLimit(userPhone);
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

  private async assertDailyLimit(phone: string): Promise<void> {
    await this.daily.consume(phone, "outboundCalls", this.options.dailyLimit ?? 10);
  }
}
