import type { CommandAck, HistoryResponse, MatchCommand, MatchUpdate } from "@bgp/protocol";

import type { Db } from "../db/database.js";
import { backoff, STARTUP_GRACE_MS } from "../domain/backoff.js";
import { AppError, describeError, protocolError } from "../domain/errors.js";
import { KeyedQueue } from "../domain/keyed-queue.js";
import type { Clock, Logger, Publisher } from "../domain/ports.js";
import type { Presence } from "../domain/presence.js";
import { newId } from "../domain/tokens.js";
import type { GameRegistry, RegisteredGame } from "../games/registry.js";
import * as repo from "../repositories/matches.js";
import { nicknames } from "../repositories/players.js";
import { listMembers, updateRoom, type RoomRow } from "../repositories/rooms.js";

const SYSTEM = "system";
export const AWAY_BEFORE_AUTO_PLAY_MS = 60_000;
export const ABANDON_AFTER_MS = 24 * 60 * 60 * 1000;
/** A resumed turn, or one interrupted by a restart, keeps at least this long. */
export const MIN_RESUME_MS = 15_000;
/** Automatic steps before other work gets its turn. */
const STEPS_PER_TURN = 4;
/** Far above what one decision period needs; stops a runaway loop. */
const PERIOD_STEP_LIMIT = 200;
const RECOVERY_CONCURRENCY = 4;
const HISTORY_LIMIT = 50;

type Status = "active" | "finished" | "abandoned";

interface LiveMatch {
  id: string;
  roomId: string | null;
  game: RegisteredGame;
  players: string[];
  timerSeconds: number | null;
  state: unknown;
  version: number;
  status: Status;
  waitingKey: string;
  /** Null without a timer, and while paused. */
  deadline: number | null;
  /** What a paused timer still has to run. */
  remaining: number | null;
  unattendedSince: number | null;
  autoPlayers: Set<string>;
  /** Seats given up for good, which the server plays. */
  withdrawn: Set<string>;
  cancelTimer: () => void;
}

type Applied = { state: unknown; events: unknown[] };
type Clocks = Pick<LiveMatch, "deadline" | "remaining" | "unattendedSince">;

const date = (time: number | null) => (time === null ? null : new Date(time));
const clockRow = ({ deadline, remaining, unattendedSince }: Clocks) => ({
  deadlineAt: date(deadline),
  remainingMs: remaining,
  unattendedSince: date(unattendedSince),
});

export interface MatchDependencies {
  db: Db;
  clock: Clock;
  logger: Logger;
  games: GameRegistry;
  publisher: Publisher;
  presence: Presence;
  newSeed: () => string;
  /**
   * Tells the room's members that the room changed. It must not be awaited from a
   * match task: room tasks wait for match tasks, never the other way round.
   */
  roomChanged: (roomId: string) => void;
}

/** Runs matches. Every change to one match goes through its queue. */
export class MatchService {
  private readonly queue = new KeyedQueue();
  private readonly live = new Map<string, LiveMatch>();
  /** Failed matches, with their backoff. `cancel` is set while a retry is waiting. */
  private readonly retries = new Map<string, { attempts: number; cancel: (() => void) | null }>();
  /** What clients knew before a write whose outcome is unknown. */
  private readonly unsettled = new Map<string, { version: number; status: Status }>();
  /** `match/player` pairs that reconnected and may still be flagged for automatic play. */
  private readonly returned = new Set<string>();
  /** Matches this process has already had in memory. */
  private readonly seen = new Set<string>();
  private readonly deferred = new Set<Promise<void>>();
  private cancelRecovery = () => {};
  private closed = false;

  constructor(private readonly deps: MatchDependencies) {}

