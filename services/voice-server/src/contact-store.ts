import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import {
  MemoryContactStore,
  MemoryPinStore,
  type ContactRecord,
  type ContactStore,
  type UserPinStore,
} from "@klikn/agent";
import { withRetry } from "@klikn/shared";
import { z } from "zod";

const contactSchema = z.object({
  phone: z.string(),
  contactId: z.string(),
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  relation: z.string(),
  number: z.string(),
  isEmergency: z.boolean().default(false),
  source: z.string().default("seed"),
});

export class DynamoContactStore implements ContactStore {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async list(phone: string): Promise<ContactRecord[]> {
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
    return (result.Items ?? []).map((item) => contactSchema.parse(item));
  }

  async get(phone: string, contactId: string): Promise<ContactRecord | undefined> {
    const result = await withRetry(
      () => this.client.send(new GetCommand({ TableName: this.table, Key: { phone, contactId } })),
      { timeoutMs: 3000, retries: 2 },
    );
    return result.Item ? contactSchema.parse(result.Item) : undefined;
  }
}

export class DynamoPinStore implements UserPinStore {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
  }

  async getPinHash(phone: string): Promise<string | undefined> {
    const result = await withRetry(
      () => this.client.send(new GetCommand({ TableName: this.table, Key: { phone } })),
      { timeoutMs: 3000, retries: 2 },
    );
    const hash = result.Item?.pinHash;
    return typeof hash === "string" && hash.length > 0 ? hash : undefined;
  }
}

export function createContactStore(): ContactStore {
  const table = process.env.TABLE_CONTACTS;
  if (!table || process.env.NODE_ENV === "test") return new MemoryContactStore();
  const region = process.env.APP_REGION;
  if (!region) return new MemoryContactStore();
  return new DynamoContactStore(table, region);
}

export function createPinStore(): UserPinStore {
  const table = process.env.TABLE_USERS;
  if (!table || process.env.NODE_ENV === "test") return new MemoryPinStore();
  const region = process.env.APP_REGION;
  if (!region) return new MemoryPinStore();
  return new DynamoPinStore(table, region);
}
