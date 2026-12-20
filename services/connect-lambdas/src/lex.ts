import type { SupportedLanguage } from "@klikn/shared";
import { z } from "zod";

/** The one intent the bot uses after the first turn, and its free-form slot. */
export const CONVERSE_INTENT = "Converse";
export const UTTERANCE_SLOT = "utterance";

/** The part of the Lex V2 code hook event this project reads. */
export const lexEventSchema = z.object({
  sessionId: z.string(),
  inputTranscript: z.string().optional(),
  invocationSource: z.enum(["DialogCodeHook", "FulfillmentCodeHook"]),
  inputMode: z.string().optional(),
  bot: z.object({
    id: z.string(),
    localeId: z.string(),
  }),
  sessionState: z.object({
    intent: z
      .object({
        name: z.string(),
        state: z.string().optional(),
      })
      .optional(),
    sessionAttributes: z.record(z.string(), z.string()).optional(),
  }),
});

export type LexEvent = z.infer<typeof lexEventSchema>;

type Messages = { contentType: "PlainText"; content: string }[];

export interface LexResponse {
  sessionState: {
    sessionAttributes?: Record<string, string>;
    dialogAction: { type: "ElicitSlot"; slotToElicit: string } | { type: "Close" };
    intent: {
      name: string;
      state: "InProgress" | "Fulfilled" | "Failed";
      slots?: Record<string, null>;
    };
  };
  messages: Messages;
}

export function parseLexEvent(input: unknown): LexEvent {
  return lexEventSchema.parse(input);
}

export function languageOf(event: LexEvent): SupportedLanguage {
  return event.bot.localeId.startsWith("hi") ? "hi" : "en";
}

export function isDtmf(event: LexEvent): boolean {
  return (event.inputMode ?? "").toUpperCase() === "DTMF";
}

function messages(content: string): Messages {
  return content ? [{ contentType: "PlainText", content }] : [];
}

/**
 * Lex session attributes that shape the next input: a single key press by
 * default, or up to 8 digits ending in # while a PIN is being entered.
 */
export function dtmfAttributes(expect: "input" | "pin"): Record<string, string> {
  const scope = `${CONVERSE_INTENT}:${UTTERANCE_SLOT}`;
  return {
    [`x-amz-lex:dtmf:max-length:${scope}`]: expect === "pin" ? "8" : "1",
    [`x-amz-lex:dtmf:end-character:${scope}`]: "#",
  };
}

/** Speak, then capture the caller's next words or key press in the free-form slot. */
export function elicitUtterance(
  content: string,
  sessionAttributes: Record<string, string>,
): LexResponse {
  return {
    sessionState: {
      sessionAttributes,
      dialogAction: { type: "ElicitSlot", slotToElicit: UTTERANCE_SLOT },
      intent: { name: CONVERSE_INTENT, state: "InProgress", slots: { [UTTERANCE_SLOT]: null } },
    },
    messages: messages(content),
  };
}

/** Speak and end the bot turn, returning to the contact flow. */
export function close(content: string, sessionAttributes: Record<string, string>): LexResponse {
  return {
    sessionState: {
      sessionAttributes,
      dialogAction: { type: "Close" },
      intent: { name: CONVERSE_INTENT, state: "Fulfilled" },
    },
    messages: messages(content),
  };
}
