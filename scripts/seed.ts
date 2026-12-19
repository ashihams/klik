import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { CreateScheduleCommand, SchedulerClient } from "@aws-sdk/client-scheduler";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { buildDemoSeed, scheduleAt } from "@klikn/agent";
import { loadEnv, toE164, withRetry } from "@klikn/shared";

const env = loadEnv();
const userPhone = process.env.SEED_USER_PHONE;
const daughterPhone = process.env.SEED_DAUGHTER_PHONE;
const emergencyPhone = process.env.SEED_EMERGENCY_PHONE;
const usersTable = process.env.TABLE_USERS;
const contactsTable = process.env.TABLE_CONTACTS;
const remindersTable = process.env.TABLE_REMINDERS;
const pin = process.env.SEED_PIN;

if (
  !userPhone ||
  !daughterPhone ||
  !emergencyPhone ||
  !usersTable ||
  !contactsTable ||
  !remindersTable
) {
  console.error(
    "usage: set SEED_USER_PHONE, SEED_DAUGHTER_PHONE, SEED_EMERGENCY_PHONE, TABLE_USERS, TABLE_CONTACTS, TABLE_REMINDERS",
  );
  process.exit(1);
}

const phone = toE164(userPhone);
const seed = buildDemoSeed({
  phone,
  daughterPhone: toE164(daughterPhone),
  emergencyPhone: toE164(emergencyPhone),
  language: env.DEFAULT_LANGUAGE,
  city: env.DEFAULT_CITY ?? "",
  area: env.DEFAULT_AREA ?? "",
  timeZone: env.DEFAULT_TIMEZONE,
  pin,
  reminderText: process.env.SEED_REMINDER_TEXT,
});

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: env.APP_REGION }), {
  marshallOptions: { removeUndefinedValues: true },
});

await withRetry(() => client.send(new PutCommand({ TableName: usersTable, Item: seed.user })), {
  timeoutMs: 3000,
  retries: 2,
});

for (const contact of seed.contacts) {
  await withRetry(() => client.send(new PutCommand({ TableName: contactsTable, Item: contact })), {
    timeoutMs: 3000,
    retries: 2,
  });
}

await withRetry(
  () => client.send(new PutCommand({ TableName: remindersTable, Item: seed.reminder })),
  { timeoutMs: 3000, retries: 2 },
);

const group = env.REMINDER_SCHEDULE_GROUP;
const worker = env.REMINDER_WORKER_ARN;
const role = env.REMINDER_SCHEDULER_ROLE_ARN;
if (group && worker && role) {
  const scheduler = new SchedulerClient({ region: env.APP_REGION });
  await withRetry(
    async () => {
      try {
        await scheduler.send(
          new CreateScheduleCommand({
            Name: seed.reminder.scheduleName,
            GroupName: group,
            ScheduleExpression: scheduleAt(new Date(seed.reminder.fireAtUtc), seed.reminder.tz),
            ScheduleExpressionTimezone: seed.reminder.tz,
            FlexibleTimeWindow: { Mode: "OFF" },
            ActionAfterCompletion: "DELETE",
            Target: {
              Arn: worker,
              RoleArn: role,
              Input: JSON.stringify({ phone, reminderId: seed.reminder.reminderId }),
            },
          }),
        );
      } catch (error) {
        const name =
          error && typeof error === "object" && "name" in error ? String(error.name) : "";
        if (name !== "ConflictException") throw error;
      }
    },
    { timeoutMs: 5000, retries: 2 },
  );
}

console.log("seeded demo user, contacts, and reminder");
