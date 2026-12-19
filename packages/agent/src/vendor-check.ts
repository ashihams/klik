import { randomUUID } from "node:crypto";
import { toE164 } from "@klikn/shared";
import { vendorOutcomeEmf } from "./metrics.js";
import { MemoryRateLimiter, type RateLimiter } from "./rate-limit.js";
import { conferenceTwiml, type TwilioPort } from "./twilio-port.js";
import { transitionVendor } from "./vendor-fsm.js";
import type { VendorAnswers, VendorCandidate, VendorCheck, VendorStore } from "./vendor-types.js";

export interface VendorCheckManagerOptions {
  store: VendorStore;
  twilio: TwilioPort;
  fromNumber: string;
  streamUrl: string;
  statusCallback: string;
  maxBridgeSeconds: number;
  vendorOverride?: string;
  dailyLimit?: number;
  rateLimiter?: RateLimiter;
  timeZone?: string;
  onFailed?: (check: VendorCheck) => void | Promise<void>;
}

export class VendorCheckManager {
  private readonly daily: RateLimiter;
  private readonly dialTimers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly options: VendorCheckManagerOptions) {
    this.daily = options.rateLimiter ?? new MemoryRateLimiter(options.timeZone ?? "Asia/Kolkata");
  }

  async propose(input: {
    phone: string;
    query: string;
    userCallSid: string;
    candidates: VendorCandidate[];
    chosenPlaceId: string;
  }): Promise<VendorCheck> {
    const check: VendorCheck = {
      checkId: randomUUID(),
      phone: input.phone,
      query: input.query,
      candidates: input.candidates,
      chosenPlaceId: input.chosenPlaceId,
      userCallSid: input.userCallSid,
      status: "PROPOSED",
      redials: 0,
      ttl: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
    };
    await this.options.store.put(check);
    return check;
  }

  async confirm(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    await this.assertDailyLimit(check.phone);
    check.status = transitionVendor(check.status, "confirm");
    await this.options.store.put(check);
    return this.dial(check);
  }

  async decline(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    this.clearDialTimer(checkId);
    check.status = transitionVendor(check.status, "decline");
    await this.options.store.put(check);
    if (check.vendorCallSid) {
      await this.options.twilio.hangup(check.vendorCallSid);
    }
    return check;
  }

  async markAnswered(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    this.clearDialTimer(checkId);
    check.status = transitionVendor(check.status, "answered");
    await this.options.store.put(check);
    return check;
  }

  async recordAnswers(checkId: string, answers: VendorAnswers): Promise<VendorCheck> {
    const check = await this.require(checkId);
    check.answers = answers;
    check.status = transitionVendor(check.status, "answers_recorded");
    await this.options.store.put(check);
    check.status = transitionVendor(check.status, "summarise");
    await this.options.store.put(check);
    return check;
  }

  async fail(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    this.clearDialTimer(checkId);
    if (check.status === "FAILED" || check.status === "DECLINED" || check.status === "DONE") {
      return check;
    }
    check.status = transitionVendor(check.status, "fail");
    await this.options.store.put(check);
    if (check.vendorCallSid) {
      await this.options.twilio.hangup(check.vendorCallSid);
    }
    process.stdout.write(`${vendorOutcomeEmf(false)}\n`);
    await this.options.onFailed?.(check);
    return check;
  }

  async nextCandidate(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    const index = check.candidates.findIndex((item) => item.placeId === check.chosenPlaceId);
    const next = check.candidates[index + 1];
    if (!next) {
      return this.fail(checkId);
    }
    if (check.vendorCallSid) {
      await this.options.twilio.hangup(check.vendorCallSid);
    }
    check.chosenPlaceId = next.placeId;
    check.vendorCallSid = undefined;
    check.answers = undefined;
    check.status = transitionVendor(check.status, "next_candidate");
    await this.options.store.put(check);
    return this.dial(check);
  }

  async get(checkId: string): Promise<VendorCheck | undefined> {
    return this.options.store.get(checkId);
  }

  async bridge(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    if (check.status !== "SUMMARISED") {
      throw new Error("vendor check is not ready to bridge");
    }
    check.status = transitionVendor(check.status, "bridge");
    await this.options.store.put(check);
    const twiml = conferenceTwiml(check.checkId, this.options.maxBridgeSeconds);
    await this.options.twilio.updateCallTwiml(check.userCallSid, twiml);
    if (check.vendorCallSid) {
      await this.options.twilio.updateCallTwiml(check.vendorCallSid, twiml);
    }
    check.status = transitionVendor(check.status, "complete");
    await this.options.store.put(check);
    process.stdout.write(`${vendorOutcomeEmf(true)}\n`);
    return check;
  }

  async vendorDropped(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    if (
      check.status !== "QA" &&
      check.status !== "HOLDING" &&
      check.status !== "SUMMARISED" &&
      check.status !== "BRIDGING"
    ) {
      return this.fail(checkId);
    }
    if (check.redials >= 1) {
      return this.fail(checkId);
    }
    check.redials += 1;
    await this.options.store.put(check);
    const intoConference = check.status === "BRIDGING";
    const redialed = await this.dial(check, intoConference);
    if (intoConference) {
      const twiml = conferenceTwiml(check.checkId, this.options.maxBridgeSeconds);
      await this.options.twilio.updateCallTwiml(check.userCallSid, twiml);
    }
    return redialed;
  }

  async getByVendorCallSid(callSid: string): Promise<VendorCheck | undefined> {
    return this.options.store.getByVendorCallSid(callSid);
  }

  async userHungUp(checkId: string): Promise<void> {
    const check = await this.options.store.get(checkId);
    if (!check) return;
    if (check.status === "DONE" || check.status === "DECLINED" || check.status === "FAILED") return;
    this.clearDialTimer(checkId);
    if (check.vendorCallSid) {
      await this.options.twilio.hangup(check.vendorCallSid);
    }
    const declined = transitionVendor(check.status, "decline");
    check.status = declined === check.status ? "FAILED" : declined;
    await this.options.store.put(check);
  }

  private async dial(check: VendorCheck, intoConference = false): Promise<VendorCheck> {
    const candidate = check.candidates.find((item) => item.placeId === check.chosenPlaceId);
    const rawTo = this.options.vendorOverride || candidate?.phone;
    if (!rawTo) {
      return this.fail(check.checkId);
    }
    const to = toE164(rawTo);
    check.status = intoConference ? check.status : transitionVendor(check.status, "dial");
    const streamUrl = withQuery(this.options.streamUrl, {
      role: "vendor",
      checkId: check.checkId,
    });
    check.vendorCallSid = await this.options.twilio.createVendorCall({
      to,
      from: toE164(this.options.fromNumber),
      streamUrl,
      checkId: check.checkId,
      statusCallback: this.options.statusCallback,
      timeoutSec: 25,
    });
    await this.options.store.put(check);
    if (!intoConference) {
      this.armDialTimer(check.checkId);
    }
    if (intoConference && check.vendorCallSid) {
      await this.options.twilio.updateCallTwiml(
        check.vendorCallSid,
        conferenceTwiml(check.checkId, this.options.maxBridgeSeconds),
      );
    }
    return check;
  }

  private async require(checkId: string): Promise<VendorCheck> {
    const check = await this.options.store.get(checkId);
    if (!check) throw new Error("vendor check not found");
    return check;
  }

  private async assertDailyLimit(phone: string): Promise<void> {
    await this.daily.consume(phone, "vendorChecks", this.options.dailyLimit ?? 5);
  }

  private armDialTimer(checkId: string): void {
    this.clearDialTimer(checkId);
    const timer = setTimeout(() => {
      void this.require(checkId)
        .then((check) => {
          if (check.status === "DIALING") {
            return this.fail(checkId);
          }
          return undefined;
        })
        .catch(() => undefined);
    }, 25_000);
    timer.unref();
    this.dialTimers.set(checkId, timer);
  }

  private clearDialTimer(checkId: string): void {
    const timer = this.dialTimers.get(checkId);
    if (timer) clearTimeout(timer);
    this.dialTimers.delete(checkId);
  }
}

function withQuery(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}
