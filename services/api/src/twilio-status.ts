import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { createLogger, withRetry } from "@klikn/shared";
import twilio from "twilio";
import { z } from "zod";
import { completeReminderFromStatus } from "./reminder-callback.js";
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

  const queueUrl = process.env.CALL_EVENTS_QUEUE_URL;
  const callSid = params.CallSid ?? "";
  const callStatus = params.CallStatus ?? "";
  if (queueUrl && callSid && callStatus) {
    const client = new SQSClient({ region: process.env.APP_REGION });
    await withRetry(
      () =>
        client.send(
          new SendMessageCommand({
            QueueUrl: queueUrl,
            MessageBody: JSON.stringify({
              callSid,
              callStatus,
              answeredBy: params.AnsweredBy,
            }),
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
  }

  if (callSid && callStatus) {
    await completeReminderFromStatus(callSid, callStatus);
  }

  log.info({ status: params.CallStatus ?? "unknown" }, "call status");
  return { statusCode: 204, body: "" };
}
