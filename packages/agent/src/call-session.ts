import type { MapsRuntime } from "@klikn/maps";
import { createLogger, t, tf, type SupportedLanguage } from "@klikn/shared";
import { sonicPcmToTwilioFrames, twilioMulawToSonicPcm } from "./audio.js";
import { primaryEmergency } from "./contact-match.js";
import type { ContactDialer } from "./contact-call.js";
import type { ContactStore, UserPinStore } from "./contact-types.js";
import { transition, type CallState } from "./fsm.js";
import { turnLatencyEmf } from "./metrics.js";
import { pinMatches } from "./pin.js";
import { PIN_LOCKOUT_FAILURES } from "./pin-lock.js";
import type { NavManager } from "./nav-manager.js";
import type { ReminderManager } from "./reminder-manager.js";
import { buildSystemPrompt, continueCue, goodbyeCue, greetingCue, navStepCue } from "./prompts.js";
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
  contacts?: ContactStore;
  pins?: UserPinStore;
  dialer?: ContactDialer;
  reminders?: ReminderManager;
  nav?: NavManager;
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
  private pinDigits = "";
  private emergencyAfterPin: Extract<PendingAction, { type: "emergency" }> | undefined;
  private readonly tools: ToolRuntime;

  constructor(private readonly options: CallSessionOptions) {
    this.tools = {
      maps: options.maps,
      vendor: options.vendor,
      contacts: options.contacts,
      phone: options.phone,
      userCallSid: options.userCallSid,
      language: options.language,
      reminders: options.reminders,
      nav: options.nav,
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
    if (digit === "0") {
      await this.startEmergency();
      return;
    }
    if (this.state === "AWAIT_PIN") {
      await this.collectPin(digit);
      return;
    }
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

  private async startEmergency(): Promise<void> {
    this.clearPlayback();
    this.stopHold();
    this.pending = undefined;
    this.pinDigits = "";
    this.emergencyAfterPin = undefined;
    if (!this.options.contacts || !this.options.phone) {
      await this.speak(t(this.options.language, "noEmergencyContact"));
      await this.speak(t(this.options.language, "offer112"));
      return;
    }
    const contact = primaryEmergency(await this.options.contacts.list(this.options.phone));
    if (!contact) {
      await this.speak(t(this.options.language, "noEmergencyContact"));
      await this.speak(t(this.options.language, "offer112"));
      this.state = "LISTENING";
      return;
    }
    this.pending = {
      type: "emergency",
      contactId: contact.contactId,
      number: contact.number,
      name: contact.name,
      promptKey: "confirmEmergency",
    };
    this.state = "AWAIT_DTMF";
    await this.speak(t(this.options.language, "confirmEmergency"));
    await this.speak(t(this.options.language, "offer112"));
  }

  private async collectPin(digit: string): Promise<void> {
    if (digit === "#") {
      await this.finishPin();
      return;
    }
    if (!/^\d$/.test(digit)) return;
    this.pinDigits += digit;
    if (this.pinDigits.length >= 8) {
      await this.finishPin();
    }
  }

  private async finishPin(): Promise<void> {
    const pending = this.emergencyAfterPin;
    const phone = this.options.phone;
    const entered = this.pinDigits;
    this.pinDigits = "";
    this.emergencyAfterPin = undefined;
    this.state = transition(this.state, "dtmf_done");
    if (!pending || !phone) return;
    const timeZone = "Asia/Kolkata";
    if (await this.options.pins?.isLocked(phone, timeZone)) {
      await this.speak(t(this.options.language, "pinLocked"));
      return;
    }
    const pinHash = await this.options.pins?.getPinHash(phone);
    if (!pinHash || !pinMatches(phone, entered, pinHash)) {
      const failures = (await this.options.pins?.recordFailure(phone, timeZone)) ?? 1;
      if (failures >= PIN_LOCKOUT_FAILURES) {
        await this.speak(t(this.options.language, "pinLocked"));
        return;
      }
      await this.speak(t(this.options.language, "pinRejected"));
      return;
    }
    await this.options.pins?.resetFailures(phone);
    await this.placeEmergency(pending);
  }

  private async resolvePending(accepted: boolean): Promise<void> {
    const pending = this.pending;
    this.pending = undefined;
    if (!pending) return;
    this.state = transition(this.state, "dtmf_done");

    if (pending.type === "call_contact") {
      if (!accepted) {
        const nextIndex = pending.index + 1;
        const next = pending.candidates[nextIndex];
        if (!next) {
          await this.speak(t(this.options.language, "contactDeclined"));
          return;
        }
        this.pending = {
          ...pending,
          contactId: next.contactId,
          index: nextIndex,
          promptVars: { name: next.name },
        };
        this.state = "AWAIT_DTMF";
        await this.speak(tf(this.options.language, "nextContact", { name: next.name }));
        return;
      }
      await this.dialContact(pending.candidates[pending.index]?.number ?? "");
      return;
    }

    if (pending.type === "emergency") {
      if (!accepted) {
        await this.speak(t(this.options.language, "contactDeclined"));
        return;
      }
      const pinHash = this.options.phone
        ? await this.options.pins?.getPinHash(this.options.phone)
        : undefined;
      if (pinHash) {
        if (
          this.options.phone &&
          (await this.options.pins?.isLocked(this.options.phone, "Asia/Kolkata"))
        ) {
          await this.speak(t(this.options.language, "pinLocked"));
          return;
        }
        this.emergencyAfterPin = pending;
        this.state = "AWAIT_PIN";
        await this.speak(t(this.options.language, "enterPin"));
        return;
      }
      await this.placeEmergency(pending);
      return;
    }

    if (pending.type === "create_reminder") {
      if (!accepted) {
        await this.speak(t(this.options.language, "reminderDeclined"));
        return;
      }
      if (!this.options.reminders || !this.options.phone) {
        await this.speak(t(this.options.language, "reminderDeclined"));
        return;
      }
      try {
        await this.options.reminders.confirm({
          phone: this.options.phone,
          reminderId: pending.reminderId,
          text: pending.text,
          fireAtUtc: pending.fireAtUtc,
          language: this.options.language,
        });
        await this.speak(t(this.options.language, "reminderSaved"));
      } catch (error) {
        if (error instanceof Error && error.message === "daily reminder limit reached") {
          await this.speak(t(this.options.language, "reminderLimit"));
          return;
        }
        throw error;
      }
      return;
    }

    if (pending.type === "cancel_reminder") {
      if (!accepted) {
        await this.speak(t(this.options.language, "reminderDeclined"));
        return;
      }
      if (!this.options.reminders || !this.options.phone) {
        await this.speak(t(this.options.language, "reminderDeclined"));
        return;
      }
      await this.options.reminders.cancel(this.options.phone, pending.reminderId);
      await this.speak(t(this.options.language, "reminderCancelled"));
      return;
    }

    if (pending.type === "confirm_destination") {
      if (!this.options.nav || !this.options.phone) return;
      if (!accepted) {
        const next = await this.options.nav.nextDestination(this.options.phone);
        if (!next) {
          await this.speak(t(this.options.language, "navNoMatch"));
          return;
        }
        this.pending = {
          ...pending,
          candidateId: next.candidateId,
          index: pending.index + 1,
          promptVars: { name: next.name },
        };
        this.state = "AWAIT_DTMF";
        await this.speak(tf(this.options.language, "nextDestination", { name: next.name }));
        return;
      }
      await this.options.nav.confirmDestination(this.options.phone, pending.candidateId);
      await this.speak(t(this.options.language, "askLandmark"));
      return;
    }

    if (pending.type === "confirm_location") {
      if (!this.options.nav || !this.options.phone) return;
      if (!accepted) {
        const next = await this.options.nav.nextLocation(this.options.phone);
        if (!next) {
          await this.speak(t(this.options.language, "navNoMatch"));
          return;
        }
        this.pending = {
          ...pending,
          candidateId: next.candidateId,
          index: pending.index + 1,
          promptVars: { name: next.name },
        };
        this.state = "AWAIT_DTMF";
        await this.speak(tf(this.options.language, "nextLandmark", { name: next.name }));
        return;
      }
      const session = await this.options.nav.confirmLocation(
        this.options.phone,
        pending.candidateId,
      );
      this.state = "NAVIGATING";
      const spoken = this.options.nav.currentSpoken(session);
      if (spoken) await this.speakStep(spoken);
      return;
    }

    if (!this.options.vendor) return;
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

  private async dialContact(number: string): Promise<void> {
    if (!this.options.dialer || !this.options.phone || !this.options.userCallSid || !number) {
      await this.speak(t(this.options.language, "contactDeclined"));
      return;
    }
    try {
      await this.speak(t(this.options.language, "connectingContact"));
      await this.options.dialer.dial(this.options.phone, this.options.userCallSid, number);
    } catch (error) {
      if (error instanceof Error && error.message === "daily outbound call limit reached") {
        await this.speak(t(this.options.language, "dailyCallLimit"));
        return;
      }
      throw error;
    }
  }

  private async placeEmergency(
    pending: Extract<PendingAction, { type: "emergency" }>,
  ): Promise<void> {
    await this.options.dialer?.smsEmergency(
      pending.number,
      t(this.options.language, "emergencySms"),
    );
    await this.dialContact(pending.number);
    await this.speak(t(this.options.language, "offer112"));
  }

  private async speak(text: string): Promise<void> {
    this.lastAssistantText = text;
    await this.sonic?.sendText("ASSISTANT", text);
  }

  // Route steps arrive in English from the maps provider. For Hindi calls the
  // model is asked to say the step in Hindi instead of reading the text as is.
  private async speakStep(step: string): Promise<void> {
    if (this.options.language !== "hi") {
      await this.speak(step);
      return;
    }
    this.lastAssistantText = step;
    await this.sonic?.sendText("USER", navStepCue(step));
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
      if ("checkId" in pending) this.checkId = pending.checkId;
      this.state = "AWAIT_DTMF";
      const prompt =
        "promptVars" in pending
          ? tf(this.options.language, pending.promptKey, pending.promptVars)
          : t(this.options.language, pending.promptKey);
      await this.speak(prompt);
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      (result as { error?: string }).error === "daily vendor check limit reached"
    ) {
      await this.speak(t(this.options.language, "dailyLimit"));
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      (result as { error?: string }).error === "no emergency contact"
    ) {
      await this.speak(t(this.options.language, "noEmergencyContact"));
      await this.speak(t(this.options.language, "offer112"));
    }
    if (name === "find_contact" && ok) {
      const matches =
        typeof result === "object" &&
        result !== null &&
        "matches" in result &&
        Array.isArray((result as { matches?: unknown }).matches)
          ? ((result as { matches: Array<{ name: string }> }).matches ?? [])
          : [];
      if (matches.length === 0) {
        await this.speak(t(this.options.language, "contactNoMatch"));
      }
    }
    if (name === "list_reminders" && ok) {
      const reminders =
        typeof result === "object" &&
        result !== null &&
        "reminders" in result &&
        Array.isArray((result as { reminders?: unknown }).reminders)
          ? ((result as { reminders: Array<{ text: string }> }).reminders ?? [])
          : [];
      if (reminders.length === 0) {
        await this.speak(t(this.options.language, "reminderEmpty"));
        return;
      }
      const list = reminders
        .slice(0, 3)
        .map((row) => row.text)
        .join(". ");
      await this.speak(tf(this.options.language, "reminderList", { list }));
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      (result as { error?: string }).error === "place not found"
    ) {
      await this.speak(t(this.options.language, "navNoMatch"));
    }
    if (
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      (result as { error?: string }).error === "location unknown"
    ) {
      await this.speak(t(this.options.language, "navNeedLocation"));
    }
    if ((name === "next_step" || name === "repeat_step") && ok) {
      const arrived =
        typeof result === "object" &&
        result !== null &&
        "arrived" in result &&
        (result as { arrived?: boolean }).arrived === true;
      if (arrived) {
        await this.speak(t(this.options.language, "navArrived"));
        return;
      }
      const step =
        typeof result === "object" && result !== null && "step" in result
          ? (result as { step?: string }).step
          : undefined;
      // In Hindi the model already reads the step from the tool result, in Hindi.
      if (step && this.options.language !== "hi") await this.speak(step);
    }
    if (name === "nearest_facility" && ok) {
      const facilities =
        typeof result === "object" &&
        result !== null &&
        "facilities" in result &&
        Array.isArray((result as { facilities?: unknown }).facilities)
          ? ((result as { facilities: Array<{ name: string; minutes: number }> }).facilities ?? [])
          : [];
      const first = facilities[0];
      const second = facilities[1] ?? first;
      if (!first || !second) {
        await this.speak(t(this.options.language, "navNoMatch"));
        return;
      }
      await this.speak(
        tf(this.options.language, "nearestFacility", {
          first: first.name,
          firstMin: String(first.minutes),
          second: second.name,
          secondMin: String(second.minutes),
        }),
      );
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
