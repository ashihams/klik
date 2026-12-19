import { createLogger, t, tf, type SupportedLanguage } from "@klikn/shared";
import { sonicPcmToTwilioFrames, twilioMulawToSonicPcm } from "./audio.js";
import type { ReminderManager } from "./reminder-manager.js";
import { SonicSession } from "./sonic-session.js";

const log = createLogger();

export interface ReminderSessionOptions {
  language: SupportedLanguage;
  region: string;
  modelId: string;
  voiceId: string;
  phone: string;
  reminderId: string;
  text: string;
  reminders: ReminderManager;
  getTaskToken: () => Promise<string | undefined>;
  completeTask: (taskToken: string | undefined, confirmed: boolean) => Promise<void>;
  sendJson: (payload: unknown) => void;
  streamSid: () => string;
}

export class ReminderSession {
  lastAssistantText = "";
  private sonic: SonicSession | undefined;
  private outbound: string[] = [];
  private timer: NodeJS.Timeout | undefined;
  private closed = false;
  private settled = false;

  constructor(private readonly options: ReminderSessionOptions) {}

  async start(): Promise<void> {
    this.sonic = new SonicSession({
      region: this.options.region,
      modelId: this.options.modelId,
      voiceId: this.options.voiceId,
      systemPrompt: reminderPrompt(this.options.language),
      toolRole: "user",
    });
    this.bindSonic(this.sonic);
    await this.sonic.start();
    const spoken = `${tf(this.options.language, "reminderAsk", { text: this.options.text })} ${t(this.options.language, "pressNine")}`;
    this.lastAssistantText = spoken;
    await this.sonic.sendText("ASSISTANT", spoken);
    this.timer = setInterval(() => this.flush(), 20);
  }

  onTwilioMedia(payload: string): void {
    this.sonic?.sendAudio(twilioMulawToSonicPcm(payload));
  }

  async onDtmf(digit: string): Promise<void> {
    if (this.settled) return;
    if (digit === "9") {
      const repeat = `${t(this.options.language, "repeatPrompt")} ${this.lastAssistantText}`.trim();
      await this.sonic?.sendText("USER", repeat);
      return;
    }
    if (digit === "1") {
      this.settled = true;
      const token = await this.options.getTaskToken();
      await this.options.reminders.markDone(this.options.phone, this.options.reminderId);
      await this.options.completeTask(token, true);
      await this.speak(t(this.options.language, "reminderDone"));
      return;
    }
    if (digit === "2") {
      this.settled = true;
      const token = await this.options.getTaskToken();
      await this.options.reminders.snooze(this.options.phone, this.options.reminderId);
      await this.options.completeTask(token, true);
      await this.speak(t(this.options.language, "reminderSnooze"));
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.outbound = [];
    await this.sonic?.close();
  }

  private async speak(text: string): Promise<void> {
    this.lastAssistantText = text;
    await this.sonic?.sendText("ASSISTANT", text);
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
    sonic.on("toolUse", (_name: string, _args: unknown, id: string) => {
      void sonic.sendToolResult(id, { ok: false, stub: true }).catch((error: unknown) => {
        log.error(
          { err: error instanceof Error ? error.message : "reminder tool failed" },
          "reminder tool failed",
        );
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

function reminderPrompt(language: SupportedLanguage): string {
  const gender =
    "You are a female assistant. In Hindi, use feminine verb forms for yourself, such as karti hoon and rahi hoon.";
  if (language === "hi") {
    return [
      "You are Klikn, a phone reminder assistant.",
      gender,
      "Speak only in Hindi.",
      "Keep every spoken reply under 25 words.",
      "Read the reminder and wait for keypad 1 or 2.",
      `Always offer this reminder: ${t("hi", "pressNine")}`,
    ].join(" ");
  }
  return [
    "You are Klikn, a phone reminder assistant.",
    gender,
    "Speak Indian English.",
    "Keep every spoken reply under 25 words.",
    "Read the reminder and wait for keypad 1 or 2.",
    `Always offer this reminder: ${t("en", "pressNine")}`,
  ].join(" ");
}
