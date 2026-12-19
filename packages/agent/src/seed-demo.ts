import { hashPin } from "./pin.js";

export interface DemoSeedInput {
  phone: string;
  daughterPhone: string;
  emergencyPhone: string;
  language: "hi" | "en";
  city: string;
  area: string;
  timeZone: string;
  pin?: string;
  reminderText?: string;
  now?: Date;
}

export interface DemoSeed {
  user: {
    phone: string;
    name: string;
    language: "hi" | "en";
    city: string;
    area: string;
    pinHash?: string;
    tz: string;
    createdAt: string;
    status: "active";
  };
  contacts: Array<{
    phone: string;
    contactId: string;
    name: string;
    aliases: string[];
    relation: string;
    number: string;
    isEmergency: boolean;
    source: "seed";
  }>;
  reminder: {
    phone: string;
    reminderId: string;
    text: string;
    fireAtUtc: string;
    tz: string;
    status: "scheduled";
    attempts: number;
    scheduleName: string;
    language: "hi" | "en";
  };
}

export function buildDemoSeed(input: DemoSeedInput): DemoSeed {
  const now = input.now ?? new Date();
  const fireAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const reminderId = "seed-reminder";
  return {
    user: {
      phone: input.phone,
      name: "Demo User",
      language: input.language,
      city: input.city,
      area: input.area,
      pinHash: input.pin ? hashPin(input.phone, input.pin) : undefined,
      tz: input.timeZone,
      createdAt: now.toISOString(),
      status: "active",
    },
    contacts: [
      {
        phone: input.phone,
        contactId: "daughter",
        name: "Anita",
        aliases: ["अनिता", "बेटी"],
        relation: "daughter",
        number: input.daughterPhone,
        isEmergency: false,
        source: "seed",
      },
      {
        phone: input.phone,
        contactId: "emergency",
        name: "Ravi",
        aliases: ["रवि"],
        relation: "brother",
        number: input.emergencyPhone,
        isEmergency: true,
        source: "seed",
      },
    ],
    reminder: {
      phone: input.phone,
      reminderId,
      text: input.reminderText ?? "दवाई लेना",
      fireAtUtc: fireAt.toISOString(),
      tz: input.timeZone,
      status: "scheduled",
      attempts: 0,
      scheduleName: `r-${reminderId}`,
      language: input.language,
    },
  };
}
