import { describe, expect, it } from "vitest";
import { MemoryTelephony } from "../src/telephony.js";
import { VENDOR_DIAL_TIMEOUT_MS, VendorCheckManager } from "../src/vendor-check.js";
import { transitionVendor } from "../src/vendor-fsm.js";
import { MemoryVendorStore } from "../src/vendor-types.js";
import { vendorSummaryText } from "../src/summary.js";
import { runTool } from "../src/tools.js";

const user = "+919800000002";
const candidates = [
  { placeId: "p1", name: "Shop", phone: "+919800000003" },
  { placeId: "p2", name: "Shop Two", phone: "+919800000004" },
];
const answers = {
  available: "yes" as const,
  price: "300",
  delivery: "yes" as const,
  eta: "30 min",
  notes: "",
  confidence: 0.9,
};

function setup(options: { override?: string; dailyLimit?: number; now?: () => number } = {}) {
  const telephony = new MemoryTelephony();
  const manager = new VendorCheckManager({
    store: new MemoryVendorStore(),
    telephony,
    vendorQaMaxSeconds: 60,
    vendorOverride: options.override,
    dailyLimit: options.dailyLimit,
    now: options.now,
  });
  const propose = (userContactId = "user-contact") =>
    manager.propose({
      phone: user,
      query: "plumber",
      language: "hi",
      userContactId,
      candidates,
      chosenPlaceId: "p1",
    });
  return { telephony, manager, propose };
}

describe("stage 5 vendor check", () => {
  it("uses an explicit vendor FSM", () => {
    expect(transitionVendor("PROPOSED", "confirm")).toBe("CONFIRMED");
    expect(transitionVendor("CONFIRMED", "dial")).toBe("DIALING");
    expect(transitionVendor("SUMMARISED", "bridge")).toBe("BRIDGING");
    expect(transitionVendor("BRIDGING", "complete")).toBe("DONE");
  });

  it("does not dial until confirm, then returns the shop number for the bridge", async () => {
    const { telephony, manager, propose } = setup({ override: "+919800000099" });
    const proposed = await propose();
    expect(proposed.status).toBe("PROPOSED");
    expect(telephony.started).toHaveLength(0);
    const dialing = await manager.confirm(proposed.checkId);
    expect(dialing.status).toBe("DIALING");
    expect(telephony.started).toEqual([
      { to: "+919800000099", checkId: proposed.checkId, language: "hi" },
    ]);
    await expect(manager.bridge(proposed.checkId)).rejects.toThrow("not ready to bridge");
    await manager.markAnswered(proposed.checkId, "vendor-contact-1");
    const summarised = await manager.recordAnswers(proposed.checkId, answers);
    expect(summarised.status).toBe("SUMMARISED");
    const bridged = await manager.bridge(proposed.checkId);
    expect(bridged.check.status).toBe("DONE");
    expect(bridged.number).toBe("+919800000099");
  });

  it("moves to the next candidate and stops the first shop's call", async () => {
    const { telephony, manager, propose } = setup();
    const proposed = await propose();
    const first = await manager.confirm(proposed.checkId);
    const second = await manager.nextCandidate(proposed.checkId);
    expect(telephony.stopped).toContain(first.vendorContactId);
    expect(second.chosenPlaceId).toBe("p2");
    expect(second.vendorNumber).toBe("+919800000004");
    const none = await manager.nextCandidate(proposed.checkId);
    expect(none.status).toBe("FAILED");
  });

  it("fails a check whose shop does not answer in time", async () => {
    let clock = 1_000_000;
    const { manager, propose } = setup({ now: () => clock });
    const proposed = await propose();
    await manager.confirm(proposed.checkId);
    expect((await manager.expireIfStale(proposed.checkId)).status).toBe("DIALING");
    clock += VENDOR_DIAL_TIMEOUT_MS + 1;
    expect((await manager.expireIfStale(proposed.checkId)).status).toBe("FAILED");
  });

  it("returns a pending action from propose_vendor_check", async () => {
    const { manager } = setup();
    const result = (await runTool(
      "propose_vendor_check",
      { placeId: "p1" },
      {
        vendor: manager,
        phone: user,
        userContactId: "user-contact",
        language: "hi",
        lastCandidates: candidates,
      },
    )) as { pendingAction: { type: string } };
    expect(result.pendingAction.type).toBe("propose_vendor_check");
  });

  it("writes the Hindi shop summary from i18n", () => {
    const text = vendorSummaryText("hi", { ...answers, eta: null, confidence: 1 });
    expect(text).toContain("दुकान ने बताया");
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("hangs up the vendor when the user hangs up mid-check", async () => {
    const { telephony, manager, propose } = setup({ override: "+919800000099" });
    const proposed = await propose();
    const dialing = await manager.confirm(proposed.checkId);
    await manager.userHungUp(proposed.checkId);
    expect(telephony.stopped).toContain(dialing.vendorContactId);
    expect((await manager.get(proposed.checkId))?.status).toBe("DECLINED");
  });

  it("blocks the sixth vendor check for the same phone in a day", async () => {
    const { manager, propose } = setup({ override: "+919800000099", dailyLimit: 5 });
    for (let i = 0; i < 5; i += 1) {
      const proposed = await propose(`user-${i}`);
      const dialing = await manager.confirm(proposed.checkId);
      await manager.markAnswered(dialing.checkId, `vendor-${i}`);
    }
    const sixth = await propose("user-6");
    await expect(manager.confirm(sixth.checkId)).rejects.toThrow(
      "daily vendor check limit reached",
    );
  });
});
