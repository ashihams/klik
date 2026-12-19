import { describe, expect, it } from "vitest";
import { pinMatches } from "../src/pin.js";
import { buildDemoSeed } from "../src/seed-demo.js";

describe("stage 9 seed profile", () => {
  it("builds a Hindi demo user, one emergency contact, and a future reminder", () => {
    const now = new Date("2026-12-19T10:00:00.000Z");
    const seed = buildDemoSeed({
      phone: "+919800000010",
      daughterPhone: "+919800000011",
      emergencyPhone: "+919800000013",
      language: "hi",
      city: "Jaipur",
      area: "Malviya Nagar",
      timeZone: "Asia/Kolkata",
      pin: "1234",
      now,
    });
    expect(seed.user.language).toBe("hi");
    expect(seed.user.city).toBe("Jaipur");
    expect(seed.user.pinHash).toBeDefined();
    expect(seed.user.pinHash).not.toContain("1234");
    expect(pinMatches("+919800000010", "1234", seed.user.pinHash ?? "")).toBe(true);
    expect(seed.contacts.filter((contact) => contact.isEmergency)).toHaveLength(1);
    expect(seed.reminder.status).toBe("scheduled");
    expect(Date.parse(seed.reminder.fireAtUtc)).toBeGreaterThan(now.getTime());
    expect(seed.reminder.scheduleName).toBe("r-seed-reminder");
  });
});
