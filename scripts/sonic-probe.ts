import { readFileSync } from "node:fs";
import {
  SONIC_INPUT_SAMPLE_RATE,
  SonicSession,
  buildSystemPrompt,
  bytesToPcm16,
  pcm16ToBytes,
  resamplePcm16,
} from "@klikn/agent";
import { loadEnv } from "@klikn/shared";

function readWavPcm(path: string): { pcm: Int16Array; sampleRate: number } {
  const wav = readFileSync(path);
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("sonic-probe expects a PCM WAV file");
  }
  const sampleRate = wav.readUInt32LE(24);
  const bits = wav.readUInt16LE(34);
  const channels = wav.readUInt16LE(22);
  if (bits !== 16 || channels !== 1) {
    throw new Error("sonic-probe expects 16-bit mono PCM");
  }
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === "data") {
      return { pcm: bytesToPcm16(wav.subarray(offset + 8, offset + 8 + size)), sampleRate };
    }
    offset += 8 + size;
  }
  throw new Error("WAV data chunk not found");
}

const wavPath = process.argv[2];
if (!wavPath) {
  console.error("usage: npx tsx scripts/sonic-probe.ts <file.wav>");
  process.exit(1);
}

const env = loadEnv();
const voiceId = env.SONIC_VOICE_ID;
const modelId = env.NOVA_SONIC_MODEL_ID;
const region = env.BEDROCK_REGION;
if (!voiceId || voiceId === "unset") {
  console.error("Set SONIC_VOICE_ID before running the probe.");
  process.exit(1);
}

const { pcm, sampleRate } = readWavPcm(wavPath);
const pcm16k = resamplePcm16(pcm, sampleRate, SONIC_INPUT_SAMPLE_RATE);
const session = new SonicSession({
  region,
  modelId,
  voiceId,
  systemPrompt: buildSystemPrompt("hi"),
});

let outputBytes = 0;
session.on("userTranscript", (text: string) => {
  console.log(`user: ${text}`);
});
session.on("assistantTranscript", (text: string) => {
  console.log(`assistant: ${text}`);
});
session.on("audioOut", (audio: Buffer) => {
  outputBytes += audio.length;
});

await session.start();
const frame = 1024;
for (let offset = 0; offset < pcm16k.length; offset += frame) {
  session.sendAudio(pcm16ToBytes(pcm16k.subarray(offset, offset + frame)));
  await new Promise((resolve) => setTimeout(resolve, 32));
}
await new Promise((resolve) => setTimeout(resolve, 4000));
await session.close();
console.log(`outputAudioBytes=${outputBytes}`);
