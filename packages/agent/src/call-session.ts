import type { MapsRuntime } from "@klikn/maps";
import { createLogger, t, type SupportedLanguage } from "@klikn/shared";
import { sonicPcmToTwilioFrames, twilioMulawToSonicPcm } from "./audio.js";
import { transition, type CallState } from "./fsm.js";
import { turnLatencyEmf } from "./metrics.js";
import { buildSystemPrompt, continueCue, goodbyeCue, greetingCue } from "./prompts.js";
import { SonicSession } from "./sonic-session.js";
import { runTool } from "./tools.js";

const log = createLogger();

export interface CallSessionOptions {
  language: SupportedLanguage;
  region: string;
  modelId: string;
  voiceId: string;
  maps?: MapsRuntime;
  sendJson: (payload: unknown) => void;
  streamSid: () => string;
}

export class CallSession {
  state: CallState = "GREETING";
  lastAssistantText = "";
  private sonic: SonicSession | undefined;
  private outbound: string[] = [];
  private speechEndedAt: number | undefined;
  private timer: NodeJS.Timeout | undefined;
  private rotating = false;
  private closed = false;

  constructor(private readonly options: CallSessionOptions) {}

  async start(): Promise<void> {
    await this.openSonic(greetingCue(this.options.language));
    this.timer = setInterval(() => {
      this.flush();
      void this.maybeRotate();
    }, 20);
  }

  onTwilioMedia(payload: string): void {
    this.sonic?.sendAudio(twilioMulawToSonicPcm(payload));
  }

  async onDtmf(digit: string): Promise<void> {
    if (digit === "9") {
      this.clearPlayback();
      const repeat = `${t(this.options.language, "repeatPrompt")} ${this.lastAssistantText}`.trim();
      await this.sonic?.sendText("USER", repeat);
      this.state = transition(this.state, "user_speech");
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.outbound = [];
    await this.sonic?.close();
  }

  private createSonic(): SonicSession {
    return new SonicSession({
      region: this.options.region,
      modelId: this.options.modelId,
      voiceId: this.options.voiceId,
      systemPrompt: buildSystemPrompt(this.options.language),
    });
  }

  private async openSonic(cue: string): Promise<void> {
    const sonic = this.createSonic();
    this.bindSonic(sonic);
    this.sonic = sonic;
    await sonic.start();
    await sonic.sendText("USER", cue);
  }

  private async maybeRotate(): Promise<void> {
    if (this.closed || this.rotating || !this.sonic?.needsRotation()) return;
    this.rotating = true;
    try {
      const previous = this.sonic;
      this.sonic = undefined;
      await previous.close();
      if (this.closed) return;
      await this.openSonic(continueCue(this.options.language));
    } catch (error) {
      log.error(
        { err: error instanceof Error ? error.message : "sonic rotate failed" },
        "sonic session rotate failed",
      );
    } finally {
      this.rotating = false;
    }
  }

  private bindSonic(sonic: SonicSession): void {
    sonic.on("userTranscript", (text: string) => {
      this.speechEndedAt = Date.now();
      this.state = transition(this.state, "user_speech");
      void text;
    });
    sonic.on("assistantTranscript", (text: string) => {
      this.lastAssistantText = text;
    });
    sonic.on("audioOut", (pcm: Buffer) => {
      if (this.speechEndedAt) {
        process.stdout.write(`${turnLatencyEmf(Date.now() - this.speechEndedAt)}\n`);
        this.speechEndedAt = undefined;
      }
      this.state = transition(this.state, "assistant_audio");
      this.outbound.push(...sonicPcmToTwilioFrames(pcm));
    });
    sonic.on("interrupted", () => {
      this.clearPlayback();
      this.state = transition(this.state, "barge_in");
    });
    sonic.on("turnComplete", () => {
      if (this.state === "GREETING" || this.state === "SPEAKING") {
        this.state = "LISTENING";
        return;
      }
      this.state = transition(this.state, "turn_complete");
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
      void runTool(name, parsed, this.options.maps)
        .then((result) => sonic.sendToolResult(id, result).then(() => result))
        .then((result) => {
          const ok =
            typeof result === "object" &&
            result !== null &&
            "ok" in result &&
            (result as { ok?: boolean }).ok === true;
          if (name === "end_call" && ok) {
            return sonic.sendText("USER", goodbyeCue(this.options.language));
          }
          return undefined;
        })
        .catch((error: unknown) => {
          log.error(
            { err: error instanceof Error ? error.message : "tool failed" },
            "tool execution failed",
          );
          return sonic.sendToolResult(id, { ok: false, error: "tool failed" });
        });
    });
  }

  private flush(): void {
    const payload = this.outbound.shift();
    const streamSid = this.options.streamSid();
    if (!payload || !streamSid) return;
    this.options.sendJson({ event: "media", streamSid, media: { payload } });
  }

  private clearPlayback(): void {
    this.outbound = [];
    const streamSid = this.options.streamSid();
    if (streamSid) this.options.sendJson({ event: "clear", streamSid });
  }
}
