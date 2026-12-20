import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  calendarDate,
  CALL_STATES,
  chatMessageSchema,
  isPinLocked,
  limitError,
  type ContactRecord,
  type ContactStore,
  type ConversationState,
  type NavSession,
  type NavStore,
  type RateKind,
  type RateLimiter,
  type ReminderRecord,
  type ReminderStore,
  type UserPinStore,
  type VendorCheck,
  type VendorStore,
} from "@klikn/agent";
import type { PlaceBias } from "@klikn/maps";
import { isE164, withRetry } from "@klikn/shared";
import { z } from "zod";

const RETRY = { timeoutMs: 3000, retries: 2 };

export function documentClient(region: string): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  });
}

// ---- contacts and PIN --------------------------------------------------------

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
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
  ) {}

  async list(phone: string): Promise<ContactRecord[]> {
    const result = await withRetry(
      () =>
        this.db.send(
          new QueryCommand({
            TableName: this.table,
            KeyConditionExpression: "phone = :phone",
            ExpressionAttributeValues: { ":phone": phone },
          }),
        ),
      RETRY,
    );
    return (result.Items ?? []).map((item) => contactSchema.parse(item));
  }

  async get(phone: string, contactId: string): Promise<ContactRecord | undefined> {
    const result = await withRetry(
      () => this.db.send(new GetCommand({ TableName: this.table, Key: { phone, contactId } })),
      RETRY,
    );
    return result.Item ? contactSchema.parse(result.Item) : undefined;
  }
}

export class DynamoPinStore implements UserPinStore {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
  ) {}

  private async user(phone: string): Promise<Record<string, unknown> | undefined> {
    const result = await withRetry(
      () => this.db.send(new GetCommand({ TableName: this.table, Key: { phone } })),
      RETRY,
    );
    return result.Item;
  }

  async getPinHash(phone: string): Promise<string | undefined> {
    const hash = (await this.user(phone))?.pinHash;
    return typeof hash === "string" && hash.length > 0 ? hash : undefined;
  }

  async isLocked(phone: string, timeZone: string): Promise<boolean> {
    const item = await this.user(phone);
    const failures = typeof item?.pinFailures === "number" ? item.pinFailures : 0;
    const lockDate = typeof item?.pinLockDate === "string" ? item.pinLockDate : undefined;
    return isPinLocked({ failures, lockDate }, calendarDate(timeZone));
  }

  async recordFailure(phone: string, timeZone: string): Promise<number> {
    const today = calendarDate(timeZone);
    const sameDay = (await this.user(phone))?.pinLockDate === today;
    const result = await withRetry(
      () =>
        this.db.send(
          new UpdateCommand({
            TableName: this.table,
            Key: { phone },
            UpdateExpression: sameDay
              ? "SET pinLockDate = :today ADD pinFailures :one"
              : "SET pinLockDate = :today, pinFailures = :one",
            ExpressionAttributeValues: { ":today": today, ":one": 1 },
            ReturnValues: "ALL_NEW",
          }),
        ),
      RETRY,
    );
    return typeof result.Attributes?.pinFailures === "number" ? result.Attributes.pinFailures : 1;
  }

  async resetFailures(phone: string): Promise<void> {
    await withRetry(
      () =>
        this.db.send(
          new UpdateCommand({
            TableName: this.table,
            Key: { phone },
            UpdateExpression: "SET pinFailures = :zero REMOVE pinLockDate",
            ExpressionAttributeValues: { ":zero": 0 },
          }),
        ),
      RETRY,
    );
  }
}

// ---- daily limits ------------------------------------------------------------

function isConditionalFailure(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "name" in error &&
    String(error.name) === "ConditionalCheckFailedException",
  );
}

/** Atomic per-user daily counters on the users table. */
export class DynamoRateLimiter implements RateLimiter {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
    private readonly timeZone: string,
  ) {}

  async consume(phone: string, kind: RateKind, limit: number): Promise<void> {
    const today = calendarDate(this.timeZone);
    try {
      await withRetry(
        () =>
          this.db.send(
            new UpdateCommand({
              TableName: this.table,
              Key: { phone },
              UpdateExpression: "SET rateDate = :today ADD #kind :one",
              ConditionExpression:
                "(attribute_not_exists(rateDate) OR rateDate = :today) AND (attribute_not_exists(#kind) OR #kind < :limit)",
              ExpressionAttributeNames: { "#kind": kind },
              ExpressionAttributeValues: { ":today": today, ":one": 1, ":limit": limit },
            }),
          ),
        { ...RETRY, retries: 0 },
      );
      return;
    } catch (error) {
      if (!isConditionalFailure(error)) throw error;
    }
    try {
      await withRetry(
        () =>
          this.db.send(
            new UpdateCommand({
              TableName: this.table,
              Key: { phone },
              UpdateExpression:
                "SET rateDate = :today, vendorChecks = :zero, reminders = :zero, outboundCalls = :zero, #kind = :one",
              ConditionExpression: "attribute_exists(rateDate) AND rateDate <> :today",
              ExpressionAttributeNames: { "#kind": kind },
              ExpressionAttributeValues: { ":today": today, ":zero": 0, ":one": 1 },
            }),
          ),
        { ...RETRY, retries: 0 },
      );
    } catch (error) {
      if (isConditionalFailure(error)) throw new Error(limitError(kind));
      throw error;
    }
  }
}

