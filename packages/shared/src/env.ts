import { z } from "zod";

function positiveIntFromEnv(fallback: number) {
  return z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().positive(),
  );
}

/** Settings shared by scripts and Lambdas. Each Lambda gets them from Terraform. */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  APP_REGION: z.string().min(1).default("us-east-1"),
  MAPS_PROVIDER: z.enum(["amazon", "google"]).default("amazon"),
  MAPS_GOOGLE_KEY: z.string().optional(),
  DEFAULT_CITY: z.string().optional(),
  DEFAULT_AREA: z.string().optional(),
  DEFAULT_LANGUAGE: z.enum(["hi", "en"]).default("hi"),
  DEMO_MAX_BRIDGE_SECONDS: positiveIntFromEnv(120),
  VENDOR_QA_MAX_SECONDS: positiveIntFromEnv(60),
  VENDOR_NUMBER_OVERRIDE: z.string().optional(),
  DAILY_VENDOR_CHECK_LIMIT: positiveIntFromEnv(5),
  DAILY_OUTBOUND_CALL_LIMIT: positiveIntFromEnv(10),
  DAILY_REMINDER_LIMIT: positiveIntFromEnv(10),
  DEFAULT_TIMEZONE: z.string().min(1).default("Asia/Kolkata"),
  REMINDER_SCHEDULE_GROUP: z.string().optional(),
  REMINDER_WORKER_ARN: z.string().optional(),
  REMINDER_SCHEDULER_ROLE_ARN: z.string().optional(),
  REMINDER_STATE_MACHINE_ARN: z.string().optional(),
  NAV_OFF_ROUTE_METERS: positiveIntFromEnv(150),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.message}`);
  }
  return parsed.data;
}
