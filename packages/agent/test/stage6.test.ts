import { describe, expect, it } from "vitest";
import { ContactDialer } from "../src/contact-call.js";
import { matchContacts, primaryEmergency } from "../src/contact-match.js";
import { MemoryContactStore, type ContactRecord } from "../src/contact-types.js";
import { dialNumberTwiml, type TwilioPort } from "../src/twilio-port.js";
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

class FakeTwilio implements TwilioPort {
  updated: Array<{ sid: string; twiml: string }> = [];
  texts: string[] = [];

  async createVendorCall(): Promise<string> {
    return "CA1";
  }

  async updateCallTwiml(callSid: string, twiml: string): Promise<void> {
    this.updated.push({ sid: callSid, twiml });
  }

  async hangup(): Promise<void> {
    return;
  }

  async sendSms(input: { body: string }): Promise<void> {
    this.texts.push(input.body);
  }
}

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

  it("dials only through ContactDialer and builds Dial TwiML with an action URL", async () => {
    const twilio = new FakeTwilio();
    const dialer = new ContactDialer({
      twilio,
      fromNumber: "+919800000001",
      actionUrl: "https://api.example/twilio/voice",
    });
    await dialer.dial(phone, "CAuser", "+919800000011");
    expect(twilio.updated[0]?.twiml).toContain("<Dial");
    expect(twilio.updated[0]?.twiml).toContain("https://api.example/twilio/voice");
    expect(dialNumberTwiml("+919800000011", "https://api.example/twilio/voice", 25)).toContain(
      'timeout="25"',
    );
  });

  it("checks a hashed PIN without storing the raw PIN", () => {
    const hashed = hashPin(phone, "1234");
    expect(hashed).not.toContain("1234");
    expect(pinMatches(phone, "1234", hashed)).toBe(true);
    expect(pinMatches(phone, "0000", hashed)).toBe(false);
  });
});
