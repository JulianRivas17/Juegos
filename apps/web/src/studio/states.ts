/**
 * Real game states for the studio, produced by playing seeded games with @bgp/game-hex.
 * A mildly greedy player builds whenever it can; anything else is left to the engine's own
 * default move, so every state shown is one the rules can actually reach.
 */
import { createRng, nextInt, type PlayerId, type RngState } from "@bgp/game-core";
import {
  COSTS,
  RESOURCES,
  hexGame,
  type BoardLayout,
  type HexAction,
  type HexState,
  type HexView,
  type Resource,
} from "@bgp/game-hex";

import type { PlayerColor } from "../pieces/palette.js";

export const STAGES = ["setup", "opening", "midgame", "late", "crowded"] as const;
export type Stage = (typeof STAGES)[number];

export const SEATS: readonly { id: PlayerId; color: PlayerColor }[] = [
  { id: "you", color: "crimson" },
  { id: "ana", color: "cobalt" },
  { id: "ben", color: "amber" },
  { id: "cleo", color: "ivory" },
];

export interface StudioGame {
  state: HexState;
  viewer: PlayerId;
  view: HexView;
  colors: Readonly<Record<PlayerId, PlayerColor>>;
  /** Engine moves played to reach this state. */
  moves: number;
}

const BUILD_ORDER: readonly HexAction["type"][] = [
  "buildCity",
  "buildSettlement",
  "buyDevelopmentCard",
  "buildRoad",
  "placeSettlement",
  "placeRoad",
  "placeFreeRoad",
  "moveRobber",
  "stealFrom",
  "rollForStart",
  "rollDice",
];

/** Moves per stage. The game may end first; the last state reached is used. */
const STAGE_MOVES: Record<Stage, number> = {
  setup: 0,
  opening: 40,
  midgame: 260,
  late: 900,
  crowded: 900,
};

function chooser(rng: RngState) {
  let state = rng;
  return (count: number) => {
    const next = nextInt(state, count);
    state = next.state;
    return next.value;
  };
}

/** What each build costs, from the engine. */
const BUILD_COSTS: Partial<Record<HexAction["type"], Partial<Record<Resource, number>>>> = {
  buildRoad: COSTS.road,
  buildSettlement: COSTS.settlement,
  buildCity: COSTS.city,
};

/** A supply trade that brings the hand closer to a city or a settlement, if one exists. */
function helpfulTrade(legal: readonly HexAction[], hand: Record<Resource, number>) {
  const trades = legal.filter(
    (action): action is Extract<HexAction, { type: "tradeWithSupply" }> =>
      action.type === "tradeWithSupply",
  );
  for (const goal of [BUILD_COSTS.buildCity, BUILD_COSTS.buildSettlement, BUILD_COSTS.buildRoad]) {
    if (!goal) continue;
    const missing = RESOURCES.filter((resource) => (goal[resource] ?? 0) > hand[resource]);
    const spare = (resource: Resource) => hand[resource] - (goal[resource] ?? 0);
    const trade = trades.find((t) => missing.includes(t.receive) && spare(t.give) >= 4);
    if (trade) return trade;
  }
  return null;
}

function step(state: HexState, pick: (count: number) => number): HexState | null {
  const waiting = hexGame.waitingOn(state).players;
  const player = waiting[pick(waiting.length)] ?? waiting[0];
  if (player === undefined) return null;
  const legal = hexGame.legalActions(state, player);
  let action: HexAction | null = null;
  for (const type of BUILD_ORDER) {
    const options = legal.filter((candidate) => candidate.type === type);
    if (options.length > 0) {
      action = options[pick(options.length)] ?? null;
      break;
    }
  }
  const trade = helpfulTrade(
    legal,
    state.hands[player]?.resources ?? { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 },
  );
  if (trade && action?.type !== "buildCity" && action?.type !== "buildSettlement") action = trade;
  const result = action
    ? hexGame.apply(state, action, player)
    : hexGame.apply(state, hexGame.autoAction(player), "system");
  if (result.ok) return result.value.state;
  // A refused choice falls back to the engine's own default move.
  const fallback = hexGame.apply(state, hexGame.autoAction(player), "system");
  return fallback.ok ? fallback.value.state : null;
}

const cache = new Map<string, StudioGame>();

