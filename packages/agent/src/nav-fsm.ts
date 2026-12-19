export const NAV_STATES = [
  "ASK_DEST",
  "CONFIRM_DEST",
  "ASK_LANDMARK",
  "CONFIRM_LANDMARK",
  "GUIDING",
  "ARRIVED",
] as const;

export type NavState = (typeof NAV_STATES)[number];

export const NAV_EVENTS = [
  "propose_dest",
  "confirm_dest",
  "reject_dest",
  "propose_location",
  "confirm_location",
  "reject_location",
  "arrive",
] as const;

export type NavEvent = (typeof NAV_EVENTS)[number];

const TRANSITIONS: Record<NavState, Partial<Record<NavEvent, NavState>>> = {
  ASK_DEST: { propose_dest: "CONFIRM_DEST" },
  CONFIRM_DEST: {
    confirm_dest: "ASK_LANDMARK",
    reject_dest: "CONFIRM_DEST",
    propose_dest: "CONFIRM_DEST",
  },
  ASK_LANDMARK: { propose_location: "CONFIRM_LANDMARK" },
  CONFIRM_LANDMARK: {
    confirm_location: "GUIDING",
    reject_location: "CONFIRM_LANDMARK",
    propose_location: "CONFIRM_LANDMARK",
  },
  GUIDING: { propose_location: "CONFIRM_LANDMARK", arrive: "ARRIVED" },
  ARRIVED: { propose_dest: "CONFIRM_DEST" },
};

export function transitionNav(state: NavState, event: NavEvent): NavState {
  return TRANSITIONS[state][event] ?? state;
}
