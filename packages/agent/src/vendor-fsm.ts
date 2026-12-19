export const VENDOR_STATES = [
  "PROPOSED",
  "CONFIRMED",
  "DIALING",
  "QA",
  "HOLDING",
  "SUMMARISED",
  "BRIDGING",
  "DONE",
  "FAILED",
  "DECLINED",
] as const;

export type VendorState = (typeof VENDOR_STATES)[number];

export const VENDOR_EVENTS = [
  "confirm",
  "dial",
  "answered",
  "answers_recorded",
  "summarise",
  "bridge",
  "complete",
  "fail",
  "decline",
  "next_candidate",
] as const;

export type VendorEvent = (typeof VENDOR_EVENTS)[number];

const TRANSITIONS: Record<VendorState, Partial<Record<VendorEvent, VendorState>>> = {
  PROPOSED: { confirm: "CONFIRMED", decline: "DECLINED" },
  CONFIRMED: { dial: "DIALING", fail: "FAILED" },
  DIALING: { answered: "QA", fail: "FAILED", decline: "DECLINED" },
  QA: { answers_recorded: "HOLDING", fail: "FAILED", decline: "DECLINED" },
  HOLDING: { summarise: "SUMMARISED", fail: "FAILED", decline: "DECLINED" },
  SUMMARISED: { bridge: "BRIDGING", next_candidate: "CONFIRMED", decline: "DECLINED" },
  BRIDGING: { complete: "DONE", fail: "FAILED" },
  DONE: {},
  FAILED: { next_candidate: "CONFIRMED" },
  DECLINED: {},
};

export function transitionVendor(state: VendorState, event: VendorEvent): VendorState {
  return TRANSITIONS[state][event] ?? state;
}