  /** Brings every running match back, a few at a time, retrying whatever fails. */
  async recover(attempt = 0): Promise<void> {
    if (this.closed) return;
    let ids: string[];
    try {
      ids = await repo.listActiveMatchIds(this.deps.db);
    } catch (error) {
      this.report(error, "recovery");
      this.cancelRecovery = this.deps.clock.schedule(backoff(attempt), () => {
        this.track(this.recover(attempt + 1));
      });
      return;
    }
    const worker = async () => {
      for (let id = ids.pop(); id !== undefined; id = ids.pop()) await this.revive(id);
    };
    await Promise.all(Array.from({ length: RECOVERY_CONCURRENCY }, worker));
  }

  async start(room: RoomRow, game: RegisteredGame, playerIds: readonly string[]): Promise<string> {
    const { db, clock } = this.deps;
    const seed = this.deps.newSeed();
    const state = game.definition.setup(playerIds, room.options, seed);
    const waiting = game.definition.waitingOn(state);
    const id = newId();
    const timer = room.turnTimerSeconds;
    this.seen.add(id);
    // Whatever happens to the write, settling shows its outcome to the players.
    this.unsettled.set(id, { version: -1, status: "active" });
    try {
      await db.transaction(async (tx) => {
        await repo.insertMatch(
          tx,
          {
            id,
            roomId: room.id,
            gameId: game.id,
            engineVersion: game.engineVersion,
            seed,
            options: room.options,
            turnTimerSeconds: timer,
            status: "active",
            createdAt: new Date(clock.now()),
          },
          playerIds,
          {
            matchId: id,
            version: 0,
            state,
            waitingKey: waiting.key,
            ...clockRow({
              deadline: timer === null ? null : clock.now() + timer * 1000,
              remaining: null,
              unattendedSince: null,
            }),
          },
        );
        await updateRoom(tx, room.id, { status: "playing", matchId: id });
      });
    } catch (error) {
      this.scheduleRetry(id);
      throw error;
    }
    await this.revive(id);
    return id;
  }

  /** Hands a fresh view to `deliver` before any later update can be sent. */
  async view(playerId: string, matchId: string, deliver: (update: MatchUpdate) => void) {
    await this.queue.run(matchId, async () => {
      const match = await this.requireSeat(matchId, playerId);
      // Leaving the room of an ended match ends access to it.
      if (match.status !== "active" && !(await this.stillMembers(match)).includes(playerId)) {
        throw new AppError("NOT_FOUND");
      }
      deliver(this.update(match, playerId, []));
    });
  }

  command(playerId: string, command: MatchCommand): Promise<CommandAck> {
    const { matchId, commandId, expectedVersion, action } = command;
    return this.queue.run(matchId, async (): Promise<CommandAck> => {
      const match = await this.requireSeat(matchId, playerId);
      const repeated = await repo.findCommandVersion(this.deps.db, matchId, playerId, commandId);
      if (repeated !== undefined) return { ok: true, version: repeated };
      if (match.status === "abandoned") throw new AppError("MATCH_ABANDONED");
      if (match.status === "finished") throw new AppError("GAME_FINISHED");
      const current =
        expectedVersion === match.version ||
        (expectedVersion < match.version && match.game.definition.allowsStale(action));
      if (!current) {
        return {
          ok: false,
          error: protocolError("STALE_VERSION"),
          match: this.update(match, playerId, []),
        };
      }
      const applied = this.apply(match, action, playerId);
      if (typeof applied === "string") {
        return { ok: false, error: protocolError("ACTION_REJECTED", applied) };
      }
      await this.commit(match, applied, playerId, action, commandId);
      const version = match.version;
      // The command is stored, so a later automatic step must not fail it.
      await this.playAbsent(match).catch((error) => this.fail(error, matchId));
      return { ok: true, version };
    });
  }

