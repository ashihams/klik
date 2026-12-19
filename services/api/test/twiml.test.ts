import { describe, expect, it } from "vitest";
import { streamTwiml } from "../src/twiml.js";

describe("twilio voice twiml", () => {
  it("returns the Connect Stream document from the spec", () => {
    const xml = streamTwiml("wss://voice.example/media", "+919876543210");
    expect(xml).toContain("<Connect>");
    expect(xml).toContain('<Stream url="wss://voice.example/media">');
    expect(xml).toContain('<Parameter name="from" value="+919876543210"/>');
  });
});
