import { describe, expect, it } from "vitest";
import { ContactDialer } from "../src/contact-call.js";
import { MemoryPinStore } from "../src/contact-types.js";
import { hashPin } from "../src/pin.js";
import { isPinLocked, PIN_LOCKOUT_FAILURES } from "../src/pin-lock.js";
import { MemoryRateLimiter } from "../src/rate-limit.js";
import { ReminderManager } from "../src/reminder-manager.js";
import { MemoryReminderStore, MemorySchedulePort } from "../src/reminder-types.js";
import type { TwilioPort } from "../src/twilio-port.js";
import { VendorCheckManager } from "../src/vendor-check.js";
import { MemoryVendorStore } from "../src/vendor-types.js";

const phone = "+919800000010";

class FakeTwilio implements TwilioPort {
  async createVendorCall(): Promise<string> {
    return "CA1";
  }
  async updateCallTwiml(): Promise<void> {
    return;
  }
  async hangup(): Promise<void> {
    return;
  }
  async sendSms(): Promise<void> {
    return;
  }
}

describe("stage 10 limits and lockout", () => {
  it("blocks the sixth vendor check for the same phone in a day", async () => {
    const limiter = new MemoryRateLimiter("Asia/Kolkata");
    const manager = new VendorCheckManager({
      store: new MemoryVendorStore(),
      twilio: new FakeTwilio(),
      fromNumber: "+919800000001",
      streamUrl: "wss://voice.example/media",
      statusCallback: "https://api.example/twilio/status",
      maxBridgeSeconds: 120,
      vendorOverride: "+919800000099",
      dailyLimit: 5,
      rateLimiter: limiter,
    });
    for (let i = 0; i < 5; i += 1) {
      const proposed = await manager.propose({
        phone,
        query: "plumber",
        userCallSid: `CAuser${i}`,
        candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
        chosenPlaceId: "p1",
      });
      const dialing = await manager.confirm(proposed.checkId);
      await manager.markAnswered(dialing.checkId);
    }
    const sixth = await manager.propose({
      phone,
      query: "plumber",
      userCallSid: "CAuser6",
      candidates: [{ placeId: "p1", name: "Shop", phone: "+919800000003" }],
      chosenPlaceId: "p1",
    });
    await expect(manager.confirm(sixth.checkId)).rejects.toThrow(
      "daily vendor check limit reached",
    );
  });

  it("blocks reminder and outbound call limits through the shared limiter", async () => {
    const limiter = new MemoryRateLimiter("Asia/Kolkata");
    const reminders = new ReminderManager({
      store: new MemoryReminderStore(),
      schedules: new MemorySchedulePort(),
      dailyLimit: 1,
      rateLimiter: limiter,
    });
    await reminders.confirm({
      phone,
      reminderId: "r1",
      text: "दवाई",
      fireAtUtc: new Date(Date.now() + 60_000).toISOString(),
      language: "hi",
    });
    await expect(
      reminders.confirm({
        phone,
        reminderId: "r2",
        text: "पानी",
        fireAtUtc: new Date(Date.now() + 120_000).toISOString(),
        language: "hi",
      }),
    ).rejects.toThrow("daily reminder limit reached");

    const dialer = new ContactDialer({
      twilio: new FakeTwilio(),
      fromNumber: "+919800000001",
      actionUrl: "https://api.example/twilio/voice",
      dailyLimit: 1,
      rateLimiter: limiter,
    });
    await dialer.dial(phone, "CAuser", "+919800000011");
    await expect(dialer.dial(phone, "CAuser", "+919800000012")).rejects.toThrow(
      "daily outbound call limit reached",
    );
  });

  it("locks the PIN after three failures on the same day", async () => {
    const pins = new MemoryPinStore();
    pins.setPinHash(phone, hashPin(phone, "1234"));
    expect(await pins.isLocked(phone, "Asia/Kolkata")).toBe(false);
    await pins.recordFailure(phone, "Asia/Kolkata");
    await pins.recordFailure(phone, "Asia/Kolkata");
    expect(await pins.recordFailure(phone, "Asia/Kolkata")).toBe(PIN_LOCKOUT_FAILURES);
    expect(await pins.isLocked(phone, "Asia/Kolkata")).toBe(true);
    expect(isPinLocked({ failures: 3, lockDate: "2026-12-19" }, "2026-12-19")).toBe(true);
    await pins.resetFailures(phone);
    expect(await pins.isLocked(phone, "Asia/Kolkata")).toBe(false);
  });
});
