import type { Clock } from "../../src/domain/ports.js";

/** Time moves only when a test says so. */
export class FakeClock implements Clock {
  private time = Date.parse("2030-01-01T00:00:00Z");
  private tasks = new Set<{ at: number; run: () => void }>();

  now(): number {
    return this.time;
  }

  schedule(delayMs: number, run: () => void): () => void {
    const task = { at: this.time + delayMs, run };
    this.tasks.add(task);
    return () => this.tasks.delete(task);
  }

  /** Runs what falls due, in order. Callers then wait for the queued work. */
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const [next] = [...this.tasks].filter((t) => t.at <= end).sort((a, b) => a.at - b.at);
      if (!next) break;
      this.tasks.delete(next);
      this.time = Math.max(this.time, next.at);
      next.run();
    }
    this.time = end;
  }
}
