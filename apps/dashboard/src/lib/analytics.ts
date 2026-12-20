import type { Plan, User } from "./user";

/**
 * Sample analytics, seeded by the user's phone so the numbers stay stable
 * between visits. The dashboard labels every figure from here "Sample data"
 * until it reads the real call_log table.
 */

export const CAPABILITIES = ["directions", "places", "reminders", "contacts", "emergency"] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const CAPABILITY_LABELS: Record<Capability, string> = {
  directions: "Directions",
  places: "Find places",
  reminders: "Reminders",
  contacts: "Call family",
  emergency: "Emergency",
};

export const PLAN_MINUTES: Record<Plan, number> = {
  try: 20,
  personal: 150,
  family: 500,
  community: 5000,
};

export interface DayStat {
  date: string;
  calls: number;
  minutes: number;
}

export interface CallRecord {
  id: string;
  at: string;
  capability: Capability;
  direction: "inbound" | "outbound";
  durationSec: number;
  outcome: "completed" | "confirmed" | "no answer";
}

export interface Reminder {
  id: string;
  text: string;
  at: string;
  status: "scheduled" | "delivered" | "missed";
}

export interface Analytics {
  days: DayStat[];
  totals: { calls: number; minutes: number; avgCallSec: number };
  byCapability: Record<Capability, number>;
  reminders: { delivered: number; missed: number; successRate: number; upcoming: Reminder[] };
  recent: CallRecord[];
  planMinutes: number;
}

function seedFrom(text: string): number {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WEIGHTS: Record<Capability, number> = {
  directions: 34,
  places: 28,
  reminders: 22,
  contacts: 14,
  emergency: 2,
};

function pickCapability(random: () => number): Capability {
  let roll = random() * 100;
  for (const capability of CAPABILITIES) {
    roll -= WEIGHTS[capability];
    if (roll <= 0) return capability;
  }
  return "directions";
}

const REMINDER_TEXTS_HI = ["बीपी की गोली", "डॉक्टर से मिलना", "बिजली का बिल", "पोते का जन्मदिन"];
const REMINDER_TEXTS_EN = [
  "BP tablet",
  "Doctor's visit",
  "Electricity bill",
  "Grandson's birthday",
];

export function sampleAnalytics(
  user: Pick<User, "phone" | "language" | "plan">,
  now = new Date(),
): Analytics {
  const random = mulberry32(seedFrom(user.phone));
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const days: DayStat[] = [];
  const recent: CallRecord[] = [];
  const byCapability = Object.fromEntries(CAPABILITIES.map((c) => [c, 0])) as Record<
    Capability,
    number
  >;
  let totalSec = 0;

  for (let offset = 13; offset >= 0; offset -= 1) {
    const date = new Date(today.getTime() - offset * 86_400_000);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    const calls = Math.max(0, Math.round(1 + random() * (weekend ? 3 : 5)));
    let daySec = 0;
    for (let i = 0; i < calls; i += 1) {
      const capability = pickCapability(random);
      const durationSec = Math.round(
        capability === "directions" ? 90 + random() * 210 : 35 + random() * 110,
      );
      const direction = capability === "reminders" && random() > 0.4 ? "outbound" : "inbound";
      const outcome =
        direction === "outbound" && random() > 0.85
          ? "no answer"
          : capability === "contacts" || capability === "reminders"
            ? "confirmed"
            : "completed";
      byCapability[capability] += 1;
      daySec += durationSec;
      const at = new Date(date.getTime() + (7 + random() * 13) * 3_600_000);
      recent.push({
        id: `${date.toISOString().slice(0, 10)}-${i}`,
        at: at.toISOString(),
        capability,
        direction,
        durationSec,
        outcome,
      });
    }
    totalSec += daySec;
    days.push({ date: date.toISOString().slice(0, 10), calls, minutes: Math.round(daySec / 60) });
  }

  const totalCalls = days.reduce((sum, day) => sum + day.calls, 0);
  const outboundReminders = recent.filter(
    (call) => call.capability === "reminders" && call.direction === "outbound",
  );
  const delivered = outboundReminders.filter((call) => call.outcome !== "no answer").length;
  const missed = outboundReminders.length - delivered;
  const texts = user.language === "hi" ? REMINDER_TEXTS_HI : REMINDER_TEXTS_EN;

  const upcoming: Reminder[] = texts.slice(0, 3).map((text, index) => ({
    id: `r${index}`,
    text,
    at: new Date(
      today.getTime() + (index + 1) * 86_400_000 + (8 + index * 3) * 3_600_000,
    ).toISOString(),
    status: "scheduled",
  }));

  return {
    days,
    totals: {
      calls: totalCalls,
      minutes: Math.round(totalSec / 60),
      avgCallSec: totalCalls ? Math.round(totalSec / totalCalls) : 0,
    },
    byCapability,
    reminders: {
      delivered,
      missed,
      successRate: outboundReminders.length ? delivered / outboundReminders.length : 1,
      upcoming,
    },
    recent: recent.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8),
    planMinutes: PLAN_MINUTES[user.plan],
  };
}

export function formatDuration(totalSec: number): string {
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
