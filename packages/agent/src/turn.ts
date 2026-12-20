import type { MapsRuntime } from "@klikn/maps";
import { t, tf, type I18nKey, type SupportedLanguage } from "@klikn/shared";
import type { CallGuard } from "./call-guard.js";
import { primaryEmergency } from "./contact-match.js";
import type { ContactMatch, ContactStore, UserPinStore } from "./contact-types.js";
import { transition, type CallEvent, type CallState } from "./fsm.js";
import {
  appendAssistantText,
  appendUserText,
  trimHistory,
  type ChatContent,
  type ChatMessage,
  type LlmPort,
} from "./llm.js";
import type { NavManager } from "./nav-manager.js";
import { pinMatches } from "./pin.js";
import { PIN_LOCKOUT_FAILURES } from "./pin-lock.js";
import { buildSystemPrompt, buildVendorPrompt, navStepCue } from "./prompts.js";
import type { ReminderManager } from "./reminder-manager.js";
import { vendorSummaryText } from "./summary.js";
import { runTool, USER_TOOLS, VENDOR_TOOLS, type ToolRuntime } from "./tools.js";
import type { VendorCheckManager } from "./vendor-check.js";
import type { PendingAction, VendorCandidate, VendorCheck } from "./vendor-types.js";

export type CallRole = "user" | "vendor";

/** Everything the agent remembers about one Connect contact between Lex turns. */
export interface ConversationState {
  contactId: string;
  phone?: string;
  language: SupportedLanguage;
  role: CallRole;
  fsm: CallState;
  pending?: PendingAction;
  emergencyAfterPin?: Extract<PendingAction, { type: "emergency" }>;
  checkId?: string;
  history: ChatMessage[];
  lastSpoken: string;
  lastQuery?: string;
  lastCandidates?: VendorCandidate[];
  lastContacts?: ContactMatch[];
}

export type CallAction =
  | { type: "none" }
  | { type: "transfer"; number: string; purpose: "contact" | "emergency" | "vendor" }
  | { type: "hold"; checkId: string }
  | { type: "hangup" };

export type TurnInput = { kind: "speech"; text: string } | { kind: "dtmf"; digits: string };

export interface TurnResult {
  state: ConversationState;
  say: string;
  action: CallAction;
  /** "pin" asks the flow for several digits ending in #. */
  expect: "input" | "pin";
}

export interface VendorUpdate {
  status: "pending" | "ready" | "failed";
  state: ConversationState;
  say: string;
}

export interface TurnDeps {
  llm: LlmPort;
  maps?: MapsRuntime;
  vendor?: VendorCheckManager;
  contacts?: ContactStore;
  pins?: UserPinStore;
  calls?: CallGuard;
  reminders?: ReminderManager;
  nav?: NavManager;
  /** Vendor turns end the shop call when the customer has already hung up. */
  isContactActive?: (contactId: string) => Promise<boolean>;
  timeZone?: string;
  now?: () => Date;
  maxToolRounds?: number;
}

export function newConversation(input: {
  contactId: string;
  phone?: string;
  language: SupportedLanguage;
  role: CallRole;
  checkId?: string;
}): ConversationState {
  return {
    contactId: input.contactId,
    phone: input.phone,
    language: input.language,
    role: input.role,
    fsm: "LISTENING",
    checkId: input.checkId,
    history: [],
    lastSpoken: "",
  };
}

/** Mutable output of one turn. */
class Turn {
  readonly say: string[] = [];
  action: CallAction = { type: "none" };
  constructor(readonly state: ConversationState) {}

  speak(text: string): void {
    if (text) this.say.push(text);
  }

  move(event: CallEvent): void {
    this.state.fsm = transition(this.state.fsm, event);
  }
}

export class TurnEngine {
  private readonly timeZone: string;

  constructor(private readonly deps: TurnDeps) {
    this.timeZone = deps.timeZone ?? "Asia/Kolkata";
  }

