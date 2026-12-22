/** Hand-built positions on the beginner board for targeted rule tests. */
import { createRng, nextInt } from "@bgp/game-core";
import { expect } from "vitest";

import {
  VERTEX_IDS,
  edgeBetween,
  hexGame,
  hexId,
  vertexEdges,
  vertexId,
  vertexNeighbors,
  type DevelopmentCard,
  type EdgeId,
  type ErrorCode,
  type HexAction,
  type HexEvent,
  type HexState,
  type ResourceCounts,
  type VertexDirection,
  type VertexId,
} from "../../src/index.js";

export const PLAYERS = ["a", "b", "c", "d"];

export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** States are plain JSON, so this is a faithful deep copy. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Applies to a frozen copy, so mutation throws and the caller can keep editing. */
export function act(
  state: HexState,
  action: HexAction,
  actor: string = "a",
): { state: HexState; events: HexEvent[] } {
  const result = hexGame.apply(deepFreeze(clone(state)), action, actor);
  if (!result.ok) throw new Error(`${action.type} by ${actor}: ${result.error.code}`);
  return result.value;
}

export function reject(
  state: HexState,
  action: unknown,
  code: ErrorCode,
  actor: string = "a",
): void {
  const result = hexGame.apply(deepFreeze(clone(state)), action as HexAction, actor);
  expect(result.ok ? "accepted" : result.error.code).toBe(code);
}

/** An empty beginner board in the main phase of player "a", turn 5. */
export function mainState(): HexState {
  const state = clone(hexGame.setup(PLAYERS, { board: "beginner" }, "scenario"));
  state.buildings = {};
  state.roads = {};
  for (const player of PLAYERS) {
    state.hands[player] = { resources: counts(), cards: [], knightsPlayed: 0 };
  }
  state.supply = counts({ brick: 19, lumber: 19, wool: 19, grain: 19, ore: 19 });
  state.turn = 5;
  state.phase = { type: "main" };
  return state;
}

export function counts(partial: Partial<ResourceCounts> = {}): ResourceCounts {
  return { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0, ...partial };
}

/** Sets a hand, moving the difference from or to the supply. */
export function setHand(state: HexState, player: string, cards: Partial<ResourceCounts>): void {
  const hand = state.hands[player]!.resources;
  const next = counts(cards);
  for (const key of Object.keys(next) as (keyof ResourceCounts)[]) {
    state.supply[key] += hand[key] - next[key];
  }
  state.hands[player]!.resources = next;
}

export function giveCard(
  state: HexState,
  player: string,
  kind: DevelopmentCard,
  boughtTurn = 1,
): void {
  state.deck.splice(state.deck.indexOf(kind), 1);
  state.hands[player]!.cards.push({ kind, boughtTurn });
}

export function at(q: number, r: number, direction: VertexDirection): VertexId {
  return vertexId(q, r, direction);
}

export const hex = hexId;

export function place(
  state: HexState,
  player: string,
  vertex: VertexId,
  kind: "settlement" | "city" = "settlement",
): void {
  state.buildings[vertex] = { owner: player, kind };
}

export function lay(state: HexState, player: string, edges: readonly EdgeId[]): void {
  for (const edge of edges) state.roads[edge] = player;
}

export interface Path {
  vertices: VertexId[];
  edges: EdgeId[];
}

/** A simple path of `length` edges that stays off the avoided intersections. */
export function findPath(
  length: number,
  avoid: Iterable<VertexId> = [],
  accept: (path: VertexId[]) => boolean = () => true,
): Path {
  const blocked = new Set(avoid);
  const walk = (vertices: VertexId[]): VertexId[] | null => {
    if (vertices.length === length + 1) return accept(vertices) ? vertices : null;
    for (const next of vertexNeighbors(vertices.at(-1)!)) {
      if (blocked.has(next) || vertices.includes(next)) continue;
      const found = walk([...vertices, next]);
      if (found) return found;
    }
    return null;
  };
  for (const start of VERTEX_IDS) {
    if (blocked.has(start)) continue;
    const vertices = walk([start]);
    if (vertices) {
      const edges = vertices.slice(1).map((vertex, i) => edgeBetween(vertices[i]!, vertex));
      return { vertices, edges };
    }
  }
  throw new Error(`No path of length ${length}`);
}

/** Intersections that respect the distance rule among themselves. */
export function spacedVertices(count: number, avoid: Iterable<VertexId> = []): VertexId[] {
  const taken = new Set(avoid);
  const result: VertexId[] = [];
  for (const vertex of VERTEX_IDS) {
    if (result.length === count) break;
    if (taken.has(vertex) || vertexNeighbors(vertex).some((n) => taken.has(n))) continue;
    taken.add(vertex);
    result.push(vertex);
  }
  return result;
}

export function thirdEdge(vertex: VertexId, path: Path): EdgeId {
  return vertexEdges(vertex).find((edge) => !path.edges.includes(edge))!;
}

/** Replaces the generator so that the next two dice add up to `total`. */
export function forceRoll(state: HexState, total: number): void {
  for (let i = 0; i < 10_000; i++) {
    const rng = createRng(`roll-${i}`, "dice");
    const first = nextInt(rng, 6);
    const second = nextInt(first.state, 6);
    if (first.value + second.value + 2 === total) {
      state.rng.dice = rng;
      return;
    }
  }
  throw new Error(`No generator found for ${total}`);
}
