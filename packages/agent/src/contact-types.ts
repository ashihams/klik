import { calendarDate } from "./rate-limit.js";
import { isPinLocked, PIN_LOCKOUT_FAILURES } from "./pin-lock.js";

export interface ContactRecord {
  phone: string;
  contactId: string;
  name: string;
  aliases: string[];
  relation: string;
  number: string;
  isEmergency: boolean;
  source: string;
}

export interface ContactMatch {
  contactId: string;
  name: string;
  relation: string;
  number: string;
  isEmergency: boolean;
}

export interface ContactStore {
  list(phone: string): Promise<ContactRecord[]>;
  get(phone: string, contactId: string): Promise<ContactRecord | undefined>;
}

export interface UserPinRecord {
  pinHash?: string;
}

export interface UserPinStore {
  getPinHash(phone: string): Promise<string | undefined>;
  isLocked(phone: string, timeZone: string): Promise<boolean>;
  recordFailure(phone: string, timeZone: string): Promise<number>;
  resetFailures(phone: string): Promise<void>;
}

export class MemoryContactStore implements ContactStore {
  constructor(private readonly rows: ContactRecord[] = []) {}

  async list(phone: string): Promise<ContactRecord[]> {
    return this.rows
      .filter((row) => row.phone === phone)
      .map((row) => ({ ...row, aliases: [...row.aliases] }));
  }

  async get(phone: string, contactId: string): Promise<ContactRecord | undefined> {
    const found = this.rows.find((row) => row.phone === phone && row.contactId === contactId);
    return found ? { ...found, aliases: [...found.aliases] } : undefined;
  }

  put(row: ContactRecord): void {
    this.rows.push({ ...row, aliases: [...row.aliases] });
  }
}

interface MemoryPinRow {
  pinHash: string;
  failures: number;
  lockDate?: string;
}

export class MemoryPinStore implements UserPinStore {
  private readonly pins = new Map<string, MemoryPinRow>();

  constructor(initial?: Map<string, string>) {
    if (initial) {
      for (const [phone, pinHash] of initial) {
        this.pins.set(phone, { pinHash, failures: 0 });
      }
    }
  }

  async getPinHash(phone: string): Promise<string | undefined> {
    return this.pins.get(phone)?.pinHash;
  }

  setPinHash(phone: string, pinHash: string): void {
    const current = this.pins.get(phone);
    this.pins.set(phone, {
      pinHash,
      failures: current?.failures ?? 0,
      lockDate: current?.lockDate,
    });
  }

  async isLocked(phone: string, timeZone: string): Promise<boolean> {
    const row = this.pins.get(phone);
    if (!row) return false;
    return isPinLocked({ failures: row.failures, lockDate: row.lockDate }, calendarDate(timeZone));
  }

  async recordFailure(phone: string, timeZone: string): Promise<number> {
    const today = calendarDate(timeZone);
    const row = this.pins.get(phone) ?? { pinHash: "", failures: 0 };
    if (row.lockDate !== today) {
      row.failures = 0;
    }
    row.failures += 1;
    row.lockDate = today;
    this.pins.set(phone, row);
    return row.failures;
  }

  async resetFailures(phone: string): Promise<void> {
    const row = this.pins.get(phone);
    if (!row) return;
    row.failures = 0;
    row.lockDate = undefined;
  }
}

export { PIN_LOCKOUT_FAILURES };