  async handle(previous: ConversationState, input: TurnInput): Promise<TurnResult> {
    const turn = new Turn(structuredClone(previous));
    if (turn.state.role === "vendor") {
      await this.vendorTurn(turn, input);
    } else if (input.kind === "dtmf") {
      const wasPin = turn.state.fsm === "AWAIT_PIN";
      await this.keypad(turn, input.digits);
      this.note(turn, wasPin ? "(caller entered the PIN)" : `(caller pressed ${input.digits})`);
    } else {
      await this.speech(turn, input.text);
    }
    return this.finish(turn);
  }

  /** Called by the hold loop while the shop is on the other line. */
  async vendorUpdate(previous: ConversationState): Promise<VendorUpdate> {
    const state = structuredClone(previous);
    const vendor = this.deps.vendor;
    if (!vendor || !state.checkId) {
      return { status: "failed", state, say: this.s(state, "vendorNoAnswer") };
    }
    const check = await vendor.expireIfStale(state.checkId);
    const turn = new Turn(state);
    if (check.status === "SUMMARISED") {
      this.offerBridge(turn, check);
      turn.move("vendor_ready");
      const done = this.finish(turn);
      return { status: "ready", state: done.state, say: done.say };
    }
    if (check.status === "FAILED" || check.status === "DECLINED") {
      turn.speak(this.s(state, "vendorNoAnswer"));
      state.pending = {
        type: "bridge_to_vendor",
        checkId: check.checkId,
        promptKey: "confirmBridge",
      };
      turn.move("vendor_failed");
      const done = this.finish(turn);
      return { status: "failed", state: done.state, say: done.say };
    }
    return { status: "pending", state, say: this.s(state, "holdPrompt") };
  }

  private finish(turn: Turn): TurnResult {
    const say = turn.say.join(" ").trim();
    if (say) turn.state.lastSpoken = say;
    turn.state.history = trimHistory(turn.state.history);
    return {
      state: turn.state,
      say,
      action: turn.action,
      expect: turn.state.fsm === "AWAIT_PIN" ? "pin" : "input",
    };
  }

  private s(state: ConversationState, key: I18nKey, vars?: Record<string, string>): string {
    return vars ? tf(state.language, key, vars) : t(state.language, key);
  }

  // ---- keypad ---------------------------------------------------------------

  private async keypad(turn: Turn, digits: string): Promise<void> {
    const state = turn.state;
    if (state.fsm === "AWAIT_PIN") {
      await this.finishPin(turn, digits.replace(/[^0-9]/g, ""));
      return;
    }
    const digit = digits.trim().charAt(0);
    if (digit === "0") {
      await this.startEmergency(turn);
      return;
    }
    if (digit === "9") {
      const repeat = `${this.s(state, "repeatPrompt")} ${state.lastSpoken}`.trim();
      turn.say.push(repeat);
      return;
    }
    if (state.pending && (digit === "1" || digit === "2")) {
      await this.resolvePending(turn, digit === "1");
      return;
    }
    turn.speak(this.s(state, "keypadHelp"));
  }

  private async startEmergency(turn: Turn): Promise<void> {
    const state = turn.state;
    state.pending = undefined;
    state.emergencyAfterPin = undefined;
    const contact =
      this.deps.contacts && state.phone
        ? primaryEmergency(await this.deps.contacts.list(state.phone))
        : undefined;
    if (!contact) {
      turn.speak(this.s(state, "noEmergencyContact"));
      if (state.fsm === "AWAIT_DTMF") turn.move("dtmf_done");
      return;
    }
    state.pending = {
      type: "emergency",
      contactId: contact.contactId,
      number: contact.number,
      name: contact.name,
      promptKey: "confirmEmergency",
    };
    if (state.fsm === "LISTENING" || state.fsm === "AWAIT_DTMF") turn.move("pending_proposed");
    turn.speak(this.s(state, "confirmEmergency"));
    turn.speak(this.s(state, "offer112"));
  }

