import { buildServer, type GameServer, type ServerOptions } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { testDatabase } from "./database.js";

export const ORIGIN = "http://game.test";

const GENEROUS_LIMITS = {
  RATE_LIMIT_HTTP_PER_MINUTE: "1000000",
  RATE_LIMIT_AUTH_PER_MINUTE: "1000000",
  RATE_LIMIT_AUTH_IP_PER_MINUTE: "1000000",
  RATE_LIMIT_SOCKET_PER_10S: "1000000",
  RATE_LIMIT_CHAT_PER_10S: "1000000",
  RATE_LIMIT_CONNECT_PER_MINUTE: "1000000",
  RATE_LIMIT_SUBSCRIBE_PER_10S: "1000000",
  MAX_SOCKETS_PER_IP: "1000",
};

export interface Harness {
  server: GameServer;
  url: string;
  logs: string[];
  /** Stops the server and starts a new one on the same database. */
  restart(whileDown?: () => void): Promise<void>;
  close(): Promise<void>;
}

export interface HarnessOptions extends Omit<ServerOptions, "config" | "logStream"> {
  env?: Record<string, string>;
  persistent?: boolean;
}

export async function startServer(options: HarnessOptions = {}): Promise<Harness> {
  const { env = {}, persistent = false, ...rest } = options;
  const database = await testDatabase({ persistent });
  const logs: string[] = [];
  const config = loadConfig({
    NODE_ENV: "test",
    PORT: "0",
    ALLOWED_ORIGINS: ORIGIN,
    LOG_LEVEL: "info",
    ...GENEROUS_LIMITS,
    ...database.env,
    ...env,
  });
  const open = async () => {
    const server = await buildServer({
      ...rest,
      config,
      logStream: { write: (line) => void logs.push(line) },
    });
    const url = await server.listen();
    await server.recovered();
    await server.idle();
    return { server, url };
  };

  const harness: Harness = {
    ...(await open()),
    logs,
    restart: async (whileDown) => {
      await harness.server.close();
      whileDown?.();
      Object.assign(harness, await open());
    },
    close: async () => {
      await harness.server.close();
      await database.drop();
    },
  };
  return harness;
}
