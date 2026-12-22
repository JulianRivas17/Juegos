import type { Room, RoomOptionsBody } from "@bgp/protocol";

import type { Db } from "../db/database.js";
import { backoff, STARTUP_GRACE_MS } from "../domain/backoff.js";
import { AppError, describeError } from "../domain/errors.js";
import { KeyedQueue } from "../domain/keyed-queue.js";
import type { Clock, Logger, Publisher } from "../domain/ports.js";
import type { Presence } from "../domain/presence.js";
import { newId, newToken } from "../domain/tokens.js";
import type { GameRegistry, RegisteredGame } from "../games/registry.js";
import { countActiveMatches } from "../repositories/matches.js";
import * as repo from "../repositories/rooms.js";
import type { MatchService } from "./matches.js";

export const MAX_ROOMS_PER_PLAYER = 10;
export const MAX_ACTIVE_MATCHES_PER_PLAYER = 3;
export const HOST_ABSENCE_MS = 60_000;
export const ROOM_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 60 * 1000;
/** Host checks scheduled at startup are spread over this long. */
export const HOST_CHECK_SPREAD_MS = 60_000;
/** Limits that span rooms are checked one request at a time. */
const ADMISSION = "admission";

interface Loaded {
  room: repo.RoomRow;
  members: repo.MemberWithName[];
  game: RegisteredGame;
}

export interface RoomDependencies {
  db: Db;
  clock: Clock;
  logger: Logger;
  games: GameRegistry;
  publisher: Publisher;
  presence: Presence;
  matches: MatchService;
}

/**
 * Lobby operations. Every change, publication and snapshot of one room goes
 * through its queue, so members see them in one order.
 */
export class RoomService {
  private readonly queue = new KeyedQueue();
  private readonly admission = new KeyedQueue();
  private readonly hostChecks = new Map<string, () => void>();
  private readonly deferred = new Set<Promise<void>>();
  private cancelSweep = () => {};
  private closed = false;
  private readonly startedAt: number;

  constructor(private readonly deps: RoomDependencies) {
    this.startedAt = deps.clock.now();
  }

  /** Watches for hosts who do not come back, and starts deleting idle rooms. */
  async recover(): Promise<void> {
    this.scheduleSweep();
    const ids = await repo.listOccupiedRoomIds(this.deps.db);
    ids.forEach((id, index) => {
      // A player who connected already may have armed a more exact check.
      if (this.hostChecks.has(id)) return;
      const spread = Math.floor((index * HOST_CHECK_SPREAD_MS) / ids.length);
      this.watchHost(id, HOST_ABSENCE_MS + spread);
    });
  }

  create(playerId: string, gameId: string): Promise<Room> {
    return this.admission.run(ADMISSION, async () => {
      const { db, clock } = this.deps;
      const game = this.deps.games.get(gameId);
      if (!game) throw new AppError("NOT_FOUND");
      await this.requireRoomAllowance(playerId);
      const id = newId();
      const now = new Date(clock.now());
      await db.transaction(async (tx) => {
        await repo.insertRoom(tx, {
          id,
          gameId,
          hostId: playerId,
          status: "lobby",
          inviteToken: newToken(),
          options: game.defaultOptions,
          turnTimerSeconds: null,
          matchId: null,
          version: 0,
          createdAt: now,
          activeAt: now,
        });
        await repo.insertMember(tx, {
          roomId: id,
          playerId,
          color: game.colors[0] as string,
          ready: false,
          position: 0,
        });
      });
      return this.get(playerId, id);
    });
  }

  /** Joining again is harmless and returns the room. */
  join(playerId: string, inviteToken: string): Promise<Room> {
    return this.admission.run(ADMISSION, async () => {
      const found = await repo.findRoomByInvite(this.deps.db, inviteToken);
      if (!found) throw new AppError("INVALID_INVITE");
      return this.queue.run(found.id, async () => {
        const { room, members, game } = await this.load(found.id);
        // It may have been revoked while this request waited.
        if (room.inviteToken !== inviteToken) throw new AppError("INVALID_INVITE");
        if (!members.some((member) => member.playerId === playerId)) {
          if (room.status !== "lobby") throw new AppError("ROOM_NOT_IN_LOBBY");
          if (members.length >= game.maxPlayers) throw new AppError("ROOM_FULL");
          await this.requireRoomAllowance(playerId);
          const taken = new Set(members.map((member) => member.color));
          await repo.insertMember(this.deps.db, {
            roomId: room.id,
            playerId,
            color: game.colors.find((color) => !taken.has(color)) as string,
            ready: false,
            position: Math.max(-1, ...members.map((member) => member.position)) + 1,
          });
          await this.publish(room.id);
        }
        return this.snapshot(playerId, room.id);
      });
    });
  }

