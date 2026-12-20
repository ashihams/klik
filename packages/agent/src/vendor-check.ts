import { randomUUID } from "node:crypto";
import { toE164 } from "@klikn/shared";
import { vendorOutcomeEmf } from "./metrics.js";
import { MemoryRateLimiter, type RateLimiter } from "./rate-limit.js";
import type { TelephonyPort } from "./telephony.js";
import { transitionVendor } from "./vendor-fsm.js";
import type { VendorAnswers, VendorCandidate, VendorCheck, VendorStore } from "./vendor-types.js";

/** A shop that does not answer within this window counts as no answer. */
export const VENDOR_DIAL_TIMEOUT_MS = 40_000;

export interface VendorCheckManagerOptions {
  store: VendorStore;
  telephony: TelephonyPort;
  vendorQaMaxSeconds: number;
  vendorOverride?: string;
  dailyLimit?: number;
  rateLimiter?: RateLimiter;
  timeZone?: string;
  now?: () => number;
}

export class VendorCheckManager {
  private readonly daily: RateLimiter;
  private readonly now: () => number;

  constructor(private readonly options: VendorCheckManagerOptions) {
    this.daily = options.rateLimiter ?? new MemoryRateLimiter(options.timeZone ?? "Asia/Kolkata");
    this.now = options.now ?? Date.now;
  }

  async propose(input: {
    phone: string;
    query: string;
    language: "hi" | "en";
    userContactId: string;
    candidates: VendorCandidate[];
    chosenPlaceId: string;
  }): Promise<VendorCheck> {
    const check: VendorCheck = {
      checkId: randomUUID(),
      phone: input.phone,
      query: input.query,
      language: input.language,
      candidates: input.candidates,
      chosenPlaceId: input.chosenPlaceId,
      userContactId: input.userContactId,
      status: "PROPOSED",
      ttl: Math.floor(this.now() / 1000) + 24 * 60 * 60,
    };
    await this.options.store.put(check);
    return check;
  }

  async confirm(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    await this.daily.consume(check.phone, "vendorChecks", this.options.dailyLimit ?? 5);
    check.status = transitionVendor(check.status, "confirm");
    await this.options.store.put(check);
    return this.dial(check);
  }

  async decline(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    check.status = transitionVendor(check.status, "decline");
    await this.options.store.put(check);
    await this.hangUpVendor(check);
    return check;
  }

  async markAnswered(checkId: string, vendorContactId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    check.vendorContactId = vendorContactId;
    check.answeredAt = this.now();
    check.status = transitionVendor(check.status, "answered");
    await this.options.store.put(check);
    return check;
  }

  async recordAnswers(checkId: string, answers: VendorAnswers): Promise<VendorCheck> {
    const check = await this.require(checkId);
    check.answers = answers;
    check.status = transitionVendor(check.status, "answers_recorded");
    check.status = transitionVendor(check.status, "summarise");
    await this.options.store.put(check);
    return check;
  }

  async fail(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    if (check.status === "FAILED" || check.status === "DECLINED" || check.status === "DONE") {
      return check;
    }
    check.status = transitionVendor(check.status, "fail");
    await this.options.store.put(check);
    await this.hangUpVendor(check);
    process.stdout.write(`${vendorOutcomeEmf(false)}\n`);
    return check;
  }

  /**
   * Fails a check whose shop never answered, or whose Q&A ran past the cap.
   * Lambdas hold no timers, so the hold loop calls this on every poll.
   */
  async expireIfStale(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    const now = this.now();
    if (
      check.status === "DIALING" &&
      check.dialedAt &&
      now - check.dialedAt > VENDOR_DIAL_TIMEOUT_MS
    ) {
      return this.fail(checkId);
    }
    const qaLimitMs = (this.options.vendorQaMaxSeconds + 15) * 1000;
    if (
      (check.status === "QA" || check.status === "HOLDING") &&
      check.answeredAt &&
      now - check.answeredAt > qaLimitMs
    ) {
      return this.fail(checkId);
    }
    return check;
  }

  async nextCandidate(checkId: string): Promise<VendorCheck> {
    const check = await this.require(checkId);
    const index = check.candidates.findIndex((item) => item.placeId === check.chosenPlaceId);
    const next = check.candidates[index + 1];
    if (!next) {
      return this.fail(checkId);
    }
    await this.hangUpVendor(check);
    check.chosenPlaceId = next.placeId;
    check.vendorContactId = undefined;
    check.vendorNumber = undefined;
    check.dialedAt = undefined;
    check.answeredAt = undefined;
    check.answers = undefined;
    check.status = transitionVendor(check.status, "next_candidate");
    await this.options.store.put(check);
    return this.dial(check);
  }

  async get(checkId: string): Promise<VendorCheck | undefined> {
    return this.options.store.get(checkId);
  }

  /**
   * Marks the check bridged and returns the shop's number. The contact flow
   * then transfers the caller to that number; Connect places the new leg.
   */
  async bridge(checkId: string): Promise<{ check: VendorCheck; number: string }> {
    const check = await this.require(checkId);
    if (check.status !== "SUMMARISED" || !check.vendorNumber) {
      throw new Error("vendor check is not ready to bridge");
    }
    check.status = transitionVendor(check.status, "bridge");
    check.status = transitionVendor(check.status, "complete");
    await this.options.store.put(check);
    process.stdout.write(`${vendorOutcomeEmf(true)}\n`);
    return { check, number: check.vendorNumber };
  }

  async userHungUp(checkId: string): Promise<void> {
    const check = await this.options.store.get(checkId);
    if (!check) return;
    if (check.status === "DONE" || check.status === "DECLINED" || check.status === "FAILED") return;
    await this.hangUpVendor(check);
    const declined = transitionVendor(check.status, "decline");
    check.status = declined === check.status ? "FAILED" : declined;
    await this.options.store.put(check);
  }

  private async dial(check: VendorCheck): Promise<VendorCheck> {
    const candidate = check.candidates.find((item) => item.placeId === check.chosenPlaceId);
    const rawTo = this.options.vendorOverride || candidate?.phone;
    if (!rawTo) {
      return this.fail(check.checkId);
    }
    const to = toE164(rawTo);
    check.status = transitionVendor(check.status, "dial");
    check.vendorNumber = to;
    check.dialedAt = this.now();
    await this.options.store.put(check);
    try {
      check.vendorContactId = await this.options.telephony.startVendorCall({
        to,
        checkId: check.checkId,
        language: check.language,
      });
    } catch {
      return this.fail(check.checkId);
    }
    await this.options.store.put(check);
    return check;
  }

  private async hangUpVendor(check: VendorCheck): Promise<void> {
    if (!check.vendorContactId) return;
    try {
      await this.options.telephony.stopContact(check.vendorContactId);
    } catch {
      // The vendor may already have hung up; Connect then rejects StopContact.
    }
  }

  private async require(checkId: string): Promise<VendorCheck> {
    const check = await this.options.store.get(checkId);
    if (!check) throw new Error("vendor check not found");
    return check;
  }
}
