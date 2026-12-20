export const DEMO_CHECKLIST = [
  "Inbound call greeted in Hindi",
  "Barge-in works",
  "A: shortlist, vendor leg, summary, bridge, decline, next candidate, vendor no-answer",
  "D: call contact, wrong-match correction, emergency via keyword and via 0",
  "C: create by voice, call received, snooze, retry, SMS fallback, cancel",
  "B: destination confirm, landmark confirm, 3 re-anchors, wrong-match correction, repeat, arrival",
  "Alarms and dashboard show data",
  "10-minute soak call without drops",
  "terraform destroy leaves nothing behind",
] as const;

export interface DemoReadyInput {
  awsOk: boolean;
  twilioOk: boolean;
  twilioNumberCount: number;
  tablesReady: boolean;
  seedReady: boolean;
  voiceDesiredCount?: number;
  publicApiUrl?: string;
  publicWssUrl?: string;
}

export interface DemoReadyReport {
  ready: boolean;
  lines: string[];
}

export function buildDemoReadyReport(input: DemoReadyInput): DemoReadyReport {
  const lines = [
    `AWS credentials: ${input.awsOk ? "ok" : "blocked"}`,
    `Twilio auth: ${input.twilioOk ? "ok" : "blocked"}`,
    `Twilio incoming numbers: ${input.twilioNumberCount}`,
    `DynamoDB tables: ${input.tablesReady ? "ok" : "missing"}`,
    `Seed phones: ${input.seedReady ? "ok" : "missing"}`,
    `Voice desired count: ${input.voiceDesiredCount ?? "unknown"}`,
    `Public API URL: ${input.publicApiUrl && input.publicApiUrl !== "unset" ? "set" : "unset"}`,
    `Public WSS URL: ${input.publicWssUrl && input.publicWssUrl !== "unset" ? "set" : "unset"}`,
    "Phone checklist:",
    ...DEMO_CHECKLIST.map((item) => `- ${item}`),
  ];
  const ready =
    input.awsOk &&
    input.twilioOk &&
    input.twilioNumberCount > 0 &&
    input.tablesReady &&
    input.seedReady &&
    (input.voiceDesiredCount ?? 0) > 0 &&
    Boolean(input.publicApiUrl && input.publicApiUrl !== "unset") &&
    Boolean(input.publicWssUrl && input.publicWssUrl !== "unset");
  return { ready, lines };
}

export function seedEnvReady(env: Record<string, string | undefined>): boolean {
  return Boolean(
    env.SEED_USER_PHONE &&
    env.SEED_DAUGHTER_PHONE &&
    env.SEED_EMERGENCY_PHONE &&
    env.TABLE_USERS &&
    env.TABLE_CONTACTS &&
    env.TABLE_REMINDERS,
  );
}
