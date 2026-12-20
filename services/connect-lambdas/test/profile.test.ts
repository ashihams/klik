import { describe, expect, it } from "vitest";
import { callerPhone, parseConnectEvent } from "../src/connect-event.js";
import { lookupProfile, type ProfileStore } from "../src/profile.js";

function event(address?: string) {
  return parseConnectEvent({
    Name: "ContactFlowEvent",
    Details: {
      ContactData: {
        ContactId: "c-1",
        Channel: "VOICE",
        CustomerEndpoint: address ? { Address: address, Type: "TELEPHONE_NUMBER" } : null,
        SystemEndpoint: { Address: "+12125550100", Type: "TELEPHONE_NUMBER" },
        Attributes: {},
      },
      Parameters: {},
    },
  });
}

function store(user: unknown, contacts = false): ProfileStore {
  return {
    getUser: async () => user,
    hasContacts: async () => contacts,
  };
}

describe("connect event", () => {
  it("reads the caller from the customer endpoint", () => {
    expect(callerPhone(event("+919876543210"))).toBe("+919876543210");
  });

  it("ignores anonymous or non-E.164 callers", () => {
    expect(callerPhone(event())).toBeUndefined();
    expect(callerPhone(event("anonymous"))).toBeUndefined();
  });
});

describe("profile lookup", () => {
  it("returns flat string attributes for a known caller", async () => {
    const profile = await lookupProfile(
      "+919876543210",
      store(
        {
          phone: "+919876543210",
          name: "Demo",
          language: "hi",
          city: "Jaipur",
          area: "Malviya Nagar",
        },
        true,
      ),
      "hi",
    );
    expect(profile).toEqual({
      known: "true",
      language: "hi",
      name: "Demo",
      city: "Jaipur",
      area: "Malviya Nagar",
      hasContacts: "true",
    });
    expect(Object.values(profile).every((value) => typeof value === "string")).toBe(true);
  });

  it("falls back to the default language for unknown or invalid callers", async () => {
    expect((await lookupProfile("+919876543210", store(undefined), "hi")).known).toBe("false");
    expect((await lookupProfile(undefined, store(undefined), "en")).language).toBe("en");
    expect((await lookupProfile("12345", store({ phone: "12345" }), "hi")).known).toBe("false");
  });
});
