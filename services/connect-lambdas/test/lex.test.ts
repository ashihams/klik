import { t } from "@klikn/shared";
import { describe, expect, it } from "vitest";
import { close, elicitIntent, languageOf, parseLexEvent } from "../src/lex.js";

const base = {
  sessionId: "contact-1",
  inputTranscript: "पास में मेडिकल स्टोर",
  invocationSource: "DialogCodeHook",
  bot: { id: "BOT1", localeId: "hi_IN" },
  sessionState: {
    intent: { name: "FindPlaces", state: "InProgress" },
    sessionAttributes: { known: "true" },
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

  it("builds ElicitIntent and Close responses with plain text and kept attributes", () => {
    const keep = { known: "true" };
    const elicit = elicitIntent(t("hi", "connectNotReady"), keep);
    expect(elicit.sessionState.dialogAction.type).toBe("ElicitIntent");
    expect(elicit.sessionState.sessionAttributes).toEqual(keep);
    expect(elicit.messages[0]).toEqual({
      contentType: "PlainText",
      content: t("hi", "connectNotReady"),
    });

    const done = close("Goodbye", t("hi", "connectGoodbye"));
    expect(done.sessionState.intent).toEqual({ name: "Goodbye", state: "Fulfilled" });
  });
});
