export const REMINDER_STATUSES = [
  "scheduled",
  "calling",
  "done",
  "snoozed",
  "cancelled",
  "failed",
] as const;

export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export interface ReminderRecord {
  phone: string;
  reminderId: string;
  text: string;
  fireAtUtc: string;
  tz: string;
  status: ReminderStatus;
  attempts: number;
  scheduleName: string;
  language: "hi" | "en";
  taskToken?: string;
  contactId?: string;
}

export interface ReminderStore {
  put(reminder: ReminderRecord): Promise<void>;
  get(phone: string, reminderId: string): Promise<ReminderRecord | undefined>;
  list(phone: string): Promise<ReminderRecord[]>;
}

export interface ScheduleInput {
  name: string;
  at: string;
  timeZone: string;
  phone: string;
  reminderId: string;
}

export interface SchedulePort {
  create(input: ScheduleInput): Promise<void>;
  remove(name: string): Promise<void>;
}

export class MemoryReminderStore implements ReminderStore {
  private readonly rows = new Map<string, ReminderRecord>();

  async put(reminder: ReminderRecord): Promise<void> {
    this.rows.set(key(reminder.phone, reminder.reminderId), { ...reminder });
  }

  async get(phone: string, reminderId: string): Promise<ReminderRecord | undefined> {
    const found = this.rows.get(key(phone, reminderId));
    return found ? { ...found } : undefined;
  }

  async list(phone: string): Promise<ReminderRecord[]> {
    return [...this.rows.values()].filter((row) => row.phone === phone).map((row) => ({ ...row }));
  }
}

export class MemorySchedulePort implements SchedulePort {
  readonly created: ScheduleInput[] = [];
  readonly removed: string[] = [];

  async create(input: ScheduleInput): Promise<void> {
    this.created.push(input);
  }

  async remove(name: string): Promise<void> {
    this.removed.push(name);
  }
}

function key(phone: string, reminderId: string): string {
  return `${phone}#${reminderId}`;
}