  /**
   * The caller has checked that the requester hosts the room of this match.
   * Returns false when nothing changed.
   */
  setAutoPlay(matchId: string, playerId: string, enabled: boolean): Promise<boolean> {
    return this.queue.run(matchId, async () => {
      const match = await this.requireSeat(matchId, playerId);
      if (match.status !== "active") throw new AppError("GAME_FINISHED");
      if (match.autoPlayers.has(playerId) === enabled) return false;
      if (enabled) {
        if (match.timerSeconds !== null) throw new AppError("TIMER_ENABLED");
        if (this.deps.presence.awayMs(playerId) <= AWAY_BEFORE_AUTO_PLAY_MS) {
          throw new AppError("PLAYER_CONNECTED");
        }
      }
      await repo.setAutoPlay(this.deps.db, matchId, playerId, enabled);
      this.returned.delete(`${matchId}/${playerId}`);
      if (enabled) match.autoPlayers.add(playerId);
      else match.autoPlayers.delete(playerId);
      await this.playAbsent(match).catch((error) => this.fail(error, matchId));
      return true;
    });
  }

  /**
   * Gives up a seat for good. The server plays it from now on, and the match ends
   * if fewer than two people are left. `leaveRoom` runs in the same transaction.
   */
  withdraw(matchId: string, playerId: string, leaveRoom: (tx: Db) => Promise<void>): Promise<void> {
    return this.queue.run(matchId, async () => {
      const match = await this.requireSeat(matchId, playerId);
      if (match.status !== "active") throw new AppError("GAME_FINISHED");
      const abandoned = this.seated(match).filter((id) => id !== playerId).length < 2;
      const now = new Date(this.deps.clock.now());
      await this.write(match, async (tx) => {
        await repo.setWithdrawn(tx, matchId, playerId);
        if (abandoned) await repo.abandonMatch(tx, matchId, now);
        await leaveRoom(tx);
      });
      match.withdrawn.add(playerId);
      match.autoPlayers.delete(playerId);
      if (abandoned) {
        Object.assign(match, { status: "abandoned", deadline: null, remaining: null });
        this.broadcast(match, []);
        this.retire(match);
        return;
      }
      // The withdrawal is stored, so what follows must not fail it.
      await this.attend(match)
        .then(() => this.playAbsent(match))
        .catch((error) => this.fail(error, matchId));
    });
  }

  /** Ends a match without a winner. The caller has checked who may ask. */
  abandon(matchId: string): Promise<void> {
    return this.queue.run(matchId, async () => {
      let match: LiveMatch | undefined;
      try {
        match = await this.current(matchId);
      } catch (error) {
        // A match this version cannot run must still be possible to end.
        if (!(error instanceof AppError && error.code === "ENGINE_MISMATCH")) throw error;
        const now = new Date(this.deps.clock.now());
        await this.deps.db.transaction((tx) => repo.abandonMatch(tx, matchId, now));
        return;
      }
      if (!match || match.status !== "active") throw new AppError("GAME_FINISHED");
      await this.end(match);
    });
  }

  /**
   * A player connected or left. Pauses or resumes their matches, and stops playing
   * for one who is back. Every active match is queued, not only flagged ones, so a
   * request that is still running cannot slip past.
   */
  async attendanceChanged(playerId: string, attempt = 0): Promise<void> {
    let matchIds: string[];
    try {
      matchIds = await repo.listActiveMatches(this.deps.db, playerId);
    } catch (error) {
      this.report(error, "attendance");
      if (this.closed) return;
      this.deps.clock.schedule(backoff(attempt), () => {
        if (!this.closed) this.track(this.attendanceChanged(playerId, attempt + 1));
      });
      return;
    }
    for (const matchId of matchIds) {
      await this.queue
        .run(matchId, async () => {
          // Kept until the flag is cleared, however many retries that takes.
          if (this.deps.presence.isConnected(playerId)) {
            this.returned.add(`${matchId}/${playerId}`);
          }
          const match = await this.current(matchId);
          if (match) await this.playAbsent(match);
        })
        .catch((error) => this.fail(error, matchId));
    }
  }

  autoPlayers(...matchIds: string[]): Promise<Set<string>> {
    return repo.listAutoPlayers(this.deps.db, ...matchIds);
  }

