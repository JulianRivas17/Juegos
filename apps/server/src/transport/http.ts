import {
  ERRORS,
  autoPlaySchema,
  colorSchema,
  createRoomSchema,
  createSessionSchema,
  joinRoomSchema,
  kickSchema,
  readySchema,
  recoverSessionSchema,
  roomOptionsSchema,
  roomParamsSchema,
  type ErrorCode,
} from "@bgp/protocol";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import type { Config } from "../config.js";
import { AppError, describeError, protocolError } from "../domain/errors.js";
import type { Services } from "../app.js";
import { parse } from "./parse.js";
import type { Clock } from "../domain/ports.js";
import type { Presence } from "../domain/presence.js";
import { RateLimiter } from "../domain/rate-limiter.js";
import type { Session } from "../services/sessions.js";

export const SESSION_COOKIE = "bgp_session";
const READY_CACHE_MS = 2_000;

export interface HttpOptions {
  config: Config;
  services: Services;
  isReady: () => Promise<boolean>;
  isClosing: () => boolean;
  presence: Presence;
  /** Closes the sockets opened with sessions that have ended. */
  disconnectSessions: (sessionHashes: string[]) => void;
  clock: Clock;
}

function send(reply: FastifyReply, code: ErrorCode, status: number = ERRORS[code].status) {
  return reply.status(status).send({ error: protocolError(code) });
}

/** Unexpected failures are logged and reported without detail. */
export function installErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => send(reply, "NOT_FOUND"));
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) return send(reply, error.code);
    // Fastify's own request errors: bad JSON, wrong content type, body too large.
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 413) return send(reply, "PAYLOAD_TOO_LARGE");
    if (status !== undefined && status >= 400 && status < 500) {
      return send(reply, "INVALID_REQUEST", status);
    }
    request.log.error({ error: describeError(error) }, "Request failed");
    return send(reply, "INTERNAL");
  });
}

/** Browsers send Origin on every request that changes state. */
export function installOriginCheck(app: FastifyInstance, allowed: readonly string[]): void {
  app.addHook("onRequest", async (request) => {
    if (request.method === "GET" || request.method === "HEAD") return;
    const { origin } = request.headers;
    if (!origin || !allowed.includes(origin)) throw new AppError("ORIGIN_REJECTED");
  });
}

