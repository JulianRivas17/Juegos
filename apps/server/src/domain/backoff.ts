export const RETRY_BASE_MS = 500;
export const RETRY_CAP_MS = 30_000;
/** How long after startup nothing is abandoned or deleted: downtime is not absence. */
export const STARTUP_GRACE_MS = 60 * 60 * 1000;

export function backoff(attempt: number): number {
  return Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.min(attempt, 16));
}