  async history(playerId: string): Promise<HistoryResponse["matches"]> {
    const rows = await repo.listEnded(this.deps.db, playerId, HISTORY_LIMIT);
    const seats = await repo.listSeats(
      this.deps.db,
      rows.map((row) => row.id),
    );
    const names = await nicknames(this.deps.db, [...new Set(seats.map((seat) => seat.playerId))]);
    return rows.map((row) => ({
      matchId: row.id,
      gameId: row.gameId,
      status: row.status as "finished" | "abandoned",
      finishedAt: (row.finishedAt as Date).getTime(),
      winnerId: row.winnerId,
      players: seats
        .filter((seat) => seat.matchId === row.id)
        .map((seat) => ({ playerId: seat.playerId, nickname: names.get(seat.playerId) ?? "" })),
      scores: row.scores,
    }));
  }

  /** Waits for queued and deferred work, without stopping anything. */
  async idle(): Promise<void> {
    do {
      await Promise.all(this.deferred);
      await this.queue.idle();
    } while (this.deferred.size > 0);
  }

  /** Stops the timers, refuses new work and finishes what is queued. */
  async close(): Promise<void> {
    this.closed = true;
    this.cancelRecovery();
    for (const retry of this.retries.values()) retry.cancel?.();
    await this.idle();
    await this.queue.close();
    for (const match of this.live.values()) match.cancelTimer();
    this.live.clear();
  }

  private async load(matchId: string): Promise<LiveMatch | undefined> {
    const cached = this.live.get(matchId);
    if (cached) return cached;
    const stored = await repo.loadMatch(this.deps.db, matchId);
    if (!stored) return undefined;
    const { match: row, snapshot, seats } = stored;
    const game = this.deps.games.get(row.gameId);
    // Old matches must never be continued under new rules.
    if (!game || game.engineVersion !== row.engineVersion) throw new AppError("ENGINE_MISMATCH");
    const match: LiveMatch = {
      id: row.id,
      roomId: row.roomId,
      game,
      players: seats.map((seat) => seat.playerId),
      timerSeconds: row.turnTimerSeconds,
      state: snapshot.state,
      version: snapshot.version,
      status: row.status,
      waitingKey: snapshot.waitingKey,
      deadline: snapshot.deadlineAt?.getTime() ?? null,
      remaining: snapshot.remainingMs,
      unattendedSince: snapshot.unattendedSince?.getTime() ?? null,
      autoPlayers: new Set(seats.filter((seat) => seat.autoPlay).map((seat) => seat.playerId)),
      withdrawn: new Set(seats.filter((seat) => seat.withdrawn).map((seat) => seat.playerId)),
      cancelTimer: () => {},
    };
    if (match.status !== "active") return match;
    if (!this.seen.has(match.id)) {
      // Time the server was down must not cost anyone their turn, or end the match.
      const now = this.deps.clock.now();
      const deadline = now + MIN_RESUME_MS;
      const unattendedSince = now + STARTUP_GRACE_MS - ABANDON_AFTER_MS;
      const late = match.deadline !== null && match.deadline < deadline;
      const expiring = match.unattendedSince !== null && match.unattendedSince < unattendedSince;
      if (late) match.deadline = deadline;
      if (expiring) match.unattendedSince = unattendedSince;
      if (late || expiring) await repo.setClock(this.deps.db, match.id, clockRow(match));
      this.seen.add(match.id);
    }
    this.live.set(match.id, match);
    return match;
  }

  /** The match with its clock matching who is connected right now. */
  private async current(matchId: string): Promise<LiveMatch | undefined> {
    const match = await this.load(matchId);
    if (!match) return match;
    try {
      await this.attend(match);
    } catch (error) {
      // Commands and views get here too, and the match must not be left without a timer.
      this.scheduleRetry(matchId);
      throw error;
    }
    return match;
  }

  /** The players who have not withdrawn. */
  private seated(match: LiveMatch): string[] {
    return match.players.filter((id) => !match.withdrawn.has(id));
  }

