import { isE164, type SupportedLanguage } from "@klikn/shared";
import { z } from "zod";
import type { StringMap } from "./connect-event.js";

/** Users table item, as written by scripts/seed.ts and scripts/connect/seed.ts. */
export const userItemSchema = z.object({
  phone: z.string(),
  name: z.string().optional(),
  language: z.enum(["hi", "en"]).optional(),
  city: z.string().optional(),
  area: z.string().optional(),
});

export type UserItem = z.infer<typeof userItemSchema>;

export interface ProfileStore {
  getUser(phone: string): Promise<unknown>;
  hasContacts(phone: string): Promise<boolean>;
}

/**
 * Flow attributes for the caller. Every value is a string because the flow
 * validates the response as STRING_MAP. Unknown callers get Hindi defaults.
 */
export async function lookupProfile(
  phone: string | undefined,
  store: ProfileStore,
  defaultLanguage: SupportedLanguage,
): Promise<StringMap> {
  const unknown: StringMap = {
    known: "false",
    language: defaultLanguage,
    name: "",
    city: "",
    area: "",
    hasContacts: "false",
  };
  if (!phone || !isE164(phone)) {
    return unknown;
  }

  const parsed = userItemSchema.safeParse(await store.getUser(phone));
  if (!parsed.success) {
    return unknown;
  }

  const user = parsed.data;
  return {
    known: "true",
    language: user.language ?? defaultLanguage,
    name: user.name ?? "",
    city: user.city ?? "",
    area: user.area ?? "",
    hasContacts: String(await store.hasContacts(phone)),
  };
}
