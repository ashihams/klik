import { z } from "zod";

function intFromEnv(fallback: number) {
  return z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().positive(),
  );
}

/** Env for agent-turn and vendor-events. Every value comes from Terraform. */
export const agentEnvSchema = z.object({
  AWS_REGION: z.string().min(1),
  USERS_TABLE: z.string().min(1),
  CONTACTS_TABLE: z.string().min(1),
  REMINDERS_TABLE: z.string().min(1),
  NAV_SESSIONS_TABLE: z.string().min(1),
  CALL_SESSIONS_TABLE: z.string().min(1),
  VENDOR_CHECKS_TABLE: z.string().min(1),
  AGENT_MODEL_ID: z.string().min(1),
  CONNECT_INSTANCE_ID: z.string().min(1),
  SOURCE_PHONE_NUMBER: z.string().min(1),
  VENDOR_FLOW_PARAM: z.string().default(""),
  CALL_CAP_STATE_MACHINE_ARN: z.string().min(1),
  REMINDER_SCHEDULE_GROUP: z.string().min(1),
  REMINDER_WORKER_ARN: z.string().min(1),
  REMINDER_SCHEDULER_ROLE_ARN: z.string().min(1),
  KILL_SWITCH_PARAM: z.string().default(""),
  DEFAULT_LANGUAGE: z.enum(["hi", "en"]).default("hi"),
  DEFAULT_TIMEZONE: z.string().min(1).default("Asia/Kolkata"),
  DEFAULT_CITY: z.string().optional(),
  DEFAULT_AREA: z.string().optional(),
  DEMO_MAX_BRIDGE_SECONDS: intFromEnv(120),
  VENDOR_QA_MAX_SECONDS: intFromEnv(60),
  TRANSFER_RING_SECONDS: intFromEnv(25),
  VENDOR_NUMBER_OVERRIDE: z.string().optional(),
  DAILY_VENDOR_CHECK_LIMIT: intFromEnv(5),
  DAILY_OUTBOUND_CALL_LIMIT: intFromEnv(10),
  DAILY_REMINDER_LIMIT: intFromEnv(10),
  NAV_OFF_ROUTE_METERS: intFromEnv(150),
});

export type AgentEnv = z.infer<typeof agentEnvSchema>;

let cached: AgentEnv | undefined;

export function agentEnv(): AgentEnv {
  cached ??= agentEnvSchema.parse(process.env);
  return cached;
}