  /** Only members can read a room; to others it does not exist. */
  get(playerId: string, roomId: string): Promise<Room> {
    return this.queue.run(roomId, () => this.snapshot(playerId, roomId));
  }

  /** Runs `task` with the room held, after checking membership. */
  asParticipant<T>(
    playerId: string,
    roomId: string,
    task: (room: Room, memberIds: string[]) => Promise<T>,
  ): Promise<T> {
    return this.queue.run(roomId, async () => {
      const loaded = await this.loadAsMember(playerId, roomId);
      const auto = await this.autoPlayers([loaded.room]);
      return task(
        this.toRoom(loaded, playerId, auto),
        loaded.members.map((member) => member.playerId),
      );
    });
  }

  async list(playerId: string): Promise<Room[]> {
    const ids = await repo.listRoomIds(this.deps.db, playerId);
    const found = await repo.findRooms(this.deps.db, ids);
    const members = await repo.listMembers(this.deps.db, ...ids);
    const auto = await this.autoPlayers(found);
    return found.flatMap((room) => {
      const game = this.deps.games.get(room.gameId);
      if (!game) return [];
      const own = members.filter((member) => member.roomId === room.id);
      return [this.toRoom({ room, game, members: own }, playerId, auto)];
    });
  }

  async leave(playerId: string, roomId: string): Promise<void> {
    await this.queue.run(roomId, async () => {
      const loaded = await this.loadAsMember(playerId, roomId);
      await this.remove(loaded, playerId, false);
    });
  }

  /** Gives up a seat in the running match for good, and leaves the room. */
  async withdraw(playerId: string, roomId: string): Promise<void> {
    await this.queue.run(roomId, async () => {
      const loaded = await this.loadAsMember(playerId, roomId);
      const { status, matchId } = loaded.room;
      if (status !== "playing" || !matchId) throw new AppError("GAME_FINISHED");
      try {
        await this.deps.matches.withdraw(matchId, playerId, (tx) =>
          this.removeMember(tx, loaded, playerId, false),
        );
      } catch (error) {
        // The write may have taken effect all the same.
        this.refresh(roomId);
        throw error;
      }
      await this.announceRemoval(loaded, playerId);
    });
  }

  kick(hostId: string, roomId: string, targetId: string): Promise<Room> {
    return this.asHost(hostId, roomId, async (loaded) => {
      if (targetId === hostId) throw new AppError("INVALID_REQUEST");
      if (!loaded.members.some((member) => member.playerId === targetId)) {
        throw new AppError("NOT_FOUND");
      }
      await this.remove(loaded, targetId, true);
    });
  }

  chooseColor(playerId: string, roomId: string, color: string): Promise<Room> {
    return this.asMember(playerId, roomId, async ({ room, members, game }) => {
      this.requireLobby(room);
      if (!game.colors.includes(color)) throw new AppError("INVALID_REQUEST");
      if (members.some((m) => m.color === color && m.playerId !== playerId)) {
        throw new AppError("COLOR_TAKEN");
      }
      await repo.updateMember(this.deps.db, roomId, playerId, { color });
      await this.publish(roomId);
    });
  }

  setReady(playerId: string, roomId: string, ready: boolean): Promise<Room> {
    return this.asMember(playerId, roomId, async ({ room }) => {
      this.requireLobby(room);
      await repo.updateMember(this.deps.db, roomId, playerId, { ready });
      await this.publish(roomId);
    });
  }

  /** Everyone has to agree again after a change. */
  setOptions(hostId: string, roomId: string, change: RoomOptionsBody): Promise<Room> {
    return this.asHost(hostId, roomId, async ({ room, game }) => {
      this.requireLobby(room);
      const update: Partial<repo.RoomRow> = {};
      if (change.options !== undefined) {
        const options = game.optionsSchema.safeParse(change.options);
        if (!options.success) throw new AppError("INVALID_OPTIONS");
        update.options = options.data;
      }
      if (change.turnTimerSeconds !== undefined) {
        update.turnTimerSeconds = change.turnTimerSeconds;
      }
      if (Object.keys(update).length === 0) return;
      await this.deps.db.transaction(async (tx) => {
        await repo.updateRoom(tx, roomId, update);
        await repo.unreadyAll(tx, roomId);
      });
      await this.publish(roomId);
    });
  }

