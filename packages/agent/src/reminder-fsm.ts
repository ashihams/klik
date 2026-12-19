import type { ReminderStatus } from "./reminder-types.js";

export const REMINDER_EVENTS = ["schedule", "call", "confirm", "snooze", "cancel", "fail"] as const;

export type ReminderEvent = (typeof REMINDER_EVENTS)[number];

const TRANSITIONS: Record<ReminderStatus, Partial<Record<ReminderEvent, ReminderStatus>>> = {
  scheduled: {
    call: "calling",
    confirm: "done",
    snooze: "snoozed",
    cancel: "cancelled",
    fail: "failed",
  },
  calling: { confirm: "done", snooze: "snoozed", fail: "failed", cancel: "cancelled" },
  snoozed: { schedule: "scheduled" },
  done: {},
  cancelled: {},
  failed: {},
};

export function transitionReminder(status: ReminderStatus, event: ReminderEvent): ReminderStatus {
  return TRANSITIONS[status][event] ?? status;
}
