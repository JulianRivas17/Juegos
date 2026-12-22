import type { IncomingMessage, Server as HttpServer } from "node:http";

import {
  chatSendSchema,
  commandSchema,
  matchRefSchema,
  roomRefSchema,
  type ClientToServerEvents,
  type ProtocolError,
  type ServerToClientEvents,
} from "@bgp/protocol";
import { Server, type Socket } from "socket.io";
import type { z } from "zod";

import type { Services } from "../app.js";
import type { Config } from "../config.js";
import { AppError, describeError, protocolError } from "../domain/errors.js";
import { networkKey } from "../domain/network.js";
import type { Clock, Logger, Publisher } from "../domain/ports.js";
import type { Presence } from "../domain/presence.js";
import { RateLimiter } from "../domain/rate-limiter.js";
import type { Session } from "../services/sessions.js";
import { parse } from "./parse.js";
import { SESSION_COOKIE } from "./http.js";

const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

type Data = { session: Session; network: string };
type NoEvents = Record<string, never>;
type PlayerSocket = Socket<ClientToServerEvents, ServerToClientEvents, NoEvents, Data>;
type Failure = { ok: false; error: ProtocolError };

export interface GatewayDependencies {
  config: Config;
  clock: Clock;
  logger: Logger;
  services: Services;
  presence: Presence;
  parseCookie: (header: string) => Record<string, string | undefined>;
}

