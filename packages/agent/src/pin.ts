import { createHash, timingSafeEqual } from "node:crypto";

export function hashPin(phone: string, pin: string): string {
  return createHash("sha256").update(`${phone}:${pin}`).digest("hex");
}

export function pinMatches(phone: string, pin: string, pinHash: string): boolean {
  const actual = Buffer.from(hashPin(phone, pin), "hex");
  const expected = Buffer.from(pinHash, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
