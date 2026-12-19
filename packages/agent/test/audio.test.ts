import { describe, expect, it } from "vitest";
import {
  chunkMulaw,
  decodeMulawSample,
  echoMulawBase64,
  encodeMulawSample,
  resamplePcm16,
} from "../src/audio.js";

describe("g711 mulaw", () => {
  it("matches known mu-law vectors", () => {
    expect(decodeMulawSample(0xff)).toBe(0);
    expect(decodeMulawSample(0x7f)).toBe(-0);
    expect(decodeMulawSample(0x00)).toBe(-32124);
    expect(decodeMulawSample(0x80)).toBe(32124);
  });

  it("round-trips those vectors through the encoder", () => {
    for (const value of [0xff, 0x7f, 0x00, 0x80]) {
      expect(encodeMulawSample(decodeMulawSample(value))).toBe(value);
    }
  });

  it("echoes a base64 mu-law frame", () => {
    const payload = Buffer.from([0xff, 0x00, 0x80, 0x7f]).toString("base64");
    const echoed = Buffer.from(echoMulawBase64(payload), "base64");
    // Int16 PCM cannot keep mu-law negative zero, so 0x7f comes back as 0xff.
    expect([...echoed]).toEqual([0xff, 0x00, 0x80, 0xff]);
  });
});

describe("resampler", () => {
  it("keeps a constant signal and doubles length from 8 kHz to 16 kHz", () => {
    const input = new Int16Array(8).fill(1000);
    const out = resamplePcm16(input, 8000, 16000);
    expect(out.length).toBe(16);
    expect([...out].every((sample) => sample === 1000)).toBe(true);
  });

  it("returns 8 kHz audio from 24 kHz output", () => {
    const input = Int16Array.from({ length: 24 }, (_, index) => index * 100);
    const out = resamplePcm16(input, 24000, 8000);
    expect(out.length).toBe(8);
    expect(out[0]).toBe(0);
  });
});

describe("frame pacing", () => {
  it("splits audio into 160-byte frames and pads the tail with mu-law silence", () => {
    const frames = chunkMulaw(new Uint8Array(200).fill(0x00));
    expect(frames).toHaveLength(2);
    expect(frames[0]?.length).toBe(160);
    expect(frames[1]?.length).toBe(160);
    expect(frames[1]?.[40]).toBe(0xff);
  });
});
