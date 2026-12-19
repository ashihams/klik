import { createLogger } from "@klikn/shared";
import twilio from "twilio";
import { z } from "zod";
import { loadTwilioAuthToken } from "./ssm.js";

const log = createLogger();

const eventSchema = z.object({
  headers: z.record(z.string(), z.string().optional()).default({}),
  body: z.string().nullable().optional(),
  isBase64Encoded: z.boolean().optional(),
});

export async function handler(rawEvent: unknown) {
  const event = eventSchema.parse(rawEvent);
  const raw = event.body ?? "";
  const decoded = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  const params = Object.fromEntries(new URLSearchParams(decoded).entries());
  const signature = event.headers["x-twilio-signature"] ?? event.headers["X-Twilio-Signature"];
  const publicUrl = process.env.PUBLIC_API_URL;
  if (!signature || !publicUrl) {
    return { statusCode: 403, body: "forbidden" };
  }
  const token = await loadTwilioAuthToken();
  const valid = twilio.validateRequest(token, signature, `${publicUrl}/twilio/status`, params);
  if (!valid) {
    log.error("twilio status signature rejected");
    return { statusCode: 403, body: "forbidden" };
  }
  log.info({ status: params.CallStatus ?? "unknown" }, "call status");
  return { statusCode: 204, body: "" };
}
