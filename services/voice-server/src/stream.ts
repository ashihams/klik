import { echoMulawBase64, TWILIO_FRAME_MS } from "@klikn/agent";
import { z } from "zod";

const startSchema = z.object({
  event: z.literal("start"),
  streamSid: z.string().min(1),
  start: z
    .object({
      callSid: z.string().optional(),
      customParameters: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
});

const mediaSchema = z.object({
  event: z.literal("media"),
  streamSid: z.string().min(1),
  media: z.object({
    payload: z.string().min(1),
  }),
});

const simpleSchema = z.object({
  event: z.enum(["connected", "dtmf", "mark", "stop"]),
  streamSid: z.string().optional(),
  dtmf: z
    .object({
      digit: z.string().min(1),
    })
    .optional(),
});

export const streamMessageSchema = z.union([startSchema, mediaSchema, simpleSchema]);

export type StreamMessage = z.infer<typeof streamMessageSchema>;

export function parseStreamMessage(raw: string): StreamMessage {
  return streamMessageSchema.parse(JSON.parse(raw) as unknown);
}

export function echoMediaMessage(streamSid: string, payload: string): string {
  return JSON.stringify({
    event: "media",
    streamSid,
    media: { payload: echoMulawBase64(payload) },
  });
}

export function mediaMessage(streamSid: string, payload: string): string {
  return JSON.stringify({
    event: "media",
    streamSid,
    media: { payload },
  });
}

export function frameDelayMs(): number {
  return TWILIO_FRAME_MS;
}
