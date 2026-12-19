export const PIN_LOCKOUT_FAILURES = 3;

export interface PinLockState {
  failures: number;
  lockDate?: string;
}

export function isPinLocked(state: PinLockState, today: string): boolean {
  return state.failures >= PIN_LOCKOUT_FAILURES && state.lockDate === today;
}
