import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import type { ReminderRecord, ReminderStore } from "@klikn/agent";
import { createLogger, maskPhone, t, tf, withRetry, type SupportedLanguage } from "@klikn/shared";
import { z } from "zod";
import { ConnectCalls } from "./aws.js";
import { documentClient, DynamoReminderStore } from "./stores.js";

const logger = createLogger({ bindings: { fn: "reminder-worker" } });

const startSchema = z.object({ phone: z.string().min(1), reminderId: z.string().min(1) });

const taskSchema = z.object({
  action: z.enum(["place_call", "save_token", "mark_done", "mark_failed"]),
  phone: z.string().min(1),
  reminderId: z.string().min(1),
  attempts: z.number().optional(),
  taskToken: z.string().optional(),
});

export type ReminderTask = z.infer<typeof taskSchema>;

const envSchema = z.object({
  AWS_REGION: z.string().min(1),
  REMINDERS_TABLE: z.string().min(1),
  REMINDER_STATE_MACHINE_ARN: z.string().min(1),
  CONNECT_INSTANCE_ID: z.string().min(1),
  SOURCE_PHONE_NUMBER: z.string().min(1),
  REMINDER_FLOW_ID: z.string().min(1),
});

export interface ReminderWorkerDeps {
  store: ReminderStore;
  startExecution(phone: string, reminderId: string): Promise<string>;
  placeCall(input: { to: string; attributes: Record<string, string> }): Promise<string>;
}

/** The words the reminder flow reads out, keypad options included. */
export function reminderPrompt(language: SupportedLanguage, text: string): string {
  return `${tf(language, "reminderAsk", { text })} ${t(language, "pressNine")}`;
}

function callable(reminder: ReminderRecord | undefined): reminder is ReminderRecord {
  return Boolean(reminder && reminder.status !== "cancelled" && reminder.status !== "done");
}

export async function runReminderTask(
  task: ReminderTask,
  deps: ReminderWorkerDeps,
): Promise<unknown> {
  const reminder = await deps.store.get(task.phone, task.reminderId);
  if (task.action === "place_call") {
    if (!callable(reminder)) throw new Error("reminder is not callable");
    const contactId = await deps.placeCall({
      to: reminder.phone,
      attributes: {
        reminderId: reminder.reminderId,
        language: reminder.language,
        prompt: reminderPrompt(reminder.language, reminder.text),
      },
    });
    await deps.store.put({
      ...reminder,
      status: "calling",
      attempts: reminder.attempts + 1,
      contactId,
    });
    logger.info({ reminderId: reminder.reminderId, phone: reminder.phone }, "reminder call placed");
    return { contactId };
  }
  if (!reminder) throw new Error("reminder not found");
  if (task.action === "save_token") {
    if (!task.taskToken) throw new Error("missing task token");
    await deps.store.put({ ...reminder, taskToken: task.taskToken });
    return { ok: true };
  }
  if (task.action === "mark_done") {
    if (reminder.status === "calling") {
      await deps.store.put({ ...reminder, status: "done", taskToken: undefined });
    }
    return { ok: true };
  }
  if (reminder.status === "calling") {
    await deps.store.put({ ...reminder, status: "failed", taskToken: undefined });
  }
  return { ok: true };
}

function unwrap(rawEvent: unknown): unknown {
  if (typeof rawEvent === "object" && rawEvent !== null && "Payload" in rawEvent) {
    return (rawEvent as { Payload: unknown }).Payload;
  }
  return rawEvent;
}

let deps: ReminderWorkerDeps | undefined;

function liveDeps(): ReminderWorkerDeps {
  if (deps) return deps;
  const env = envSchema.parse(process.env);
  const sfn = new SFNClient({ region: env.AWS_REGION });
  const calls = new ConnectCalls(env.AWS_REGION, env.CONNECT_INSTANCE_ID, env.SOURCE_PHONE_NUMBER);
  deps = {
    store: new DynamoReminderStore(documentClient(env.AWS_REGION), env.REMINDERS_TABLE),
    async startExecution(phone, reminderId) {
      const result = await withRetry(
        () =>
          sfn.send(
            new StartExecutionCommand({
              stateMachineArn: env.REMINDER_STATE_MACHINE_ARN,
              name: `rem-${reminderId}-${Date.now()}`.slice(0, 80),
              input: JSON.stringify({ phone, reminderId, attempts: 0 }),
            }),
          ),
        { timeoutMs: 5000, retries: 2 },
      );
      if (!result.executionArn) throw new Error("missing execution arn");
      return result.executionArn;
    },
    placeCall: ({ to, attributes }) =>
      calls.startOutbound({ flowId: env.REMINDER_FLOW_ID, to, attributes }),
  };
  return deps;
}

/** EventBridge Scheduler starts a run; the state machine calls back with tasks. */
export async function handler(rawEvent: unknown): Promise<unknown> {
  const event = unwrap(rawEvent);
  const task = taskSchema.safeParse(event);
  try {
    if (task.success) return await runReminderTask(task.data, liveDeps());
    const start = startSchema.parse(event);
    const executionArn = await liveDeps().startExecution(start.phone, start.reminderId);
    logger.info(
      { reminderId: start.reminderId, phone: maskPhone(start.phone) },
      "reminder execution started",
    );
    return { executionArn };
  } catch (error) {
    logger.error(
      {
        action: task.success ? task.data.action : "start",
        err: error instanceof Error ? error.name : "unknown",
        message: error instanceof Error ? error.message : undefined,
      },
      "reminder task failed",
    );
    throw error;
  }
}