export function registerRoutes(app: FastifyInstance, options: HttpOptions): void {
  const { config, services } = options;
  const { sessions, rooms, matches } = services;
  // Routes that guess or mint secrets, or start heavy work, get a much lower limit.
  /** Without a session, only the address identifies the caller. */
  const strict = { config: { rateLimit: { max: config.limits.authPerMinute } } };
  const unlimited = { config: { rateLimit: false as const } };

  const authenticated = new WeakMap<FastifyRequest, Session>();
  const requireSession = async (request: FastifyRequest) => {
    const known = authenticated.get(request);
    if (known) return known;
    const session = await sessions.authenticate(request.cookies[SESSION_COOKIE]);
    if (!session) throw new AppError("UNAUTHENTICATED");
    options.presence.noticed(session.player.id);
    authenticated.set(request, session);
    return session;
  };
  const playerId = async (request: FastifyRequest) => (await requireSession(request)).player.id;
  /** Signed in: limited per player, with a looser limit per address. */
  const perPlayer = new RateLimiter(options.clock, config.limits.authPerMinute, 60_000);
  const strictSession = {
    config: { rateLimit: { max: config.limits.authPerIpPerMinute } },
    preHandler: async (request: FastifyRequest) => {
      const route = `${request.method} ${request.routeOptions.url}`;
      if (!perPlayer.take(`${route} ${await playerId(request)}`)) {
        throw new AppError("RATE_LIMITED");
      }
    },
  };
  const roomId = (request: FastifyRequest) => parse(roomParamsSchema, request.params).roomId;

  const setCookie = (reply: FastifyReply, token: string, expiresAt: number) =>
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: config.secureCookies,
      path: "/",
      expires: new Date(expiresAt),
    });

  app.get("/health/live", unlimited, async () => ({ status: "ok" }));
  let checked: { at: number; ready: Promise<boolean> } | undefined;
  app.get("/health/ready", unlimited, async (_request, reply) => {
    const now = options.clock.now();
    if (!checked || now - checked.at >= READY_CACHE_MS) {
      checked = { at: now, ready: options.isReady() };
    }
    if (!options.isClosing() && (await checked.ready)) return { status: "ok" };
    return reply.status(503).send({ status: "unavailable" });
  });

  app.post("/api/session", strict, async (request, reply) => {
    const { nickname } = parse(createSessionSchema, request.body);
    const { player, token, expiresAt, recoveryToken } = await sessions.register(nickname);
    setCookie(reply, token, expiresAt);
    return reply.status(201).send({ player, recoveryToken });
  });
  app.get("/api/session", async (request) => ({ player: (await requireSession(request)).player }));
  app.delete("/api/session", async (request, reply) => {
    const { sessionHash } = await requireSession(request);
    await sessions.end(sessionHash);
    options.disconnectSessions([sessionHash]);
    return reply.clearCookie(SESSION_COOKIE, { path: "/" }).status(204).send();
  });
  /** Signs out everywhere. */
  app.delete("/api/sessions", strictSession, async (request, reply) => {
    options.disconnectSessions(await sessions.endAll(await playerId(request)));
    return reply.clearCookie(SESSION_COOKIE, { path: "/" }).status(204).send();
  });
  app.post("/api/session/recover", strict, async (request, reply) => {
    const body = parse(recoverSessionSchema, request.body);
    const { player, token, expiresAt, recoveryToken, ended } = await sessions.recover(
      body.recoveryToken,
    );
    options.disconnectSessions(ended);
    setCookie(reply, token, expiresAt);
    return { player, recoveryToken };
  });
  app.post("/api/session/recovery-token", strictSession, async (request) => {
    const { recoveryToken, ended } = await sessions.rotateRecoveryToken(
      await requireSession(request),
    );
    options.disconnectSessions(ended);
    return { recoveryToken };
  });

  app.get("/api/history", async (request) => ({
    matches: await matches.history(await playerId(request)),
  }));

  app.get("/api/rooms", async (request) => ({
    rooms: await rooms.list(await playerId(request)),
  }));
  app.post("/api/rooms", strictSession, async (request, reply) => {
    const player = await playerId(request);
    const { gameId } = parse(createRoomSchema, request.body);
    return reply.status(201).send({ room: await rooms.create(player, gameId) });
  });
  app.post("/api/rooms/join", strictSession, async (request) => {
    const player = await playerId(request);
    const { inviteToken } = parse(joinRoomSchema, request.body);
    return { room: await rooms.join(player, inviteToken) };
  });
  app.get("/api/rooms/:roomId", async (request) => ({
    room: await rooms.get(await playerId(request), roomId(request)),
  }));
  app.post("/api/rooms/:roomId/leave", async (request, reply) => {
    await rooms.leave(await playerId(request), roomId(request));
    return reply.status(204).send();
  });
  app.post("/api/rooms/:roomId/withdraw", async (request, reply) => {
    await rooms.withdraw(await playerId(request), roomId(request));
    return reply.status(204).send();
  });
  app.post("/api/rooms/:roomId/kick", async (request) => {
    const host = await playerId(request);
    const body = parse(kickSchema, request.body);
    return { room: await rooms.kick(host, roomId(request), body.playerId) };
  });
  app.post("/api/rooms/:roomId/color", async (request) => {
    const player = await playerId(request);
    const { color } = parse(colorSchema, request.body);
    return { room: await rooms.chooseColor(player, roomId(request), color) };
  });
  app.post("/api/rooms/:roomId/ready", async (request) => {
    const player = await playerId(request);
    const { ready } = parse(readySchema, request.body);
    return { room: await rooms.setReady(player, roomId(request), ready) };
  });
  app.post("/api/rooms/:roomId/options", async (request) => {
    const host = await playerId(request);
    const body = parse(roomOptionsSchema, request.body);
    return { room: await rooms.setOptions(host, roomId(request), body) };
  });
  app.post("/api/rooms/:roomId/invite", strictSession, async (request) => ({
    inviteToken: await rooms.renewInvite(await playerId(request), roomId(request)),
  }));
  app.delete("/api/rooms/:roomId/invite", strictSession, async (request) => ({
    room: await rooms.revokeInvite(await playerId(request), roomId(request)),
  }));
  app.post("/api/rooms/:roomId/start", strictSession, async (request) => ({
    matchId: await rooms.start(await playerId(request), roomId(request)),
  }));
  app.post("/api/rooms/:roomId/rematch", strictSession, async (request) => ({
    room: await rooms.rematch(await playerId(request), roomId(request)),
  }));
  app.post("/api/rooms/:roomId/end-match", strictSession, async (request) => ({
    room: await rooms.endMatch(await playerId(request), roomId(request)),
  }));
  app.post("/api/rooms/:roomId/auto-play", strictSession, async (request) => {
    const host = await playerId(request);
    const body = parse(autoPlaySchema, request.body);
    return { room: await rooms.setAutoPlay(host, roomId(request), body.playerId, body.enabled) };
  });
}
