import { t } from "@klikn/shared";
import { describe, expect, it } from "vitest";
import { CallGuard } from "../src/call-guard.js";
import { MemoryContactStore, MemoryPinStore, type ContactRecord } from "../src/contact-types.js";
import type { ChatMessage, LlmPort, LlmReply, ToolSpec } from "../src/llm.js";
import { hashPin } from "../src/pin.js";
import { MemoryTelephony } from "../src/telephony.js";
import { newConversation, TurnEngine, type ConversationState } from "../src/turn.js";
import { VendorCheckManager } from "../src/vendor-check.js";
import { MemoryVendorStore } from "../src/vendor-types.js";

const phone = "+919800000010";

const contacts: ContactRecord[] = [
  {
    phone,
    contactId: "daughter",
    name: "Anita",
    aliases: ["बेटी"],
    relation: "daughter",
    number: "+919800000011",
    isEmergency: false,
    source: "seed",
  },
  {
    phone,
    contactId: "emergency",
    name: "Ravi",
    aliases: [],
    relation: "brother",
    number: "+919800000013",
    isEmergency: true,
    source: "seed",
  },
];

type Step = { text: string } | { tool: string; input: unknown };

/** Replays scripted model replies and records what the engine sent. */
class ScriptedLlm implements LlmPort {
  readonly calls: Array<{ system: string; messages: ChatMessage[]; tools: ToolSpec[] }> = [];
  private next = 0;

  constructor(private readonly steps: Step[]) {}

  async converse(input: {
    system: string;
    messages: ChatMessage[];
    tools: ToolSpec[];
  }): Promise<LlmReply> {
    this.calls.push(structuredClone(input));
    const step = this.steps[this.next] ?? { text: "ठीक है।" };
    this.next += 1;
    if ("text" in step) {
      return {
        message: { role: "assistant", content: [{ text: step.text }] },
        text: step.text,
        toolUses: [],
      };
    }
    const use = { toolUseId: `tool-${this.next}`, name: step.tool, input: step.input };
    return {
      message: { role: "assistant", content: [{ toolUse: use }] },
      text: "",
      toolUses: [use],
    };
  }
}

function userState(): ConversationState {
  return newConversation({ contactId: "contact-1", phone, language: "hi", role: "user" });
}

