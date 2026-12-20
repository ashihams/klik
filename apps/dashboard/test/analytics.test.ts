import { describe, expect, it } from "vitest";
import { CAPABILITIES, formatDuration, sampleAnalytics } from "../src/lib/analytics";

const user = { phone: "+919876543210", language: "hi" as const, plan: "family" as const };
const now = new Date("2026-12-20T12:00:00Z");

describe("sample analytics", () => {
  it("is stable for the same phone and differs between phones", () => {
    expect(sampleAnalytics(user, now)).toEqual(sampleAnalytics(user, now));
    expect(sampleAnalytics({ ...user, phone: "+919812345678" }, now).totals).not.toEqual(
      sampleAnalytics(user, now).totals,
    );
  });

  it("covers 14 days ending today, with consistent totals", () => {
    const analytics = sampleAnalytics(user, now);
    expect(analytics.days).toHaveLength(14);
    expect(analytics.days.at(-1)?.date).toBe("2026-12-20");
    const calls = analytics.days.reduce((sum, day) => sum + day.calls, 0);
    expect(analytics.totals.calls).toBe(calls);
    expect(CAPABILITIES.reduce((sum, c) => sum + analytics.byCapability[c], 0)).toBe(calls);
    expect(analytics.reminders.successRate).toBeGreaterThanOrEqual(0);
    expect(analytics.reminders.successRate).toBeLessThanOrEqual(1);
    expect(analytics.recent.length).toBeLessThanOrEqual(8);
    expect(analytics.planMinutes).toBe(500);
  });

  it("formats durations as minutes and seconds", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(125)).toBe("2:05");
  });
});
