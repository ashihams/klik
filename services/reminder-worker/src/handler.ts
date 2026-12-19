import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { reminderStreamTwiml, type ReminderRecord } from "@klikn/agent";
import { createLogger, maskPhone, tf, withRetry } from "@klikn/shared";
import twilio from "twilio";
import { z } from "zod";

const log = createLogger();

const scheduleSchema = z.object({
  phone: z.string().min(1),
  reminderId: z.string().min(1),
});

const taskSchema = z.object({
  action: z.enum(["place_call", "save_token", "mark_done", "mark_failed", "send_sms"]),
  phone: z.string().min(1),
  reminderId: z.string().min(1),
  attempts: z.number().optional(),
  taskToken: z.string().optional(),
});

const reminderSchema = z.object({
  phone: z.string(),
  reminderId: z.string(),
  text: z.string(),
  fireAtUtc: z.string(),
  tz: z.string(),
  status: z.enum(["scheduled", "calling", "done", "snoozed", "cancelled", "failed"]),
  attempts: z.number(),
  scheduleName: z.string(),
  language: z.enum(["hi", "en"]),
  taskToken: z.string().optional(),
  callSid: z.string().optional(),
});

export async function handler(rawEvent: unknown): Promise<unknown> {
  const event = unwrap(rawEvent);
  const task = taskSchema.safeParse(event);
  if (task.success) {
    return runTask(task.data);
  }
  const start = scheduleSchema.parse(event);
  return startExecution(start.phone, start.reminderId);
}

async function runTask(task: z.infer<typeof taskSchema>): Promise<unknown> {
  if (task.action === "place_call") return placeCall(task.phone, task.reminderId);
  if (task.action === "save_token") {
    if (!task.taskToken) throw new Error("missing task token");
    await updateReminder(task.phone, task.reminderId, { taskToken: task.taskToken });
    return { ok: true };
  }
  if (task.action === "mark_done") {
    const current = await getReminder(task.phone, task.reminderId);
    if (current?.status === "calling") {
      await updateReminder(task.phone, task.reminderId, { status: "done", taskToken: undefined });
    }
    return { ok: true };
  }
  if (task.action === "mark_failed") {
    await updateReminder(task.phone, task.reminderId, { status: "failed", taskToken: undefined });
    return { ok: true };
  }
  await sendFallbackSms(task.phone, task.reminderId);
  return { ok: true };
}

async function startExecution(
  phone: string,
  reminderId: string,
): Promise<{ executionArn: string }> {
  const stateMachineArn = process.env.REMINDER_STATE_MACHINE_ARN;
  if (!stateMachineArn) throw new Error("REMINDER_STATE_MACHINE_ARN is not set");
  const client = new SFNClient({ region: process.env.APP_REGION });
  const result = await withRetry(
    () =>
      client.send(
        new StartExecutionCommand({
          stateMachineArn,
          name: `rem-${reminderId}-${Date.now()}`.slice(0, 80),
          input: JSON.stringify({ phone, reminderId, attempts: 0 }),
        }),
      ),
    { timeoutMs: 5000, retries: 2 },
  );
  if (!result.executionArn) throw new Error("missing execution arn");
  log.info({ reminderId, phone: maskPhone(phone) }, "reminder execution started");
  return { executionArn: result.executionArn };
}

async function placeCall(phone: string, reminderId: string): Promise<{ callSid: string }> {
  const reminder = await getReminder(phone, reminderId);
  if (!reminder || reminder.status === "cancelled" || reminder.status === "done") {
    throw new Error("reminder is not callable");
  }
  const streamUrl = process.env.PUBLIC_VOICE_WSS_URL;
  const from = process.env.TWILIO_FROM_NUMBER;
  const apiUrl = process.env.PUBLIC_API_URL;
  if (!streamUrl || !from || !apiUrl) throw new Error("reminder call env is incomplete");
  const sid = await loadSecret("TWILIO_ACCOUNT_SID", "TWILIO_ACCOUNT_SID_PARAM");
  const token = await loadSecret("TWILIO_AUTH_TOKEN", "TWILIO_AUTH_TOKEN_PARAM");
  const client = twilio(sid, token);
  const call = await withRetry(
    () =>
      client.calls.create({
        to: phone,
        from,
        twiml: reminderStreamTwiml(streamUrl, reminderId),
        statusCallback: `${apiUrl}/twilio/status`,
        statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
        timeout: 25,
      }),
    { timeoutMs: 8000, retries: 2 },
  );
  await updateReminder(phone, reminderId, {
    status: "calling",
    attempts: reminder.attempts + 1,
    callSid: call.sid,
  });
  await putCallSession(call.sid, phone, reminderId, reminder.language);
  log.info({ reminderId, phone: maskPhone(phone) }, "reminder call placed");
  return { callSid: call.sid };
}