  /** A new invitation replaces the old one. */
  async renewInvite(hostId: string, roomId: string): Promise<string> {
    const token = newToken();
    await this.asHost(hostId, roomId, () => this.setInvite(roomId, token));
    return token;
  }

  revokeInvite(hostId: string, roomId: string): Promise<Room> {
    return this.asHost(hostId, roomId, () => this.setInvite(roomId, null));
  }

  start(hostId: string, roomId: string): Promise<string> {
    return this.admission.run(ADMISSION, async () => {
      let matchId = "";
      await this.asHost(hostId, roomId, async ({ room, members, game }) => {
        this.requireLobby(room);
        if (members.length < game.minPlayers) throw new AppError("NOT_ENOUGH_PLAYERS");
        if (!members.every((member) => member.ready)) throw new AppError("NOT_ALL_READY");
        for (const { playerId } of members) {
          const running = await countActiveMatches(this.deps.db, playerId);
          if (running >= MAX_ACTIVE_MATCHES_PER_PLAYER) throw new AppError("TOO_MANY_MATCHES");
        }
        matchId = await this.deps.matches.start(
          room,
          game,
          members.map((member) => member.playerId),
        );
        await this.publish(roomId);
      });
      return matchId;
    });
  }

  /** Back to the lobby with the same members. */
  rematch(hostId: string, roomId: string): Promise<Room> {
    return this.asHost(hostId, roomId, async ({ room }) => {
      if (room.status !== "finished") throw new AppError("MATCH_NOT_FINISHED");
      await this.deps.db.transaction(async (tx) => {
        await repo.updateRoom(tx, roomId, { status: "lobby", matchId: null });
        await repo.unreadyAll(tx, roomId);
      });
      await this.publish(roomId);
    });
  }

  /** Ends the running match without a winner. */
  endMatch(hostId: string, roomId: string): Promise<Room> {
    return this.asHost(hostId, roomId, async ({ room }) => {
      if (room.status !== "playing" || !room.matchId) throw new AppError("GAME_FINISHED");
      await this.deps.matches.abandon(room.matchId);
      await this.publish(roomId);
    });
  }

  setAutoPlay(hostId: string, roomId: string, targetId: string, enabled: boolean): Promise<Room> {
    return this.asHost(hostId, roomId, async ({ room }) => {
      if (room.status !== "playing" || !room.matchId) throw new AppError("GAME_FINISHED");
      if (await this.deps.matches.setAutoPlay(room.matchId, targetId, enabled)) {
        await this.publish(roomId);
      }
    });
  }

  /** Publishes a change made elsewhere. Callers must not wait for it. */
  refresh(roomId: string): void {
    this.background(() =>
      this.queue.run(roomId, async () => {
        if (await repo.findRoom(this.deps.db, roomId)) await this.publish(roomId);
      }),
    );
  }

  /** A player connected or left: hand on the host if due, and tell who is watching. */
  async presenceChanged(playerId: string, attempt = 0): Promise<void> {
    const { db, presence, clock } = this.deps;
    let roomIds: string[];
    try {
      roomIds = await repo.listRoomIds(db, playerId);
    } catch (error) {
      this.report(error);
      if (this.closed) return;
      clock.schedule(backoff(attempt), () => {
        this.background(() => this.presenceChanged(playerId, attempt + 1));
      });
      return;
    }
    for (const roomId of roomIds) {
      await this.queue
        .run(roomId, async () => {
          // It may have been deleted while this task waited.
          if (!(await repo.findRoom(db, roomId))) return;
          const loaded = await this.load(roomId);
          await repo.touchRoom(db, roomId, new Date(clock.now()));
          const moved = await this.passHostOn(loaded);
          const watched = loaded.members.some(
            (m) => m.playerId !== playerId && presence.isConnected(m.playerId),
          );
          if (moved || watched) await this.publish(roomId);
          this.superviseHost(loaded);
        })
        .catch((error) => {
          this.report(error);
          this.watchHost(roomId, backoff(0), 1);
        });
    }
  }

  async idle(): Promise<void> {
    do {
      await Promise.all(this.deferred);
      await this.admission.idle();
      await this.queue.idle();
    } while (this.deferred.size > 0);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.cancelSweep();
    for (const cancel of this.hostChecks.values()) cancel();
    await this.admission.close();
    await this.queue.close();
  }

