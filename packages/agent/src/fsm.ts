export const CALL_STATES = [
  "LISTENING",
  "AWAIT_DTMF",
  "AWAIT_PIN",
  "VENDOR_HOLD",
  "TRANSFERRING",
  "ENDED",
] as const;

export type CallState = (typeof CALL_STATES)[number];

export const CALL_EVENTS = [
  "pending_proposed",
  "dtmf_done",
  "pin_requested",
  "pin_done",
  "vendor_dialed",
  "vendor_ready",
  "vendor_failed",
  "transfer",
  "transfer_failed",
  "hangup",
] as const;

export type CallEvent = (typeof CALL_EVENTS)[number];

const TRANSITIONS: Record<CallState, Partial<Record<CallEvent, CallState>>> = {
  LISTENING: {
    pending_proposed: "AWAIT_DTMF",
    transfer: "TRANSFERRING",
    hangup: "ENDED",
  },
  AWAIT_DTMF: {
    pending_proposed: "AWAIT_DTMF",
    dtmf_done: "LISTENING",
    pin_requested: "AWAIT_PIN",
    vendor_dialed: "VENDOR_HOLD",
    transfer: "TRANSFERRING",
    hangup: "ENDED",
  },
  AWAIT_PIN: {
    pin_done: "LISTENING",
    transfer: "TRANSFERRING",
    hangup: "ENDED",
  },
  VENDOR_HOLD: {
    vendor_ready: "AWAIT_DTMF",
    vendor_failed: "AWAIT_DTMF",
    hangup: "ENDED",
  },
  TRANSFERRING: {
    transfer_failed: "LISTENING",
    hangup: "ENDED",
  },
  ENDED: {},
};

export function transition(state: CallState, event: CallEvent): CallState {
  return TRANSITIONS[state][event] ?? state;
}
