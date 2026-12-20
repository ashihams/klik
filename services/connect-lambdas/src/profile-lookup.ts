import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { createLogger, withRetry } from "@klikn/shared";
import { z } from "zod";
import { callerPhone, parseConnectEvent, type StringMap } from "./connect-event.js";
import { lookupProfile, type ProfileStore } from "./profile.js";

const env = z
  .object({
    USERS_TABLE: z.string().min(1),
    CONTACTS_TABLE: z.string().min(1),
    DEFAULT_LANGUAGE: z.enum(["hi", "en"]).default("hi"),
  })
  .parse(process.env);

const logger = createLogger({ bindings: { fn: "profile-lookup" } });
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const retry = { timeoutMs: 2000, retries: 2 };

const store: ProfileStore = {
  async getUser(phone) {
    const out = await withRetry(
      () => db.send(new GetCommand({ TableName: env.USERS_TABLE, Key: { phone } })),
      retry,
    );
    return out.Item;
  },
  async hasContacts(phone) {
    const out = await withRetry(
      () =>
        db.send(
          new QueryCommand({
            TableName: env.CONTACTS_TABLE,
            KeyConditionExpression: "phone = :p",
            ExpressionAttributeValues: { ":p": phone },
            Limit: 1,
            Select: "COUNT",
          }),
        ),
      retry,
    );
    return (out.Count ?? 0) > 0;
  },
};

export async function handler(input: unknown): Promise<StringMap> {
  const event = parseConnectEvent(input);
  const phone = callerPhone(event);
  try {
    const profile = await lookupProfile(phone, store, env.DEFAULT_LANGUAGE);
    logger.info(
      { contactId: event.Details.ContactData.ContactId, phone, known: profile.known },
      "profile lookup",
    );
    return profile;
  } catch (error) {
    logger.error(
      { contactId: event.Details.ContactData.ContactId, phone, err: (error as Error).name },
      "profile lookup failed",
    );
    return { known: "false", language: env.DEFAULT_LANGUAGE, hasContacts: "false" };
  }
}
