import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export class InvalidPhoneError extends Error {
  constructor(message = "Invalid phone number") {
    super(message);
    this.name = "InvalidPhoneError";
  }
}

export function toE164(input: string, defaultCountry: CountryCode = "IN"): string {
  const parsed = parsePhoneNumberFromString(input.trim(), defaultCountry);
  if (!parsed || !parsed.isValid()) {
    throw new InvalidPhoneError();
  }
  return parsed.number;
}

export function isE164(input: string): boolean {
  if (!/^\+[1-9]\d{1,14}$/.test(input)) {
    return false;
  }
  return parsePhoneNumberFromString(input)?.isValid() === true;
}

/**
 * Mask a phone for logs. Country code and the last four digits stay visible:
 * +919876543210 -> +91******3210
 */
export function maskPhone(input: string, defaultCountry: CountryCode = "IN"): string {
  const trimmed = input.trim();
  const parsed = trimmed.startsWith("+")
    ? parsePhoneNumberFromString(trimmed)
    : parsePhoneNumberFromString(trimmed, defaultCountry);

  if (parsed?.countryCallingCode && parsed.nationalNumber) {
    const countryCode = `+${parsed.countryCallingCode}`;
    const national = String(parsed.nationalNumber);
    if (national.length <= 4) {
      return `${countryCode}${"*".repeat(national.length)}`;
    }
    const last4 = national.slice(-4);
    return `${countryCode}${"*".repeat(national.length - 4)}${last4}`;
  }

  const compact = trimmed.replace(/[^\d+]/g, "");
  if (!compact.startsWith("+") || compact.length < 8) {
    return trimmed;
  }
  return `${compact.slice(0, 3)}${"*".repeat(compact.length - 7)}${compact.slice(-4)}`;
}

const E164_IN_TEXT = /\+[1-9]\d{7,14}/g;

export function maskPhonesInText(text: string): string {
  return text.replace(E164_IN_TEXT, (match) => maskPhone(match));
}
