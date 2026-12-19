import type { MapsRuntime } from "@klikn/maps";
import { createLogger, t, type SupportedLanguage } from "@klikn/shared";
import { sonicPcmToTwilioFrames, twilioMulawToSonicPcm } from "./audio.js";
import { transition, type CallState } from "./fsm.js";
import { turnLatencyEmf } from "./metrics.js";
import { buildSystemPrompt, continueCue, goodbyeCue, greetingCue } from "./prompts.js";
import { SonicSession } from "./sonic-session.js";
import { vendorSummaryText } from "./summary.js";
import { runTool, type ToolRuntime } from "./tools.js";
import type { VendorCheckManager } from "./vendor-check.js";
import type { PendingAction, VendorCheck } from "./vendor-types.js";

const log = createLogger();

export interface CallSessionOptions {
  language: SupportedLanguage;
  region: string;
  modelId: string;
  voiceId: string;
  maps?: MapsRuntime;
  vendor?: VendorCheckManager;
  phone?: string;
  userCallSid?: string;
  sendJson: (payload: unknown) => void;
  streamSid: () => string;
}

export class CallSession {
  state: CallState = "GREETING";
  lastAssistantText = "";
  checkId: string | undefined;
  private sonic: SonicSession | undefined;
  private outbound: string[] = [];
  private speechEndedAt: number | undefined;
  private timer: NodeJS.Timeout | undefined;
  private holdTimer: NodeJS.Timeout | undefined;
  private rotating = false;
  private closed = false;
  private pending: PendingAction | undefined;
  private readonly tools: ToolRuntime;

  constructor(private readonly options: CallSessionOptions) {
    this.tools = {
      maps: options.maps,
      vendor: options.vendor,
      phone: options.phone,
      userCallSid: options.userCallSid,
    };
  }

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
    if (this.pending && (digit === "1" || digit === "2")) {
      await this.resolvePending(digit === "1");
      return;
    }
    if (digit === "2" && this.checkId && this.options.vendor) {
      await this.options.vendor.nextCandidate(this.checkId);
      this.state = "VENDOR_HOLD";
      await this.speak(t(this.options.language, "pleaseWait"));
      this.startHold();
      return;
    }
    if (digit === "9") {
      this.clearPlayback();
      const repeat = `${t(this.options.language, "repeatPrompt")} ${this.lastAssistantText}`.trim();
      await this.sonic?.sendText("USER", repeat);
      this.state = transition(this.state, "user_speech");
    }
  }

  async speakSummary(check: VendorCheck): Promise<void> {
    this.stopHold();
    this.state = "LISTENING";
    if (check.answers?.available === "no") {
      await this.speak(t(this.options.language, "vendorNoStock"));
      this.pending = {
        type: "bridge_to_vendor",
        checkId: check.checkId,
        promptKey: "confirmBridge",
      };
      this.state = "AWAIT_DTMF";
      return;
    }
    if (check.answers) {
      await this.speak(vendorSummaryText(this.options.language, check.answers));
    }
    await this.speak(t(this.options.language, "confirmBridge"));
    this.pending = {
      type: "bridge_to_vendor",
      checkId: check.checkId,
      promptKey: "confirmBridge",
    };
    this.state = "AWAIT_DTMF";
  }

  async speakNoAnswer(): Promise<void> {
    this.stopHold();
    await this.speak(t(this.options.language, "vendorNoAnswer"));
    if (this.checkId) {
      this.pending = {
        type: "bridge_to_vendor",
        checkId: this.checkId,
        promptKey: "confirmBridge",
      };
    }
    this.state = "AWAIT_DTMF";
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.stopHold();
    this.outbound = [];
    if (this.checkId) {
      await this.options.vendor?.userHungUp(this.checkId);
    }
    await this.sonic?.close();
  }

  private async resolvePending(accepted: boolean): Promise<void> {
    const pending = this.pending;
    this.pending = undefined;
    if (!pending || !this.options.vendor) return;
    this.state = transition(this.state, "dtmf_done");
    if (pending.type === "propose_vendor_check") {
      if (!accepted) {
        await this.options.vendor.decline(pending.checkId);
        await this.speak(t(this.options.language, "vendorDeclined"));
        return;
      }
      this.checkId = pending.checkId;
      try {
        await this.options.vendor.confirm(pending.checkId);
      } catch (error) {
        if (error instanceof Error && error.message === "daily vendor check limit reached") {
          await this.speak(t(this.options.language, "dailyLimit"));
          return;
        }
        throw error;
      }
      this.state = "VENDOR_HOLD";
      await this.speak(t(this.options.language, "pleaseWait"));
      this.startHold();
      return;
    }
    if (!accepted) {
      await this.options.vendor.nextCandidate(pending.checkId);
      this.state = "VENDOR_HOLD";
      await this.speak(t(this.options.language, "pleaseWait"));
      this.startHold();
      return;
    }
    try {
      await this.speak(t(this.options.language, "connectingUser"));
      await this.options.vendor.bridge(pending.checkId);
    } catch {
      await this.speakNoAnswer();
    }
  }

  private async speak(text: string): Promise<void> {
    this.lastAssistantText = text;
    await this.sonic?.sendText("ASSISTANT", text);
  }

  private startHold(): void {
    this.stopHold();
    this.holdTimer = setInterval(() => {
      void this.speak(t(this.options.language, "holdPrompt"));
    }, 10_000);
  }

  private stopHold(): void {
    if (this.holdTimer) clearInterval(this.holdTimer);
    this.holdTimer = undefined;
  }

  private createSonic(): SonicSession {
    return new SonicSession({
      region: this.options.region,
      modelId: this.options.modelId,
      voiceId: this.options.voiceId,
      systemPrompt: buildSystemPrompt(this.options.language),
      toolRole: "user",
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
      void runTool(name, parsed, this.tools)
        .then((result) => sonic.sendToolResult(id, result).then(() => result))
        .then((result) => this.afterTool(name, result))
        .catch((error: unknown) => {
          log.error(
            { err: error instanceof Error ? error.message : "tool failed" },
            "tool execution failed",
          );
          return sonic.sendToolResult(id, { ok: false, error: "tool failed" });
        });
    });
  }

  private async afterTool(name: string, result: unknown): Promise<void> {
    const ok =
      typeof result === "object" &&
      result !== null &&
      "ok" in result &&
      (result as { ok?: boolean }).ok === true;
    if (name === "end_call" && ok) {
      await this.sonic?.sendText("USER", goodbyeCue(this.options.language));
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "pendingAction" in result &&
      (result as { pendingAction?: PendingAction }).pendingAction
    ) {
      const pending = (result as { pendingAction: PendingAction }).pendingAction;
      this.pending = pending;
      this.checkId = pending.checkId;
      this.state = "AWAIT_DTMF";
      await this.speak(t(this.options.language, pending.promptKey));
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      (result as { error?: string }).error === "daily vendor check limit reached"
    ) {
      await this.speak(t(this.options.language, "dailyLimit"));
    }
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
