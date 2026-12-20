import { describe, expect, it } from "vitest";
import {
  close,
  CONVERSE_INTENT,
  dtmfAttributes,
  elicitUtterance,
  isDtmf,
  languageOf,
  parseLexEvent,
  UTTERANCE_SLOT,
} from "../src/lex.js";

const base = {
  sessionId: "contact-1",
  inputTranscript: "पास में मेडिकल स्टोर",
  invocationSource: "DialogCodeHook",
  inputMode: "Speech",
  bot: { id: "BOT1", localeId: "hi_IN" },
  sessionState: {
    intent: { name: CONVERSE_INTENT, state: "InProgress" },
    sessionAttributes: { contactId: "contact-1" },
  },
};

describe("lex code hook helpers", () => {
  it("parses the event and picks the language from the locale", () => {
    expect(languageOf(parseLexEvent(base))).toBe("hi");
    expect(languageOf(parseLexEvent({ ...base, bot: { id: "BOT1", localeId: "en_IN" } }))).toBe(
      "en",
    );
  });

  it("rejects events without a bot locale", () => {
    expect(() => parseLexEvent({ ...base, bot: { id: "BOT1" } })).toThrow();
  });

  it("detects keypad input", () => {
    expect(isDtmf(parseLexEvent(base))).toBe(false);
    expect(isDtmf(parseLexEvent({ ...base, inputMode: "DTMF", inputTranscript: "1" }))).toBe(true);
  });

  it("elicits the free-form slot so every input reaches the code hook", () => {
    const response = elicitUtterance("नमस्ते", { contactId: "contact-1" });
    expect(response.sessionState.dialogAction).toEqual({
      type: "ElicitSlot",
      slotToElicit: UTTERANCE_SLOT,
    });
    expect(response.sessionState.intent.slots).toEqual({ [UTTERANCE_SLOT]: null });
    expect(response.messages).toEqual([{ contentType: "PlainText", content: "नमस्ते" }]);
  });

  it("closes with the action attribute for the contact flow and no empty messages", () => {
    const response = close("", { action: "hangup" });
    expect(response.sessionState.dialogAction.type).toBe("Close");
    expect(response.sessionState.intent.state).toBe("Fulfilled");
    expect(response.sessionState.sessionAttributes).toEqual({ action: "hangup" });
    expect(response.messages).toEqual([]);
  });

  it("asks for one key normally and up to 8 digits ending in # for a PIN", () => {
    const scope = `${CONVERSE_INTENT}:${UTTERANCE_SLOT}`;
    expect(dtmfAttributes("input")[`x-amz-lex:dtmf:max-length:${scope}`]).toBe("1");
    expect(dtmfAttributes("pin")[`x-amz-lex:dtmf:max-length:${scope}`]).toBe("8");
    expect(dtmfAttributes("pin")[`x-amz-lex:dtmf:end-character:${scope}`]).toBe("#");
  });
});