  private isAttended(match: LiveMatch): boolean {
    return this.seated(match).some((id) => this.deps.presence.isConnected(id));
  }

  /** Pauses a match nobody is connected to, and resumes it when someone returns. */
  private async attend(match: LiveMatch): Promise<void> {
    if (match.status !== "active") return;
    const attended = this.isAttended(match);
    if (attended === (match.unattendedSince === null)) return this.arm(match);
    const now = this.deps.clock.now();
    const next: Clocks = attended
      ? {
          unattendedSince: null,
          remaining: null,
          deadline:
            match.remaining === null ? null : now + Math.max(match.remaining, MIN_RESUME_MS),
        }
      : {
          unattendedSince: now,
          remaining: match.deadline === null ? match.remaining : Math.max(0, match.deadline - now),
          deadline: null,
        };
    await repo.setClock(this.deps.db, match.id, clockRow(next));
    Object.assign(match, next);
    this.arm(match);
    if (attended) this.broadcast(match, []);
  }

  private async requireSeat(matchId: string, playerId: string): Promise<LiveMatch> {
    const match = await this.current(matchId);
    if (!match || !this.seated(match).includes(playerId)) throw new AppError("NOT_FOUND");
    return match;
  }

  private async stillMembers(match: LiveMatch): Promise<string[]> {
    if (match.roomId === null) return [];
    const members = new Set((await listMembers(this.deps.db, match.roomId)).map((m) => m.playerId));
    return match.players.filter((id) => members.has(id));
  }

  /** Returns the engine's error code when the action is refused. */
  private apply(match: LiveMatch, action: { type: string }, actor: string): Applied | string {
    // The engine is pure, so an exception leaves the stored state untouched.
    const result = match.game.definition.apply(match.state, action, actor);
    return result.ok ? result.value : result.error.code;
  }

  /** Stores one applied action, then, and only then, moves the match forward. */
  private async commit(
    match: LiveMatch,
    { state, events }: Applied,
    actorId: string,
    action: { type: string },
    commandId: string | null,
  ): Promise<void> {
    const { clock } = this.deps;
    const { definition } = match.game;
    const version = match.version + 1;
    const { key } = definition.waitingOn(state);
    const result = definition.result(state);
    const paused = match.unattendedSince !== null;
    const next: Clocks = {
      deadline: match.deadline,
      remaining: match.remaining,
      unattendedSince: result ? null : match.unattendedSince,
    };
    if (result || match.timerSeconds === null) {
      next.deadline = next.remaining = null;
    } else if (key !== match.waitingKey) {
      const full = match.timerSeconds * 1000;
      next.deadline = paused ? null : clock.now() + full;
      next.remaining = paused ? full : null;
    }

    await this.write(match, async (tx) => {
      await repo.appendAction(
        tx,
        {
          matchId: match.id,
          version,
          actorId,
          commandId,
          action,
          createdAt: new Date(clock.now()),
        },
        { matchId: match.id, version, state, waitingKey: key, ...clockRow(next) },
      );
      if (result) {
        await repo.finishMatch(tx, match.id, {
          winnerId: result.winner,
          scores: result.scores,
          finishedAt: new Date(clock.now()),
        });
        if (match.roomId !== null) await updateRoom(tx, match.roomId, { status: "finished" });
      }
    });

    const status: Status = result ? "finished" : "active";
    Object.assign(match, next, { state, version, waitingKey: key, status });
    this.broadcast(match, events);
    this.arm(match);
    if (result) this.retire(match);
  }

  private async end(match: LiveMatch): Promise<void> {
    const now = new Date(this.deps.clock.now());
    await this.write(match, (tx) => repo.abandonMatch(tx, match.id, now));
    Object.assign(match, { status: "abandoned", deadline: null, remaining: null });
    this.broadcast(match, []);
    this.retire(match);
  }

