import { describe, expect, it } from "vitest";
import { buildDemoReadyReport, DEMO_CHECKLIST, seedEnvReady } from "../src/demo-ready.js";

describe("stage 11 demo ready", () => {
  it("prints the real-phone checklist and stays unready without a Twilio number", () => {
    const report = buildDemoReadyReport({
      awsOk: true,
      twilioOk: true,
      twilioNumberCount: 0,
      tablesReady: true,
      seedReady: true,
      voiceDesiredCount: 1,
      publicApiUrl: "https://api.example",
      publicWssUrl: "wss://voice.example/media",
    });
    expect(report.ready).toBe(false);
    expect(report.lines).toContain("Twilio incoming numbers: 0");
    expect(DEMO_CHECKLIST).toHaveLength(9);
    expect(report.lines.some((line) => line.includes("Inbound call greeted in Hindi"))).toBe(true);
  });

  it("marks the demo ready only when AWS, Twilio, seed, voice, and public URLs are set", () => {
    const report = buildDemoReadyReport({
      awsOk: true,
      twilioOk: true,
      twilioNumberCount: 1,
      tablesReady: true,
      seedReady: true,
      voiceDesiredCount: 1,
      publicApiUrl: "https://api.example",
      publicWssUrl: "wss://voice.example/media",
    });
    expect(report.ready).toBe(true);
  });

  it("requires the seed phone and table environment variables", () => {
    expect(
      seedEnvReady({
        SEED_USER_PHONE: "+919800000010",
        SEED_DAUGHTER_PHONE: "+919800000011",
        SEED_EMERGENCY_PHONE: "+919800000013",
        TABLE_USERS: "users",
        TABLE_CONTACTS: "contacts",
        TABLE_REMINDERS: "reminders",
      }),
    ).toBe(true);
    expect(seedEnvReady({ SEED_USER_PHONE: "+919800000010" })).toBe(false);
  });
});
