import websocket from "@fastify/websocket";
import { CallSession } from "@klikn/agent";
import { createLogger, loadEnv, maskPhone } from "@klikn/shared";
import Fastify from "fastify";
import twilio from "twilio";
import { loadTwilioAuthToken } from "./secrets.js";
import { echoMediaMessage, frameDelayMs, parseStreamMessage } from "./stream.js";
import { streamTwiml } from "./twiml.js";

const log = createLogger();
let twilioAuthToken: string | undefined;

export async function buildServer() {
  const env = loadEnv();
  twilioAuthToken = await loadTwilioAuthToken();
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
          call = new CallSession({
            language: env.DEFAULT_LANGUAGE,
            region: env.BEDROCK_REGION,
            modelId: env.NOVA_SONIC_MODEL_ID,
            voiceId: env.SONIC_VOICE_ID,
            streamSid: () => streamSid,
            sendJson: (payload) => {
              if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(payload));
            },
          });
          void call.start().catch((error: unknown) => {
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
        call?.onTwilioMedia(message.media.payload);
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
        void call?.close();
      }
    });

    socket.on("close", () => {
      if (timer) clearInterval(timer);
      void call?.close();
    });
  });

  return app;
}

export async function startServer(): Promise<void> {
  const app = await buildServer();
  const port = Number(process.env.PORT ?? "8080");
  await app.listen({ port, host: "0.0.0.0" });
  log.info({ port }, "voice server listening");
}
