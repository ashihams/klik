import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDemoReadyReport, seedEnvReady } from "@klikn/agent";
import { maskPhone } from "@klikn/shared";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadDotEnv(path.join(root, ".env"));

const outputs = readTerraformOutputs();
const region = stringOutput(outputs.region) ?? process.env.APP_REGION ?? "us-east-1";
process.env.APP_REGION ??= region;
const awsOk = checkAws(region);
fillTableEnv(outputs);

const tablesReady = Boolean(
  process.env.TABLE_USERS && process.env.TABLE_CONTACTS && process.env.TABLE_REMINDERS,
);
const seedReady = seedEnvReady(process.env);

if (awsOk && tablesReady && seedReady) {
  const seeded = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join(root, "scripts", "seed.ts")],
    { cwd: root, stdio: "inherit", env: process.env },
  );
  if (seeded.status !== 0) {
    console.error("seed failed");
    process.exit(seeded.status ?? 1);
  }
} else {
  console.log("seed skipped until AWS, tables, and seed phones are ready");
}

const phoneNumber = stringOutput(outputs.phone_number);
const report = buildDemoReadyReport({
  awsOk,
  connectInstanceId: stringOutput(outputs.connect_instance_id),
  phoneNumber,
  botAliasSet: Boolean(stringOutput(outputs.inbound_flow_id)),
  tablesReady,
  seedReady,
});

for (const line of report.lines) {
  console.log(line);
}

if (phoneNumber) console.log(`Klikn number: ${maskPhone(phoneNumber)}`);
if (process.env.SEED_USER_PHONE) {
  console.log(`Seed user: ${maskPhone(process.env.SEED_USER_PHONE)}`);
}

console.log(report.ready ? "demo-ready: yes" : "demo-ready: no");
console.log(
  "Pre-warm: confirm Bedrock model access, allow +91 outbound in Connect, confirm the alarm email, then call the number.",
);
process.exit(report.ready ? 0 : 1);

function loadDotEnv(file: string): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    const key = line.slice(0, index);
    if (!(key in process.env)) process.env[key] = line.slice(index + 1);
  }
}

function checkAws(appRegion: string): boolean {
  const result = spawnSync("aws", ["sts", "get-caller-identity", "--region", appRegion], {
    encoding: "utf8",
  });
  return result.status === 0;
}

function readTerraformOutputs(): Record<string, { value?: unknown }> {
  const result = spawnSync("terraform", ["-chdir=infra/environments/connect", "output", "-json"], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0 || !result.stdout) return {};
  try {
    return JSON.parse(result.stdout) as Record<string, { value?: unknown }>;
  } catch {
    return {};
  }
}

function fillTableEnv(outputs: Record<string, { value?: unknown }>): void {
  const tables = outputs.table_names?.value;
  if (!tables || typeof tables !== "object") return;
  const names = tables as Record<string, string>;
  process.env.TABLE_USERS ??= names.users;
  process.env.TABLE_CONTACTS ??= names.contacts;
  process.env.TABLE_REMINDERS ??= names.reminders;
}

function stringOutput(entry: { value?: unknown } | undefined): string | undefined {
  return typeof entry?.value === "string" && entry.value !== "" ? entry.value : undefined;
}
