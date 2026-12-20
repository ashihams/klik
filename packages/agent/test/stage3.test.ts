import { describe, expect, it } from "vitest";
import {
  bytesToPcm16,
  pcm16ToBytes,
  sonicPcmToTwilioFrames,
  twilioMulawToSonicPcm,
} from "../src/audio.js";
import { transition } from "../src/fsm.js";
import { turnLatencyEmf } from "../src/metrics.js";
import { buildSystemPrompt, goodbyeCue, greetingCue, navStepCue } from "../src/prompts.js";
import { promptStartEvent } from "../src/sonic-events.js";
import { runTool } from "../src/tools.js";

describe("stage 3 agent", () => {
  it("states the assistant gender in the Hindi prompt", () => {
    const prompt = buildSystemPrompt("hi");
    expect(prompt).toContain("female");
    expect(prompt).toContain("Hindi");
    expect(prompt).toContain("9");
    expect(greetingCue("hi")).toContain("नमस्ते");
    expect(goodbyeCue("hi")).toContain("कॉल बंद");
  });

  it("tells the model to say maps text in Hindi instead of translating it first", () => {
    const prompt = buildSystemPrompt("hi");
    expect(prompt).toContain("Say them to the caller in Hindi");
    expect(prompt).toContain("Keep the proper names");
    expect(buildSystemPrompt("en")).not.toContain("Say them to the caller in Hindi");
    const cue = navStepCue("Turn left onto Calgiri Road 200 m");
    expect(cue).toContain("in Hindi");
    expect(cue).toContain("Turn left onto Calgiri Road 200 m");
  });

  it("uses an explicit FSM table", () => {
    expect(transition("GREETING", "assistant_audio")).toBe("SPEAKING");
    expect(transition("SPEAKING", "barge_in")).toBe("LISTENING");
    expect(transition("LISTENING", "user_speech")).toBe("THINKING");
  });

  it("stubs end_call and rejects unknown tools", async () => {
    expect(await runTool("end_call", {})).toEqual({ ok: true, stub: true });
    expect(await runTool("unknown_tool", {})).toEqual({ ok: false, stub: true });
  });

  it("puts the configured voice id in promptStart", () => {
    const event = promptStartEvent("p1", "kiara", { tools: [] });
    expect(event.event.promptStart.audioOutputConfiguration.voiceId).toBe("kiara");
    expect(event.event.promptStart.audioOutputConfiguration.sampleRateHertz).toBe(24000);
  });

  it("converts Twilio mu-law into 16 kHz PCM and back to 20 ms frames", () => {
    const payload = Buffer.alloc(160, 0xff).toString("base64");
    const sonic = twilioMulawToSonicPcm(payload);
    expect(sonic.length).toBe(160 * 2 * 2);
    const frames = sonicPcmToTwilioFrames(pcm16ToBytes(new Int16Array(240).fill(0)));
    expect(frames.length).toBeGreaterThan(0);
    expect(Buffer.from(frames[0] ?? "", "base64").length).toBe(160);
    expect(bytesToPcm16(pcm16ToBytes(Int16Array.from([1, -2]))).length).toBe(2);
  });

  it("emits TurnLatencyMs as EMF", () => {
    const line = JSON.parse(turnLatencyEmf(321)) as { TurnLatencyMs: number };
    expect(line.TurnLatencyMs).toBe(321);
  });
});
