import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { MemoryReminderStore, type ReminderRecord, type ReminderStore } from "@klikn/agent";
import { withRetry } from "@klikn/shared";
import { z } from "zod";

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

export interface CallSessionRecord {
  callSid: string;
  phone: string;
  reminderId: string;
  direction: string;
  language: string;
  fsmState: string;
  ttl: number;
}

export interface CallSessionStore {
  put(record: CallSessionRecord): Promise<void>;
  get(callSid: string): Promise<CallSessionRecord | undefined>;
}

export class MemoryCallSessionStore implements CallSessionStore {
  private readonly rows = new Map<string, CallSessionRecord>();

  async put(record: CallSessionRecord): Promise<void> {
    this.rows.set(record.callSid, { ...record });
  }

  async get(callSid: string): Promise<CallSessionRecord | undefined> {
    const found = this.rows.get(callSid);
    return found ? { ...found } : undefined;
  }
}

export class DynamoReminderStore implements ReminderStore {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async put(reminder: ReminderRecord): Promise<void> {
    await withRetry(
      () => this.client.send(new PutCommand({ TableName: this.table, Item: reminder })),
      { timeoutMs: 3000, retries: 2 },
    );
  }

  async get(phone: string, reminderId: string): Promise<ReminderRecord | undefined> {
    const result = await withRetry(
      () => this.client.send(new GetCommand({ TableName: this.table, Key: { phone, reminderId } })),
      { timeoutMs: 3000, retries: 2 },
    );
    return result.Item ? reminderSchema.parse(result.Item) : undefined;
  }

  async list(phone: string): Promise<ReminderRecord[]> {
    const result = await withRetry(
      () =>
        this.client.send(
          new QueryCommand({
            TableName: this.table,
            KeyConditionExpression: "phone = :phone",
            ExpressionAttributeValues: { ":phone": phone },
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
    return (result.Items ?? []).map((item) => reminderSchema.parse(item));
  }
}

export class DynamoCallSessionStore implements CallSessionStore {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async put(record: CallSessionRecord): Promise<void> {
    await withRetry(
      () => this.client.send(new PutCommand({ TableName: this.table, Item: record })),
      { timeoutMs: 3000, retries: 2 },
    );
  }

  async get(callSid: string): Promise<CallSessionRecord | undefined> {
    const result = await withRetry(
      () => this.client.send(new GetCommand({ TableName: this.table, Key: { callSid } })),
      { timeoutMs: 3000, retries: 2 },
    );
    if (!result.Item) return undefined;
    const item = result.Item as CallSessionRecord;
    if (!item.phone || !item.reminderId) return undefined;
    return item;
  }
}

export function createReminderStore(): ReminderStore {
  const table = process.env.TABLE_REMINDERS;
  if (!table || process.env.NODE_ENV === "test") return new MemoryReminderStore();
  const region = process.env.APP_REGION;
  if (!region) return new MemoryReminderStore();
  return new DynamoReminderStore(table, region);
}

export function createCallSessionStore(): CallSessionStore {
  const table = process.env.TABLE_CALL_SESSIONS;
  if (!table || process.env.NODE_ENV === "test") return new MemoryCallSessionStore();
  const region = process.env.APP_REGION;
  if (!region) return new MemoryCallSessionStore();
  return new DynamoCallSessionStore(table, region);
}
