import { describe, expect, it } from "vitest";
import { ReminderManager } from "../src/reminder-manager.js";
import { transitionReminder } from "../src/reminder-fsm.js";
import { parseReminderTime, scheduleAt } from "../src/reminder-time.js";
import { MemoryReminderStore, MemorySchedulePort } from "../src/reminder-types.js";
import { runTool } from "../src/tools.js";
import { reminderStreamTwiml } from "../src/twilio-port.js";

const phone = "+919800000010";

function futureIso(minutes: number): string {
  const date = new Date(Date.now() + minutes * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}:${pick("minute")}:${pick("second")}`;
}

describe("stage 7 reminders", () => {
  it("rejects a past reminder time and accepts a future local time", () => {
    expect(() => parseReminderTime("2020-01-01T10:00:00", "Asia/Kolkata")).toThrow(/future/);
    const parsed = parseReminderTime(futureIso(3), "Asia/Kolkata");
    expect(parsed.getTime()).toBeGreaterThan(Date.now());
    expect(scheduleAt(parsed, "Asia/Kolkata")).toMatch(
      /^at\(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\)$/,
    );
  });

  it("returns a pending action from create_reminder and writes only after confirm", async () => {
    const store = new MemoryReminderStore();
    const schedules = new MemorySchedulePort();
    const reminders = new ReminderManager({ store, schedules, timeZone: "Asia/Kolkata" });
    const result = (await runTool(
      "create_reminder",
      { text: "dawai", whenLocalIso: futureIso(3) },
      { reminders, phone, language: "hi" },
    )) as {
      pendingAction: { type: string; reminderId: string; text: string; fireAtUtc: string };
    };
    expect(result.pendingAction.type).toBe("create_reminder");
    expect(schedules.created).toHaveLength(0);
    await reminders.confirm({
      phone,
      reminderId: result.pendingAction.reminderId,
      text: result.pendingAction.text,
      fireAtUtc: result.pendingAction.fireAtUtc,
      language: "hi",
    });
    expect(schedules.created).toHaveLength(1);
    expect(schedules.created[0]?.at.startsWith("at(")).toBe(true);
    expect((await store.get(phone, result.pendingAction.reminderId))?.status).toBe("scheduled");
  });

  it("lists reminders and cancels only after the manager cancel path", async () => {
    const store = new MemoryReminderStore();
    const schedules = new MemorySchedulePort();
    const reminders = new ReminderManager({ store, schedules });
    const proposed = await reminders.propose({
      phone,
      text: "call amma",
      whenLocalIso: futureIso(10),
      language: "en",
    });
    await reminders.confirm({
      phone,
      reminderId: proposed.reminderId,
      text: proposed.text,
      fireAtUtc: proposed.fireAtUtc,
      language: "en",
    });
    const listed = (await runTool("list_reminders", {}, { reminders, phone })) as {
      reminders: Array<{ reminderId: string }>;
    };
    expect(listed.reminders).toHaveLength(1);
    const pending = (await runTool(
      "cancel_reminder",
      { reminderId: proposed.reminderId },
      { reminders, phone },
    )) as { pendingAction: { type: string } };
    expect(pending.pendingAction.type).toBe("cancel_reminder");
    expect((await store.get(phone, proposed.reminderId))?.status).toBe("scheduled");
    await reminders.cancel(phone, proposed.reminderId);
    expect(schedules.removed).toHaveLength(1);
    expect((await store.get(phone, proposed.reminderId))?.status).toBe("cancelled");
  });

  it("snoozes by creating a new one-time schedule", async () => {
    const store = new MemoryReminderStore();
    const schedules = new MemorySchedulePort();
    const reminders = new ReminderManager({ store, schedules });
    const proposed = await reminders.propose({
      phone,
      text: "water",
      whenLocalIso: futureIso(5),
      language: "hi",
    });
    await reminders.confirm({
      phone,
      reminderId: proposed.reminderId,
      text: proposed.text,
      fireAtUtc: proposed.fireAtUtc,
      language: "hi",
    });
    await reminders.markCalling(phone, proposed.reminderId, "CArem");
    const snoozed = await reminders.snooze(phone, proposed.reminderId);
    expect(snoozed.status).toBe("scheduled");
    expect(schedules.created).toHaveLength(2);
  });

  it("moves reminder status through call, confirm, and fail", () => {
    expect(transitionReminder("scheduled", "call")).toBe("calling");
    expect(transitionReminder("calling", "confirm")).toBe("done");
    expect(transitionReminder("calling", "snooze")).toBe("snoozed");
    expect(transitionReminder("calling", "fail")).toBe("failed");
  });

  it("builds reminder stream TwiML with the reminder id", () => {
    const twiml = reminderStreamTwiml("wss://voice.example/media", "rem-1");
    expect(twiml).toContain('value="reminder"');
    expect(twiml).toContain("rem-1");
  });
});
