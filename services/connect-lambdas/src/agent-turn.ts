import {
  newConversation,
  turnLatencyEmf,
  type CallAction,
  type ConversationState,
  type TurnEngine,
  type TurnResult,
} from "@klikn/agent";
import { createLogger, isE164, t } from "@klikn/shared";
import {
  close,
  dtmfAttributes,
  elicitUtterance,
  isDtmf,
  languageOf,
  parseLexEvent,
  type LexEvent,
  type LexResponse,
} from "./lex.js";
import { agentRuntime } from "./runtime.js";
import type { ConversationStore } from "./stores.js";

const logger = createLogger({ bindings: { fn: "agent-turn" } });

export interface LexTurnDeps {
  conversations: ConversationStore;
  engineFor(phone: string | undefined): Promise<TurnEngine>;
  killSwitchOn(): Promise<boolean>;
  armCap(contactId: string, seconds: number): Promise<void>;
  /** Cap for a transferred call: DEMO_MAX_BRIDGE_SECONDS plus the ring timeout. */
  transferCapSeconds: number;
}

function actionAttributes(action: CallAction): Record<string, string> {
  if (action.type === "transfer") return { action: "transfer", transferTo: action.number };
  if (action.type === "hold") return { action: "hold", checkId: action.checkId };
  if (action.type === "hangup") return { action: "hangup", transferTo: "" };
  return { action: "", transferTo: "" };
}

export function toLexResponse(result: TurnResult, attributes: Record<string, string>): LexResponse {
  const next = {
    ...attributes,
    ...actionAttributes(result.action),
    ...dtmfAttributes(result.expect),
  };
  if (result.action.type === "none") return elicitUtterance(result.say, next);
  return close(result.say, next);
}

/** One Lex turn: load the contact's state, run the engine, save, answer Lex. */
export async function runLexTurn(event: LexEvent, deps: LexTurnDeps): Promise<LexResponse> {
  const attributes = event.sessionState.sessionAttributes ?? {};
  const contactId = attributes.contactId || event.sessionId;
  const role = attributes.role === "vendor" ? "vendor" : "user";
  const language = languageOf(event);

  if (await deps.killSwitchOn()) {
    return close(t(language, "goodbye"), { ...attributes, action: "hangup" });
  }

  const phone = attributes.phone && isE164(attributes.phone) ? attributes.phone : undefined;
  const state: ConversationState =
    (await deps.conversations.get(contactId)) ??
    newConversation({ contactId, phone, language, role, checkId: attributes.checkId || undefined });
  const transcript = (event.inputTranscript ?? "").trim();
  const engine = await deps.engineFor(state.phone);
  const result = await engine.handle(
    state,
    isDtmf(event) ? { kind: "dtmf", digits: transcript } : { kind: "speech", text: transcript },
  );
  if (result.action.type === "transfer") {
    await deps.armCap(contactId, deps.transferCapSeconds);
  }
  await deps.conversations.put(result.state);
  return toLexResponse(result, attributes);
}

export async function handler(input: unknown): Promise<LexResponse> {
  const started = Date.now();
  const event = parseLexEvent(input);
  const language = languageOf(event);
  const attributes = event.sessionState.sessionAttributes ?? {};
  try {
    const rt = agentRuntime();
    const response = await runLexTurn(event, {
      conversations: rt.conversations,
      engineFor: (phone) => rt.engineFor(phone),
      killSwitchOn: () => rt.killSwitch.isOn(),
      armCap: (contactId, seconds) => rt.cap.arm(contactId, seconds),
      transferCapSeconds: rt.env.DEMO_MAX_BRIDGE_SECONDS + rt.env.TRANSFER_RING_SECONDS,
    });
    logger.info(
      {
        contactId: attributes.contactId ?? event.sessionId,
        role: attributes.role ?? "user",
        inputMode: event.inputMode,
        action: response.sessionState.sessionAttributes?.action ?? "",
      },
      "lex turn",
    );
    process.stdout.write(`${turnLatencyEmf(Date.now() - started, "connect")}\n`);
    return response;
  } catch (error) {
    logger.error(
      {
        contactId: attributes.contactId ?? event.sessionId,
        err: error instanceof Error ? error.name : "unknown",
        message: error instanceof Error ? error.message : undefined,
      },
      "lex turn failed",
    );
    return close(t(language, "connectError"), { ...attributes, action: "hangup" });
  }
}
