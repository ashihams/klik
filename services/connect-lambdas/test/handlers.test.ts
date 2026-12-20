import {
  CallGuard,
  MemoryContactStore,
  MemoryReminderStore,
  MemorySchedulePort,
  MemoryTelephony,
  MemoryVendorStore,
  ReminderManager,
  TurnEngine,
  VendorCheckManager,
  type LlmPort,
  type LlmReply,
} from "@klikn/agent";
import { t } from "@klikn/shared";
import { describe, expect, it } from "vitest";
import { runLexTurn, type LexTurnDeps } from "../src/agent-turn.js";
import { parseConnectEvent } from "../src/connect-event.js";
import { parseLexEvent } from "../src/lex.js";
import { handleReminderResult } from "../src/reminder-result.js";
import { reminderPrompt, runReminderTask } from "../src/reminder-worker.js";
import { MemoryConversationStore } from "../src/stores.js";
import { handleVendorEvent } from "../src/vendor-events.js";

const phone = "+919800000010";

class OneToolLlm implements LlmPort {
  constructor(private readonly reply: LlmReply) {}
  async converse(): Promise<LlmReply> {
    return this.reply;
  }
}

function lexEvent(input: { transcript: string; mode?: string; attrs?: Record<string, string> }) {
  return parseLexEvent({
    sessionId: "lex-session",
    inputTranscript: input.transcript,
    inputMode: input.mode ?? "Speech",
    invocationSource: "DialogCodeHook",
    bot: { id: "BOT1", localeId: "hi_IN" },
    sessionState: {
      intent: { name: "Converse", state: "InProgress" },
      sessionAttributes: { contactId: "contact-1", phone, role: "user", ...input.attrs },
    },
  });
}

function connectEvent(contactId: string, params: Record<string, string>, attrs = {}) {
  return parseConnectEvent({
    Name: "ContactFlowEvent",
    Details: {
      ContactData: {
        ContactId: contactId,
        CustomerEndpoint: { Address: phone, Type: "TELEPHONE_NUMBER" },
        Attributes: attrs,
      },
      Parameters: params,
    },
  });
}

describe("agent-turn", () => {
  function deps(llm: LlmPort, killSwitch = false) {
    const conversations = new MemoryConversationStore();
    const armed: Array<{ contactId: string; seconds: number }> = [];
    const engine = new TurnEngine({
      llm,
      contacts: new MemoryContactStore([
        {
          phone,
          contactId: "daughter",
          name: "Anita",
          aliases: [],
          relation: "daughter",
          number: "+919800000011",
          isEmergency: false,
          source: "seed",
        },
      ]),
      calls: new CallGuard(),
    });
    const value: LexTurnDeps = {
      conversations,
      engineFor: async () => engine,
      killSwitchOn: async () => killSwitch,
      armCap: async (contactId, seconds) => {
        armed.push({ contactId, seconds });
      },
      transferCapSeconds: 145,
    };
    return { value, conversations, armed };
  }

  it("keeps the bot listening, then closes with a transfer only after key 1 and arms the cap", async () => {
    const toolUse = { toolUseId: "t1", name: "call_contact", input: { contactId: "daughter" } };
    const { value, conversations, armed } = deps(
      new OneToolLlm({
        message: { role: "assistant", content: [{ toolUse }] },
        text: "",
        toolUses: [toolUse],
      }),
    );
    const first = await runLexTurn(lexEvent({ transcript: "बेटी को फ़ोन लगाओ" }), value);
    expect(first.sessionState.dialogAction.type).toBe("ElicitSlot");
    expect(first.sessionState.sessionAttributes?.action).toBe("");
    expect(armed).toHaveLength(0);
    expect((await conversations.get("contact-1"))?.fsm).toBe("AWAIT_DTMF");

    const second = await runLexTurn(lexEvent({ transcript: "1", mode: "DTMF" }), value);
    expect(second.sessionState.dialogAction.type).toBe("Close");
    expect(second.sessionState.sessionAttributes).toMatchObject({
      action: "transfer",
      transferTo: "+919800000011",
    });
    expect(armed).toEqual([{ contactId: "contact-1", seconds: 145 }]);
  });

  it("hangs up politely while the kill switch is on", async () => {
    const { value } = deps(
      new OneToolLlm({ message: { role: "assistant", content: [] }, text: "", toolUses: [] }),
      true,
    );
    const response = await runLexTurn(lexEvent({ transcript: "नमस्ते" }), value);
    expect(response.sessionState.sessionAttributes?.action).toBe("hangup");
    expect(response.messages[0]?.content).toBe(t("hi", "goodbye"));
  });
});

