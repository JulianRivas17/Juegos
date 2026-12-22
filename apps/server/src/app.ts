import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";

import type { Config } from "./config.js";
import { openDatabase, type Database } from "./db/database.js";
import { AppError, describeError } from "./domain/errors.js";
import { systemClock, type Clock, type Publisher } from "./domain/ports.js";
import { networkKey } from "./domain/network.js";
import { Presence } from "./domain/presence.js";
import { newSeed as randomSeed } from "./domain/tokens.js";
import { gameRegistry, type GameRegistry } from "./games/registry.js";
import { ChatService } from "./services/chat.js";
import { MatchService } from "./services/matches.js";
import { RoomService } from "./services/rooms.js";
import { SessionService } from "./services/sessions.js";
import { installErrorHandling, installOriginCheck, registerRoutes } from "./transport/http.js";
import { createGateway } from "./transport/socket.js";

const BODY_LIMIT_BYTES = 8 * 1024;

export interface Services {
  sessions: SessionService;
  rooms: RoomService;
  matches: MatchService;
  chat: ChatService;
}

export interface ServerOptions {
  config: Config;
  clock?: Clock;
  /** Replaced only by tests, which need reproducible games. */
  newSeed?: () => string;
  games?: GameRegistry;
  logStream?: { write(line: string): void };
  /** Tests wrap the database to inject faults. */
  wrapDatabase?: (database: Database) => Database;
}

export interface GameServer {
  app: FastifyInstance;
  services: Services;
  database: Database;
  publisher: Publisher;
  presence: Presence;
  /** Resolves once every match and room has been brought back after listening. */
  recovered(): Promise<void>;
  /** Resolves when all background work is done. */
  idle(): Promise<void>;
  /** Resolves with the base URL. */
  listen(): Promise<string>;
  /** Finishes queued commands, then closes connections and the database. Rejects on timeout. */
  close(): Promise<void>;
}

export async function buildServer(options: ServerOptions): Promise<GameServer> {
  const { config, clock = systemClock, newSeed = randomSeed, logStream } = options;
  const games = options.games ?? gameRegistry;
  const opened = await openDatabase(config);
  const database = options.wrapDatabase?.(opened) ?? opened;
  const app = Fastify({
    bodyLimit: BODY_LIMIT_BYTES,
    // Trust exactly one proxy: the address closest to the server.
    trustProxy: config.trustProxy ? (_address: string, hop: number) => hop < 1 : false,
    // Requests in progress are allowed to finish on shutdown.
    forceCloseConnections: "idle",
    logger: {
      level: config.logLevel,
      redact: [
        "req.headers.cookie",
        "req.headers.authorization",
        'res.headers["set-cookie"]',
        "*.token",
        "*.recoveryToken",
        "*.inviteToken",
        "*.seed",
        "*.state",
      ],
      ...(logStream ? { stream: logStream } : {}),
    },
  });

  const gateway = createGateway(app.server);
  const presence = new Presence(clock);
  const sessions = new SessionService(database.db, clock, config.sessionTtlMs);
  const matches: MatchService = new MatchService({
    db: database.db,
    clock,
    logger: app.log,
    games,
    publisher: gateway.publisher,
    presence,
    newSeed,
    roomChanged: (roomId) => rooms.refresh(roomId),
  });
  const rooms: RoomService = new RoomService({
    db: database.db,
    clock,
    logger: app.log,
    games,
    publisher: gateway.publisher,
    presence,
    matches,
  });
  const chat = new ChatService(database.db, clock, rooms, gateway.publisher);
  const services: Services = { sessions, rooms, matches, chat };

  let closing = false;
  let recovery = Promise.resolve();
  app.addHook("preClose", async () => {
    closing = true;
    await gateway.stopAccepting();
    // Rooms first: starting a match queues work on the match.
    await rooms.idle();
    await matches.close();
    await rooms.close();
    gateway.disconnectAll();
  });
  app.addHook("onClose", async () => {
    await recovery;
    await database.close();
  });

  try {
    installErrorHandling(app);
    installOriginCheck(app, config.allowedOrigins);
    await app.register(helmet);
    await app.register(cookie);
    await app.register(rateLimit, {
      max: config.limits.httpPerMinute,
      timeWindow: 60_000,
      errorResponseBuilder: () => new AppError("RATE_LIMITED"),
      keyGenerator: (request) => networkKey(request.ip),
    });
    registerRoutes(app, {
      config,
      services,
      disconnectSessions: gateway.disconnectSessions,
      clock,
      presence,
      isClosing: () => closing,
      isReady: async () => {
        try {
          await database.ping();
          return true;
        } catch (error) {
          app.log.error({ error: describeError(error) }, "Database is not reachable");
          return false;
        }
      },
    });
    gateway.start({
      config,
      clock,
      logger: app.log,
      services,
      presence,
      parseCookie: (header) => app.parseCookie(header),
    });
    await app.ready();
  } catch (error) {
    await app.close();
    throw error;
  }

  const report = (error: unknown) => {
    app.log.error({ error: describeError(error) }, "Recovery failed");
  };

  return {
    app,
    services,
    database,
    publisher: gateway.publisher,
    presence,
    listen: async () => {
      const url = await app.listen({ host: config.host, port: config.port });
      // Serving first: many stored matches must not delay health checks.
      recovery = Promise.all([matches.recover(), rooms.recover()]).then(() => {}, report);
      return url;
    },
    recovered: () => recovery,
    idle: async () => {
      await gateway.settled();
      await matches.idle();
      await rooms.idle();
      await matches.idle();
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        const cancel = clock.schedule(config.shutdownTimeoutMs, () => {
          reject(new Error("Shutdown timed out."));
        });
        app.close().then(
          () => {
            cancel();
            resolve();
          },
          (error: unknown) => {
            cancel();
            reject(error);
          },
        );
      }),
  };
}
