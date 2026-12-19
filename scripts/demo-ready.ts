import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDemoReadyReport, seedEnvReady } from "@klikn/agent";
import { maskPhone, withRetry } from "@klikn/shared";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadDotEnv(path.join(root, ".env"));

const region = process.env.APP_REGION ?? "ap-northeast-1";
const awsOk = await checkAws(region);
const twilio = await checkTwilio();
const outputs = readTerraformOutputs();
fillTableEnv(outputs);

const tablesReady = Boolean(
  process.env.TABLE_USERS && process.env.TABLE_CONTACTS && process.env.TABLE_REMINDERS,
);
const seedReady = seedEnvReady(process.env);

if (awsOk && tablesReady && seedReady) {
  const seeded = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join(root, "scripts", "seed.ts")],
    {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    },
  );
  if (seeded.status !== 0) {
    console.error("seed failed");
    process.exit(seeded.status ?? 1);
  }
} else {
  console.log("seed skipped until AWS, tables, and seed phones are ready");
}

const report = buildDemoReadyReport({
  awsOk,
  twilioOk: twilio.ok,
  twilioNumberCount: twilio.numbers,
  tablesReady,
  seedReady,
  voiceDesiredCount: numberOutput(outputs.voice_desired_count),
  publicApiUrl: stringOutput(outputs.api_url) ?? process.env.PUBLIC_API_URL,
  publicWssUrl: stringOutput(outputs.voice_wss_url) ?? process.env.PUBLIC_VOICE_WSS_URL,
});

for (const line of report.lines) {
  console.log(line);
}

if (process.env.SEED_USER_PHONE) {
  console.log(`Seed user: ${maskPhone(process.env.SEED_USER_PHONE)}`);
}

console.log(report.ready ? "demo-ready: yes" : "demo-ready: no");
console.log(
  "Pre-warm: confirm Bedrock model access, top up Twilio, verify test phones, then scripts/voice-up.sh",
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

async function checkAws(appRegion: string): Promise<boolean> {
  const result = spawnSync("aws", ["sts", "get-caller-identity", "--region", appRegion], {
    encoding: "utf8",
  });
  return result.status === 0;
}

async function checkTwilio(): Promise<{ ok: boolean; numbers: number }> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return { ok: false, numbers: 0 };
  try {
    const auth = Buffer.from(`${sid}:${token}`).toString("base64");
    const account = await withRetry(
      () =>
        fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
          headers: { Authorization: `Basic ${auth}` },
        }),
      { timeoutMs: 5000, retries: 2 },
    );
    if (!account.ok) return { ok: false, numbers: 0 };
    const listed = await withRetry(
      () =>
        fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/IncomingPhoneNumbers.json?PageSize=20`,
          { headers: { Authorization: `Basic ${auth}` } },
        ),
      { timeoutMs: 5000, retries: 2 },
    );
    if (!listed.ok) return { ok: true, numbers: 0 };
    const body = (await listed.json()) as { incoming_phone_numbers?: unknown[] };
    return { ok: true, numbers: body.incoming_phone_numbers?.length ?? 0 };
  } catch {
    return { ok: false, numbers: 0 };
  }
}

function readTerraformOutputs(): Record<string, { value?: unknown }> {
  const result = spawnSync("terraform", ["-chdir=infra/environments/demo", "output", "-json"], {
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
  const stateMachine = stringOutput(outputs.reminder_state_machine_arn);
  if (stateMachine) process.env.REMINDER_STATE_MACHINE_ARN ??= stateMachine;
  const group = stringOutput(outputs.reminder_schedule_group);
  if (group) process.env.REMINDER_SCHEDULE_GROUP ??= group;
  const worker = stringOutput(outputs.reminder_worker_arn);
  if (worker) process.env.REMINDER_WORKER_ARN ??= worker;
  const role = stringOutput(outputs.reminder_scheduler_role_arn);
  if (role) process.env.REMINDER_SCHEDULER_ROLE_ARN ??= role;
}

function stringOutput(entry: { value?: unknown } | undefined): string | undefined {
  return typeof entry?.value === "string" ? entry.value : undefined;
}

function numberOutput(entry: { value?: unknown } | undefined): number | undefined {
  return typeof entry?.value === "number" ? entry.value : undefined;
}
