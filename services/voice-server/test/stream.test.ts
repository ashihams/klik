import { describe, expect, it } from "vitest";
import { echoMediaMessage, parseStreamMessage } from "../src/stream.js";
import { streamTwiml } from "../src/twiml.js";

describe("twilio stream", () => {
  it("parses a media event and echoes the payload", () => {
    const payload = Buffer.from([0xff, 0x00]).toString("base64");
    const message = parseStreamMessage(
      JSON.stringify({ event: "media", streamSid: "MZ123", media: { payload } }),
    );
    expect(message.event).toBe("media");
    const echoed = JSON.parse(echoMediaMessage("MZ123", payload)) as {
      media: { payload: string };
    };
    expect(echoed.media.payload).toBe(payload);
  });

  it("builds Connect Stream TwiML", () => {
    const xml = streamTwiml("wss://example.test/media", "+919876543210");
    expect(xml).toContain('<Stream url="wss://example.test/media">');
    expect(xml).toContain('name="from"');
    expect(xml).toContain("+919876543210");
  });
});