// ---- reminders, navigation, vendor checks ------------------------------------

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
  contactId: z.string().optional(),
});

export class DynamoReminderStore implements ReminderStore {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
  ) {}

  async put(reminder: ReminderRecord): Promise<void> {
    await withRetry(
      () => this.db.send(new PutCommand({ TableName: this.table, Item: reminder })),
      RETRY,
    );
  }

  async get(phone: string, reminderId: string): Promise<ReminderRecord | undefined> {
    const result = await withRetry(
      () => this.db.send(new GetCommand({ TableName: this.table, Key: { phone, reminderId } })),
      RETRY,
    );
    return result.Item ? reminderSchema.parse(result.Item) : undefined;
  }

  async list(phone: string): Promise<ReminderRecord[]> {
    const result = await withRetry(
      () =>
        this.db.send(
          new QueryCommand({
            TableName: this.table,
            KeyConditionExpression: "phone = :phone",
            ExpressionAttributeValues: { ":phone": phone },
          }),
        ),
      RETRY,
    );
    return (result.Items ?? []).map((item) => reminderSchema.parse(item));
  }
}

export class DynamoNavStore implements NavStore {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
  ) {}

  async put(session: NavSession): Promise<void> {
    await withRetry(
      () => this.db.send(new PutCommand({ TableName: this.table, Item: session })),
      RETRY,
    );
  }

  async get(phone: string): Promise<NavSession | undefined> {
    const result = await withRetry(
      () => this.db.send(new GetCommand({ TableName: this.table, Key: { phone } })),
      RETRY,
    );
    return result.Item as NavSession | undefined;
  }
}

export class DynamoVendorStore implements VendorStore {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
  ) {}

  async put(check: VendorCheck): Promise<void> {
    await withRetry(
      () => this.db.send(new PutCommand({ TableName: this.table, Item: check })),
      RETRY,
    );
  }

  async get(checkId: string): Promise<VendorCheck | undefined> {
    const result = await withRetry(
      () => this.db.send(new GetCommand({ TableName: this.table, Key: { checkId } })),
      RETRY,
    );
    return result.Item as VendorCheck | undefined;
  }
}

// ---- conversation state between Lex turns ------------------------------------

const conversationSchema = z
  .object({
    contactId: z.string(),
    phone: z.string().optional(),
    language: z.enum(["hi", "en"]),
    role: z.enum(["user", "vendor"]),
    fsm: z.enum(CALL_STATES),
    checkId: z.string().optional(),
    history: z.array(chatMessageSchema),
    lastSpoken: z.string(),
  })
  .passthrough();

export interface ConversationStore {
  get(contactId: string): Promise<ConversationState | undefined>;
  put(state: ConversationState): Promise<void>;
}

/** call_sessions rows: the turn state as JSON, kept for 6 hours. */
export class DynamoConversationStore implements ConversationStore {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
  ) {}

  async get(contactId: string): Promise<ConversationState | undefined> {
    const result = await withRetry(
      () => this.db.send(new GetCommand({ TableName: this.table, Key: { contactId } })),
      RETRY,
    );
    const raw = result.Item?.state;
    if (typeof raw !== "string") return undefined;
    const parsed = conversationSchema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as ConversationState) : undefined;
  }

  async put(state: ConversationState): Promise<void> {
    await withRetry(
      () =>
        this.db.send(
          new PutCommand({
            TableName: this.table,
            Item: {
              contactId: state.contactId,
              role: state.role,
              fsmState: state.fsm,
              state: JSON.stringify(state),
              ttl: Math.floor(Date.now() / 1000) + 6 * 60 * 60,
            },
          }),
        ),
      RETRY,
    );
  }
}

export class MemoryConversationStore implements ConversationStore {
  readonly rows = new Map<string, ConversationState>();

  async get(contactId: string): Promise<ConversationState | undefined> {
    const found = this.rows.get(contactId);
    return found ? structuredClone(found) : undefined;
  }

  async put(state: ConversationState): Promise<void> {
    this.rows.set(state.contactId, structuredClone(state));
  }
}

// ---- profile bias for place search -------------------------------------------

const profileSchema = z
  .object({
    city: z.string().optional(),
    area: z.string().optional(),
    homeLat: z.number().optional(),
    homeLng: z.number().optional(),
  })
  .passthrough();

export async function loadPlaceBias(
  db: DynamoDBDocumentClient,
  usersTable: string,
  phone: string | undefined,
  fallback: PlaceBias,
): Promise<PlaceBias> {
  if (!phone || !isE164(phone)) return fallback;
  try {
    const result = await withRetry(
      () => db.send(new GetCommand({ TableName: usersTable, Key: { phone } })),
      RETRY,
    );
    if (!result.Item) return fallback;
    const profile = profileSchema.parse(result.Item);
    return {
      city: profile.city ?? fallback.city,
      area: profile.area ?? fallback.area,
      position:
        profile.homeLat !== undefined && profile.homeLng !== undefined
          ? { lat: profile.homeLat, lng: profile.homeLng }
          : undefined,
    };
  } catch {
    return fallback;
  }
}
