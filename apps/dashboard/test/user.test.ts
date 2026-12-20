import { describe, expect, it } from "vitest";
import {
  accountStepSchema,
  buildUser,
  clearUser,
  fieldErrors,
  hashPin,
  loadUser,
  placeStepSchema,
  planFrom,
  safetyStepSchema,
  saveUser,
  type KeyValueStore,
} from "../src/lib/user";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const account = accountStepSchema.parse({
  name: "Kamla Devi",
  phone: { country: "IN", national: "98765 43210" },
  language: "hi",
});
const place = placeStepSchema.parse({ city: "Jaipur", area: "Malviya Nagar" });
const safety = safetyStepSchema.parse({
  contactName: "Sunita",
  contactRelation: "Daughter",
  contactPhone: { country: "IN", national: "9812345678" },
  pin: "",
});

describe("setup validation", () => {
  it("normalises phone numbers to E.164", () => {
    expect(account.phone).toBe("+919876543210");
    expect(
      accountStepSchema.parse({
        name: "Ann",
        phone: { country: "US", national: "(201) 555-0123" },
        language: "en",
      }).phone,
    ).toBe("+12015550123");
  });

  it("reports one message per field for invalid input", () => {
    const result = accountStepSchema.safeParse({
      name: "K",
      phone: { country: "IN", national: "12" },
      language: "hi",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    const errors = fieldErrors(result.error);
    expect(Object.keys(errors).sort()).toEqual(["name", "phone"]);
  });

  it("accepts an empty PIN or exactly four digits", () => {
    const base = {
      contactName: "Sunita",
      contactRelation: "Daughter",
      contactPhone: { country: "IN", national: "9812345678" },
    };
    expect(safetyStepSchema.safeParse({ ...base, pin: "" }).success).toBe(true);
    expect(safetyStepSchema.safeParse({ ...base, pin: "4821" }).success).toBe(true);
    expect(safetyStepSchema.safeParse({ ...base, pin: "48" }).success).toBe(false);
  });
});

describe("user store", () => {
  it("saves, loads and clears a validated user", () => {
    const store = memoryStore();
    const user = buildUser(
      account,
      place,
      safety,
      null,
      "family",
      new Date("2026-12-20T10:00:00Z"),
    );
    saveUser(user, store);
    expect(loadUser(store)).toEqual(user);
    clearUser(store);
    expect(loadUser(store)).toBeNull();
  });

  it("ignores corrupt or tampered storage", () => {
    const store = memoryStore();
    store.setItem("klikn.user.v1", "{not json");
    expect(loadUser(store)).toBeNull();
    store.setItem("klikn.user.v1", JSON.stringify({ version: 1, phone: "12345" }));
    expect(loadUser(store)).toBeNull();
  });

  it("never stores the PIN itself", async () => {
    const store = memoryStore();
    const pinHash = await hashPin("4821", account.phone);
    saveUser(buildUser(account, place, safety, pinHash, "try"), store);
    const raw = store.data.get("klikn.user.v1") ?? "";
    expect(pinHash).toMatch(/^[0-9a-f]{64}$/);
    expect(raw).not.toContain("4821");
  });

  it("defaults unknown plans to try", () => {
    expect(planFrom("family")).toBe("family");
    expect(planFrom("enterprise")).toBe("try");
    expect(planFrom(null)).toBe("try");
  });
});