  private retire(match: LiveMatch): void {
    match.cancelTimer();
    this.live.delete(match.id);
    if (match.roomId !== null) this.deps.roomChanged(match.roomId);
  }

  /**
   * One transaction. A failure may still have committed, so the match is read
   * again, at once if possible and otherwise until it can be.
   */
  private async write(match: LiveMatch, work: (tx: Db) => Promise<void>): Promise<void> {
    try {
      await this.deps.db.transaction(work);
    } catch (error) {
      match.cancelTimer();
      this.live.delete(match.id);
      // The oldest entry is what clients last saw; a later failure must not hide it.
      if (!this.unsettled.has(match.id)) {
        this.unsettled.set(match.id, { version: match.version, status: match.status });
      }
      this.scheduleRetry(match.id);
      await this.settle(match.id).catch((settling) => this.report(settling, match.id));
      throw error;
    }
    this.retries.get(match.id)?.cancel?.();
    this.retries.delete(match.id);
    this.unsettled.delete(match.id);
  }

  /** Reads a match back and tells its players if it moved without them knowing. */
  private async settle(matchId: string): Promise<LiveMatch | undefined> {
    const match = await this.current(matchId);
    const known = this.unsettled.get(matchId);
    if (match && known && (match.version > known.version || match.status !== known.status)) {
      const ended = match.status !== "active";
      this.broadcast(match, [], ended ? await this.stillMembers(match) : match.players);
      if (match.roomId !== null) this.deps.roomChanged(match.roomId);
    }
    this.unsettled.delete(matchId);
    return match;
  }

  /** Settles, restarts the clock and continues automatic play. */
  private revive(matchId: string): Promise<void> {
    return this.queue
      .run(matchId, async () => {
        const match = await this.settle(matchId);
        if (match) await this.playAbsent(match);
      })
      .catch((error) => this.fail(error, matchId));
  }

  private fail(error: unknown, matchId: string): void {
    this.report(error, matchId);
    // Errors that no retry can fix.
    const final = ["ENGINE_MISMATCH", "SHUTTING_DOWN"];
    if (error instanceof AppError && final.includes(error.code)) return;
    this.scheduleRetry(matchId);
  }

  private scheduleRetry(matchId: string): void {
    if (this.closed) return;
    const retry = this.retries.get(matchId) ?? { attempts: 0, cancel: null };
    if (retry.cancel) return;
    const delay = backoff(retry.attempts);
    retry.attempts++;
    retry.cancel = this.deps.clock.schedule(delay, () => {
      retry.cancel = null;
      this.track(this.revive(matchId));
    });
    this.retries.set(matchId, retry);
  }

  private update(match: LiveMatch, playerId: string, events: unknown[]): MatchUpdate {
    const { definition } = match.game;
    const active = match.status === "active";
    return {
      matchId: match.id,
      version: match.version,
      status: match.status,
      view: definition.viewFor(match.state, playerId),
      events: events.flatMap((event) => {
        const visible = definition.eventFor(event, playerId);
        return visible === null ? [] : [visible];
      }),
      legalActions: active ? definition.legalActions(match.state, playerId) : [],
      waitingOn: active ? definition.waitingOn(match.state).players : [],
      deadline: match.deadline,
    };
  }

  private broadcast(match: LiveMatch, events: unknown[], recipients = match.players): void {
    for (const playerId of recipients.filter((id) => !match.withdrawn.has(id))) {
      this.deps.publisher.toPlayer(playerId, "match:update", this.update(match, playerId, events));
    }
  }

  /** Sets the one timer of a match: the turn deadline, or abandonment while paused. */
  private arm(match: LiveMatch): void {
    match.cancelTimer();
    match.cancelTimer = () => {};
    // While a retry waits, it owns the match; an overdue timer must not spin.
    if (match.status !== "active" || this.closed || this.retries.get(match.id)?.cancel) return;
    const at =
      match.unattendedSince === null ? match.deadline : match.unattendedSince + ABANDON_AFTER_MS;
    if (at === null) return;
    match.cancelTimer = this.deps.clock.schedule(Math.max(0, at - this.deps.clock.now()), () => {
      this.track(this.tick(match.id));
    });
  }

