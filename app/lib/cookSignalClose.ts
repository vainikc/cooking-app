// A cancelled reconnect can still emit a late signal error after room teardown.
// Only downgrade that exact pair during a local close, never on a fresh join.
const CLOSE_GRACE_MS = 1500;
let closingUntil = 0;

export function markCookSignalClosing() {
  closingUntil = Date.now() + CLOSE_GRACE_MS;
}

export function markCookSignalOpening() {
  closingUntil = 0;
}

export function isCookCloseSignalDiagnostic(message: string) {
  return Date.now() < closingUntil && (
    message === 'Unexpected first message' ||
    message === 'cannot send signal request before connected, type: leave'
  );
}