async function sendFallbackSms(phone: string, reminderId: string): Promise<void> {
  const reminder = await getReminder(phone, reminderId);
  if (!reminder) return;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!from) return;
  try {
    const sid = await loadSecret("TWILIO_ACCOUNT_SID", "TWILIO_ACCOUNT_SID_PARAM");
    const token = await loadSecret("TWILIO_AUTH_TOKEN", "TWILIO_AUTH_TOKEN_PARAM");
    const client = twilio(sid, token);
    await withRetry(
      () =>
        client.messages.create({
          to: phone,
          from,
          body: tf(reminder.language, "reminderSms", { text: reminder.text }),
        }),
      { timeoutMs: 8000, retries: 2 },
    );
  } catch (error) {
    log.error(
      { err: error instanceof Error ? error.message : "sms failed", phone: maskPhone(phone) },
      "reminder sms failed",
    );
  }
}

async function getReminder(phone: string, reminderId: string): Promise<ReminderRecord | undefined> {
  const table = process.env.TABLE_REMINDERS;
  if (!table) throw new Error("TABLE_REMINDERS is not set");
  const result = await withRetry(
    () => doc().send(new GetCommand({ TableName: table, Key: { phone, reminderId } })),
    { timeoutMs: 3000, retries: 2 },
  );
  return result.Item ? reminderSchema.parse(result.Item) : undefined;
}

async function updateReminder(
  phone: string,
  reminderId: string,
  patch: Partial<ReminderRecord>,
): Promise<void> {
  const current = await getReminder(phone, reminderId);
  if (!current) throw new Error("reminder not found");
  const table = process.env.TABLE_REMINDERS;
  if (!table) throw new Error("TABLE_REMINDERS is not set");
  await withRetry(
    () =>
      doc().send(
        new PutCommand({
          TableName: table,
          Item: { ...current, ...patch },
        }),
      ),
    { timeoutMs: 3000, retries: 2 },
  );
}

async function putCallSession(
  callSid: string,
  phone: string,
  reminderId: string,
  language: string,
): Promise<void> {
  const table = process.env.TABLE_CALL_SESSIONS;
  if (!table) throw new Error("TABLE_CALL_SESSIONS is not set");
  await withRetry(
    () =>
      doc().send(
        new PutCommand({
          TableName: table,
          Item: {
            callSid,
            phone,
            reminderId,
            direction: "outbound",
            language,
            fsmState: "calling",
            ttl: Math.floor(Date.now() / 1000) + 3600,
          },
        }),
      ),
    { timeoutMs: 3000, retries: 2 },
  );
}

function doc(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.APP_REGION }), {
    marshallOptions: { removeUndefinedValues: true },
  });
}

async function loadSecret(envName: string, paramEnv: string): Promise<string> {
  const direct = process.env[envName];
  if (direct) return direct;
  const name = process.env[paramEnv];
  if (!name) throw new Error(`${paramEnv} is not set`);
  const client = new SSMClient({ region: process.env.APP_REGION });
  const result = await withRetry(
    () => client.send(new GetParameterCommand({ Name: name, WithDecryption: true })),
    { timeoutMs: 3000, retries: 2 },
  );
  const value = result.Parameter?.Value;
  if (!value) throw new Error("secret parameter is empty");
  return value;
}

function unwrap(rawEvent: unknown): unknown {
  if (typeof rawEvent === "object" && rawEvent !== null && "Payload" in rawEvent) {
    return (rawEvent as { Payload: unknown }).Payload;
  }
  return rawEvent;
}
