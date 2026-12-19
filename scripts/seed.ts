import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { hashPin } from "@klikn/agent";
import { loadEnv, toE164, withRetry } from "@klikn/shared";

const env = loadEnv();
const userPhone = process.env.SEED_USER_PHONE;
const daughterPhone = process.env.SEED_DAUGHTER_PHONE;
const emergencyPhone = process.env.SEED_EMERGENCY_PHONE;
const usersTable = process.env.TABLE_USERS;
const contactsTable = process.env.TABLE_CONTACTS;
const pin = process.env.SEED_PIN;

if (!userPhone || !daughterPhone || !emergencyPhone || !usersTable || !contactsTable) {
  console.error(
    "usage: set SEED_USER_PHONE, SEED_DAUGHTER_PHONE, SEED_EMERGENCY_PHONE, TABLE_USERS, TABLE_CONTACTS",
  );
  process.exit(1);
}

const phone = toE164(userPhone);
const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: env.APP_REGION }), {
  marshallOptions: { removeUndefinedValues: true },
});

await withRetry(
  () =>
    client.send(
      new PutCommand({
        TableName: usersTable,
        Item: {
          phone,
          name: "Demo User",
          language: env.DEFAULT_LANGUAGE,
          city: env.DEFAULT_CITY ?? "",
          area: env.DEFAULT_AREA ?? "",
          pinHash: pin ? hashPin(phone, pin) : undefined,
          tz: process.env.DEFAULT_TIMEZONE ?? "Asia/Kolkata",
          createdAt: new Date().toISOString(),
          status: "active",
        },
      }),
    ),
  { timeoutMs: 3000, retries: 2 },
);

const contacts = [
  {
    phone,
    contactId: "daughter",
    name: "Anita",
    aliases: ["अनिता", "बेटी"],
    relation: "daughter",
    number: toE164(daughterPhone),
    isEmergency: false,
    source: "seed",
  },
  {
    phone,
    contactId: "emergency",
    name: "Ravi",
    aliases: ["रवि"],
    relation: "brother",
    number: toE164(emergencyPhone),
    isEmergency: true,
    source: "seed",
  },
];

for (const contact of contacts) {
  await withRetry(() => client.send(new PutCommand({ TableName: contactsTable, Item: contact })), {
    timeoutMs: 3000,
    retries: 2,
  });
}

console.log("seeded demo user and contacts");