  private async finishPin(turn: Turn, entered: string): Promise<void> {
    const state = turn.state;
    const pending = state.emergencyAfterPin;
    state.emergencyAfterPin = undefined;
    turn.move("pin_done");
    const phone = state.phone;
    const pins = this.deps.pins;
    if (!pending || !phone || !pins) return;
    if (await pins.isLocked(phone, this.timeZone)) {
      turn.speak(this.s(state, "pinLocked"));
      return;
    }
    const pinHash = await pins.getPinHash(phone);
    if (!pinHash || !pinMatches(phone, entered, pinHash)) {
      const failures = await pins.recordFailure(phone, this.timeZone);
      turn.speak(this.s(state, failures >= PIN_LOCKOUT_FAILURES ? "pinLocked" : "pinRejected"));
      return;
    }
    await pins.resetFailures(phone);
    await this.placeEmergency(turn, pending);
  }

  private async resolvePending(turn: Turn, accepted: boolean): Promise<void> {
    const state = turn.state;
    const pending = state.pending;
    state.pending = undefined;
    if (!pending) return;
    try {
      await this.resolve(turn, pending, accepted);
    } finally {
      if (state.fsm === "AWAIT_DTMF" && !state.pending) turn.move("dtmf_done");
    }
  }

  private async resolve(turn: Turn, pending: PendingAction, accepted: boolean): Promise<void> {
    const state = turn.state;
    const phone = state.phone;

    if (pending.type === "call_contact") {
      if (accepted) {
        await this.connect(turn, pending.candidates[pending.index]?.number ?? "", "contact");
        return;
      }
      const nextIndex = pending.index + 1;
      const next = pending.candidates[nextIndex];
      if (!next) {
        turn.speak(this.s(state, "contactDeclined"));
        return;
      }
      state.pending = {
        ...pending,
        contactId: next.contactId,
        index: nextIndex,
        promptVars: { name: next.name },
      };
      turn.speak(this.s(state, "nextContact", { name: next.name }));
      return;
    }

    if (pending.type === "emergency") {
      if (!accepted) {
        turn.speak(this.s(state, "contactDeclined"));
        return;
      }
      const pinHash = phone ? await this.deps.pins?.getPinHash(phone) : undefined;
      if (pinHash && phone) {
        if (await this.deps.pins?.isLocked(phone, this.timeZone)) {
          turn.speak(this.s(state, "pinLocked"));
          return;
        }
        state.emergencyAfterPin = pending;
        turn.move("pin_requested");
        turn.speak(this.s(state, "enterPin"));
        return;
      }
      await this.placeEmergency(turn, pending);
      return;
    }

    if (pending.type === "create_reminder") {
      if (!accepted || !this.deps.reminders || !phone) {
        turn.speak(this.s(state, "reminderDeclined"));
        return;
      }
      try {
        await this.deps.reminders.confirm({
          phone,
          reminderId: pending.reminderId,
          text: pending.text,
          fireAtUtc: pending.fireAtUtc,
          language: state.language,
        });
        turn.speak(this.s(state, "reminderSaved"));
      } catch (error) {
        if (error instanceof Error && error.message === "daily reminder limit reached") {
          turn.speak(this.s(state, "reminderLimit"));
          return;
        }
        throw error;
      }
      return;
    }

    if (pending.type === "cancel_reminder") {
      if (!accepted || !this.deps.reminders || !phone) {
        turn.speak(this.s(state, "reminderDeclined"));
        return;
      }
      await this.deps.reminders.cancel(phone, pending.reminderId);
      turn.speak(this.s(state, "reminderCancelled"));
      return;
    }

    if (pending.type === "confirm_destination") {
      const nav = this.deps.nav;
      if (!nav || !phone) return;
      if (!accepted) {
        const next = await nav.nextDestination(phone);
        if (!next) {
          turn.speak(this.s(state, "navNoMatch"));
          return;
        }
        state.pending = {
          ...pending,
          candidateId: next.candidateId,
          index: pending.index + 1,
          promptVars: { name: next.name },
        };
        turn.speak(this.s(state, "nextDestination", { name: next.name }));
        return;
      }
      await nav.confirmDestination(phone, pending.candidateId);
      turn.speak(this.s(state, "askLandmark"));
      return;
    }

    if (pending.type === "confirm_location") {
      const nav = this.deps.nav;
      if (!nav || !phone) return;
      if (!accepted) {
        const next = await nav.nextLocation(phone);
        if (!next) {
          turn.speak(this.s(state, "navNoMatch"));
          return;
        }
        state.pending = {
          ...pending,
          candidateId: next.candidateId,
          index: pending.index + 1,
          promptVars: { name: next.name },
        };
        turn.speak(this.s(state, "nextLandmark", { name: next.name }));
        return;
      }
      const session = await nav.confirmLocation(phone, pending.candidateId);
      const step = nav.currentSpoken(session);
      if (step) turn.speak(await this.spokenStep(state, step));
      return;
    }

    const vendor = this.deps.vendor;
    if (!vendor) return;

    if (pending.type === "propose_vendor_check") {
      if (!accepted) {
        await vendor.decline(pending.checkId);
        turn.speak(this.s(state, "vendorDeclined"));
        return;
      }
      state.checkId = pending.checkId;
      let check: VendorCheck;
      try {
        check = await vendor.confirm(pending.checkId);
      } catch (error) {
        if (error instanceof Error && error.message === "daily vendor check limit reached") {
          turn.speak(this.s(state, "dailyLimit"));
          return;
        }
        throw error;
      }
      this.holdOrFail(turn, check);
      return;
    }

    // bridge_to_vendor: 1 connects, 2 tries the next shop.
    if (!accepted) {
      const check = await vendor.nextCandidate(pending.checkId);
      if (check.status === "FAILED") {
        turn.speak(this.s(state, "vendorNoMore"));
        return;
      }
      this.holdOrFail(turn, check);
      return;
    }
    try {
      const { number } = await vendor.bridge(pending.checkId);
      turn.speak(this.s(state, "connectingUser"));
      turn.action = { type: "transfer", number, purpose: "vendor" };
      turn.move("transfer");
    } catch {
      state.pending = pending;
      turn.speak(this.s(state, "vendorNoAnswer"));
    }
  }

