import type { SupportedLanguage } from "@klikn/shared";
import { z } from "zod";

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

export interface LexResponse {
  sessionState: {
    sessionAttributes?: Record<string, string>;
    dialogAction: { type: "ElicitIntent" } | { type: "Close" };
    intent?: { name: string; state: "Fulfilled" | "Failed" };
  };
  messages: { contentType: "PlainText"; content: string }[];
}

export function parseLexEvent(input: unknown): LexEvent {
  return lexEventSchema.parse(input);
}

export function languageOf(event: LexEvent): SupportedLanguage {
  return event.bot.localeId.startsWith("hi") ? "hi" : "en";
}

/** Speak and keep listening for the next request. */
export function elicitIntent(
  content: string,
  sessionAttributes?: Record<string, string>,
): LexResponse {
  return {
    sessionState: { sessionAttributes, dialogAction: { type: "ElicitIntent" } },
    messages: [{ contentType: "PlainText", content }],
  };
}

/** Speak and end the bot turn, returning to the contact flow. */
export function close(
  intentName: string,
  content: string,
  sessionAttributes?: Record<string, string>,
): LexResponse {
  return {
    sessionState: {
      sessionAttributes,
      dialogAction: { type: "Close" },
      intent: { name: intentName, state: "Fulfilled" },
    },
    messages: [{ contentType: "PlainText", content }],
  };
}