describe("turn engine", () => {
  it("speaks the model's text and keeps history that starts with the caller", async () => {
    const llm = new ScriptedLlm([{ text: "पास में तीन दुकानें हैं। दोहराने के लिए 9 दबाइए।" }]);
    const engine = new TurnEngine({ llm });
    const result = await engine.handle(userState(), { kind: "speech", text: "दवाई की दुकान" });
    expect(result.say).toContain("तीन दुकानें");
    expect(result.action).toEqual({ type: "none" });
    expect(result.state.history[0]).toEqual({ role: "user", content: [{ text: "दवाई की दुकान" }] });
    expect(llm.calls[0]?.system).toContain("female");
    expect(llm.calls[0]?.tools.map((tool) => tool.name)).toContain("call_contact");
  });

  it("never transfers from model output: call_contact waits for key 1", async () => {
    const llm = new ScriptedLlm([{ tool: "call_contact", input: { contactId: "daughter" } }]);
    const engine = new TurnEngine({
      llm,
      contacts: new MemoryContactStore(contacts),
      calls: new CallGuard(),
    });
    const proposed = await engine.handle(userState(), { kind: "speech", text: "बेटी को फ़ोन" });
    expect(proposed.action).toEqual({ type: "none" });
    expect(proposed.state.fsm).toBe("AWAIT_DTMF");
    expect(proposed.state.pending?.type).toBe("call_contact");

    const repeated = await engine.handle(proposed.state, { kind: "dtmf", digits: "9" });
    expect(repeated.say).toContain(proposed.say);
    expect(repeated.action).toEqual({ type: "none" });

    const confirmed = await engine.handle(repeated.state, { kind: "dtmf", digits: "1" });
    expect(confirmed.action).toEqual({
      type: "transfer",
      number: "+919800000011",
      purpose: "contact",
    });
    expect(confirmed.state.fsm).toBe("TRANSFERRING");
  });

  it("declines on key 2 without a transfer", async () => {
    const llm = new ScriptedLlm([{ tool: "call_contact", input: { contactId: "daughter" } }]);
    const engine = new TurnEngine({
      llm,
      contacts: new MemoryContactStore(contacts),
      calls: new CallGuard(),
    });
    const proposed = await engine.handle(userState(), { kind: "speech", text: "बेटी को फ़ोन" });
    const declined = await engine.handle(proposed.state, { kind: "dtmf", digits: "2" });
    expect(declined.action).toEqual({ type: "none" });
    expect(declined.say).toBe(t("hi", "contactDeclined"));
    expect(declined.state.fsm).toBe("LISTENING");
  });

  it("asks for the PIN on emergency via 0, and keeps the PIN out of history", async () => {
    const pins = new MemoryPinStore();
    pins.setPinHash(phone, hashPin(phone, "4321"));
    const engine = new TurnEngine({
      llm: new ScriptedLlm([]),
      contacts: new MemoryContactStore(contacts),
      pins,
      calls: new CallGuard(),
    });
    const offered = await engine.handle(userState(), { kind: "dtmf", digits: "0" });
    expect(offered.state.pending?.type).toBe("emergency");
    const askPin = await engine.handle(offered.state, { kind: "dtmf", digits: "1" });
    expect(askPin.expect).toBe("pin");
    expect(askPin.say).toBe(t("hi", "enterPin"));
    const placed = await engine.handle(askPin.state, { kind: "dtmf", digits: "4321#" });
    expect(placed.action).toEqual({
      type: "transfer",
      number: "+919800000013",
      purpose: "emergency",
    });
    expect(JSON.stringify(placed.state.history)).not.toContain("4321");
  });

  it("holds while the shop answers, then bridges on key 1", async () => {
    const telephony = new MemoryTelephony();
    const vendor = new VendorCheckManager({
      store: new MemoryVendorStore(),
      telephony,
      vendorQaMaxSeconds: 60,
    });
    const state = userState();
    state.lastQuery = "दवाई";
    state.lastCandidates = [{ placeId: "p1", name: "Shop", phone: "+919800000003" }];
    const engine = new TurnEngine({
      llm: new ScriptedLlm([{ tool: "propose_vendor_check", input: { placeId: "p1" } }]),
      vendor,
    });
    const proposed = await engine.handle(state, { kind: "speech", text: "दुकान से पूछो" });
    expect(proposed.state.pending?.type).toBe("propose_vendor_check");
    expect(telephony.started).toHaveLength(0);

    const hold = await engine.handle(proposed.state, { kind: "dtmf", digits: "1" });
    expect(hold.action.type).toBe("hold");
    expect(hold.state.fsm).toBe("VENDOR_HOLD");
    expect(telephony.started).toHaveLength(1);

    const checkId = hold.state.checkId ?? "";
    expect((await engine.vendorUpdate(hold.state)).status).toBe("pending");
    await vendor.markAnswered(checkId, "vendor-contact-1");
    await vendor.recordAnswers(checkId, {
      available: "yes",
      price: "50",
      delivery: "no",
      eta: null,
      notes: "",
      confidence: 0.9,
    });
    const ready = await engine.vendorUpdate(hold.state);
    expect(ready.status).toBe("ready");
    expect(ready.state.fsm).toBe("AWAIT_DTMF");

    const bridged = await engine.handle(ready.state, { kind: "dtmf", digits: "1" });
    expect(bridged.action).toEqual({
      type: "transfer",
      number: "+919800000003",
      purpose: "vendor",
    });
  });

  it("vendor turns record answers with the vendor tools and hang up", async () => {
    const vendor = new VendorCheckManager({
      store: new MemoryVendorStore(),
      telephony: new MemoryTelephony(),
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
    await vendor.markAnswered(check.checkId, "vendor-contact-1");
    const llm = new ScriptedLlm([
      {
        tool: "record_answers",
        input: {
          available: "yes",
          price: "50",
          delivery: "no",
          eta: null,
          notes: "",
          confidence: 0.8,
        },
      },
    ]);
    const engine = new TurnEngine({ llm, vendor, isContactActive: async () => true });
    const state = newConversation({
      contactId: "vendor-contact-1",
      language: "hi",
      role: "vendor",
      checkId: check.checkId,
    });
    const result = await engine.handle(state, { kind: "speech", text: "हाँ है, पचास रुपये" });
    expect(llm.calls[0]?.tools.map((tool) => tool.name)).toEqual(["record_answers"]);
    expect(result.action).toEqual({ type: "hangup" });
    expect((await vendor.get(check.checkId))?.status).toBe("SUMMARISED");
  });

  it("ends the shop call when the customer already hung up", async () => {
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
    const llm = new ScriptedLlm([]);
    const engine = new TurnEngine({ llm, vendor, isContactActive: async () => false });
    const state = newConversation({
      contactId: "vendor-contact-1",
      language: "hi",
      role: "vendor",
      checkId: check.checkId,
    });
    const result = await engine.handle(state, { kind: "speech", text: "हेलो" });
    expect(result.action).toEqual({ type: "hangup" });
    expect(llm.calls).toHaveLength(0);
    expect(telephony.stopped).toContain("vendor-contact-1");
  });
});
