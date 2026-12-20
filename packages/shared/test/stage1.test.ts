import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("stage 1 capacity", () => {
  it("provisions every table and GSI at 5 read and 5 write", () => {
    const capacity = JSON.parse(
      readFileSync(join(root, "infra/modules/data/capacity.json"), "utf8"),
    ) as Record<string, { read: number; write: number }>;
    const names = [
      "users",
      "contacts",
      "reminders",
      "reminders_gsi",
      "call_sessions",
      "nav_sessions",
      "vendor_checks",
      "call_log",
    ];
    expect(Object.keys(capacity).sort()).toEqual([...names].sort());
    for (const name of names) {
      expect(capacity[name]).toEqual({ read: 5, write: 5 });
    }
  });
});

describe("stage 1 parameters", () => {
  it("keeps the Connect stack free of secrets and shares the kill switch name with its script", () => {
    const terraform = readFileSync(join(root, "infra/environments/connect/parameters.tf"), "utf8");
    const script = readFileSync(join(root, "scripts/kill-switch.sh"), "utf8");
    expect(terraform).not.toContain("SecureString");
    expect(terraform).toContain("kill_switch");
    expect(script).toContain("/klikn/connect/kill_switch");
  });
});
