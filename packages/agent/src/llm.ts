import { z } from "zod";

/** A Bedrock Converse message, kept JSON-safe so it can be stored between turns. */
export type ChatContent =
  | { text: string }
  | { toolUse: { toolUseId: string; name: string; input: unknown } }
  | {
      toolResult: {
        toolUseId: string;
        content: Array<{ json: unknown }>;
        status?: "success" | "error";
      };
    };

export interface ChatMessage {
  role: "user" | "assistant";
  content: ChatContent[];
}

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface LlmReply {
  message: ChatMessage;
  text: string;
  toolUses: Array<{ toolUseId: string; name: string; input: unknown }>;
}

export interface LlmPort {
  converse(input: {
    system: string;
    messages: ChatMessage[];
    tools: ToolSpec[];
  }): Promise<LlmReply>;
}

const chatContentSchema: z.ZodType<ChatContent> = z.union([
  z.object({ text: z.string() }),
  z.object({
    toolUse: z.object({ toolUseId: z.string(), name: z.string(), input: z.unknown() }),
  }),
  z.object({
    toolResult: z.object({
      toolUseId: z.string(),
      content: z.array(z.object({ json: z.unknown() })),
      status: z.enum(["success", "error"]).optional(),
    }),
  }),
]) as z.ZodType<ChatContent>;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.array(chatContentSchema),
});

function isToolResultMessage(message: ChatMessage): boolean {
  return message.content.some((block) => "toolResult" in block);
}

/**
 * Keeps the last `max` messages. Converse needs the history to start with a
 * plain user message, so a cut never leaves a tool result or an assistant turn first.
 */
export function trimHistory(messages: ChatMessage[], max = 24): ChatMessage[] {
  let start = Math.max(0, messages.length - max);
  while (start < messages.length) {
    const first = messages[start];
    if (first && first.role === "user" && !isToolResultMessage(first)) break;
    start += 1;
  }
  return messages.slice(start);
}

/** Adds a user text block, merging into a trailing user message so roles keep alternating. */
export function appendUserText(messages: ChatMessage[], text: string): ChatMessage[] {
  const last = messages[messages.length - 1];
  if (last && last.role === "user") {
    return [...messages.slice(0, -1), { role: "user", content: [...last.content, { text }] }];
  }
  return [...messages, { role: "user", content: [{ text }] }];
}

/** Adds an assistant text block, merging into a trailing assistant message. */
export function appendAssistantText(messages: ChatMessage[], text: string): ChatMessage[] {
  const last = messages[messages.length - 1];
  if (last && last.role === "assistant") {
    return [...messages.slice(0, -1), { role: "assistant", content: [...last.content, { text }] }];
  }
  return [...messages, { role: "assistant", content: [{ text }] }];
}