  private holdOrFail(turn: Turn, check: VendorCheck): void {
    const state = turn.state;
    if (check.status === "FAILED") {
      state.pending = {
        type: "bridge_to_vendor",
        checkId: check.checkId,
        promptKey: "confirmBridge",
      };
      turn.speak(this.s(state, "vendorNoAnswer"));
      return;
    }
    turn.move("vendor_dialed");
    turn.speak(this.s(state, "pleaseWait"));
    turn.action = { type: "hold", checkId: check.checkId };
  }

  private offerBridge(turn: Turn, check: VendorCheck): void {
    const state = turn.state;
    state.pending = {
      type: "bridge_to_vendor",
      checkId: check.checkId,
      promptKey: "confirmBridge",
    };
    if (check.answers?.available === "no") {
      turn.speak(this.s(state, "vendorNoStock"));
      return;
    }
    if (check.answers) turn.speak(vendorSummaryText(state.language, check.answers));
    turn.speak(this.s(state, "confirmBridge"));
  }

  private async connect(
    turn: Turn,
    rawNumber: string,
    purpose: "contact" | "emergency",
  ): Promise<void> {
    const state = turn.state;
    if (!state.phone || !rawNumber || !this.deps.calls) {
      turn.speak(this.s(state, "contactDeclined"));
      return;
    }
    try {
      const number = await this.deps.calls.approve(state.phone, rawNumber);
      turn.speak(this.s(state, "connectingContact"));
      turn.action = { type: "transfer", number, purpose };
      turn.move("transfer");
    } catch (error) {
      if (error instanceof Error && error.message === "daily outbound call limit reached") {
        turn.speak(this.s(state, "dailyCallLimit"));
        return;
      }
      throw error;
    }
  }

  private async placeEmergency(
    turn: Turn,
    pending: Extract<PendingAction, { type: "emergency" }>,
  ): Promise<void> {
    turn.speak(this.s(turn.state, "offer112"));
    await this.connect(turn, pending.number, "emergency");
  }

  // ---- speech ---------------------------------------------------------------