export function studioGame(
  seed: string,
  playerCount: 3 | 4,
  layout: BoardLayout,
  stage: Stage,
): StudioGame {
  const key = `${seed}|${playerCount}|${layout}|${stage}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const seats = SEATS.slice(0, playerCount);
  // The beginner layout starts with pieces already on the board, so it skips the opening.
  let state = hexGame.setup(
    seats.map((seat) => seat.id),
    { board: layout },
    seed,
  );
  const pick = chooser(createRng(`${seed}-studio`, "studio"));
  let moves = 0;
  while (moves < STAGE_MOVES[stage] && hexGame.result(state) === null) {
    const next = step(state, pick);
    if (!next) break;
    state = next;
    moves++;
  }
  const viewer = seats[0]?.id ?? "you";
  let view = hexGame.viewFor(state, viewer);
  if (stage === "crowded")
    view = crowd(
      view,
      seats.map((seat) => seat.id),
    );
  const game = {
    state,
    viewer,
    view,
    colors: Object.fromEntries(seats.map((seat) => [seat.id, seat.color])),
    moves,
  };
  cache.set(key, game);
  return game;
}

/**
 * A visual stress test, not a reachable state: every road of every player, and as many
 * buildings as the spacing of corners allows (four full supplies of 36 buildings cannot fit
 * on 54 corners). Pieces grow from each player's own network where possible.
 */
function crowd(view: HexView, players: readonly PlayerId[]): HexView {
  const buildings = { ...view.buildings };
  const roads = { ...view.roads };
  const edges = Object.keys(view.board.hexes).length > 0 ? allEdges(view) : [];
  const ends = (edge: string) => edge.slice(1).split("|") as [string, string];
  const corners = [...new Set(edges.flatMap(ends))];
  const neighbors = new Map<string, string[]>();
  for (const edge of edges) {
    const [a, b] = ends(edge);
    neighbors.set(a, [...(neighbors.get(a) ?? []), b]);
    neighbors.set(b, [...(neighbors.get(b) ?? []), a]);
  }
  const count = (player: PlayerId, kind: "settlement" | "city") =>
    Object.values(buildings).filter((b) => b.owner === player && b.kind === kind).length;
  const touches = (player: PlayerId, corner: string) =>
    buildings[corner]?.owner === player ||
    edges.some((edge) => roads[edge] === player && ends(edge).includes(corner));
  for (let round = 0; round < 15; round++) {
    for (const player of players) {
      const owned = Object.values(roads).filter((owner) => owner === player).length;
      if (owned < 15) {
        const edge =
          edges.find(
            (candidate) => !roads[candidate] && ends(candidate).some((c) => touches(player, c)),
          ) ?? edges.find((candidate) => !roads[candidate]);
        if (edge) roads[edge] = player;
      }
      const open = (corner: string) =>
        !buildings[corner] && (neighbors.get(corner) ?? []).every((n) => !buildings[n]);
      const free =
        corners.find((corner) => open(corner) && touches(player, corner)) ?? corners.find(open);
      if (
        free &&
        count(player, "settlement") + count(player, "city") < 9 &&
        count(player, "settlement") < 5
      ) {
        buildings[free] = { owner: player, kind: "settlement" };
      } else if (count(player, "city") < 4) {
        const upgrade = Object.keys(buildings).find(
          (corner) =>
            buildings[corner]?.owner === player && buildings[corner]?.kind === "settlement",
        );
        if (upgrade) buildings[upgrade] = { owner: player, kind: "city" };
      }
    }
  }
  return { ...view, buildings, roads };
}

function allEdges(view: HexView): string[] {
  return [...new Set(Object.keys(view.board.hexes).flatMap((hex) => hexEdgesOf(hex)))];
}

function hexEdgesOf(hex: string): string[] {
  const [q, r] = hex.slice(1).split(",").map(Number) as [number, number];
  const corner = (dq: number, dr: number) => `v${3 * q + dq},${3 * r + dr}`;
  const ring = [
    corner(1, -2),
    corner(2, -1),
    corner(1, 1),
    corner(-1, 2),
    corner(-2, 1),
    corner(-1, -1),
  ];
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length] as string;
    return a < b ? `e${a}|${b}` : `e${b}|${a}`;
  });
}

export type TargetMode = "settlement" | "city" | "road" | "robber";
export const TARGET_MODES: readonly TargetMode[] = ["settlement", "city", "road", "robber"];

const PLENTY = { brick: 9, lumber: 9, wool: 9, grain: 9, ore: 9 };

export interface Targets {
  player: PlayerId;
  /** The state the engine was asked about; see `probe`. */
  state: HexState;
  ids: string[];
  actions: Map<string, HexAction>;
}

/**
 * Legal places for the active player, decided by `hexGame.legalActions`. Building is asked
 * of a copy of the state in which that player has already rolled and holds plenty of cards;
 * the robber, of a copy in which they must move it. The rules themselves stay in the engine.
 */
export function probe(
  state: HexState,
  mode: TargetMode,
): { state: HexState; player: PlayerId } | null {
  const player = hexGame.waitingOn(state).players[0];
  if (player === undefined) return null;
  const phase = state.phase.type;
  if (mode === "robber") {
    return { player, state: { ...state, phase: { type: "moveRobber", returnTo: "main" } } };
  }
  if (
    (phase === "setupSettlement" && mode === "settlement") ||
    (phase === "setupRoad" && mode === "road")
  ) {
    return { player, state };
  }
  if (phase === "setupSettlement" || phase === "setupRoad" || phase === "startingRoll") return null;
  const hand = state.hands[player];
  if (!hand) return null;
  return {
    player,
    state: {
      ...state,
      phase: { type: "main" },
      hands: { ...state.hands, [player]: { ...hand, resources: PLENTY } },
    },
  };
}

export function legalTargets(state: HexState, mode: TargetMode): Targets | null {
  const asked = probe(state, mode);
  if (!asked) return null;
  const actions = new Map<string, HexAction>();
  for (const action of hexGame.legalActions(asked.state, asked.player)) {
    const id =
      (mode === "settlement" &&
        (action.type === "buildSettlement" || action.type === "placeSettlement")) ||
      (mode === "city" && action.type === "buildCity")
        ? action.vertex
        : mode === "road" && (action.type === "buildRoad" || action.type === "placeRoad")
          ? action.edge
          : mode === "robber" && action.type === "moveRobber"
            ? action.hex
            : null;
    if (id) actions.set(id, action);
  }
  return { player: asked.player, state: asked.state, ids: [...actions.keys()], actions };
}