  /** Queued like a command, so whichever came first wins and the other sees its result. */
  private tick(matchId: string): Promise<void> {
    return this.queue
      .run(matchId, async () => {
        const match = await this.current(matchId);
        if (!match || match.status !== "active") return;
        const now = this.deps.clock.now();
        if (match.unattendedSince !== null) {
          if (now - match.unattendedSince >= ABANDON_AFTER_MS) await this.end(match);
          return;
        }
        if (match.deadline === null || now < match.deadline) return;
        const period = match.waitingKey;
        for (let step = 0; step < PERIOD_STEP_LIMIT; step++) {
          if (this.live.get(matchId) !== match || match.waitingKey !== period) break;
          const [player] = match.game.definition.waitingOn(match.state).players;
          if (player === undefined || !(await this.autoStep(match, player))) break;
        }
        await this.playAbsent(match);
      })
      .catch((error) => this.fail(error, matchId));
  }

  /** A player who came back is no longer played for, even if they have left again. */
  private async unflagReturned(match: LiveMatch): Promise<void> {
    let changed = false;
    for (const id of match.players) {
      const key = `${match.id}/${id}`;
      const back = this.returned.has(key) || this.deps.presence.isConnected(id);
      if (back && match.autoPlayers.has(id)) {
        await repo.setAutoPlay(this.deps.db, match.id, id, false);
        match.autoPlayers.delete(id);
        changed = true;
      }
      this.returned.delete(key);
    }
    if (changed && match.roomId !== null) this.deps.roomChanged(match.roomId);
  }

  /**
   * Plays for withdrawn seats, and for absent players who were handed to the
   * server, while someone watches.
   */
  private async playAbsent(match: LiveMatch): Promise<void> {
    if (match.status !== "active" || this.live.get(match.id) !== match) return;
    await this.unflagReturned(match);
    for (let step = 0; step <= STEPS_PER_TURN; step++) {
      if (match.status !== "active" || this.live.get(match.id) !== match) return;
      if (!this.isAttended(match)) return;
      const { players } = match.game.definition.waitingOn(match.state);
      // Presence is checked before every step: a returned player is never played for.
      const player = players.find(
        (id) =>
          match.withdrawn.has(id) ||
          (match.autoPlayers.has(id) && !this.deps.presence.isConnected(id)),
      );
      if (player === undefined) return;
      if (step === STEPS_PER_TURN) return this.continueLater(match.id);
      if (!(await this.autoStep(match, player))) return;
    }
  }

  private continueLater(matchId: string): void {
    if (this.closed) return;
    this.track(
      new Promise<void>((resolve) => setImmediate(resolve)).then(() =>
        this.queue
          .run(matchId, async () => {
            const match = await this.current(matchId);
            if (match) await this.playAbsent(match);
          })
          .catch((error) => this.fail(error, matchId)),
      ),
    );
  }

  private track(task: Promise<void>): void {
    const running: Promise<void> = task
      .catch((error) => this.report(error, "background"))
      .finally(() => this.deferred.delete(running));
    this.deferred.add(running);
  }

  private async autoStep(match: LiveMatch, player: string): Promise<boolean> {
    const action = match.game.definition.autoAction(player);
    const applied = this.apply(match, action, SYSTEM);
    if (typeof applied === "string") {
      this.deps.logger.warn({ matchId: match.id, reason: applied }, "No automatic action");
      return false;
    }
    await this.commit(match, applied, SYSTEM, action, null);
    return true;
  }

  private report(error: unknown, matchId: string): void {
    if (error instanceof AppError && error.code === "SHUTTING_DOWN") return;
    this.deps.logger.error({ matchId, error: describeError(error) }, "Match task failed");
  }
}
