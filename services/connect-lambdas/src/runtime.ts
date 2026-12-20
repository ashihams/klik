import {
  BedrockLlm,
  CallGuard,
  NavManager,
  ReminderManager,
  TurnEngine,
  VendorCheckManager,
} from "@klikn/agent";
import { createMapsProvider, TtlCache, type MapsProvider } from "@klikn/maps";
import { isE164 } from "@klikn/shared";
import {
  CallCap,
  ConnectCalls,
  ConnectTelephony,
  EventBridgeSchedulePort,
  KillSwitch,
  ParameterValue,
} from "./aws.js";
import { agentEnv, type AgentEnv } from "./config.js";
import {
  documentClient,
  DynamoContactStore,
  DynamoConversationStore,
  DynamoNavStore,
  DynamoPinStore,
  DynamoRateLimiter,
  DynamoReminderStore,
  DynamoVendorStore,
  loadPlaceBias,
  type ConversationStore,
} from "./stores.js";

/** Clients and managers that live for the life of a Lambda container. */
export interface AgentRuntime {
  env: AgentEnv;
  conversations: ConversationStore;
  calls: ConnectCalls;
  cap: CallCap;
  killSwitch: KillSwitch;
  vendor: VendorCheckManager;
  /** Builds the engine for one caller; the maps bias depends on the caller's profile. */
  engineFor(phone: string | undefined): Promise<TurnEngine>;
}

let runtime: AgentRuntime | undefined;

export function agentRuntime(): AgentRuntime {
  runtime ??= buildRuntime(agentEnv());
  return runtime;
}

function buildRuntime(env: AgentEnv): AgentRuntime {
  const region = env.AWS_REGION;
  const db = documentClient(region);
  const timeZone = env.DEFAULT_TIMEZONE;
  const limiter = new DynamoRateLimiter(db, env.USERS_TABLE, timeZone);
  const calls = new ConnectCalls(region, env.CONNECT_INSTANCE_ID, env.SOURCE_PHONE_NUMBER);
  const vendorFlowId = new ParameterValue(region, env.VENDOR_FLOW_PARAM);
  const vendor = new VendorCheckManager({
    store: new DynamoVendorStore(db, env.VENDOR_CHECKS_TABLE),
    telephony: new ConnectTelephony(calls, () => vendorFlowId.get()),
    vendorQaMaxSeconds: env.VENDOR_QA_MAX_SECONDS,
    vendorOverride: env.VENDOR_NUMBER_OVERRIDE || undefined,
    dailyLimit: env.DAILY_VENDOR_CHECK_LIMIT,
    rateLimiter: limiter,
    timeZone,
  });
  const reminders = new ReminderManager({
    store: new DynamoReminderStore(db, env.REMINDERS_TABLE),
    schedules: new EventBridgeSchedulePort(
      region,
      env.REMINDER_SCHEDULE_GROUP,
      env.REMINDER_WORKER_ARN,
      env.REMINDER_SCHEDULER_ROLE_ARN,
    ),
    timeZone,
    dailyLimit: env.DAILY_REMINDER_LIMIT,
    rateLimiter: limiter,
  });
  const llm = new BedrockLlm({ region, modelId: env.AGENT_MODEL_ID });
  const contacts = new DynamoContactStore(db, env.CONTACTS_TABLE);
  const pins = new DynamoPinStore(db, env.USERS_TABLE);
  const guard = new CallGuard({
    dailyLimit: env.DAILY_OUTBOUND_CALL_LIMIT,
    rateLimiter: limiter,
    timeZone,
  });
  const navStore = new DynamoNavStore(db, env.NAV_SESSIONS_TABLE);
  const mapsCache = new TtlCache();
  let provider: MapsProvider | undefined;

  return {
    env,
    conversations: new DynamoConversationStore(db, env.CALL_SESSIONS_TABLE),
    calls,
    cap: new CallCap(region, env.CALL_CAP_STATE_MACHINE_ARN, env.CONNECT_INSTANCE_ID),
    killSwitch: new KillSwitch(region, env.KILL_SWITCH_PARAM),
    vendor,
    async engineFor(phone) {
      provider ??= createMapsProvider({ provider: "amazon", region, cache: mapsCache });
      const bias = await loadPlaceBias(
        db,
        env.USERS_TABLE,
        phone && isE164(phone) ? phone : undefined,
        {
          city: env.DEFAULT_CITY || undefined,
          area: env.DEFAULT_AREA || undefined,
        },
      );
      const maps = { provider, bias };
      return new TurnEngine({
        llm,
        maps,
        vendor,
        contacts,
        pins,
        calls: guard,
        reminders,
        nav: new NavManager({ store: navStore, maps, offRouteMeters: env.NAV_OFF_ROUTE_METERS }),
        isContactActive: (contactId) => calls.isActive(contactId),
        timeZone,
      });
    },
  };
}