  private async speech(turn: Turn, text: string): Promise<void> {
    const state = turn.state;
    if (state.fsm === "TRANSFERRING") {
      turn.move("transfer_failed");
    }
    if (state.fsm === "AWAIT_PIN") {
      turn.speak(this.s(state, "enterPin"));
      return;
    }
    if (!text.trim()) {
      turn.speak(this.s(state, "keypadHelp"));
      return;
    }
    await this.modelTurn(turn, text, "user");
  }

  private async vendorTurn(turn: Turn, input: TurnInput): Promise<void> {
    const state = turn.state;
    const vendor = this.deps.vendor;
    if (!vendor || !state.checkId) {
      turn.speak(this.s(state, "vendorThanks"));
      turn.action = { type: "hangup" };
      turn.move("hangup");
      return;
    }
    const check = await vendor.get(state.checkId);
    const customerGone =
      !check ||
      check.status === "DECLINED" ||
      check.status === "FAILED" ||
      (this.deps.isContactActive ? !(await this.deps.isContactActive(check.userContactId)) : false);
    if (customerGone) {
      if (check) await vendor.userHungUp(check.checkId);
      turn.speak(this.s(state, "vendorThanks"));
      turn.action = { type: "hangup" };
      turn.move("hangup");
      return;
    }
    if (input.kind === "dtmf") return;
    await this.modelTurn(turn, input.text, "vendor", buildVendorPrompt(check.query));
  }

  private toolRuntime(state: ConversationState): ToolRuntime {
    return {
      maps: this.deps.maps,
      vendor: this.deps.vendor,
      contacts: this.deps.contacts,
      reminders: this.deps.reminders,
      nav: this.deps.nav,
      phone: state.phone,
      userContactId: state.contactId,
      language: state.language,
      lastCandidates: state.lastCandidates,
      lastQuery: state.lastQuery,
      lastContacts: state.lastContacts,
      checkId: state.checkId,
      onAnswers: async (checkId, answers) => {
        await this.deps.vendor?.recordAnswers(checkId, answers);
      },
    };
  }

  private async modelTurn(
    turn: Turn,
    text: string,
    role: CallRole,
    vendorPrompt?: string,
  ): Promise<void> {
    const state = turn.state;
    const system =
      role === "vendor" && vendorPrompt
        ? vendorPrompt
        : buildSystemPrompt(state.language, localIso(this.now(), this.timeZone));
    const tools = role === "vendor" ? VENDOR_TOOLS : USER_TOOLS;
    const runtime = this.toolRuntime(state);
    state.history = appendUserText(state.history, text);
    const rounds = this.deps.maxToolRounds ?? 3;

    for (let round = 0; round < rounds; round += 1) {
      const reply = await this.deps.llm.converse({ system, messages: state.history, tools });
      if (reply.message.content.length === 0) break;
      state.history = [...state.history, reply.message];
      if (reply.toolUses.length === 0) {
        turn.speak(reply.text);
        return;
      }

      const results: ChatContent[] = [];
      let handled = false;
      for (const use of reply.toolUses) {
        let result: unknown;
        try {
          result = await runTool(use.name, use.input, runtime);
        } catch {
          result = { ok: false, error: "tool failed" };
        }
        results.push({ toolResult: { toolUseId: use.toolUseId, content: [{ json: result }] } });
        if (!handled) handled = await this.afterTool(turn, use.name, result, role);
      }
      state.history = [...state.history, { role: "user", content: results }];
      state.lastCandidates = runtime.lastCandidates;
      state.lastQuery = runtime.lastQuery;
      state.lastContacts = runtime.lastContacts;
      if (handled) {
        const spoken = turn.say.join(" ").trim();
        if (spoken) state.history = appendAssistantText(state.history, spoken);
        return;
      }
    }
    turn.speak(this.s(state, "connectError"));
  }

