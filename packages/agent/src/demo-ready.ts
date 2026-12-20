export const DEMO_CHECKLIST = [
  "Inbound call to the Connect number greeted in Hindi",
  "Barge-in works",
  "A: shortlist, vendor leg, summary, bridge, decline, next candidate, vendor no-answer",
  "D: call contact, wrong-match correction, emergency via keyword and via 0",
  "C: create by voice, call received, snooze, retry, missed after retry, cancel",
  "B: destination confirm, landmark confirm, 3 re-anchors, wrong-match correction, repeat, arrival",
  "Alarm fires on a forced agent-turn error",
  "10-minute soak call without drops",
  "make connect-destroy leaves nothing behind",
] as const;

export interface DemoReadyInput {
  awsOk: boolean;
  connectInstanceId?: string;
  phoneNumber?: string;
  botAliasSet: boolean;
  tablesReady: boolean;
  seedReady: boolean;
}

export interface DemoReadyReport {
  ready: boolean;
  lines: string[];
}

function isSet(value: string | undefined): value is string {
  return Boolean(value && value !== "unset");
}

export function buildDemoReadyReport(input: DemoReadyInput): DemoReadyReport {
  const lines = [
    `AWS credentials: ${input.awsOk ? "ok" : "blocked"}`,
    `Connect instance: ${isSet(input.connectInstanceId) ? "ok" : "missing"}`,
    `Connect number: ${isSet(input.phoneNumber) ? "claimed" : "missing"}`,
    `Inbound flow: ${input.botAliasSet ? "deployed" : "not deployed (run terraform apply)"}`,
    `DynamoDB tables: ${input.tablesReady ? "ok" : "missing"}`,
    `Seed phones: ${input.seedReady ? "ok" : "missing"}`,
    "Phone checklist:",
    ...DEMO_CHECKLIST.map((item) => `- ${item}`),
  ];
  const ready =
    input.awsOk &&
    isSet(input.connectInstanceId) &&
    isSet(input.phoneNumber) &&
    input.botAliasSet &&
    input.tablesReady &&
    input.seedReady;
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
