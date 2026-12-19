import websocket from "@fastify/websocket";
import {
  activeCallsEmf,
  CallSession,
  ContactDialer,
  NavManager,
  ReminderManager,
  ReminderSession,
  VendorCheckManager,
  type RateLimiter,
} from "@klikn/agent";
import { createMapsProvider, TranslateHelper, type MapsRuntime } from "@klikn/maps";
import { createLogger, loadEnv, maskPhone } from "@klikn/shared";
import Fastify from "fastify";
import twilio from "twilio";
import { createContactStore, createPinStore } from "./contact-store.js";
import { VendorHub } from "./hub.js";
import { loadPlaceBias } from "./profile.js";
import { loadMapsGoogleKey, loadTwilioAccountSid, loadTwilioAuthToken } from "./secrets.js";
import { startStatusConsumer } from "./sqs.js";
import { echoMediaMessage, frameDelayMs, parseStreamMessage } from "./stream.js";
import { TwilioRest } from "./twilio-rest.js";
import { streamTwiml } from "./twiml.js";
import { createNavStore } from "./nav-store.js";
import { createRateLimiter } from "./rate-limit.js";
import { createCallSessionStore, createReminderStore } from "./reminder-store.js";
import { createSchedulePort } from "./schedule-client.js";
import { completeReminderTask } from "./task-token.js";
import { createVendorStore } from "./vendor-store.js";

const log = createLogger();
let twilioAuthToken: string | undefined;

export async function buildServer() {
  const env = loadEnv();
  twilioAuthToken = await loadTwilioAuthToken();
  const accountSid = await loadTwilioAccountSid();
  const googleKey = await loadMapsGoogleKey();
  const rateLimiter = createRateLimiter(env.DEFAULT_TIMEZONE);
  const hub = createHub(env, accountSid, twilioAuthToken, rateLimiter);
  const contacts = createContactStore();
  const pins = createPinStore();
  const dialer = createDialer(env, accountSid, twilioAuthToken, rateLimiter);
  const reminderStore = createReminderStore();
  const callSessions = createCallSessionStore();
  const reminders = new ReminderManager({
    store: reminderStore,
    schedules: createSchedulePort(),
    timeZone: env.DEFAULT_TIMEZONE,
    dailyLimit: env.DAILY_REMINDER_LIMIT,
    rateLimiter,
  });
  let activeCalls = 0;
  if (hub && env.CALL_EVENTS_QUEUE_URL && process.env.NODE_ENV !== "test") {
    startStatusConsumer(hub, env.CALL_EVENTS_QUEUE_URL, env.APP_REGION);
  }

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

  app.get("/media", { websocket: true }, (socket, request) => {
    const query = request.query as { role?: string; checkId?: string };
    let streamSid = "";
    let pending: string[] = [];
    let timer: NodeJS.Timeout | undefined;
    let call: CallSession | undefined;
    let vendorSession:
      { onTwilioMedia: (payload: string) => void; close: () => Promise<void> } | undefined;
    let reminderSession: ReminderSession | undefined;
    let vendorMedia: ((payload: string) => void) | undefined;
    let reminderMedia: ((payload: string) => void) | undefined;
    let pendingMedia: string[] = [];
    let counted = false;

    const emitActiveCalls = () => {
      process.stdout.write(`${activeCallsEmf(activeCalls)}\n`);
    };
    const countCall = () => {
      if (counted) return;
      counted = true;
      activeCalls += 1;
      emitActiveCalls();
    };
    const releaseCall = () => {
      if (!counted) return;
      counted = false;
      activeCalls = Math.max(0, activeCalls - 1);
      emitActiveCalls();
    };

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
        const role = message.start?.customParameters?.role ?? query.role ?? "user";
        const checkId = message.start?.customParameters?.checkId ?? query.checkId;
        const reminderId = message.start?.customParameters?.reminderId;
        const callSid = message.start?.callSid ?? "";
        log.info({ from: from ? maskPhone(from) : "unknown", role }, "media stream started");
        countCall();
        if (env.ECHO_MODE !== "1") {
          if (role === "reminder" && reminderId) {
            void startReminder(callSid, reminderId).catch((error: unknown) => {
              log.error(
                { err: error instanceof Error ? error.message : "reminder start failed" },
                "reminder session failed",
              );
            });
          } else if (role === "vendor" && checkId && hub) {
            void hub
              .onVendorStream({
                checkId,
                streamSid: () => streamSid,
                sendJson: (payload) => {
                  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(payload));
                },
              })
              .then((session) => {
                vendorSession = session;
                vendorMedia = (payload) => session.onTwilioMedia(payload);
                for (const payload of pendingMedia) session.onTwilioMedia(payload);
                pendingMedia = [];
              })
              .catch((error: unknown) => {
                log.error(
                  { err: error instanceof Error ? error.message : "vendor start failed" },
                  "vendor session failed",
                );
              });
          } else {
            void startCall(from, callSid).catch((error: unknown) => {
              log.error(
                { err: error instanceof Error ? error.message : "sonic start failed" },
                "Bedrock sonic session failed",
              );
            });
          }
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
        } else if (vendorMedia) {
          vendorMedia(message.media.payload);
        } else if (reminderMedia) {
          reminderMedia(message.media.payload);
        } else {
          pendingMedia.push(message.media.payload);
        }
        return;
      }

      if (message.event === "dtmf") {
        const digit = message.dtmf?.digit ?? "";
        log.info({ event: "dtmf" }, "dtmf received");
        if (digit) {
          if (reminderSession) void reminderSession.onDtmf(digit);
          else void call?.onDtmf(digit);
        }
        return;
      }

      if (message.event === "stop") {
        log.info("media stream stopped");
        if (timer) clearInterval(timer);
        pending = [];
        pendingMedia = [];
        void call?.close();
        void vendorSession?.close();
        void reminderSession?.close();
        releaseCall();
      }
    });

    socket.on("close", () => {
      if (timer) clearInterval(timer);
      void call?.close();
      void vendorSession?.close();
      void reminderSession?.close();
      releaseCall();
    });

    async function startReminder(callSid: string, reminderId: string): Promise<void> {
      const mapped = callSid ? await callSessions.get(callSid) : undefined;
      const phone = mapped?.phone;
      if (!phone) {
        log.error("reminder call session missing");
        return;
      }
      const reminder = await reminderStore.get(phone, reminderId);
      if (!reminder) {
        log.error("reminder row missing");
        return;
      }
      reminderSession = new ReminderSession({
        language: reminder.language,
        region: env.BEDROCK_REGION,
        modelId: env.NOVA_SONIC_MODEL_ID,
        voiceId: env.SONIC_VOICE_ID,
        phone,
        reminderId,
        text: reminder.text,
        reminders,
        getTaskToken: async () => (await reminderStore.get(phone, reminderId))?.taskToken,
        completeTask: async (taskToken, confirmed) => {
          await completeReminderTask(taskToken, confirmed);
        },
        streamSid: () => streamSid,
        sendJson: (payload) => {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(payload));
        },
      });
      reminderMedia = (payload) => reminderSession?.onTwilioMedia(payload);
      await reminderSession.start();
      for (const payload of pendingMedia) {
        reminderSession.onTwilioMedia(payload);
      }
      pendingMedia = [];
    }

    async function startCall(from: string | undefined, callSid: string): Promise<void> {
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
        nav: maps
          ? new NavManager({
              store: createNavStore(),
              maps,
              language: env.DEFAULT_LANGUAGE,
              offRouteMeters: env.NAV_OFF_ROUTE_METERS,
            })
          : undefined,
        vendor: hub?.manager,
        contacts,
        pins,
        dialer,
        reminders,
        phone: from,
        userCallSid: callSid,
        streamSid: () => streamSid,
        sendJson: (payload) => {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(payload));
        },
      });
      if (callSid && hub) hub.registerUser(callSid, call);
      await call.start();
      for (const payload of pendingMedia) {
        call.onTwilioMedia(payload);
      }
      pendingMedia = [];
    }
  });

  return app;
}

