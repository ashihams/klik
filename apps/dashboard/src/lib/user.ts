import { isE164, maskPhone, toE164 } from "@klikn/shared/phone";
import { z } from "zod";

export const COUNTRIES = [
  { code: "IN", dial: "+91", label: "India" },
  { code: "US", dial: "+1", label: "United States" },
] as const;

export type CountryCode = (typeof COUNTRIES)[number]["code"];

function phoneField(message: string) {
  return z
    .object({ country: z.enum(["IN", "US"]), national: z.string().trim().min(1, message) })
    .transform((value, ctx) => {
      try {
        return toE164(value.national, value.country);
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid mobile number for the country you picked.",
        });
        return z.NEVER;
      }
    });
}

export const accountStepSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the name Klikn should use.")
    .max(60, "Keep the name under 60 characters."),
  phone: phoneField("Enter the phone number that will call Klikn."),
  language: z.enum(["hi", "en"]),
});

export const placeStepSchema = z.object({
  city: z.string().trim().min(2, "Enter a city or town.").max(60),
  area: z.string().trim().min(2, "Enter an area or a landmark near home.").max(80),
});

export const safetyStepSchema = z.object({
  contactName: z.string().trim().min(2, "Enter who Klikn should call in an emergency.").max(60),
  contactRelation: z
    .string()
    .trim()
    .min(2, "Say how they are related, for example daughter.")
    .max(30),
  contactPhone: phoneField("Enter their phone number."),
  pin: z
    .string()
    .trim()
    .refine(
      (pin) => pin === "" || /^\d{4}$/.test(pin),
      "A PIN is exactly 4 digits, or leave it empty.",
    ),
});

export const userSchema = z.object({
  version: z.literal(1),
  name: z.string().min(1),
  phone: z.string().refine(isE164),
  language: z.enum(["hi", "en"]),
  city: z.string().min(1),
  area: z.string().min(1),
  emergencyContact: z.object({
    name: z.string().min(1),
    relation: z.string().min(1),
    phone: z.string().refine(isE164),
  }),
  pinHash: z.string().nullable(),
  plan: z.enum(["try", "personal", "family", "community"]),
  createdAt: z.string(),
});

export type User = z.infer<typeof userSchema>;
export type Plan = User["plan"];

export type AccountStep = z.infer<typeof accountStepSchema>;
export type PlaceStep = z.infer<typeof placeStepSchema>;
export type SafetyStep = z.infer<typeof safetyStepSchema>;

export type FieldErrors = Record<string, string>;

/** Flattens zod issues to one message per field path ("phone", "contactPhone", ...). */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return errors;
}

export async function hashPin(pin: string, phone: string): Promise<string> {
  const data = new TextEncoder().encode(`${phone}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function buildUser(
  account: AccountStep,
  place: PlaceStep,
  safety: SafetyStep,
  pinHash: string | null,
  plan: Plan,
  now = new Date(),
): User {
  return userSchema.parse({
    version: 1,
    name: account.name,
    phone: account.phone,
    language: account.language,
    city: place.city,
    area: place.area,
    emergencyContact: {
      name: safety.contactName,
      relation: safety.contactRelation,
      phone: safety.contactPhone,
    },
    pinHash,
    plan,
    createdAt: now.toISOString(),
  });
}

export { maskPhone };

const STORAGE_KEY = "klikn.user.v1";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadUser(store: KeyValueStore = localStorage): User | null {
  const raw = store.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = userSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveUser(user: User, store: KeyValueStore = localStorage): void {
  store.setItem(STORAGE_KEY, JSON.stringify(userSchema.parse(user)));
}

export function clearUser(store: KeyValueStore = localStorage): void {
  store.removeItem(STORAGE_KEY);
}

export function planFrom(value: string | null): Plan {
  return value === "personal" || value === "family" || value === "community" ? value : "try";
}
