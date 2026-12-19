import { z } from "zod";

const bedrockRegion = z.enum(["us-east-1", "us-west-2", "ap-northeast-1"]);

function positiveIntFromEnv(fallback: number) {
  return z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().positive(),
  );
}

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  APP_REGION: z.string().min(1).default("ap-northeast-1"),
  BEDROCK_REGION: bedrockRegion.default("ap-northeast-1"),
  NOVA_SONIC_MODEL_ID: z.string().min(1).default("amazon.nova-2-sonic-v1:0"),
  SONIC_VOICE_ID: z.string().default(""),
  VOICE_ENGINE: z.enum(["sonic", "pipeline"]).default("sonic"),
  MAPS_PROVIDER: z.enum(["amazon", "google"]).default("amazon"),
  MAPS_GOOGLE_KEY: z.string().optional(),
  DEFAULT_CITY: z.string().optional(),
  DEFAULT_AREA: z.string().optional(),
  SSM_PREFIX: z.string().min(1).default("/klikn"),
  DEFAULT_LANGUAGE: z.enum(["hi", "en"]).default("hi"),
  DEMO_MAX_BRIDGE_SECONDS: positiveIntFromEnv(120),
  VENDOR_QA_MAX_SECONDS: positiveIntFromEnv(60),
  ECHO_MODE: z.enum(["0", "1"]).default("0"),
  PUBLIC_VOICE_WSS_URL: z.string().optional(),
  PUBLIC_API_URL: z.string().optional(),
  CALL_EVENTS_QUEUE_URL: z.string().optional(),
  VENDOR_NUMBER_OVERRIDE: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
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
