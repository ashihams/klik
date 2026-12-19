import { describe, expect, it } from "vitest";
import { VendorCheckManager } from "../src/vendor-check.js";
import { transitionVendor } from "../src/vendor-fsm.js";
import { conferenceTwiml, vendorStreamTwiml, type TwilioPort } from "../src/twilio-port.js";
import { MemoryVendorStore } from "../src/vendor-types.js";
import { vendorSummaryText } from "../src/summary.js";
import { runTool } from "../src/tools.js";

class FakeTwilio implements TwilioPort {
  created: string[] = [];
  updated: Array<{ sid: string; twiml: string }> = [];
  hung: string[] = [];

  async createVendorCall(): Promise<string> {
    const sid = `CA${this.created.length + 1}`;
    this.created.push(sid);
    return sid;
  }

  async updateCallTwiml(callSid: string, twiml: string): Promise<void> {
    this.updated.push({ sid: callSid, twiml });
  }

  async hangup(callSid: string): Promise<void> {
    this.hung.push(callSid);
  }

  async sendSms(): Promise<void> {
    return;
  }
}

describe("stage 5 vendor check", () => {
  it("uses an explicit vendor FSM", () => {
    expect(transitionVendor("PROPOSED", "confirm")).toBe("CONFIRMED");
    expect(transitionVendor("CONFIRMED", "dial")).toBe("DIALING");
    expect(transitionVendor("SUMMARISED", "bridge")).toBe("BRIDGING");
    expect(transitionVendor("BRIDGING", "complete")).toBe("DONE");
  });

  it("does not dial until confirm, then bridges both legs", async () => {
    const twilio = new FakeTwilio();
    const manager = new VendorCheckManager({
      store: new MemoryVendorStore(),
      twilio,
      fromNumber: "+919800000001",
      streamUrl: "wss://voice.example/media",
      statusCallback: "https://api.example/twilio/status",
      maxBridgeSeconds: 120,
      vendorOverride: "+919800000099",
    });
    const proposed = await manager.propose({
      phone: "+919800000002",
      query: "plumber",
      userCallSid: "CAuser",
      candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
      chosenPlaceId: "p1",
    });
    expect(proposed.status).toBe("PROPOSED");
    expect(twilio.created).toHaveLength(0);
    const dialing = await manager.confirm(proposed.checkId);
    expect(dialing.status).toBe("DIALING");
    expect(twilio.created).toHaveLength(1);
    await manager.markAnswered(proposed.checkId);
    const summarised = await manager.recordAnswers(proposed.checkId, {
      available: "yes",
      price: "300",
      delivery: "yes",
      eta: "30 min",
      notes: "",
      confidence: 0.9,
    });
    expect(summarised.status).toBe("SUMMARISED");
    const done = await manager.bridge(proposed.checkId);
    expect(done.status).toBe("DONE");
    expect(twilio.updated).toHaveLength(2);
    expect(twilio.updated[0]?.twiml).toContain("check-");
  });

  it("returns a pending action from propose_vendor_check", async () => {
    const manager = new VendorCheckManager({
      store: new MemoryVendorStore(),
      twilio: new FakeTwilio(),
      fromNumber: "+919800000001",
      streamUrl: "wss://voice.example/media",
      statusCallback: "https://api.example/twilio/status",
      maxBridgeSeconds: 120,
    });
    const result = (await runTool(
      "propose_vendor_check",
      { placeId: "p1" },
      {
        vendor: manager,
        phone: "+919800000002",
        userCallSid: "CAuser",
      },
    )) as { pendingAction: { type: string } };
    expect(result.pendingAction.type).toBe("propose_vendor_check");
  });

  it("builds conference and vendor stream TwiML", () => {
    expect(vendorStreamTwiml("wss://voice.example/media", "abc")).toContain("vendor");
    expect(conferenceTwiml("abc", 120)).toContain("check-abc");
    expect(conferenceTwiml("abc", 120)).toContain('timeLimit="120"');
  });

  it("writes the Hindi shop summary from i18n", () => {
    const text = vendorSummaryText("hi", {
      available: "yes",
      price: "300",
      delivery: "yes",
      eta: null,
      notes: "",
      confidence: 1,
    });
    expect(text).toContain("दुकान ने बताया");
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("hangs up the vendor when the user hangs up mid-check", async () => {
    const twilio = new FakeTwilio();
    const manager = new VendorCheckManager({
      store: new MemoryVendorStore(),
      twilio,
      fromNumber: "+919800000001",
      streamUrl: "wss://voice.example/media",
      statusCallback: "https://api.example/twilio/status",
      maxBridgeSeconds: 120,
      vendorOverride: "+919800000099",
    });
    const proposed = await manager.propose({
      phone: "+919800000002",
      query: "plumber",
      userCallSid: "CAuser",
      candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
      chosenPlaceId: "p1",
    });
    const dialing = await manager.confirm(proposed.checkId);
    await manager.userHungUp(proposed.checkId);
    expect(twilio.hung).toContain(dialing.vendorCallSid);
    expect((await manager.get(proposed.checkId))?.status).toBe("DECLINED");
  });

  it("blocks the sixth vendor check for the same phone in a day", async () => {
    const manager = new VendorCheckManager({
      store: new MemoryVendorStore(),
      twilio: new FakeTwilio(),
      fromNumber: "+919800000001",
      streamUrl: "wss://voice.example/media",
      statusCallback: "https://api.example/twilio/status",
      maxBridgeSeconds: 120,
      vendorOverride: "+919800000099",
      dailyLimit: 5,
    });
    for (let i = 0; i < 5; i += 1) {
      const proposed = await manager.propose({
        phone: "+919800000002",
        query: "plumber",
        userCallSid: `CAuser${i}`,
        candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
        chosenPlaceId: "p1",
      });
      const dialing = await manager.confirm(proposed.checkId);
      await manager.markAnswered(dialing.checkId);
    }
    const sixth = await manager.propose({
      phone: "+919800000002",
      query: "plumber",
      userCallSid: "CAuser6",
      candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
      chosenPlaceId: "p1",
    });
    await expect(manager.confirm(sixth.checkId)).rejects.toThrow(
      "daily vendor check limit reached",
    );
  });
});
