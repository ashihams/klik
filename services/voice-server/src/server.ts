import websocket from "@fastify/websocket";
import { CallSession } from "@klikn/agent";
import { createMapsProvider, TranslateHelper, type MapsRuntime } from "@klikn/maps";
import { createLogger, loadEnv, maskPhone } from "@klikn/shared";
import Fastify from "fastify";
import twilio from "twilio";
import { loadPlaceBias } from "./profile.js";
import { loadMapsGoogleKey, loadTwilioAuthToken } from "./secrets.js";
import { echoMediaMessage, frameDelayMs, parseStreamMessage } from "./stream.js";
import { streamTwiml } from "./twiml.js";

const log = createLogger();
let twilioAuthToken: string | undefined;

export async function buildServer() {
  const env = loadEnv();
  twilioAuthToken = await loadTwilioAuthToken();
  const googleKey = await loadMapsGoogleKey();
  const app = Fastify({ logger: false });
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(String(body)).entries()));
    },
  );
  await app.register(websocket);

  app.get("/healthz", async () => ({ ok: true }));

  app.post("/twilio/voice", async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, string>;
    const signature = request.headers["x-twilio-signature"];
    const token = twilioAuthToken;
    const publicUrl = env.PUBLIC_API_URL;
    if (!token || !publicUrl || typeof signature !== "string") {
      return reply.code(403).send("forbidden");
    }
    const valid = twilio.validateRequest(token, signature, `${publicUrl}/twilio/voice`, body);
    if (!valid) {
      return reply.code(403).send("forbidden");
    }
    const from = typeof body.From === "string" ? body.From : "";
    const streamUrl = env.PUBLIC_VOICE_WSS_URL;
    if (!streamUrl) {
      return reply.code(500).send("missing stream url");
    }
    log.info({ from: from ? maskPhone(from) : "unknown" }, "local voice webhook");
    return reply.type("text/xml").send(streamTwiml(streamUrl, from));
  });

  app.get("/media", { websocket: true }, (socket) => {
    let streamSid = "";
    let pending: string[] = [];
    let timer: NodeJS.Timeout | undefined;
    let call: CallSession | undefined;
    let pendingMedia: string[] = [];

    const flush = () => {
      const next = pending.shift();
      if (!next || socket.readyState !== socket.OPEN) return;
      socket.send(next);
    };

    socket.on("message", (raw: { toString(): string }) => {
      let message;
      try {
        message = parseStreamMessage(raw.toString());
      } catch (error) {
        log.error(
          { err: error instanceof Error ? error.message : "invalid" },
          "bad stream message",
        );
        return;
      }

      if (message.event === "start") {
        streamSid = message.streamSid;
        const from = message.start?.customParameters?.from;
        log.info({ from: from ? maskPhone(from) : "unknown" }, "media stream started");
        if (env.ECHO_MODE !== "1") {
          void startCall(from).catch((error: unknown) => {
            log.error(
              { err: error instanceof Error ? error.message : "sonic start failed" },
              "sonic session failed",
            );
          });
        }
        return;
      }

      if (message.event === "media" && streamSid) {
        if (env.ECHO_MODE === "1") {
          pending.push(echoMediaMessage(streamSid, message.media.payload));
          if (!timer) {
            flush();
            timer = setInterval(flush, frameDelayMs());
          }
          return;
        }
        if (call) {
          call.onTwilioMedia(message.media.payload);
        } else {
          pendingMedia.push(message.media.payload);
        }
        return;
      }

      if (message.event === "dtmf") {
        const digit = message.dtmf?.digit ?? "";
        log.info({ event: "dtmf" }, "dtmf received");
        if (digit) void call?.onDtmf(digit);
        return;
      }

      if (message.event === "stop") {
        log.info("media stream stopped");
        if (timer) clearInterval(timer);
        pending = [];
        pendingMedia = [];
        void call?.close();
      }
    });

    socket.on("close", () => {
      if (timer) clearInterval(timer);
      void call?.close();
    });

    async function startCall(from: string | undefined): Promise<void> {
      const bias = await loadPlaceBias(from);
      let maps: MapsRuntime | undefined;
      try {
        maps = {
          provider: createMapsProvider({
            provider: env.MAPS_PROVIDER,
            region: env.APP_REGION,
            googleKey,
          }),
          translate: new TranslateHelper(env.APP_REGION),
          language: env.DEFAULT_LANGUAGE,
          bias,
        };
      } catch (error) {
        log.error(
          { err: error instanceof Error ? error.message : "maps unavailable" },
          "maps provider failed",
        );
      }
      call = new CallSession({
        language: env.DEFAULT_LANGUAGE,
        region: env.BEDROCK_REGION,
        modelId: env.NOVA_SONIC_MODEL_ID,
        voiceId: env.SONIC_VOICE_ID,
        maps,
        streamSid: () => streamSid,
        sendJson: (payload) => {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(payload));
        },
      });
      await call.start();
      for (const payload of pendingMedia) {
        call.onTwilioMedia(payload);
      }
      pendingMedia = [];
    }
  });

  return app;
}

export async function startServer(): Promise<void> {
  const app = await buildServer();
  const port = Number(process.env.PORT ?? "8080");
  await app.listen({ port, host: "0.0.0.0" });
  log.info({ port }, "voice server listening");
}
