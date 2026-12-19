export const CALL_STATES = [
  "GREETING",
  "LISTENING",
  "THINKING",
  "SPEAKING",
  "AWAIT_DTMF",
  "AWAIT_PIN",
  "VENDOR_HOLD",
  "NAVIGATING",
] as const;

export type CallState = (typeof CALL_STATES)[number];

export const CALL_EVENTS = [
  "greeted",
  "user_speech",
  "assistant_audio",
  "turn_complete",
  "barge_in",
  "await_dtmf",
  "dtmf_done",
] as const;

export type CallEvent = (typeof CALL_EVENTS)[number];

const TRANSITIONS: Record<CallState, Partial<Record<CallEvent, CallState>>> = {
  GREETING: { greeted: "LISTENING", assistant_audio: "SPEAKING", barge_in: "LISTENING" },
  LISTENING: { user_speech: "THINKING", await_dtmf: "AWAIT_DTMF" },
  THINKING: { assistant_audio: "SPEAKING", barge_in: "LISTENING" },
  SPEAKING: { turn_complete: "LISTENING", barge_in: "LISTENING", await_dtmf: "AWAIT_DTMF" },
  AWAIT_DTMF: { dtmf_done: "LISTENING", barge_in: "LISTENING" },
  AWAIT_PIN: { dtmf_done: "LISTENING", barge_in: "LISTENING" },
  VENDOR_HOLD: { turn_complete: "LISTENING" },
  NAVIGATING: { turn_complete: "LISTENING" },
};

export function transition(state: CallState, event: CallEvent): CallState {
  return TRANSITIONS[state][event] ?? state;
}
