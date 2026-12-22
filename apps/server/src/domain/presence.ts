import type { Clock } from "./ports.js";

/** Who has an open connection. Held in memory, so a restart counts as absence. */
export class Presence {
  private readonly connections = new Map<string, number>();
  private readonly leftAt = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private readonly startedAt: number;

  constructor(private readonly clock: Clock) {
    this.startedAt = clock.now();
  }

  /** True when this is the player's first open connection. */
  connect(playerId: string): boolean {
    const open = this.connections.get(playerId) ?? 0;
    this.connections.set(playerId, open + 1);
    this.notify();
    return open === 0;
  }

  /** True when the player has no connection left. */
  disconnect(playerId: string): boolean {
    const open = this.connections.get(playerId) ?? 0;
    if (open > 1) this.connections.set(playerId, open - 1);
    else {
      this.connections.delete(playerId);
      this.leftAt.set(playerId, this.clock.now());
    }
    this.notify();
    return open <= 1;
  }

  /** A player who has not connected yet is absent only from when we first heard of them. */
  noticed(playerId: string): void {
    if (!this.isConnected(playerId) && !this.leftAt.has(playerId)) {
      this.leftAt.set(playerId, this.clock.now());
    }
  }

  isConnected(playerId: string): boolean {
    return this.connections.has(playerId);
  }

  awayMs(playerId: string): number {
    if (this.isConnected(playerId)) return 0;
    return this.clock.now() - (this.leftAt.get(playerId) ?? this.startedAt);
  }

  /** Returns a function that stops listening. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
