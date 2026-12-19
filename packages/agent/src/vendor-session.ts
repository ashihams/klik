import { createLogger } from "@klikn/shared";
import { sonicPcmToTwilioFrames, twilioMulawToSonicPcm } from "./audio.js";
import { buildVendorPrompt, vendorGreetingCue } from "./prompts.js";
import { SonicSession } from "./sonic-session.js";
import { runTool, type ToolRuntime } from "./tools.js";

const log = createLogger();

export interface VendorSessionOptions {
  region: string;
  modelId: string;
  voiceId: string;
  need: string;
  maxSeconds: number;
  runtime: ToolRuntime;
  sendJson: (payload: unknown) => void;
  streamSid: () => string;
  onTimeout: () => void;
}

export class VendorSession {
  private sonic: SonicSession | undefined;
  private outbound: string[] = [];
  private timer: NodeJS.Timeout | undefined;
  private cap: NodeJS.Timeout | undefined;
  private closed = false;

  constructor(private readonly options: VendorSessionOptions) {}

  async start(): Promise<void> {
    this.sonic = new SonicSession({
      region: this.options.region,
      modelId: this.options.modelId,
      voiceId: this.options.voiceId,
      systemPrompt: buildVendorPrompt(this.options.need),
      toolRole: "vendor",
    });
    this.bindSonic(this.sonic);
    await this.sonic.start();
    await this.sonic.sendText("USER", vendorGreetingCue());
    this.timer = setInterval(() => this.flush(), 20);
    this.cap = setTimeout(() => this.options.onTimeout(), this.options.maxSeconds * 1000);
  }

  onTwilioMedia(payload: string): void {
    this.sonic?.sendAudio(twilioMulawToSonicPcm(payload));
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    if (this.cap) clearTimeout(this.cap);
    this.outbound = [];
    await this.sonic?.close();
  }

  private bindSonic(sonic: SonicSession): void {
    sonic.on("audioOut", (pcm: Buffer) => {
      this.outbound.push(...sonicPcmToTwilioFrames(pcm));
    });
    sonic.on("interrupted", () => {
      this.outbound = [];
      const streamSid = this.options.streamSid();
      if (streamSid) this.options.sendJson({ event: "clear", streamSid });
    });
    sonic.on("toolUse", (name: string, args: unknown, id: string) => {
      let parsed: unknown = args;
      if (typeof args === "string") {
        try {
          parsed = JSON.parse(args) as unknown;
        } catch {
          parsed = {};
        }
      }
      void runTool(name, parsed, this.options.runtime)
        .then((result) => sonic.sendToolResult(id, result))
        .catch((error: unknown) => {
          log.error(
            { err: error instanceof Error ? error.message : "vendor tool failed" },
            "vendor tool failed",
          );
          return sonic.sendToolResult(id, { ok: false });
        });
    });
  }

  private flush(): void {
    if (this.closed) return;
    const payload = this.outbound.shift();
    const streamSid = this.options.streamSid();
    if (!payload || !streamSid) return;
    this.options.sendJson({ event: "media", streamSid, media: { payload } });
  }
}
