import { vendorStreamTwiml } from "@klikn/agent";
import { loadEnv, toE164 } from "@klikn/shared";
import twilio from "twilio";

const env = loadEnv();
const to = process.argv[2];
const checkId = process.argv[3] ?? "manual-check";
const sid = process.env.TWILIO_ACCOUNT_SID;
const token = process.env.TWILIO_AUTH_TOKEN;
const from = env.TWILIO_FROM_NUMBER;
const stream = env.PUBLIC_VOICE_WSS_URL;
if (!to || !sid || !token || !from || !stream) {
  console.error(
    "usage: npx tsx scripts/place-call.ts <e164> [checkId]  (needs Twilio env, TWILIO_FROM_NUMBER, PUBLIC_VOICE_WSS_URL)",
  );
  process.exit(1);
}

const client = twilio(sid, token);
const call = await client.calls.create({
  to: toE164(env.VENDOR_NUMBER_OVERRIDE ?? to),
  from: toE164(from),
  twiml: vendorStreamTwiml(`${stream}?role=vendor&checkId=${encodeURIComponent(checkId)}`, checkId),
  timeout: 25,
  machineDetection: "Enable",
});
console.log(`placed vendor call sid=${call.sid}`);
