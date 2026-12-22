import type { ServerToClientEvents } from "@bgp/protocol";

export interface Clock {
  now(): number;
  /** Returns a function that cancels the task. */
  schedule(delayMs: number, task: () => void): () => void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  schedule: (delayMs, task) => {
    const timer = setTimeout(task, delayMs);
    return () => clearTimeout(timer);
  },
};

export interface Logger {
  warn(details: object, message: string): void;
  error(details: object, message: string): void;
}

/** Delivers messages to every connection of one player. */
export interface Publisher {
  toPlayer<E extends keyof ServerToClientEvents>(
    playerId: string,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0],
  ): void;
}
