import { findRankedPlaces, getTranslatedPlace, type MapsRuntime } from "@klikn/maps";
import { z } from "zod";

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

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const TOOLS: ToolDefinition[] = [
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
    name: "end_call",
    description: "Stub hang-up request. Stage 3 records the request and does not drop the call.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

export async function runTool(
  name: string,
  rawArgs: unknown,
  maps?: MapsRuntime,
): Promise<unknown> {
  if (name === "end_call") {
    endCallArgsSchema.parse(rawArgs ?? {});
    return { ok: true, stub: true };
  }
  if (name === "find_places") {
    if (!maps) return { ok: false, error: "maps unavailable" };
    const args = findPlacesArgsSchema.parse(rawArgs ?? {});
    const places = await findRankedPlaces(maps, args.query, args.nearLandmark);
    return { ok: true, places };
  }
  if (name === "get_place") {
    if (!maps) return { ok: false, error: "maps unavailable" };
    const args = getPlaceArgsSchema.parse(rawArgs ?? {});
    const place = await getTranslatedPlace(maps, args.placeId);
    return place ? { ok: true, place } : { ok: false, error: "not found" };
  }
  return { ok: false, stub: true };
}

export function toolConfiguration() {
  return {
    tools: TOOLS.map((tool) => ({
      toolSpec: {
        name: tool.name,
        description: tool.description,
        inputSchema: { json: JSON.stringify(tool.inputSchema) },
      },
    })),
  };
}
