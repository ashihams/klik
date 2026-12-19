import { z } from "zod";

export const endCallArgsSchema = z.object({}).strict();

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const TOOLS: ToolDefinition[] = [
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

export function runTool(name: string, rawArgs: unknown): { ok: boolean; stub: boolean } {
  if (name !== "end_call") {
    return { ok: false, stub: true };
  }
  endCallArgsSchema.parse(rawArgs ?? {});
  return { ok: true, stub: true };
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
