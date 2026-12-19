import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import type { PlaceBias } from "@klikn/maps";
import { isE164, toE164, withRetry } from "@klikn/shared";
import { z } from "zod";

const profileSchema = z
  .object({
    city: z.string().optional(),
    area: z.string().optional(),
    homeLat: z.number().optional(),
    homeLng: z.number().optional(),
  })
  .passthrough();

export async function loadPlaceBias(phone: string | undefined): Promise<PlaceBias> {
  const fallback: PlaceBias = {
    city: process.env.DEFAULT_CITY,
    area: process.env.DEFAULT_AREA,
  };
  const table = process.env.TABLE_USERS;
  if (!phone || !table || process.env.NODE_ENV === "test") {
    return fallback;
  }

  let key = phone;
  try {
    key = isE164(phone) ? phone : toE164(phone);
  } catch {
    return fallback;
  }

  try {
    const client = DynamoDBDocumentClient.from(
      new DynamoDBClient({ region: process.env.APP_REGION }),
    );
    const result = await withRetry(
      () => client.send(new GetCommand({ TableName: table, Key: { phone: key } })),
      { timeoutMs: 3000, retries: 2 },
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
