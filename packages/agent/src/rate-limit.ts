export const RATE_KINDS = ["vendorChecks", "reminders", "outboundCalls"] as const;

export type RateKind = (typeof RATE_KINDS)[number];

export interface RateLimiter {
  consume(phone: string, kind: RateKind, limit: number): Promise<void>;
}

export function calendarDate(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function limitError(kind: RateKind): string {
  if (kind === "vendorChecks") return "daily vendor check limit reached";
  if (kind === "reminders") return "daily reminder limit reached";
  return "daily outbound call limit reached";
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly used = new Map<string, number>();

  constructor(private readonly timeZone = "Asia/Kolkata") {}

  async consume(phone: string, kind: RateKind, limit: number): Promise<void> {
    const key = `${phone}:${kind}:${calendarDate(this.timeZone)}`;
    const count = this.used.get(key) ?? 0;
    if (count >= limit) {
      throw new Error(limitError(kind));
    }
    this.used.set(key, count + 1);
  }
}
