import { findRankedPlaces, getTranslatedPlace, type MapsRuntime } from "@klikn/maps";
import { z } from "zod";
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
