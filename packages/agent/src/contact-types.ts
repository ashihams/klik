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

export class MemoryPinStore implements UserPinStore {
  constructor(private readonly pins = new Map<string, string>()) {}

  async getPinHash(phone: string): Promise<string | undefined> {
    return this.pins.get(phone);
  }

  setPinHash(phone: string, pinHash: string): void {
    this.pins.set(phone, pinHash);
  }
}
