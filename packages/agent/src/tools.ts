import { findRankedPlaces, getTranslatedPlace, type MapsRuntime } from "@klikn/maps";
import type { SupportedLanguage } from "@klikn/shared";
import { z } from "zod";
import { matchContacts, primaryEmergency } from "./contact-match.js";
import type { ContactMatch, ContactStore } from "./contact-types.js";
import type { NavManager } from "./nav-manager.js";
import type { ReminderManager } from "./reminder-manager.js";
import type { VendorCheckManager } from "./vendor-check.js";
import type { PendingAction, VendorCandidate } from "./vendor-types.js";

export const endCallArgsSchema = z.object({}).strict();

export const findPlacesArgsSchema = z
  .object({
    query: z.string().min(1),
    nearLandmark: z.string().min(1).optional(),
  })
  .strict();

export const getPlaceArgsSchema = z
  .object({
    placeId: z.string().min(1),
  })
  .strict();

export const proposeVendorArgsSchema = z
  .object({
    placeId: z.string().min(1),
    items: z.array(z.string()).optional(),
    questions: z.array(z.string()).max(3).optional(),
  })
  .strict();

export const bridgeVendorArgsSchema = z
  .object({
    checkId: z.string().min(1),
  })
  .strict();

export const findContactArgsSchema = z
  .object({
    nameOrRelation: z.string().min(1),
  })
  .strict();

export const callContactArgsSchema = z
  .object({
    contactId: z.string().min(1),
  })
  .strict();

export const emergencyArgsSchema = z.object({}).strict();

export const createReminderArgsSchema = z
  .object({
    text: z.string().min(1),
    whenLocalIso: z.string().min(1),
  })
  .strict();

export const listRemindersArgsSchema = z.object({}).strict();

export const cancelReminderArgsSchema = z
  .object({
    reminderId: z.string().min(1).optional(),
  })
  .strict();

export const setDestinationArgsSchema = z.object({ text: z.string().min(1) }).strict();
export const confirmDestinationArgsSchema = z
  .object({ candidateId: z.string().min(1).optional() })
  .strict();
export const setLocationArgsSchema = z.object({ landmarkText: z.string().min(1) }).strict();
export const confirmLocationArgsSchema = z
  .object({ candidateId: z.string().min(1).optional() })
  .strict();
export const nextStepArgsSchema = z.object({}).strict();
export const repeatStepArgsSchema = z.object({}).strict();
export const nearestFacilityArgsSchema = z.object({ type: z.string().min(1) }).strict();

