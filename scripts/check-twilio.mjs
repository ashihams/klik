import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);

function mask(value) {
  if (!value || value.length < 6) return "(missing)";
  return `${value.slice(0, 2)}******${value.slice(-4)}`;
}

async function twilioGet(path, user, password) {
  const auth = Buffer.from(`${user}:${password}`).toString("base64");
  const response = await fetch(`https://api.twilio.com${path}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const body = await response.json();
  return { ok: response.ok, status: response.status, body };
}

const accountSid = env.TWILIO_ACCOUNT_SID;
const account = await twilioGet(
  `/2010-04-01/Accounts/${accountSid}.json`,
  accountSid,
  env.TWILIO_AUTH_TOKEN,
);

if (!account.ok) {
  console.error(`Account auth failed with HTTP ${account.status}`);
  process.exit(1);
}

console.log(`Account auth: ok`);
console.log(`Account status: ${account.body.status}`);
console.log(`Account type: ${account.body.type}`);
console.log(`Account sid: ${mask(account.body.sid)}`);

const key = await twilioGet(
  `/2010-04-01/Accounts/${accountSid}.json`,
  env.TWILIO_API_KEY_SID,
  env.TWILIO_API_KEY_SECRET,
);

if (!key.ok) {
  console.error(`API key auth failed with HTTP ${key.status}`);
  process.exit(1);
}

console.log(`API key auth: ok`);

const numbers = await twilioGet(
  `/2010-04-01/Accounts/${accountSid}/IncomingPhoneNumbers.json?PageSize=20`,
  accountSid,
  env.TWILIO_AUTH_TOKEN,
);

if (!numbers.ok) {
  console.error(`Phone number list failed with HTTP ${numbers.status}`);
  process.exit(1);
}

const incoming = numbers.body.incoming_phone_numbers ?? [];
console.log(`Incoming numbers: ${incoming.length}`);
for (const item of incoming) {
  const phone = String(item.phone_number ?? "");
  console.log(`Number ${mask(phone)} voice=${item.capabilities?.voice === true}`);
}
