import type { Player } from "@bgp/protocol";

import type { Db } from "../db/database.js";
import { AppError } from "../domain/errors.js";
import type { Clock } from "../domain/ports.js";
import { hashToken, newId, newToken } from "../domain/tokens.js";
import * as repo from "../repositories/players.js";

/** How long a spent recovery token keeps working while the new session is unused. */
export const RECOVERY_REUSE_MS = 10 * 60 * 1000;

export interface Session {
  player: Player;
  sessionHash: string;
  expiresAt: number;
}

export interface NewSession {
  player: Player;
  /** Only the cookie keeps this; the database has its hash. */
  token: string;
  expiresAt: number;
  /** Shown to the player once. */
  recoveryToken: string;
}

export class SessionService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly ttlMs: number,
  ) {}

  async register(nickname: string): Promise<NewSession> {
    const player = { id: newId(), nickname };
    const recoveryToken = newToken();
    await repo.insertPlayer(this.db, {
      ...player,
      recoveryHash: hashToken(recoveryToken),
      createdAt: new Date(this.clock.now()),
    });
    return { ...(await this.open(this.db, player)), recoveryToken };
  }

  /**
   * Signs in on another device. The token is spent, a new one replaces it, and
   * every other session ends: `ended` lists them so their sockets can be closed.
   * Until the new session is first used, the spent token may be used again, which
   * replaces that session: the response may never have arrived.
   */
  async recover(token: string): Promise<NewSession & { ended: string[] }> {
    const recoveryToken = newToken();
    return this.db.transaction(async (tx) => {
      const now = this.clock.now();
      const sessionToken = newToken();
      const spent = hashToken(token);
      const next = {
        recoveryHash: hashToken(recoveryToken),
        pendingSessionHash: hashToken(sessionToken),
      };
      const row =
        (await repo.swapRecoveryHash(tx, spent, next, new Date(now + RECOVERY_REUSE_MS))) ??
        (await repo.reuseRecoveryHash(tx, spent, next, new Date(now)));
      if (!row) throw new AppError("INVALID_RECOVERY_TOKEN");
      const ended = await repo.deleteSessionsOf(tx, row.id);
      const player = { id: row.id, nickname: row.nickname };
      const session = await this.open(tx, player, sessionToken);
      return { ...session, recoveryToken, ended };
    });
  }

  /** Keeps the current session and ends the others. */
  async rotateRecoveryToken({ player, sessionHash }: Session) {
    const recoveryToken = newToken();
    const ended = await this.db.transaction(async (tx) => {
      await repo.setRecoveryHash(tx, player.id, hashToken(recoveryToken));
      return repo.deleteSessionsOf(tx, player.id, sessionHash);
    });
    return { recoveryToken, ended };
  }

  async authenticate(token: string | undefined): Promise<Session | null> {
    if (!token) return null;
    const sessionHash = hashToken(token);
    const row = await repo.findSession(this.db, sessionHash, new Date(this.clock.now()));
    if (!row) return null;
    if (row.pendingSessionHash === sessionHash) await repo.confirmRecovery(this.db, sessionHash);
    return {
      player: { id: row.playerId, nickname: row.nickname },
      sessionHash,
      expiresAt: row.expiresAt.getTime(),
    };
  }

  async end(sessionHash: string): Promise<void> {
    await repo.deleteSession(this.db, sessionHash);
  }

  endAll(playerId: string): Promise<string[]> {
    return repo.deleteSessionsOf(this.db, playerId);
  }

  private async open(db: Db, player: Player, token = newToken()) {
    const now = this.clock.now();
    const expiresAt = now + this.ttlMs;
    await repo.deleteExpiredSessions(db, new Date(now));
    await repo.insertSession(db, {
      tokenHash: hashToken(token),
      playerId: player.id,
      createdAt: new Date(now),
      expiresAt: new Date(expiresAt),
    });
    return { player, token, expiresAt };
  }
}
