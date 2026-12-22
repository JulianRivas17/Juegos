import { AppError } from "./errors.js";

/** Runs tasks that share a key strictly one at a time, in the order they arrive. */
export class KeyedQueue {
  private readonly tails = new Map<string, Promise<unknown>>();
  private closed = false;

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new AppError("SHUTTING_DOWN"));
    const result = (this.tails.get(key) ?? Promise.resolve()).then(task);
    const tail: Promise<void> = result
      .then(
        () => {},
        () => {},
      )
      .then(() => {
        if (this.tails.get(key) === tail) this.tails.delete(key);
      });
    this.tails.set(key, tail);
    return result;
  }

  /** Resolves when nothing is queued or running. */
  async idle(): Promise<void> {
    while (this.tails.size > 0) await Promise.all(this.tails.values());
  }

  /** Refuses new tasks and waits for the queued ones. */
  async close(): Promise<void> {
    this.closed = true;
    await this.idle();
  }
}