  /** Server-side handling of a tool result. Returns true when the server spoke for this turn. */
  private async afterTool(
    turn: Turn,
    name: string,
    result: unknown,
    role: CallRole,
  ): Promise<boolean> {
    const state = turn.state;
    const value = (typeof result === "object" && result !== null ? result : {}) as {
      ok?: boolean;
      error?: string;
      pendingAction?: PendingAction;
      matches?: unknown[];
      reminders?: Array<{ text: string }>;
      arrived?: boolean;
      step?: string;
      facilities?: Array<{ name: string; minutes: number }>;
    };
    const ok = value.ok === true;

    if (role === "vendor") {
      if (name === "record_answers" && ok) {
        turn.speak(this.s(state, "vendorThanks"));
        turn.action = { type: "hangup" };
        turn.move("hangup");
        return true;
      }
      return false;
    }

    if (name === "end_call" && ok) {
      turn.speak(this.s(state, "goodbye"));
      turn.action = { type: "hangup" };
      turn.move("hangup");
      return true;
    }
    if (value.pendingAction) {
      const pending = value.pendingAction;
      state.pending = pending;
      if ("checkId" in pending) state.checkId = pending.checkId;
      if (state.fsm === "LISTENING" || state.fsm === "AWAIT_DTMF") turn.move("pending_proposed");
      turn.speak(
        "promptVars" in pending
          ? this.s(state, pending.promptKey, pending.promptVars)
          : this.s(state, pending.promptKey),
      );
      return true;
    }
    if (value.error === "daily vendor check limit reached") {
      turn.speak(this.s(state, "dailyLimit"));
      return true;
    }
    if (value.error === "no emergency contact") {
      turn.speak(this.s(state, "noEmergencyContact"));
      return true;
    }
    if (value.error === "place not found") {
      turn.speak(this.s(state, "navNoMatch"));
      return true;
    }
    if (value.error === "location unknown") {
      turn.speak(this.s(state, "navNeedLocation"));
      return true;
    }
    if (name === "find_contact" && ok && (value.matches ?? []).length === 0) {
      turn.speak(this.s(state, "contactNoMatch"));
      return true;
    }
    if (name === "list_reminders" && ok) {
      const reminders = value.reminders ?? [];
      if (reminders.length === 0) {
        turn.speak(this.s(state, "reminderEmpty"));
        return true;
      }
      const list = reminders
        .slice(0, 3)
        .map((row) => row.text)
        .join(". ");
      turn.speak(this.s(state, "reminderList", { list }));
      return true;
    }
    if ((name === "next_step" || name === "repeat_step") && ok) {
      if (value.arrived) {
        turn.speak(this.s(state, "navArrived"));
        return true;
      }
      // In Hindi the model reads the English step from the tool result, in Hindi.
      if (value.step && state.language !== "hi") {
        turn.speak(value.step);
        return true;
      }
      return false;
    }
    if (name === "nearest_facility" && ok) {
      const first = value.facilities?.[0];
      const second = value.facilities?.[1] ?? first;
      if (!first || !second) {
        turn.speak(this.s(state, "navNoMatch"));
        return true;
      }
      turn.speak(
        this.s(state, "nearestFacility", {
          first: first.name,
          firstMin: String(first.minutes),
          second: second.name,
          secondMin: String(second.minutes),
        }),
      );
      return true;
    }
    return false;
  }

  // Route steps arrive in English from the maps provider. In Hindi the model
  // rewrites the step as one short Hindi sentence.
  private async spokenStep(state: ConversationState, step: string): Promise<string> {
    if (state.language !== "hi") return step;
    try {
      const reply = await this.deps.llm.converse({
        system: buildSystemPrompt("hi"),
        messages: [{ role: "user", content: [{ text: navStepCue(step) }] }],
        tools: [],
      });
      return reply.text || step;
    } catch {
      return step;
    }
  }

  /** Records a keypad event and the server's reply so later model turns have context. */
  private note(turn: Turn, text: string): void {
    const spoken = turn.say.join(" ").trim() || "(no reply)";
    turn.state.history = appendUserText(turn.state.history, text);
    turn.state.history = appendAssistantText(turn.state.history, spoken);
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }
}

/** Local wall-clock time as YYYY-MM-DDTHH:mm, for the model's reminder times. */
export function localIso(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