  /** Deletes rooms nobody has used for a long time. Match history stays. */
  async sweep(): Promise<void> {
    const { db, clock } = this.deps;
    // Downtime is not idleness: give players time to come back.
    if (clock.now() - this.startedAt < STARTUP_GRACE_MS) return;
    const limit = () => new Date(clock.now() - ROOM_IDLE_MS);
    for (const id of await repo.listIdleRoomIds(db, limit())) {
      await this.queue.run(id, async () => {
        const room = await repo.findRoom(db, id);
        // It may have been used while this task waited.
        if (!room || room.status === "playing" || room.activeAt >= limit()) return;
        const members = await repo.listMembers(db, id);
        await repo.deleteRoom(db, id);
        this.hostChecks.get(id)?.();
        for (const { playerId } of members) {
          this.deps.publisher.toPlayer(playerId, "room:removed", { roomId: id });
        }
      });
    }
  }

  private scheduleSweep(): void {
    if (this.closed) return;
    this.cancelSweep = this.deps.clock.schedule(SWEEP_EVERY_MS, () => {
      this.background(() => this.sweep());
      this.scheduleSweep();
    });
  }

  /**
   * Schedules the handover for when an absent host is due, if someone is there to
   * take over. It covers hosts who never connected and ones who inherit the role
   * while already away.
   */
  private superviseHost({ room, members }: Loaded): void {
    const { presence } = this.deps;
    if (presence.isConnected(room.hostId)) return;
    if (!members.some((m) => presence.isConnected(m.playerId))) return;
    this.watchHost(room.id, Math.max(0, HOST_ABSENCE_MS - presence.awayMs(room.hostId)));
  }

  private watchHost(roomId: string, delayMs: number, attempt = 0): void {
    if (this.closed) return;
    this.hostChecks.get(roomId)?.();
    const cancel = this.deps.clock.schedule(delayMs, () => {
      this.hostChecks.delete(roomId);
      this.background(() => this.checkHost(roomId, attempt));
    });
    this.hostChecks.set(roomId, cancel);
  }

  /** Retried until it succeeds or the room is gone. */
  private checkHost(roomId: string, attempt: number): Promise<void> {
    return this.queue
      .run(roomId, async () => {
        if (!(await repo.findRoom(this.deps.db, roomId))) return;
        const loaded = await this.load(roomId);
        // After a failure the members may have missed a change.
        if ((await this.passHostOn(loaded)) || attempt > 0) await this.publish(roomId);
        // A real timer can fire a moment early, so try again for what is left.
        else this.superviseHost(loaded);
      })
      .catch((error) => {
        this.report(error);
        this.watchHost(roomId, backoff(attempt), attempt + 1);
      });
  }

  /** The longest standing connected member takes over from a host gone too long. */
  private async passHostOn({ room, members }: Loaded): Promise<boolean> {
    const { presence, db } = this.deps;
    if (presence.awayMs(room.hostId) < HOST_ABSENCE_MS) return false;
    const next = members.find((m) => presence.isConnected(m.playerId));
    if (!next || next.playerId === room.hostId) return false;
    await repo.updateRoom(db, room.id, { hostId: next.playerId });
    room.hostId = next.playerId;
    return true;
  }

  private background(task: () => Promise<void>): void {
    if (this.closed) return;
    const running: Promise<void> = task()
      .catch((error) => this.report(error))
      .finally(() => this.deferred.delete(running));
    this.deferred.add(running);
  }

  private report(error: unknown): void {
    if (error instanceof AppError && error.code === "SHUTTING_DOWN") return;
    this.deps.logger.error({ error: describeError(error) }, "Room task failed");
  }

  private async requireRoomAllowance(playerId: string): Promise<void> {
    if ((await repo.countMemberships(this.deps.db, playerId)) >= MAX_ROOMS_PER_PLAYER) {
      throw new AppError("TOO_MANY_ROOMS");
    }
  }

  private async load(roomId: string): Promise<Loaded> {
    const room = await repo.findRoom(this.deps.db, roomId);
    const game = room && this.deps.games.get(room.gameId);
    if (!room || !game) throw new AppError("NOT_FOUND");
    return { room, game, members: await repo.listMembers(this.deps.db, roomId) };
  }

