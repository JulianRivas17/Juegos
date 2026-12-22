import type { Clock } from "./ports.js";

/** A token bucket per key: `capacity` calls per `windowMs`, refilled steadily. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  private sweptAt = 0;

  constructor(
    private readonly clock: Clock,
    private readonly capacity: number,
    private readonly windowMs: number,
  ) {}

  take(key: string): boolean {
    const now = this.clock.now();
    this.sweep(now);
    const bucket = this.buckets.get(key) ?? { tokens: this.capacity, at: now };
    const refill = ((now - bucket.at) / this.windowMs) * this.capacity;
    const tokens = Math.min(this.capacity, bucket.tokens + refill);
    const allowed = tokens >= 1;
    this.buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, at: now });
    return allowed;
  }

  /** A bucket idle for a whole window is full again, so it can be forgotten. */
  private sweep(now: number): void {
    if (now - this.sweptAt < this.windowMs) return;
    this.sweptAt = now;
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.at >= this.windowMs) this.buckets.delete(key);
    }
  }
}
