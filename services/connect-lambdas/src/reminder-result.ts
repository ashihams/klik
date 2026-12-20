import { ReminderManager } from "@klikn/agent";
import { createLogger, t } from "@klikn/shared";
import { z } from "zod";
import { completeTask, EventBridgeSchedulePort } from "./aws.js";
import {
  callerPhone,
  parseConnectEvent,
  type ConnectEvent,
  type StringMap,
} from "./connect-event.js";
import { documentClient, DynamoReminderStore } from "./stores.js";

const logger = createLogger({ bindings: { fn: "reminder-result" } });

const paramsSchema = z.object({ digit: z.enum(["1", "2", "none"]) });

const envSchema = z.object({
  AWS_REGION: z.string().min(1),
  REMINDERS_TABLE: z.string().min(1),
  REMINDER_SCHEDULE_GROUP: z.string().min(1),
  REMINDER_WORKER_ARN: z.string().min(1),
  REMINDER_SCHEDULER_ROLE_ARN: z.string().min(1),
  DEFAULT_TIMEZONE: z.string().min(1).default("Asia/Kolkata"),
});

export interface ReminderResultDeps {
  reminders: ReminderManager;
  getTaskToken(phone: string, reminderId: string): Promise<string | undefined>;
  completeTask(taskToken: string | undefined, confirmed: boolean): Promise<void>;
}

/** 1 = done, 2 = snooze 10 minutes, none = no answer (the state machine retries once). */
export async function handleReminderResult(
  event: ConnectEvent,
  deps: ReminderResultDeps,
): Promise<StringMap> {
  const { digit } = paramsSchema.parse(event.Details.Parameters ?? {});
  const attributes = event.Details.ContactData.Attributes ?? {};
  const reminderId = attributes.reminderId;
  const phone = callerPhone(event);
  const language = attributes.language === "en" ? "en" : "hi";
  if (!reminderId || !phone) throw new Error("reminder contact is missing reminderId or phone");

  const taskToken = await deps.getTaskToken(phone, reminderId);
  if (digit === "1") {
    await deps.reminders.markDone(phone, reminderId);
    await deps.completeTask(taskToken, true);
    return { say: t(language, "reminderDone") };
  }
  if (digit === "2") {
    await deps.reminders.snooze(phone, reminderId);
    await deps.completeTask(taskToken, true);
    return { say: t(language, "reminderSnooze") };
  }
  await deps.completeTask(taskToken, false);
  return { say: t(language, "goodbye") };
}

let deps: ReminderResultDeps | undefined;

function liveDeps(): ReminderResultDeps {
  if (deps) return deps;
  const env = envSchema.parse(process.env);
  const store = new DynamoReminderStore(documentClient(env.AWS_REGION), env.REMINDERS_TABLE);
  deps = {
    reminders: new ReminderManager({
      store,
      schedules: new EventBridgeSchedulePort(
        env.AWS_REGION,
        env.REMINDER_SCHEDULE_GROUP,
        env.REMINDER_WORKER_ARN,
        env.REMINDER_SCHEDULER_ROLE_ARN,
      ),
      timeZone: env.DEFAULT_TIMEZONE,
    }),
    getTaskToken: async (phone, reminderId) => (await store.get(phone, reminderId))?.taskToken,
    completeTask: (taskToken, confirmed) => completeTask(env.AWS_REGION, taskToken, confirmed),
  };
  return deps;
}

export async function handler(input: unknown): Promise<StringMap> {
  const event = parseConnectEvent(input);
  try {
    const result = await handleReminderResult(event, liveDeps());
    logger.info(
      {
        contactId: event.Details.ContactData.ContactId,
        digit: event.Details.Parameters?.digit,
      },
      "reminder result",
    );
    return result;
  } catch (error) {
    logger.error(
      {
        contactId: event.Details.ContactData.ContactId,
        err: error instanceof Error ? error.name : "unknown",
        message: error instanceof Error ? error.message : undefined,
      },
      "reminder result failed",
    );
    throw error;
  }
}
