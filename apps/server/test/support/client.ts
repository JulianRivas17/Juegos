/** A player as the server sees one: an HTTP cookie and sockets. */
import { randomUUID } from "node:crypto";

import {
  matchUpdateSchema,
  type ClientToServerEvents,
  type CommandAck,
  type MatchSubscribeAck,
  type MatchUpdate,
  type Room,
  type ServerToClientEvents,
} from "@bgp/protocol";
import { io, type Socket } from "socket.io-client";

import { ORIGIN, type Harness } from "./server.js";

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface Response {
  status: number;
  // Tests index responses of known shape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  setCookie: string;
}

export class TestClient {
  cookie = "";
  id = "";
  recoveryToken = "";
  /** Everything the server ever sent to this player. */
  readonly received: { kind: string; body: unknown }[] = [];
  private sockets: ClientSocket[] = [];
  private updates = new Map<string, MatchUpdate>();
  private listeners = new Set<() => void>();

  constructor(private readonly harness: Harness) {}

  async request(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = { origin: ORIGIN },
  ): Promise<Response> {
    const response = await fetch(this.harness.url + path, {
      method,
      headers: {
        ...headers,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const setCookie = response.headers.get("set-cookie") ?? "";
    if (setCookie) this.cookie = setCookie.split(";")[0] as string;
    const parsed: unknown = text ? JSON.parse(text) : null;
    this.received.push({ kind: `${method} ${path}`, body: parsed });
    return { status: response.status, body: parsed, setCookie };
  }

  post(path: string, body?: unknown) {
    return this.request("POST", path, body);
  }

  async register(nickname: string): Promise<this> {
    const { body } = await this.post("/api/session", { nickname });
    this.id = body.player.id;
    this.recoveryToken = body.recoveryToken;
    return this;
  }

  /** Opens another tab. */
  async connect(origin: string = ORIGIN): Promise<ClientSocket> {
    const socket: ClientSocket = io(this.harness.url, {
      transports: ["websocket"],
      forceNew: true,
      reconnection: false,
      extraHeaders: { origin, cookie: this.cookie },
    });
    socket.onAny((kind: string, body: unknown) => {
      this.received.push({ kind, body });
      if (kind === "match:update") this.keep(matchUpdateSchema.parse(body));
      this.listeners.forEach((listener) => listener());
    });
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("connect_error", reject);
    });
    this.sockets.push(socket);
    return socket;
  }

  disconnect(): void {
    for (const socket of this.sockets.splice(0)) socket.disconnect();
  }

  get socket(): ClientSocket {
    return this.sockets[0] as ClientSocket;
  }

  async emit<T>(event: keyof ClientToServerEvents, body: unknown, socket = this.socket) {
    const ack = (await (
      socket.timeout(20_000) as unknown as {
        emitWithAck(name: string, body: unknown): Promise<unknown>;
      }
    ).emitWithAck(event, body)) as T;
    this.received.push({ kind: `ack ${event}`, body: ack });
    return ack;
  }

  async subscribe(matchId: string): Promise<MatchUpdate> {
    const ack = await this.emit<MatchSubscribeAck>("match:subscribe", { matchId });
    if (!ack.ok) throw new Error(ack.error.code);
    this.keep(ack.match);
    return ack.match;
  }

  command(
    matchId: string,
    action: { type: string; [key: string]: unknown },
    expectedVersion = this.latest(matchId).version,
    commandId: string = randomUUID(),
  ): Promise<CommandAck> {
    return this.emit<CommandAck>("match:command", {
      matchId,
      commandId,
      expectedVersion,
      action,
    });
  }

  latest(matchId: string): MatchUpdate {
    const update = this.updates.get(matchId);
    if (!update) throw new Error("No update received yet");
    return update;
  }

  /** Waits until `found` is true for what has arrived. */
  async until(found: () => boolean, what = "condition"): Promise<void> {
    if (found()) return;
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (!found()) return;
        clearTimeout(timer);
        this.listeners.delete(check);
        resolve();
      };
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${what}`)), 20_000);
      this.listeners.add(check);
    });
  }

  reaches(matchId: string, version: number): Promise<void> {
    return this.until(
      () => (this.updates.get(matchId)?.version ?? -1) >= version,
      `version ${version}`,
    );
  }

  private keep(update: MatchUpdate): void {
    const known = this.updates.get(update.matchId);
    if (!known || update.version >= known.version) this.updates.set(update.matchId, update);
  }
}

export interface Table {
  clients: TestClient[];
  roomId: string;
  inviteToken: string;
}

/** A room with `count` registered members, the first one hosting. */
export async function openRoom(harness: Harness, count = 3): Promise<Table> {
  const clients: TestClient[] = [];
  for (let i = 0; i < count; i++) {
    clients.push(await new TestClient(harness).register(`Player ${i + 1}`));
  }
  const [host, ...others] = clients as [TestClient, ...TestClient[]];
  const { body } = await host.post("/api/rooms", { gameId: "hex" });
  const room = body.room as Room;
  for (const other of others) {
    await other.post("/api/rooms/join", { inviteToken: room.inviteToken });
  }
  return { clients, roomId: room.id, inviteToken: room.inviteToken as string };
}

/** Readies everyone, starts, and connects and subscribes every player. */
export async function startMatch(
  harness: Harness,
  { count = 3, turnTimerSeconds = null as number | null, board = "standard" } = {},
) {
  const table = await openRoom(harness, count);
  const [host] = table.clients as [TestClient];
  const room = `/api/rooms/${table.roomId}`;
  await host.post(`${room}/options`, { turnTimerSeconds, options: { board } });
  for (const client of table.clients) await client.post(`${room}/ready`, { ready: true });
  const { body, status } = await host.post(`${room}/start`);
  if (status !== 200) throw new Error(JSON.stringify(body));
  const matchId = body.matchId as string;
  for (const client of table.clients) {
    await client.connect();
    await client.subscribe(matchId);
  }
  return { ...table, matchId };
}
