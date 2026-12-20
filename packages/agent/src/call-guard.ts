import { toE164 } from "@klikn/shared";
import { MemoryRateLimiter, type RateLimiter } from "./rate-limit.js";

export interface CallGuardOptions {
  dailyLimit?: number;
  rateLimiter?: RateLimiter;
  timeZone?: string;
}

/**
 * Daily limit for calls Klikn connects for a user (contacts, emergency).
 * The contact flow places the call; this only approves it and normalises the number.
 */
export class CallGuard {
  private readonly daily: RateLimiter;

  constructor(private readonly options: CallGuardOptions = {}) {
    this.daily = options.rateLimiter ?? new MemoryRateLimiter(options.timeZone ?? "Asia/Kolkata");
  }

  async approve(userPhone: string, toNumber: string): Promise<string> {
    const to = toE164(toNumber);
    await this.daily.consume(userPhone, "outboundCalls", this.options.dailyLimit ?? 10);
    return to;
  }
}
