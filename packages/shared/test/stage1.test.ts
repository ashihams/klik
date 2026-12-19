import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const secretPaths = [
  "/klikn/twilio/account_sid",
  "/klikn/twilio/auth_token",
  "/klikn/google/client_id",
  "/klikn/google/client_secret",
  "/klikn/oauth/state_hmac",
  "/klikn/maps/google_key",
];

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
      "vendor_checks_gsi",
      "call_log",
    ];
    expect(Object.keys(capacity).sort()).toEqual([...names].sort());
    for (const name of names) {
      expect(capacity[name]).toEqual({ read: 5, write: 5 });
    }
  });
});

describe("stage 1 secrets", () => {
  it("uses the same SecureString names in Terraform and set-secrets.sh", () => {
    const terraform = readFileSync(join(root, "infra/modules/parameters/main.tf"), "utf8");
    const script = readFileSync(join(root, "scripts/set-secrets.sh"), "utf8");
    for (const path of secretPaths) {
      expect(terraform).toContain(path);
      expect(script).toContain(path);
    }
  });
});