function createDialer(
  env: ReturnType<typeof loadEnv>,
  accountSid: string | undefined,
  authToken: string | undefined,
  rateLimiter: RateLimiter,
): ContactDialer | undefined {
  if (!accountSid || !authToken || !env.TWILIO_FROM_NUMBER || !env.PUBLIC_API_URL) {
    return undefined;
  }
  return new ContactDialer({
    twilio: new TwilioRest(accountSid, authToken),
    fromNumber: env.TWILIO_FROM_NUMBER,
    actionUrl: `${env.PUBLIC_API_URL}/twilio/voice`,
    dailyLimit: env.DAILY_OUTBOUND_CALL_LIMIT,
    rateLimiter,
    timeZone: env.DEFAULT_TIMEZONE,
  });
}

function createHub(
  env: ReturnType<typeof loadEnv>,
  accountSid: string | undefined,
  authToken: string | undefined,
  rateLimiter: RateLimiter,
): VendorHub | undefined {
  if (!accountSid || !authToken || !env.TWILIO_FROM_NUMBER || !env.PUBLIC_VOICE_WSS_URL) {
    return undefined;
  }
  const holder: { hub?: VendorHub } = {};
  const manager = new VendorCheckManager({
    store: createVendorStore(),
    twilio: new TwilioRest(accountSid, authToken),
    fromNumber: env.TWILIO_FROM_NUMBER,
    streamUrl: env.PUBLIC_VOICE_WSS_URL,
    statusCallback: `${env.PUBLIC_API_URL ?? ""}/twilio/status`,
    maxBridgeSeconds: env.DEMO_MAX_BRIDGE_SECONDS,
    vendorOverride: env.VENDOR_NUMBER_OVERRIDE,
    dailyLimit: env.DAILY_VENDOR_CHECK_LIMIT,
    rateLimiter,
    timeZone: env.DEFAULT_TIMEZONE,
    onFailed: async (check) => {
      await holder.hub?.users.get(check.userCallSid)?.speakNoAnswer();
    },
  });
  holder.hub = new VendorHub(manager, {
    region: env.BEDROCK_REGION,
    modelId: env.NOVA_SONIC_MODEL_ID,
    voiceId: env.SONIC_VOICE_ID,
    maxSeconds: env.VENDOR_QA_MAX_SECONDS,
  });
  return holder.hub;
}

export async function startServer(): Promise<void> {
  const app = await buildServer();
  const port = Number(process.env.PORT ?? "8080");
  await app.listen({ port, host: "0.0.0.0" });
  log.info({ port }, "voice server listening");
}
