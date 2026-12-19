import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  BedrockRuntimeClient,
  InvokeModelWithBidirectionalStreamCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { NodeHttp2Handler } from "@smithy/node-http-handler";
import { createLogger, withRetry } from "@klikn/shared";
import { z } from "zod";
import {
  audioContentStart,
  audioInputEvent,
  contentEndEvent,
  promptEndEvent,
  promptStartEvent,
  sessionEndEvent,
  sessionStartEvent,
  textContentStart,
  textInputEvent,
  toolContentStart,
  toolResultEvent,
} from "./sonic-events.js";
import { toolConfiguration } from "./tools.js";

const log = createLogger();

const outputEventSchema = z
  .object({
    event: z.record(z.string(), z.unknown()),
  })
  .passthrough();

export interface SonicSessionOptions {
  region: string;
  modelId: string;
  voiceId: string;
  systemPrompt: string;
  toolRole?: "user" | "vendor";
}

interface QueueItem {
  chunk: { bytes: Uint8Array };
}

export class SonicSession extends EventEmitter {
  private promptName = randomUUID();
  private audioContentName = randomUUID();
  private readonly queue: QueueItem[] = [];
  private readonly waiters: Array<() => void> = [];
  private active = false;
  private closed = false;
  private currentRole = "";
  private startedAt = 0;
  private client: BedrockRuntimeClient | undefined;

  constructor(private readonly options: SonicSessionOptions) {
    super();
  }

  async start(): Promise<void> {
    if (!this.options.voiceId || this.options.voiceId === "unset") {
      throw new Error("SONIC_VOICE_ID is not set");
    }
    this.client = new BedrockRuntimeClient({
      region: this.options.region,
      requestHandler: new NodeHttp2Handler({
        requestTimeout: 540_000,
        sessionTimeout: 540_000,
      }),
    });

    const response = await withRetry(() => this.openStream(), {
      timeoutMs: 20_000,
      retries: 2,
    });

    void this.readResponses(response.body);
  }

  private async openStream() {
    this.queue.length = 0;
    this.promptName = randomUUID();
    this.audioContentName = randomUUID();
    this.active = true;
    this.closed = false;
    this.startedAt = Date.now();
    this.enqueue(sessionStartEvent());
    this.enqueue(
      promptStartEvent(
        this.promptName,
        this.options.voiceId,
        toolConfiguration(this.options.toolRole ?? "user"),
      ),
    );
    await this.sendTextBlock("SYSTEM", this.options.systemPrompt, false);
    this.enqueue(audioContentStart(this.promptName, this.audioContentName));
    return this.client!.send(
      new InvokeModelWithBidirectionalStreamCommand({
        modelId: this.options.modelId,
        body: this.iterate(),
      }),
    );
  }

  sendAudio(pcm: Buffer): void {
    if (!this.active) return;
    this.enqueue(audioInputEvent(this.promptName, this.audioContentName, pcm.toString("base64")));
  }

  async sendText(role: "USER" | "ASSISTANT", text: string): Promise<void> {
    await this.sendTextBlock(role, text, true);
  }

  async sendToolResult(toolUseId: string, json: unknown): Promise<void> {
    const contentName = randomUUID();
    this.enqueue(toolContentStart(this.promptName, contentName, toolUseId));
    this.enqueue(toolResultEvent(this.promptName, contentName, JSON.stringify(json)));
    this.enqueue(contentEndEvent(this.promptName, contentName));
  }

  needsRotation(now = Date.now()): boolean {
    return this.active && now - this.startedAt >= 7 * 60 * 1000;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.active = false;
    this.enqueue(contentEndEvent(this.promptName, this.audioContentName));
    this.enqueue(promptEndEvent(this.promptName));
    this.enqueue(sessionEndEvent());
    this.notify();
  }

  private async sendTextBlock(
    role: "SYSTEM" | "USER" | "ASSISTANT",
    text: string,
    interactive: boolean,
  ): Promise<void> {
    const contentName = randomUUID();
    this.enqueue(textContentStart(this.promptName, contentName, role, interactive));
    this.enqueue(textInputEvent(this.promptName, contentName, text));
    this.enqueue(contentEndEvent(this.promptName, contentName));
  }

  private enqueue(event: unknown): void {
    this.queue.push({ chunk: { bytes: new TextEncoder().encode(JSON.stringify(event)) } });
    this.notify();
  }

  private notify(): void {
    const waiter = this.waiters.shift();
    if (waiter) waiter();
  }

  private async *iterate(): AsyncGenerator<QueueItem> {
    while (this.active || this.queue.length > 0) {
      const next = this.queue.shift();
      if (next) {
        yield next;
        continue;
      }
      if (!this.active) break;
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
      });
    }
  }

  private async readResponses(body: AsyncIterable<unknown> | undefined): Promise<void> {
    if (!body) return;
    try {
      for await (const item of body) {
        const chunk = (item as { chunk?: { bytes?: Uint8Array } }).chunk?.bytes;
        if (!chunk) continue;
        const parsed = outputEventSchema.parse(
          JSON.parse(new TextDecoder().decode(chunk)) as unknown,
        );
        this.handleEvent(parsed.event);
      }
    } catch (error) {
      log.error(
        { err: error instanceof Error ? error.message : "sonic read failed" },
        "Bedrock sonic stream error",
      );
      this.emit("error", error);
    }
  }

  private handleEvent(event: Record<string, unknown>): void {
    if (event.contentStart && typeof event.contentStart === "object") {
      const start = event.contentStart as { role?: string };
      this.currentRole = start.role ?? "";
    }
    if (event.textOutput && typeof event.textOutput === "object") {
      const text = String((event.textOutput as { content?: string }).content ?? "");
      if (this.currentRole === "USER") this.emit("userTranscript", text);
      if (this.currentRole === "ASSISTANT") this.emit("assistantTranscript", text);
    }
    if (event.audioOutput && typeof event.audioOutput === "object") {
      const content = String((event.audioOutput as { content?: string }).content ?? "");
      this.emit("audioOut", Buffer.from(content, "base64"));
    }
    if (event.toolUse && typeof event.toolUse === "object") {
      const tool = event.toolUse as { toolName?: string; content?: unknown; toolUseId?: string };
      this.emit("toolUse", tool.toolName ?? "", tool.content, tool.toolUseId ?? "");
    }
    if (event.contentEnd && typeof event.contentEnd === "object") {
      const end = event.contentEnd as { stopReason?: string };
      if (end.stopReason === "INTERRUPTED") this.emit("interrupted");
    }
    if (event.completionEnd) this.emit("turnComplete");
  }
}
