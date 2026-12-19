/** Twilio Media Streams: G.711 mu-law, 8 kHz, mono, 20 ms frames. */
export const TWILIO_SAMPLE_RATE = 8000;
export const TWILIO_FRAME_MS = 20;
export const TWILIO_FRAME_BYTES = 160;

/**
 * Nova 2 Sonic getting-started rates.
 * https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-getting-started.html
 * The input-events guide also allows 8000, 16000, or 24000.
 */
export const SONIC_INPUT_SAMPLE_RATE = 16000;
export const SONIC_OUTPUT_SAMPLE_RATE = 24000;

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32635;

export function decodeMulawSample(value: number): number {
  const muLaw = ~value & 0xff;
  const sign = muLaw & 0x80;
  const exponent = (muLaw >> 4) & 0x07;
  const mantissa = muLaw & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  return sign !== 0 ? -sample : sample;
}

export function encodeMulawSample(sample: number): number {
  let pcm = Math.max(-MULAW_CLIP, Math.min(MULAW_CLIP, sample));
  const sign = pcm < 0 || Object.is(pcm, -0) ? 0x80 : 0;
  if (pcm < 0) pcm = -pcm;
  pcm += MULAW_BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (pcm & mask) === 0 && exponent > 0; mask >>= 1) {
    exponent -= 1;
  }
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

export function decodeMulaw(input: Uint8Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    out[i] = decodeMulawSample(input[i] ?? 0);
  }
  return out;
}

export function encodeMulaw(input: Int16Array): Uint8Array {
  const out = new Uint8Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    out[i] = encodeMulawSample(input[i] ?? 0);
  }
  return out;
}

export function resamplePcm16(input: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate <= 0 || toRate <= 0) {
    throw new Error("Sample rates must be positive");
  }
  if (fromRate === toRate || input.length === 0) {
    return Int16Array.from(input);
  }
  const outLength = Math.max(1, Math.round((input.length * toRate) / fromRate));
  const out = new Int16Array(outLength);
  const ratio = (input.length - 1) / Math.max(1, outLength - 1);
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(input.length - 1, left + 1);
    const frac = position - left;
    const sample = (input[left] ?? 0) * (1 - frac) + (input[right] ?? 0) * frac;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(sample)));
  }
  return out;
}

export function chunkMulaw(input: Uint8Array, frameBytes = TWILIO_FRAME_BYTES): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (let offset = 0; offset < input.length; offset += frameBytes) {
    const frame = new Uint8Array(frameBytes);
    frame.fill(0xff);
    frame.set(input.subarray(offset, offset + frameBytes));
    frames.push(frame);
  }
  return frames;
}

export function echoMulawBase64(payload: string): string {
  const mulaw = Buffer.from(payload, "base64");
  const pcm = decodeMulaw(mulaw);
  return Buffer.from(encodeMulaw(pcm)).toString("base64");
}

export function pcm16ToBytes(pcm: Int16Array): Buffer {
  const out = Buffer.alloc(pcm.length * 2);
  for (let i = 0; i < pcm.length; i += 1) {
    out.writeInt16LE(pcm[i] ?? 0, i * 2);
  }
  return out;
}

export function bytesToPcm16(bytes: Uint8Array): Int16Array {
  const length = Math.floor(bytes.length / 2);
  const out = new Int16Array(length);
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < length; i += 1) {
    out[i] = view.readInt16LE(i * 2);
  }
  return out;
}

export function twilioMulawToSonicPcm(payload: string): Buffer {
  const pcm8k = decodeMulaw(Buffer.from(payload, "base64"));
  return pcm16ToBytes(resamplePcm16(pcm8k, TWILIO_SAMPLE_RATE, SONIC_INPUT_SAMPLE_RATE));
}

export function sonicPcmToTwilioFrames(pcmBytes: Uint8Array): string[] {
  const pcm24k = bytesToPcm16(pcmBytes);
  const pcm8k = resamplePcm16(pcm24k, SONIC_OUTPUT_SAMPLE_RATE, TWILIO_SAMPLE_RATE);
  return chunkMulaw(encodeMulaw(pcm8k)).map((frame) => Buffer.from(frame).toString("base64"));
}
