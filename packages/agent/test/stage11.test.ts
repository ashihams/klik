import { describe, expect, it } from "vitest";
import { buildDemoReadyReport, DEMO_CHECKLIST, seedEnvReady } from "../src/demo-ready.js";

const ready = {
  awsOk: true,
  connectInstanceId: "instance-id",
  phoneNumber: "+12025550100",
  botAliasSet: true,
  tablesReady: true,
  seedReady: true,
};

describe("stage 11 demo ready", () => {
  it("prints the phone checklist and stays unready without a Connect number", () => {
    const report = buildDemoReadyReport({ ...ready, phoneNumber: undefined });
    expect(report.ready).toBe(false);
    expect(report.lines).toContain("Connect number: missing");
    expect(DEMO_CHECKLIST).toHaveLength(9);
    expect(report.lines.some((line) => line.includes("greeted in Hindi"))).toBe(true);
  });

  it("stays unready until the Lex alias is released", () => {
    expect(buildDemoReadyReport({ ...ready, botAliasSet: false }).ready).toBe(false);
    expect(buildDemoReadyReport(ready).ready).toBe(true);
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
