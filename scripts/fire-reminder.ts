import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { loadEnv, toE164, withRetry } from "@klikn/shared";

const env = loadEnv();
const phone = process.argv[2];
const reminderId = process.argv[3];
const stateMachineArn = env.REMINDER_STATE_MACHINE_ARN ?? process.env.REMINDER_STATE_MACHINE_ARN;

if (!phone || !reminderId || !stateMachineArn) {
  console.error(
    "usage: npx tsx scripts/fire-reminder.ts <e164> <reminderId>  (needs REMINDER_STATE_MACHINE_ARN)",
  );
  process.exit(1);
}

const client = new SFNClient({ region: env.APP_REGION });
const result = await withRetry(
  () =>
    client.send(
      new StartExecutionCommand({
        stateMachineArn,
        name: `manual-${reminderId}-${Date.now()}`.slice(0, 80),
        input: JSON.stringify({
          phone: toE164(phone),
          reminderId,
          attempts: 0,
        }),
      }),
    ),
  { timeoutMs: 5000, retries: 2 },
);
console.log(`started reminder execution ${result.executionArn ?? "unknown"}`);
