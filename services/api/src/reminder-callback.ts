import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { SendTaskSuccessCommand, SFNClient } from "@aws-sdk/client-sfn";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { createLogger, withRetry } from "@klikn/shared";

const log = createLogger();

const TERMINAL = new Set(["completed", "busy", "failed", "no-answer", "canceled"]);

export async function completeReminderFromStatus(
  callSid: string,
  callStatus: string,
): Promise<void> {
  if (!TERMINAL.has(callStatus)) return;
  const sessions = process.env.TABLE_CALL_SESSIONS;
  const reminders = process.env.TABLE_REMINDERS;
  const region = process.env.APP_REGION;
  if (!sessions || !reminders || !region) return;

  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  });
  const session = await withRetry(
    () => client.send(new GetCommand({ TableName: sessions, Key: { callSid } })),
    { timeoutMs: 3000, retries: 2 },
  );
  const phone = session.Item?.phone;
  const reminderId = session.Item?.reminderId;
  if (typeof phone !== "string" || typeof reminderId !== "string") return;

  const reminder = await withRetry(
    () => client.send(new GetCommand({ TableName: reminders, Key: { phone, reminderId } })),
    { timeoutMs: 3000, retries: 2 },
  );
  const status = reminder.Item?.status;
  const taskToken = reminder.Item?.taskToken;
  if (status !== "calling" || typeof taskToken !== "string") return;

  try {
    const sfn = new SFNClient({ region });
    await withRetry(
      () =>
        sfn.send(
          new SendTaskSuccessCommand({
            taskToken,
            output: JSON.stringify({ confirmed: false }),
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
  } catch (error) {
    log.error(
      { err: error instanceof Error ? error.message : "task callback failed" },
      "reminder task callback failed",
    );
  }
}
