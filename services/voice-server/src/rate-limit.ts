import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import {
  calendarDate,
  limitError,
  MemoryRateLimiter,
  type RateKind,
  type RateLimiter,
} from "@klikn/agent";
import { withRetry } from "@klikn/shared";

export class DynamoRateLimiter implements RateLimiter {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
    private readonly timeZone: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
  }

  async consume(phone: string, kind: RateKind, limit: number): Promise<void> {
    const today = calendarDate(this.timeZone);
    try {
      await this.increment(phone, kind, limit, today);
      return;
    } catch (error) {
      if (!isConditionalFailure(error)) throw error;
    }
    try {
      await this.resetAndIncrement(phone, kind, today);
    } catch (error) {
      if (isConditionalFailure(error)) {
        throw new Error(limitError(kind));
      }
      throw error;
    }
  }

  private async increment(
    phone: string,
    kind: RateKind,
    limit: number,
    today: string,
  ): Promise<void> {
    await withRetry(
      () =>
        this.client.send(
          new UpdateCommand({
            TableName: this.table,
            Key: { phone },
            UpdateExpression: "SET rateDate = :today ADD #kind :one",
            ConditionExpression:
              "(attribute_not_exists(rateDate) OR rateDate = :today) AND (attribute_not_exists(#kind) OR #kind < :limit)",
            ExpressionAttributeNames: { "#kind": kind },
            ExpressionAttributeValues: {
              ":today": today,
              ":one": 1,
              ":limit": limit,
            },
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
  }

  private async resetAndIncrement(phone: string, kind: RateKind, today: string): Promise<void> {
    await withRetry(
      () =>
        this.client.send(
          new UpdateCommand({
            TableName: this.table,
            Key: { phone },
            UpdateExpression:
              "SET rateDate = :today, vendorChecks = :zero, reminders = :zero, outboundCalls = :zero, #kind = :one",
            ConditionExpression: "attribute_exists(rateDate) AND rateDate <> :today",
            ExpressionAttributeNames: { "#kind": kind },
            ExpressionAttributeValues: {
              ":today": today,
              ":zero": 0,
              ":one": 1,
            },
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
  }
}

export function createRateLimiter(timeZone: string): RateLimiter {
  const table = process.env.TABLE_USERS;
  const region = process.env.APP_REGION;
  if (!table || !region || process.env.NODE_ENV === "test") {
    return new MemoryRateLimiter(timeZone);
  }
  return new DynamoRateLimiter(table, region, timeZone);
}

function isConditionalFailure(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "name" in error &&
    String(error.name) === "ConditionalCheckFailedException",
  );
}
