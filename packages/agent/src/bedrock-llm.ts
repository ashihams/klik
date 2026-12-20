import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message,
  type Tool,
} from "@aws-sdk/client-bedrock-runtime";
import { withRetry } from "@klikn/shared";
import type { ChatContent, ChatMessage, LlmPort, LlmReply, ToolSpec } from "./llm.js";

export interface BedrockLlmOptions {
  region: string;
  modelId: string;
  maxTokens?: number;
  timeoutMs?: number;
}

/** LlmPort on the Bedrock Converse API. One call per model turn, no streaming. */
export class BedrockLlm implements LlmPort {
  private readonly client: BedrockRuntimeClient;

  constructor(private readonly options: BedrockLlmOptions) {
    this.client = new BedrockRuntimeClient({ region: options.region });
  }

  async converse(input: {
    system: string;
    messages: ChatMessage[];
    tools: ToolSpec[];
  }): Promise<LlmReply> {
    const tools: Tool[] = input.tools.map((tool) => ({
      toolSpec: {
        name: tool.name,
        description: tool.description,
        inputSchema: { json: tool.inputSchema as never },
      },
    }));
    const output = await withRetry(
      () =>
        this.client.send(
          new ConverseCommand({
            modelId: this.options.modelId,
            system: [{ text: input.system }],
            messages: input.messages as unknown as Message[],
            toolConfig: tools.length > 0 ? { tools } : undefined,
            inferenceConfig: { maxTokens: this.options.maxTokens ?? 300, temperature: 0.3 },
          }),
        ),
      { timeoutMs: this.options.timeoutMs ?? 8000, retries: 1 },
    );
    const blocks = output.output?.message?.content ?? [];
    const content = blocks.map(toChatContent).filter((block): block is ChatContent => !!block);
    return {
      message: { role: "assistant", content },
      text: content
        .map((block) => ("text" in block ? block.text : ""))
        .join(" ")
        .trim(),
      toolUses: content.flatMap((block) => ("toolUse" in block ? [block.toolUse] : [])),
    };
  }
}

function toChatContent(block: ContentBlock): ChatContent | undefined {
  if (block.text !== undefined) return { text: block.text };
  if (block.toolUse?.toolUseId && block.toolUse.name) {
    return {
      toolUse: {
        toolUseId: block.toolUse.toolUseId,
        name: block.toolUse.name,
        input: block.toolUse.input ?? {},
      },
    };
  }
  return undefined;
}
