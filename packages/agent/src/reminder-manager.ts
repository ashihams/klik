import { randomUUID } from "node:crypto";
import type { SupportedLanguage } from "@klikn/shared";
import { transitionReminder } from "./reminder-fsm.js";
import { parseReminderTime, scheduleAt, spokenWhen } from "./reminder-time.js";
import type { ReminderRecord, ReminderStore, SchedulePort } from "./reminder-types.js";

export interface ReminderManagerOptions {
  store: ReminderStore;
  schedules: SchedulePort;
  timeZone?: string;
  dailyLimit?: number;
}

export class ReminderManager {
  private readonly daily = new Map<string, number>();

  constructor(private readonly options: ReminderManagerOptions) {}

  async propose(input: {
    phone: string;
    text: string;
    whenLocalIso: string;
    language: SupportedLanguage;
  }): Promise<{ reminderId: string; text: string; when: string; fireAtUtc: string }> {
    const timeZone = this.options.timeZone ?? "Asia/Kolkata";
    const fireAt = parseReminderTime(input.whenLocalIso, timeZone);
    return {
      reminderId: randomUUID(),
      text: input.text,
      when: spokenWhen(fireAt, timeZone),
      fireAtUtc: fireAt.toISOString(),
    };
  }

  async confirm(input: {
    phone: string;
    reminderId: string;
    text: string;
    fireAtUtc: string;
    language: SupportedLanguage;
  }): Promise<ReminderRecord> {
    this.assertDailyLimit(input.phone);
    const timeZone = this.options.timeZone ?? "Asia/Kolkata";
    const fireAt = new Date(input.fireAtUtc);
    const scheduleName = `r-${input.reminderId}`;
    const reminder: ReminderRecord = {
      phone: input.phone,
      reminderId: input.reminderId,
      text: input.text,
      fireAtUtc: fireAt.toISOString(),
      tz: timeZone,
      status: "scheduled",
      attempts: 0,
      scheduleName,
      language: input.language,
    };
    await this.options.schedules.create({
      name: scheduleName,
      at: scheduleAt(fireAt, timeZone),
      timeZone,
      phone: input.phone,
      reminderId: input.reminderId,
    });
    await this.options.store.put(reminder);
    return reminder;
  }

  async list(phone: string): Promise<ReminderRecord[]> {
    const rows = await this.options.store.list(phone);
    return rows.filter((row) => row.status === "scheduled" || row.status === "calling");
  }

  async cancel(phone: string, reminderId: string): Promise<ReminderRecord> {
    const reminder = await this.require(phone, reminderId);
    reminder.status = transitionReminder(reminder.status, "cancel");
    await this.options.schedules.remove(reminder.scheduleName);
    await this.options.store.put(reminder);
    return reminder;
  }

  async markCalling(phone: string, reminderId: string, callSid: string): Promise<ReminderRecord> {
    const reminder = await this.require(phone, reminderId);
    reminder.status = transitionReminder(reminder.status, "call");
    reminder.attempts += 1;
    reminder.callSid = callSid;
    await this.options.store.put(reminder);
    return reminder;
  }

  async saveTaskToken(phone: string, reminderId: string, taskToken: string): Promise<void> {
    const reminder = await this.require(phone, reminderId);
    reminder.taskToken = taskToken;
    await this.options.store.put(reminder);
  }

  async markDone(phone: string, reminderId: string): Promise<ReminderRecord> {
    const reminder = await this.require(phone, reminderId);
    reminder.status = transitionReminder(reminder.status, "confirm");
    reminder.taskToken = undefined;
    await this.options.store.put(reminder);
    return reminder;
  }

  async markFailed(phone: string, reminderId: string): Promise<ReminderRecord> {
    const reminder = await this.require(phone, reminderId);
    reminder.status = transitionReminder(reminder.status, "fail");
    reminder.taskToken = undefined;
    await this.options.store.put(reminder);
    return reminder;
  }

  async snooze(phone: string, reminderId: string): Promise<ReminderRecord> {
    const reminder = await this.require(phone, reminderId);
    reminder.status = transitionReminder(reminder.status, "snooze");
    const fireAt = new Date(Date.now() + 10 * 60 * 1000);
    reminder.fireAtUtc = fireAt.toISOString();
    reminder.scheduleName = `r-${reminder.reminderId}-s${Date.now()}`;
    reminder.status = transitionReminder(reminder.status, "schedule");
    await this.options.schedules.create({
      name: reminder.scheduleName,
      at: scheduleAt(fireAt, reminder.tz),
      timeZone: reminder.tz,
      phone,
      reminderId,
    });
    await this.options.store.put(reminder);
    return reminder;
  }

  private async require(phone: string, reminderId: string): Promise<ReminderRecord> {
    const reminder = await this.options.store.get(phone, reminderId);
    if (!reminder) throw new Error("reminder not found");
    return reminder;
  }

  private assertDailyLimit(phone: string): void {
    const key = `${phone}:${new Date().toISOString().slice(0, 10)}`;
    const used = this.daily.get(key) ?? 0;
    const limit = this.options.dailyLimit ?? 10;
    if (used >= limit) throw new Error("daily reminder limit reached");
    this.daily.set(key, used + 1);
  }
}
