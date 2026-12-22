/**
 * The oracle's own restatement of docs/RULES.md. Like the rest of the oracle, it must
 * not import rule helpers from src; only static board topology and types are shared.
 */
import {
  HEX_IDS,
  edgeVertices,
  hexVertices,
  vertexEdges,
  vertexNeighbors,
  type FinalScore,
  type HexState,
  type Resource,
  type ResourceCounts,
} from "../../src/index.js";

export const KINDS: readonly Resource[] = ["brick", "lumber", "wool", "grain", "ore"];
export const PRODUCES = {
  hills: "brick",
  forest: "lumber",
  pasture: "wool",
  fields: "grain",
  mountains: "ore",
  desert: null,
} as const;
export const COST = {
  buildRoad: { brick: 1, lumber: 1 },
  buildSettlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  buildCity: { ore: 3, grain: 2 },
  buyDevelopmentCard: { ore: 1, wool: 1, grain: 1 },
} as const;
export const CARD_OF = {
  playKnight: "knight",
  playRoadBuilding: "roadBuilding",
  playYearOfPlenty: "yearOfPlenty",
  playMonopoly: "monopoly",
} as const;

export type Hands = Record<string, ResourceCounts>;

export function fail(message: string): never {
  throw new Error(`Oracle: ${message}`);
}

export function expect(condition: boolean, message: string): asserts condition {
  if (!condition) fail(message);
}

/** Order-insensitive deep equality for plain JSON values. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

export function equal(actual: unknown, expected: unknown, what: string): void {
  if (!same(actual, expected)) {
    fail(`${what} is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

export const sum = (counts: ResourceCounts) =>
  KINDS.reduce((total, kind) => total + counts[kind], 0);
export const activeOf = (state: HexState) => state.players[state.activeSeat]!;

/**
 * Longest trail. Each blocked intersection is first split into one dead end per
 * road, after which the search needs no blocking logic at all.
 */
export function trailLength(roads: readonly string[], blocked: ReadonlySet<string>): number {
  const ends = roads.map((edge, i) =>
    edgeVertices(edge).map((vertex) => (blocked.has(vertex) ? `${vertex}#${i}` : vertex)),
  );
  let best = 0;
  const extend = (tip: string, used: number, length: number): void => {
    best = Math.max(best, length);
    ends.forEach(([a, b], i) => {
      if (used & (1 << i)) return;
      if (a === tip) extend(b!, used | (1 << i), length + 1);
      else if (b === tip) extend(a!, used | (1 << i), length + 1);
    });
  };
  for (const tip of new Set(ends.flat())) extend(tip, 0, 0);
  return best;
}

export function roadLengths(state: HexState): Map<string, number> {
  return new Map(
    state.players.map((player) => {
      const roads = Object.keys(state.roads).filter((edge) => state.roads[edge] === player);
      const blocked = new Set(
        Object.keys(state.buildings).filter((v) => state.buildings[v]!.owner !== player),
      );
      return [player, trailLength(roads, blocked)];
    }),
  );
}

/** L3, L4 given who held the card before. */
export function nextRoadHolder(before: HexState, after: HexState): string | null {
  const lengths = roadLengths(after);
  const best = Math.max(...lengths.values());
  const previous = before.awards.longestRoad;
  if (best < 5) return null;
  if (previous !== null && lengths.get(previous) === best) return previous;
  const leaders = after.players.filter((player) => lengths.get(player) === best);
  return leaders.length === 1 ? leaders[0]! : null;
}

/** The full breakdown, counted from the pieces, cards and awards. */
export function finalScore(state: HexState, player: string): FinalScore {
  const kinds = Object.values(state.buildings)
    .filter((building) => building.owner === player)
    .map((building) => building.kind);
  const settlements = kinds.filter((kind) => kind === "settlement").length;
  const cities = kinds.filter((kind) => kind === "city").length;
  const victoryPointCards = state.hands[player]!.cards.filter(
    (card) => card.kind === "victoryPoint",
  ).length;
  const longestRoad = state.awards.longestRoad === player;
  const largestArmy = state.awards.largestArmy === player;
  const total =
    settlements + 2 * cities + victoryPointCards + (longestRoad ? 2 : 0) + (largestArmy ? 2 : 0);
  return { player, total, settlements, cities, victoryPointCards, longestRoad, largestArmy };
}

export const points = (state: HexState, player: string) => finalScore(state, player).total;

export const roadsOf = (state: HexState, player: string) =>
  Object.values(state.roads).filter((owner) => owner === player).length;

export function connects(state: HexState, player: string, edge: string): boolean {
  if (state.roads[edge] !== undefined) return false;
  return edgeVertices(edge).some((vertex) => {
    const building = state.buildings[vertex];
    if (building) return building.owner === player;
    return vertexEdges(vertex).some((other) => state.roads[other] === player);
  });
}

export const vacant = (state: HexState, vertex: string) =>
  !state.buildings[vertex] && vertexNeighbors(vertex).every((n) => !state.buildings[n]);

/** P1-P3. */
export function production(state: HexState, roll: number): Hands {
  const owed: Hands = {};
  for (const player of state.players) {
    owed[player] = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
  }
  for (const hex of HEX_IDS) {
    const { terrain, token } = state.board.hexes[hex]!;
    const kind = PRODUCES[terrain];
    if (token !== roll || hex === state.robber || kind === null) continue;
    for (const vertex of hexVertices(hex)) {
      const building = state.buildings[vertex];
      if (building) owed[building.owner]![kind] += building.kind === "city" ? 2 : 1;
    }
  }
  for (const kind of KINDS) {
    const claimants = state.players.filter((player) => owed[player]![kind] > 0);
    const demand = claimants.reduce((total, player) => total + owed[player]![kind], 0);
    if (demand <= state.supply[kind]) continue;
    for (const player of claimants) {
      owed[player]![kind] = claimants.length === 1 ? state.supply[kind] : 0;
    }
  }
  return owed;
}

/** M4: 4:1, improved by any harbor the player has built on. */
export function rate(state: HexState, player: string, give: Resource): number {
  const rates = state.board.harbors
    .filter((harbor) => edgeVertices(harbor.edge).some((v) => state.buildings[v]?.owner === player))
    .map((harbor) => (harbor.type === "generic" ? 3 : harbor.type === give ? 2 : 4));
  return Math.min(4, ...rates);
}

/** Cards each player gained (negative: lost) across the transition. */
export function handChanges(before: HexState, after: HexState): Hands {
  const changes: Hands = {};
  for (const player of before.players) {
    const change = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
    for (const kind of KINDS) {
      change[kind] = after.hands[player]!.resources[kind] - before.hands[player]!.resources[kind];
    }
    changes[player] = change;
  }
  return changes;
}
