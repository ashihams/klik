import { createLogger, maskPhone } from "@klikn/shared";
import twilio from "twilio";
import { z } from "zod";
import { loadTwilioAuthToken } from "./ssm.js";
import { streamTwiml } from "./twiml.js";

const log = createLogger();

const eventSchema = z.object({
  headers: z.record(z.string(), z.string().optional()).default({}),
  body: z.string().nullable().optional(),
  isBase64Encoded: z.boolean().optional(),
});

function formBody(event: z.infer<typeof eventSchema>): Record<string, string> {
  const raw = event.body ?? "";
  const decoded = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  return Object.fromEntries(new URLSearchParams(decoded).entries());
}

export async function handler(rawEvent: unknown) {
  const event = eventSchema.parse(rawEvent);
  const params = formBody(event);
  const signature = event.headers["x-twilio-signature"] ?? event.headers["X-Twilio-Signature"];
  const publicUrl = process.env.PUBLIC_API_URL;
  const streamUrl = process.env.PUBLIC_VOICE_WSS_URL;
  if (!signature || !publicUrl || !streamUrl) {
    return { statusCode: 403, body: "forbidden" };
  }

  const token = await loadTwilioAuthToken();
  const valid = twilio.validateRequest(token, signature, `${publicUrl}/twilio/voice`, params);
  if (!valid) {
    log.error("twilio signature rejected");
    return { statusCode: 403, body: "forbidden" };
  }

  const from = params.From ?? "";
  log.info({ from: from ? maskPhone(from) : "unknown" }, "voice webhook");
  return {
    statusCode: 200,
    headers: { "content-type": "text/xml" },
    body: streamTwiml(streamUrl, from),
  };
}