  private async loadAsMember(playerId: string, roomId: string): Promise<Loaded> {
    const loaded = await this.load(roomId);
    if (!loaded.members.some((member) => member.playerId === playerId)) {
      throw new AppError("NOT_FOUND");
    }
    return loaded;
  }

  /** Call only while holding the room's queue. */
  private async snapshot(playerId: string, roomId: string): Promise<Room> {
    const loaded = await this.loadAsMember(playerId, roomId);
    return this.toRoom(loaded, playerId, await this.autoPlayers([loaded.room]));
  }

  private asMember(
    playerId: string,
    roomId: string,
    task: (loaded: Loaded) => Promise<void>,
  ): Promise<Room> {
    return this.queue.run(roomId, async () => {
      await task(await this.loadAsMember(playerId, roomId));
      return this.snapshot(playerId, roomId);
    });
  }

  private asHost(
    hostId: string,
    roomId: string,
    task: (loaded: Loaded) => Promise<void>,
  ): Promise<Room> {
    return this.asMember(hostId, roomId, async (loaded) => {
      if (loaded.room.hostId !== hostId) throw new AppError("NOT_HOST");
      await task(loaded);
    });
  }

  private requireLobby(room: repo.RoomRow): void {
    if (room.status !== "lobby") throw new AppError("ROOM_NOT_IN_LOBBY");
  }

  private async setInvite(roomId: string, inviteToken: string | null): Promise<void> {
    await repo.updateRoom(this.deps.db, roomId, { inviteToken });
    await this.publish(roomId);
  }

  private async remove(loaded: Loaded, playerId: string, kicked: boolean) {
    if (loaded.room.status === "playing") throw new AppError("MATCH_IN_PROGRESS");
    await this.deps.db.transaction((tx) => this.removeMember(tx, loaded, playerId, kicked));
    await this.announceRemoval(loaded, playerId);
  }

  /** Call inside a transaction. A room is deleted with its last member. */
  private async removeMember(
    tx: Db,
    { room, members }: Loaded,
    playerId: string,
    kicked: boolean,
  ): Promise<void> {
    const next = members.find((member) => member.playerId !== playerId);
    if (!next) return repo.deleteRoom(tx, room.id);
    await repo.deleteMember(tx, room.id, playerId);
    if (room.hostId === playerId) {
      await repo.updateRoom(tx, room.id, { hostId: next.playerId });
    }
    // The kicked player knows the old invitation.
    if (kicked && room.inviteToken !== null) {
      await repo.updateRoom(tx, room.id, { inviteToken: newToken() });
    }
  }

  private async announceRemoval({ room, members }: Loaded, playerId: string): Promise<void> {
    this.deps.publisher.toPlayer(playerId, "room:removed", { roomId: room.id });
    if (members.some((member) => member.playerId !== playerId)) await this.publish(room.id);
    else this.hostChecks.get(room.id)?.();
  }

  private autoPlayers(rooms: repo.RoomRow[]): Promise<Set<string>> {
    const running = rooms.flatMap((r) => (r.status === "playing" && r.matchId ? [r.matchId] : []));
    return this.deps.matches.autoPlayers(...running);
  }

  /** Sends each member their own copy. Call only while holding the room's queue. */
  private async publish(roomId: string): Promise<void> {
    await repo.bumpRoom(this.deps.db, roomId, new Date(this.deps.clock.now()));
    const loaded = await this.load(roomId);
    const auto = await this.autoPlayers([loaded.room]);
    for (const { playerId } of loaded.members) {
      this.deps.publisher.toPlayer(playerId, "room:update", this.toRoom(loaded, playerId, auto));
    }
    this.superviseHost(loaded);
  }

  private toRoom({ room, members, game }: Loaded, viewer: string, auto: Set<string>): Room {
    return {
      id: room.id,
      version: room.version,
      gameId: room.gameId,
      status: room.status,
      hostId: room.hostId,
      colors: [...game.colors],
      options: room.options,
      turnTimerSeconds: room.turnTimerSeconds as Room["turnTimerSeconds"],
      members: members.map((member) => ({
        playerId: member.playerId,
        nickname: member.nickname,
        color: member.color,
        ready: member.ready,
        connected: this.deps.presence.isConnected(member.playerId),
        autoPlay: auto.has(`${room.matchId}/${member.playerId}`),
      })),
      matchId: room.matchId,
      ...(viewer === room.hostId ? { inviteToken: room.inviteToken } : {}),
    };
  }
}
