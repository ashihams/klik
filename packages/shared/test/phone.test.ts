import { describe, expect, it } from "vitest";
import { InvalidPhoneError, isE164, maskPhone, maskPhonesInText, toE164 } from "../src/phone.js";

describe("phone", () => {
  it("normalizes an Indian mobile number to E.164", () => {
    expect(toE164("9876543210")).toBe("+919876543210");
    expect(toE164("+91 98765 43210")).toBe("+919876543210");
  });

  it("accepts only valid E.164 numbers", () => {
    expect(isE164("+919876543210")).toBe(true);
    expect(isE164("9876543210")).toBe(false);
    expect(isE164("+910000000000")).toBe(false);
  });

  it("rejects numbers that are not valid", () => {
    expect(() => toE164("123")).toThrow(InvalidPhoneError);
  });

  it("masks the country code and last four digits", () => {
    expect(maskPhone("+919876543210")).toBe("+91******3210");
    expect(maskPhone("9876543210")).toBe("+91******3210");
  });

  it("masks phone numbers embedded in text", () => {
    expect(maskPhonesInText("calling +919876543210 now")).toBe("calling +91******3210 now");
  });
});