describe("vendor-events", () => {
  it("marks the check answered, caps the Q&A, and reports hold status", async () => {
    const telephony = new MemoryTelephony();
    const vendor = new VendorCheckManager({
      store: new MemoryVendorStore(),
      telephony,
      vendorQaMaxSeconds: 60,
    });
    const check = await vendor.propose({
      phone,
      query: "दवाई",
      language: "hi",
      userContactId: "contact-1",
      candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
      chosenPlaceId: "p1",
    });
    await vendor.confirm(check.checkId);
    const conversations = new MemoryConversationStore();
    await conversations.put({
      contactId: "contact-1",
      phone,
      language: "hi",
      role: "user",
      fsm: "VENDOR_HOLD",
      checkId: check.checkId,
      history: [],
      lastSpoken: "",
    });
    const armed: number[] = [];
    const deps = {
      vendor,
      conversations,
      engineFor: async () =>
        new TurnEngine({
          llm: new OneToolLlm({
            message: { role: "assistant", content: [] },
            text: "",
            toolUses: [],
          }),
          vendor,
        }),
      armCap: async (_contactId: string, seconds: number) => {
        armed.push(seconds);
      },
      vendorQaMaxSeconds: 60,
      defaultLanguage: "hi" as const,
    };

    const answered = await handleVendorEvent(
      connectEvent("vendor-contact-1", { action: "answered" }, { checkId: check.checkId }),
      deps,
    );
    expect(answered.prompt).toBe(t("hi", "vendorDisclose"));
    expect(armed).toEqual([60]);

    const pending = await handleVendorEvent(connectEvent("contact-1", { action: "status" }), deps);
    expect(pending.status).toBe("pending");

    await vendor.recordAnswers(check.checkId, {
      available: "yes",
      price: "50",
      delivery: "no",
      eta: null,
      notes: "",
      confidence: 0.9,
    });
    const ready = await handleVendorEvent(connectEvent("contact-1", { action: "status" }), deps);
    expect(ready.status).toBe("ready");
    expect(ready.say).toContain(t("hi", "confirmBridge"));
    expect((await conversations.get("contact-1"))?.pending?.type).toBe("bridge_to_vendor");
  });
});

describe("reminders", () => {
  async function scheduled() {
    const store = new MemoryReminderStore();
    const schedules = new MemorySchedulePort();
    const reminders = new ReminderManager({ store, schedules });
    await reminders.confirm({
      phone,
      reminderId: "r1",
      text: "दवाई",
      fireAtUtc: new Date(Date.now() + 60_000).toISOString(),
      language: "hi",
    });
    return { store, schedules, reminders };
  }

  it("places the call through the reminder flow with the spoken prompt", async () => {
    const { store } = await scheduled();
    const placed: Array<Record<string, string>> = [];
    const deps = {
      store,
      startExecution: async () => "arn",
      placeCall: async (input: { to: string; attributes: Record<string, string> }) => {
        placed.push(input.attributes);
        return "reminder-contact-1";
      },
    };
    await runReminderTask({ action: "place_call", phone, reminderId: "r1" }, deps);
    expect(placed[0]).toEqual({
      reminderId: "r1",
      language: "hi",
      prompt: reminderPrompt("hi", "दवाई"),
    });
    expect(reminderPrompt("hi", "दवाई")).toContain("9");
    const row = await store.get(phone, "r1");
    expect(row).toMatchObject({ status: "calling", attempts: 1, contactId: "reminder-contact-1" });

    await runReminderTask({ action: "mark_failed", phone, reminderId: "r1" }, deps);
    expect((await store.get(phone, "r1"))?.status).toBe("failed");
  });

  it("key 1 marks it done and confirms the task; no answer reports unconfirmed", async () => {
    const { store, reminders } = await scheduled();
    await reminders.markCalling(phone, "r1", "reminder-contact-1");
    await reminders.saveTaskToken(phone, "r1", "token-1");
    const completed: Array<{ token?: string; confirmed: boolean }> = [];
    const deps = {
      reminders,
      getTaskToken: async () => (await store.get(phone, "r1"))?.taskToken,
      completeTask: async (token: string | undefined, confirmed: boolean) => {
        completed.push({ token, confirmed });
      },
    };
    const silent = await handleReminderResult(
      connectEvent("reminder-contact-1", { digit: "none" }, { reminderId: "r1" }),
      deps,
    );
    expect(silent.say).toBe(t("hi", "goodbye"));
    const done = await handleReminderResult(
      connectEvent("reminder-contact-1", { digit: "1" }, { reminderId: "r1" }),
      deps,
    );
    expect(done.say).toBe(t("hi", "reminderDone"));
    expect(completed).toEqual([
      { token: "token-1", confirmed: false },
      { token: "token-1", confirmed: true },
    ]);
    expect((await store.get(phone, "r1"))?.status).toBe("done");
  });
});