/** Thin Socket.IO transport: authentication, validation, limits and delivery. */
export function createGateway(server: HttpServer) {
  let deps: GatewayDependencies;
  let closing = false;
  const pending = new Set<Promise<unknown>>();

  const address = (request: IncomingMessage) => {
    const forwarded = request.headers["x-forwarded-for"];
    // The proxy appends the address it saw, so only the last entry can be trusted.
    const client = deps.config.trustProxy
      ? String(forwarded ?? "")
          .split(",")
          .at(-1)
      : "";
    return networkKey(client?.trim() || (request.socket.remoteAddress ?? ""));
  };

  /** Open connections per player and per network. */
  const open = new Map<string, number>();
  const count = (key: string, change: number) => {
    const next = (open.get(key) ?? 0) + change;
    if (next > 0) open.set(key, next);
    else open.delete(key);
  };
  /** Sessions ended while this server runs; a handshake may still be in flight. */
  const revoked = new Set<string>();

  /** The parts of an Engine.IO connection that its types leave out. */
  const internals = (socket: PlayerSocket) =>
    socket.conn as unknown as {
      writeBuffer: { data?: { length?: number } }[];
      transport: { socket?: { bufferedAmount?: number; terminate?: () => void } };
    };
  /** Bytes queued for a client that is not reading them. */
  const backlog = (socket: PlayerSocket) => {
    const { writeBuffer, transport } = internals(socket);
    const queued = writeBuffer.reduce((sum, packet) => sum + (packet.data?.length ?? 0), 0);
    return queued + (transport.socket?.bufferedAmount ?? 0);
  };

  let connects: RateLimiter;
  const io = new Server<ClientToServerEvents, ServerToClientEvents, NoEvents, Data>(server, {
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    serveClient: false,
    allowRequest: (request, callback) => {
      const { origin } = request.headers;
      const allowed =
        !closing &&
        !!origin &&
        deps.config.allowedOrigins.includes(origin) &&
        connects.take(address(request));
      callback(null, allowed);
    },
  });

  /** Cuts a connection that is too far behind. Reconnecting brings a fresh view. */
  const dropIfStalled = (socket: PlayerSocket) => {
    if (backlog(socket) <= deps.config.maxSocketBufferBytes) return false;
    // A closing handshake would wait for a reader that is not there, so cut it.
    internals(socket).transport.socket?.terminate?.();
    socket.conn.close(true);
    return true;
  };

  const publisher: Publisher = {
    toPlayer: (playerId, event, payload) => {
      for (const id of io.sockets.adapter.rooms.get(`player:${playerId}`) ?? []) {
        const socket = io.sockets.sockets.get(id);
        if (!socket || dropIfStalled(socket)) continue;
        // The event map ties each name to its payload; TypeScript cannot follow that here.
        (socket.emit as (name: string, body: unknown) => void).call(socket, event, payload);
      }
    },
  };

  const report = (error: unknown) => {
    deps.logger.error({ error: describeError(error) }, "Socket task failed");
  };

  /** Work started by connecting or leaving, so shutdown can wait for it. */
  const track = (task: () => Promise<unknown>) => {
    if (closing) return;
    const running: Promise<unknown> = task()
      .catch(report)
      .finally(() => pending.delete(running));
    pending.add(running);
  };

  function expireWithSession(socket: PlayerSocket): void {
    const { clock } = deps;
    let cancel = () => {};
    const check = () => {
      const left = socket.data.session.expiresAt - clock.now();
      if (left <= 0) socket.disconnect(true);
      else cancel = clock.schedule(Math.min(left, MAX_TIMER_DELAY_MS), check);
    };
    check();
    socket.on("disconnect", () => cancel());
  }

  function start(dependencies: GatewayDependencies): void {
    deps = dependencies;
    const { clock, config, services, presence, parseCookie } = deps;
    const { rooms, matches, chat, sessions } = services;
    connects = new RateLimiter(clock, config.limits.connectPerMinute, 60_000);
    const events = new RateLimiter(clock, config.limits.socketPer10s, 10_000);
    const subscriptions = new RateLimiter(clock, config.limits.subscribePer10s, 10_000);
    const messages = new RateLimiter(clock, config.limits.chatPer10s, 10_000);

    io.use((socket, next) => {
      const token = parseCookie(socket.handshake.headers.cookie ?? "")[SESSION_COOKIE];
      sessions
        .authenticate(token)
        .then((session) => {
          if (!session) return next(new Error("UNAUTHENTICATED"));
          socket.data.session = session;
          socket.data.network = address(socket.request);
          // Checked and counted in one step, so simultaneous handshakes cannot slip through.
          const slots: [string, number][] = [
            [`player:${session.player.id}`, config.maxSocketsPerPlayer],
            [`network:${socket.data.network}`, config.maxSocketsPerIp],
          ];
          if (slots.some(([key, max]) => (open.get(key) ?? 0) >= max)) {
            return next(new Error("TOO_MANY_CONNECTIONS"));
          }
          if (socket.conn.readyState !== "open") return;
          for (const [key] of slots) count(key, 1);
          socket.conn.once("close", () => slots.forEach(([key]) => count(key, -1)));
          next();
        })
        .catch((error) => {
          report(error);
          next(new Error("INTERNAL"));
        });
    });

    io.on("connection", (socket) => {
      const { player, sessionHash } = socket.data.session;
      if (revoked.has(sessionHash)) {
        socket.disconnect(true);
        return;
      }
      void socket.join([`player:${player.id}`, `session:${sessionHash}`]);
      expireWithSession(socket);
      // Matches first, so the room publication already shows their new state.
      const attendance = () =>
        track(async () => {
          await matches.attendanceChanged(player.id);
          await rooms.presenceChanged(player.id);
        });
      if (presence.connect(player.id)) attendance();
      socket.on("disconnect", () => {
        if (presence.disconnect(player.id)) attendance();
      });

      /** Validates, limits and runs one event, always answering through `ack`. */
      const on = <E extends keyof ClientToServerEvents, T>(
        event: E,
        schema: z.ZodType<T>,
        handle: (body: T, ack: Parameters<ClientToServerEvents[E]>[1]) => Promise<void>,
      ) => {
        const listener = async (raw: unknown, ack: unknown) => {
          // Replies pile up too, so they are checked and not only pushed messages.
          if (typeof ack !== "function" || dropIfStalled(socket)) return;
          try {
            if (closing) throw new AppError("SHUTTING_DOWN");
            if (!events.take(player.id)) throw new AppError("RATE_LIMITED");
            await handle(parse(schema, raw), ack as Parameters<ClientToServerEvents[E]>[1]);
          } catch (error) {
            if (!(error instanceof AppError)) report(error);
            const code = error instanceof AppError ? error.code : "INTERNAL";
            (ack as (result: Failure) => void)({ ok: false, error: protocolError(code) });
          }
        };
        socket.on(event as string as "disconnect", listener as unknown as () => void);
      };

      on("room:subscribe", roomRefSchema, async ({ roomId }, ack) => {
        if (!subscriptions.take(player.id)) throw new AppError("RATE_LIMITED");
        await chat.subscribe(player.id, roomId, (room, history) => {
          ack({ ok: true, room, chat: history });
        });
      });
      on("match:subscribe", matchRefSchema, async ({ matchId }, ack) => {
        if (!subscriptions.take(player.id)) throw new AppError("RATE_LIMITED");
        await matches.view(player.id, matchId, (match) => ack({ ok: true, match }));
      });
      on("match:command", commandSchema, async (command, ack) => {
        ack(await matches.command(player.id, command));
      });
      on("chat:send", chatSendSchema, async ({ roomId, text }, ack) => {
        if (!messages.take(player.id)) throw new AppError("RATE_LIMITED");
        ack({ ok: true, message: await chat.send(player, roomId, text) });
      });
    });
  }

  return {
    publisher,
    start,
    disconnectSessions: (sessionHashes: string[]) => {
      for (const hash of sessionHashes) {
        revoked.add(hash);
        io.in(`session:${hash}`).disconnectSockets(true);
      }
    },
    /** Resolves when work started by connecting or leaving is done. */
    settled: async () => {
      while (pending.size > 0) await Promise.all(pending);
    },
    /** Refuses new connections and events. */
    stopAccepting: async () => {
      closing = true;
      await Promise.all(pending);
    },
    disconnectAll: () => {
      io.disconnectSockets(true);
      io.engine.close();
    },
  };
}
