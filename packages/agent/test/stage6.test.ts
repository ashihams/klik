import { describe, expect, it } from "vitest";
import { CallGuard } from "../src/call-guard.js";
import { matchContacts, primaryEmergency } from "../src/contact-match.js";
import { MemoryContactStore, type ContactRecord } from "../src/contact-types.js";
import { hashPin, pinMatches } from "../src/pin.js";
import { runTool } from "../src/tools.js";

const phone = "+919800000010";

const contacts: ContactRecord[] = [
  {
    phone,
    contactId: "daughter",
    name: "Anita",
    aliases: ["अनिता", "बेटी"],
    relation: "daughter",
    number: "+919800000011",
    isEmergency: false,
    source: "seed",
  },
  {
    phone,
    contactId: "son",
    name: "Amit",
    aliases: ["अमित", "बेटा"],
    relation: "son",
    number: "+919800000012",
    isEmergency: false,
    source: "seed",
  },
  {
    phone,
    contactId: "emergency",
    name: "Ravi",
    aliases: ["रवि"],
    relation: "brother",
    number: "+919800000013",
    isEmergency: true,
    source: "seed",
  },
];

describe("stage 6 contacts", () => {
  it("matches Hindi relation beti to the daughter", () => {
    const matches = matchContacts(contacts, "meri beti ko phone lagao", "hi");
    expect(matches[0]?.contactId).toBe("daughter");
  });

  it("matches English daughter and a Devanagari alias", () => {
    expect(matchContacts(contacts, "call my daughter", "en")[0]?.contactId).toBe("daughter");
    expect(matchContacts(contacts, "अनिता", "hi")[0]?.contactId).toBe("daughter");
  });

  it("returns a pending action from call_contact and does not dial", async () => {
    const store = new MemoryContactStore(contacts);
    const result = (await runTool(
      "call_contact",
      { contactId: "daughter" },
      { contacts: store, phone },
    )) as { pendingAction: { type: string; contactId: string } };
    expect(result.pendingAction.type).toBe("call_contact");
    expect(result.pendingAction.contactId).toBe("daughter");
  });

  it("finds the primary emergency contact", () => {
    expect(primaryEmergency(contacts)?.contactId).toBe("emergency");
  });

  it("approves a transfer only through CallGuard, in E.164", async () => {
    const guard = new CallGuard();
    expect(await guard.approve(phone, "098000 00011")).toBe("+919800000011");
    await expect(guard.approve(phone, "not a number")).rejects.toThrow();
  });

  it("checks a hashed PIN without storing the raw PIN", () => {
    const hashed = hashPin(phone, "1234");
    expect(hashed).not.toContain("1234");
    expect(pinMatches(phone, "1234", hashed)).toBe(true);
    expect(pinMatches(phone, "0000", hashed)).toBe(false);
  });
});