export const recordAnswersSchema = z
  .object({
    available: z.enum(["yes", "no", "unclear"]),
    price: z.string().nullable(),
    delivery: z.enum(["yes", "no", "unclear"]),
    eta: z.string().nullable(),
    notes: z.string(),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const USER_TOOLS: ToolDefinition[] = [
  {
    name: "find_places",
    description:
      "Find up to 3 nearby shops or services. Use the caller city and area. Optional nearLandmark.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        nearLandmark: { type: "string" },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "get_place",
    description: "Get details and phone number for one placeId from find_places.",
    inputSchema: {
      type: "object",
      properties: {
        placeId: { type: "string" },
      },
      required: ["placeId"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_vendor_check",
    description:
      "Propose calling a shop. Returns a pending action. The server asks for DTMF 1 before dialing.",
    inputSchema: {
      type: "object",
      properties: {
        placeId: { type: "string" },
        items: { type: "array", items: { type: "string" } },
        questions: { type: "array", items: { type: "string" } },
      },
      required: ["placeId"],
      additionalProperties: false,
    },
  },
  {
    name: "bridge_to_vendor",
    description: "Propose bridging the caller to the shop. Returns a pending action until DTMF 1.",
    inputSchema: {
      type: "object",
      properties: {
        checkId: { type: "string" },
      },
      required: ["checkId"],
      additionalProperties: false,
    },
  },
  {
    name: "find_contact",
    description: "Find up to 3 saved contacts by name, Devanagari alias, or relation such as beti.",
    inputSchema: {
      type: "object",
      properties: {
        nameOrRelation: { type: "string" },
      },
      required: ["nameOrRelation"],
      additionalProperties: false,
    },
  },
  {
    name: "call_contact",
    description:
      "Propose calling a saved contact. Returns a pending action. The server dials only after DTMF 1.",
    inputSchema: {
      type: "object",
      properties: {
        contactId: { type: "string" },
      },
      required: ["contactId"],
      additionalProperties: false,
    },
  },
  {
    name: "emergency",
    description:
      "Propose calling the primary emergency contact. Returns a pending action until DTMF 1.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "create_reminder",
    description:
      "Propose a reminder. text is what to remember. whenLocalIso is a future local ISO time. Returns a pending action until DTMF 1.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        whenLocalIso: { type: "string" },
      },
      required: ["text", "whenLocalIso"],
      additionalProperties: false,
    },
  },
  {
    name: "list_reminders",
    description: "List the caller's scheduled reminders.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "cancel_reminder",
    description:
      "Propose cancelling a reminder. Returns a pending action. The server deletes it only after DTMF 1.",
    inputSchema: {
      type: "object",
      properties: {
        reminderId: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "set_destination",
    description: "Look up a walking destination and return up to 3 candidates.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
      additionalProperties: false,
    },
  },
  {
    name: "confirm_destination",
    description: "Propose confirming a destination candidate. The server waits for DTMF 1.",
    inputSchema: {
      type: "object",
      properties: { candidateId: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "set_location",
    description:
      "Look up a landmark for the caller's current location. Returns up to 3 candidates.",
    inputSchema: {
      type: "object",
      properties: { landmarkText: { type: "string" } },
      required: ["landmarkText"],
      additionalProperties: false,
    },
  },
  {
    name: "confirm_location",
    description:
      "Propose confirming a landmark. The server waits for DTMF 1, then speaks the step.",
    inputSchema: {
      type: "object",
      properties: { candidateId: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "next_step",
    description:
      "Advance to the next walking step after the caller says they arrived at this step.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "repeat_step",
    description: "Repeat the current walking step.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "nearest_facility",
    description: "Find the closest two facilities of a type and return walking minutes.",
    inputSchema: {
      type: "object",
      properties: { type: { type: "string" } },
      required: ["type"],
      additionalProperties: false,
    },
  },
  {
    name: "end_call",
    description: "Stub hang-up request. Stage 3 records the request and does not drop the call.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

export const VENDOR_TOOLS: ToolDefinition[] = [
  {
    name: "record_answers",
    description: "Record vendor availability, price, delivery, ETA, notes, and confidence.",
    inputSchema: {
      type: "object",
      properties: {
        available: { type: "string", enum: ["yes", "no", "unclear"] },
        price: { type: ["string", "null"] },
        delivery: { type: "string", enum: ["yes", "no", "unclear"] },
        eta: { type: ["string", "null"] },
        notes: { type: "string" },
        confidence: { type: "number" },
      },
      required: ["available", "price", "delivery", "eta", "notes", "confidence"],
      additionalProperties: false,
    },
  },
];

export const TOOLS = USER_TOOLS;

export interface ToolRuntime {
  maps?: MapsRuntime;
  vendor?: VendorCheckManager;
  phone?: string;
  userCallSid?: string;
  lastCandidates?: VendorCandidate[];
  lastQuery?: string;
  lastContacts?: ContactMatch[];
  contacts?: ContactStore;
  language?: SupportedLanguage;
  reminders?: ReminderManager;
  nav?: NavManager;
  onAnswers?: (checkId: string, answers: z.infer<typeof recordAnswersSchema>) => Promise<void>;
  checkId?: string;
}

export async function runTool(
  name: string,
  rawArgs: unknown,
  runtime: ToolRuntime = {},
): Promise<unknown> {
  if (name === "end_call") {
    endCallArgsSchema.parse(rawArgs ?? {});
    return { ok: true, stub: true };
  }
  if (name === "find_places") {
    if (!runtime.maps) return { ok: false, error: "maps unavailable" };
    const args = findPlacesArgsSchema.parse(rawArgs ?? {});
    const places = await findRankedPlaces(runtime.maps, args.query, args.nearLandmark);
    runtime.lastQuery = args.query;
    runtime.lastCandidates = places.map((place) => ({
      placeId: place.placeId,
      name: place.name,
      phone: null,
    }));
    return { ok: true, places };
  }
  if (name === "get_place") {
    if (!runtime.maps) return { ok: false, error: "maps unavailable" };
    const args = getPlaceArgsSchema.parse(rawArgs ?? {});
    const place = await getTranslatedPlace(runtime.maps, args.placeId);
    return place ? { ok: true, place } : { ok: false, error: "not found" };
  }
  if (name === "propose_vendor_check") {
    if (!runtime.vendor || !runtime.phone || !runtime.userCallSid) {
      return { ok: false, error: "vendor check unavailable" };
    }
    const args = proposeVendorArgsSchema.parse(rawArgs ?? {});
    const candidates = await fillPhones(runtime, args.placeId);
    try {
      const check = await runtime.vendor.propose({
        phone: runtime.phone,
        query: runtime.lastQuery ?? args.placeId,
        userCallSid: runtime.userCallSid,
        candidates,
        chosenPlaceId: args.placeId,
      });
      const pending: PendingAction = {
        type: "propose_vendor_check",
        checkId: check.checkId,
        promptKey: "confirmVendorCheck",
      };
      return { ok: true, pendingAction: pending };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "vendor check failed",
      };
    }
  }
  if (name === "bridge_to_vendor") {
    const args = bridgeVendorArgsSchema.parse(rawArgs ?? {});
    const pending: PendingAction = {
      type: "bridge_to_vendor",
      checkId: args.checkId,
      promptKey: "confirmBridge",
    };
    return { ok: true, pendingAction: pending };
  }
  if (name === "record_answers") {
    const answers = recordAnswersSchema.parse(rawArgs ?? {});
    if (!runtime.checkId || !runtime.onAnswers) {
      return { ok: false, error: "no vendor check" };
    }
    await runtime.onAnswers(runtime.checkId, answers);
    return { ok: true };
  }
  if (name === "find_contact") {
    if (!runtime.contacts || !runtime.phone) {
      return { ok: false, error: "contacts unavailable" };
    }
    const args = findContactArgsSchema.parse(rawArgs ?? {});
    const language = runtime.language ?? "hi";
    const matches = matchContacts(
      await runtime.contacts.list(runtime.phone),
      args.nameOrRelation,
      language,
    );
    runtime.lastContacts = matches;
    return {
      ok: true,
      matches: matches.map((match) => ({
        contactId: match.contactId,
        name: match.name,
        relation: match.relation,
        isEmergency: match.isEmergency,
      })),
    };
  }
  if (name === "call_contact") {
    if (!runtime.contacts || !runtime.phone) {
      return { ok: false, error: "contacts unavailable" };
    }
    const args = callContactArgsSchema.parse(rawArgs ?? {});
    const contact = await runtime.contacts.get(runtime.phone, args.contactId);
    if (!contact) return { ok: false, error: "not found" };
    const candidates =
      runtime.lastContacts && runtime.lastContacts.length > 0
        ? runtime.lastContacts
        : [
            {
              contactId: contact.contactId,
              name: contact.name,
              relation: contact.relation,
              number: contact.number,
              isEmergency: contact.isEmergency,
            },
          ];
    const index = Math.max(
      0,
      candidates.findIndex((item) => item.contactId === contact.contactId),
    );
    const chosen = candidates[index] ?? candidates[0];
    if (!chosen) return { ok: false, error: "not found" };
    const pending: PendingAction = {
      type: "call_contact",
      contactId: chosen.contactId,
      candidates: candidates.map((item) => ({
        contactId: item.contactId,
        name: item.name,
        relation: item.relation,
        number: item.number,
      })),
      index,
      promptKey: "confirmCallContact",
      promptVars: { name: chosen.name },
    };
    return { ok: true, pendingAction: pending };
  }
  if (name === "emergency") {
    emergencyArgsSchema.parse(rawArgs ?? {});
    if (!runtime.contacts || !runtime.phone) {
      return { ok: false, error: "contacts unavailable" };
    }
    const contact = primaryEmergency(await runtime.contacts.list(runtime.phone));
    if (!contact) return { ok: false, error: "no emergency contact" };
    const pending: PendingAction = {
      type: "emergency",
      contactId: contact.contactId,
      number: contact.number,
      name: contact.name,
      promptKey: "confirmEmergency",
    };
    return { ok: true, pendingAction: pending };
  }
  if (name === "create_reminder") {
    if (!runtime.reminders || !runtime.phone) {
      return { ok: false, error: "reminders unavailable" };
    }
    const args = createReminderArgsSchema.parse(rawArgs ?? {});
    try {
      const proposed = await runtime.reminders.propose({
        phone: runtime.phone,
        text: args.text,
        whenLocalIso: args.whenLocalIso,
        language: runtime.language ?? "hi",
      });
      const pending: PendingAction = {
        type: "create_reminder",
        reminderId: proposed.reminderId,
        text: proposed.text,
        fireAtUtc: proposed.fireAtUtc,
        when: proposed.when,
        promptKey: "confirmReminder",
        promptVars: { text: proposed.text, when: proposed.when },
      };
      return { ok: true, pendingAction: pending };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "reminder failed" };
    }
  }
  if (name === "list_reminders") {
    listRemindersArgsSchema.parse(rawArgs ?? {});
    if (!runtime.reminders || !runtime.phone) {
      return { ok: false, error: "reminders unavailable" };
    }
    const reminders = await runtime.reminders.list(runtime.phone);
    return {
      ok: true,
      reminders: reminders.map((row) => ({
        reminderId: row.reminderId,
        text: row.text,
        fireAtUtc: row.fireAtUtc,
        status: row.status,
      })),
    };
  }
  if (name === "cancel_reminder") {
    if (!runtime.reminders || !runtime.phone) {
      return { ok: false, error: "reminders unavailable" };
    }
    const args = cancelReminderArgsSchema.parse(rawArgs ?? {});
    const open = await runtime.reminders.list(runtime.phone);
    const reminderId = args.reminderId ?? (open.length === 1 ? open[0]?.reminderId : undefined);
    if (!reminderId) return { ok: false, error: "reminder id required" };
    const pending: PendingAction = {
      type: "cancel_reminder",
      reminderId,
      promptKey: "confirmCancelReminder",
    };
    return { ok: true, pendingAction: pending };
  }
  if (name === "set_destination") {
    if (!runtime.nav) return { ok: false, error: "nav unavailable" };
    if (!runtime.phone) return { ok: false, error: "nav unavailable" };
    const args = setDestinationArgsSchema.parse(rawArgs ?? {});
    const candidates = await runtime.nav.setDestination(runtime.phone, args.text);
    if (candidates.length === 0) return { ok: false, error: "place not found" };
    const first = candidates[0];
    if (!first) return { ok: false, error: "place not found" };
    const pending: PendingAction = {
      type: "confirm_destination",
      candidateId: first.candidateId,
      candidates: candidates.map((item) => ({ candidateId: item.candidateId, name: item.name })),
      index: 0,
      promptKey: "confirmDestination",
      promptVars: { name: first.name },
    };
    return { ok: true, candidates, pendingAction: pending };
  }
  if (name === "confirm_destination") {
    if (!runtime.nav || !runtime.phone) return { ok: false, error: "nav unavailable" };
    const args = confirmDestinationArgsSchema.parse(rawArgs ?? {});
    const session = await runtime.nav.getSession(runtime.phone);
    const candidates = session?.destCandidates ?? [];
    const chosen =
      candidates.find((item) => item.candidateId === args.candidateId) ?? candidates[0];
    if (!chosen) return { ok: false, error: "place not found" };
    const pending: PendingAction = {
      type: "confirm_destination",
      candidateId: chosen.candidateId,
      candidates: candidates.map((item) => ({ candidateId: item.candidateId, name: item.name })),
      index: Math.max(
        0,
        candidates.findIndex((item) => item.candidateId === chosen.candidateId),
      ),
      promptKey: "confirmDestination",
      promptVars: { name: chosen.name },
    };
    return { ok: true, pendingAction: pending };
  }
  if (name === "set_location") {
    if (!runtime.nav || !runtime.phone) return { ok: false, error: "nav unavailable" };
    const args = setLocationArgsSchema.parse(rawArgs ?? {});
    const candidates = await runtime.nav.setLocation(runtime.phone, args.landmarkText);
    if (candidates.length === 0) return { ok: false, error: "place not found" };
    const first = candidates[0];
    if (!first) return { ok: false, error: "place not found" };
    const pending: PendingAction = {
      type: "confirm_location",
      candidateId: first.candidateId,
      candidates: candidates.map((item) => ({ candidateId: item.candidateId, name: item.name })),
      index: 0,
      promptKey: "confirmLandmark",
      promptVars: { name: first.name },
    };
    return { ok: true, candidates, pendingAction: pending };
  }
  if (name === "confirm_location") {
    if (!runtime.nav || !runtime.phone) return { ok: false, error: "nav unavailable" };
    const args = confirmLocationArgsSchema.parse(rawArgs ?? {});
    const session = await runtime.nav.getSession(runtime.phone);
    const candidates = session?.locationCandidates ?? [];
    const chosen =
      candidates.find((item) => item.candidateId === args.candidateId) ?? candidates[0];
    if (!chosen) return { ok: false, error: "place not found" };
    const pending: PendingAction = {
      type: "confirm_location",
      candidateId: chosen.candidateId,
      candidates: candidates.map((item) => ({ candidateId: item.candidateId, name: item.name })),
      index: Math.max(
        0,
        candidates.findIndex((item) => item.candidateId === chosen.candidateId),
      ),
      promptKey: "confirmLandmark",
      promptVars: { name: chosen.name },
    };
    return { ok: true, pendingAction: pending };
  }
  if (name === "next_step") {
    nextStepArgsSchema.parse(rawArgs ?? {});
    if (!runtime.nav || !runtime.phone) return { ok: false, error: "nav unavailable" };
    const session = await runtime.nav.nextStep(runtime.phone);
    return {
      ok: true,
      arrived: session.state === "ARRIVED",
      step: runtime.nav.currentSpoken(session),
    };
  }
  if (name === "repeat_step") {
    repeatStepArgsSchema.parse(rawArgs ?? {});
    if (!runtime.nav || !runtime.phone) return { ok: false, error: "nav unavailable" };
    const session = await runtime.nav.repeatStep(runtime.phone);
    return { ok: true, step: runtime.nav.currentSpoken(session) };
  }
  if (name === "nearest_facility") {
    if (!runtime.nav || !runtime.phone) return { ok: false, error: "nav unavailable" };
    const args = nearestFacilityArgsSchema.parse(rawArgs ?? {});
    try {
      const facilities = await runtime.nav.nearestFacility(runtime.phone, args.type);
      return { ok: true, facilities };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "nav failed" };
    }
  }
  return { ok: false, stub: true };
}

export function toolConfiguration(role: "user" | "vendor" = "user") {
  const tools = role === "vendor" ? VENDOR_TOOLS : USER_TOOLS;
  return {
    tools: tools.map((tool) => ({
      toolSpec: {
        name: tool.name,
        description: tool.description,
        inputSchema: { json: JSON.stringify(tool.inputSchema) },
      },
    })),
  };
}

async function fillPhones(runtime: ToolRuntime, placeId: string): Promise<VendorCandidate[]> {
  const existing = runtime.lastCandidates ?? [];
  const ids = existing.some((item) => item.placeId === placeId)
    ? existing
    : [{ placeId, name: placeId, phone: null }, ...existing];
  const filled: VendorCandidate[] = [];
  for (const candidate of ids.slice(0, 3)) {
    const details = runtime.maps
      ? await runtime.maps.provider.getPlace(candidate.placeId)
      : undefined;
    filled.push({
      placeId: candidate.placeId,
      name: details?.name ?? candidate.name,
      phone: details?.phone ?? candidate.phone,
    });
  }
  return filled;
}
