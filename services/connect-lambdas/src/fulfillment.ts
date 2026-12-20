import { createLogger, t } from "@klikn/shared";
import { elicitIntent, languageOf, parseLexEvent, type LexResponse } from "./lex.js";

const logger = createLogger({ bindings: { fn: "fulfillment" } });

/**
 * Lex V2 code hook for every Klikn intent. The tools (places, navigation,
 * reminders, contacts) are wired in later steps; until then each intent
 * answers with a short line and keeps listening.
 */
export async function handler(input: unknown): Promise<LexResponse> {
  const event = parseLexEvent(input);
  const language = languageOf(event);
  const intent = event.sessionState.intent?.name ?? "none";
  logger.info(
    { sessionId: event.sessionId, intent, source: event.invocationSource, language },
    "lex code hook",
  );
  return elicitIntent(t(language, "connectNotReady"), event.sessionState.sessionAttributes);
}
