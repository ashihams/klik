const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export function parseReminderTime(whenLocalIso: string, timeZone: string, now = new Date()): Date {
  const hasOffset = /(?:[zZ]|[+-]\d{2}:\d{2})$/.test(whenLocalIso);
  if (!hasOffset && timeZone !== "Asia/Kolkata") {
    throw new Error("reminder time needs a timezone offset");
  }
  const iso = hasOffset ? whenLocalIso : `${whenLocalIso}+05:30`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error("invalid reminder time");
  if (date.getTime() <= now.getTime()) throw new Error("reminder time must be in the future");
  if (date.getTime() - now.getTime() > YEAR_MS)
    throw new Error("reminder time is more than one year away");
  return date;
}

export function scheduleAt(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `at(${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}:${pick("minute")}:${pick("second")})`;
}

export function spokenWhen(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  }).format(date);
}
