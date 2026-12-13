/** Only the SDK's room-close error is expected; other stream errors still matter. */
export function isRoomStreamInterrupted(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { name?: string; message?: string };
  return e.name === 'DataStreamError' &&
    e.message === 'Room disconnected in the middle of receiving data';
}
