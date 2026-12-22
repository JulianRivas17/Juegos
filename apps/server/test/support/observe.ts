/** Waiting for the server, not for time. */
import type { TestClient } from "./client.js";
import type { Harness } from "./server.js";

/** Resolves once the server sees every one of these players as `connected`. */
export function seen(harness: Harness, clients: TestClient[], connected: boolean): Promise<void> {
  const { presence } = harness.server;
  const done = () => clients.every((client) => presence.isConnected(client.id) === connected);
  return new Promise((resolve) => {
    if (done()) return resolve();
    const stop = presence.onChange(() => {
      if (!done()) return;
      stop();
      resolve();
    });
  });
}

/** Disconnects the clients and waits until the server has dealt with it. */
export async function offline(harness: Harness, clients: TestClient[]): Promise<void> {
  clients.forEach((client) => client.disconnect());
  await seen(harness, clients, false);
  await harness.server.idle();
}

export async function online(harness: Harness, clients: TestClient[]): Promise<void> {
  for (const client of clients) await client.connect();
  await seen(harness, clients, true);
  await harness.server.idle();
}
