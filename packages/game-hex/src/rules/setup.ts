import type { PlayerId } from "@bgp/game-core";

import { BEGINNER_POSITIONS } from "../beginner.js";
import { TERRAIN_RESOURCE, type ResourceCounts } from "../constants.js";
import { activePlayer, randomInt, tileOf, type Draft, type RuleResult } from "../context.js";
import {
  edgeId,
  isEdgeId,
  isVertexId,
  vertexHexes,
  vertexId,
  type EdgeId,
  type VertexId,
} from "../geometry.js";
import { isOpenVertex, setupRoadSpots } from "../placement.js";
import { emptyCounts, totalCards } from "../resources.js";
import { takeFromSupply } from "../transfers.js";
import type { HexState } from "../types.js";
import { updateLongestRoad } from "../scoring.js";

export function rollPair(draft: Draft, stream: "start" | "dice"): [number, number] {
  return [randomInt(draft, stream, 6) + 1, randomInt(draft, stream, 6) + 1];
}

/** S2, S3: clockwise from the starting seat, then back. */
export function setupSeat(state: HexState, index: number): number {
  const count = state.players.length;
  const offset = index < count ? index : 2 * count - 1 - index;
  return (state.startingSeat + offset) % count;
}

function startFirstTurn(draft: Draft): void {
  const { state } = draft;
  state.activeSeat = state.startingSeat;
  state.turn = 1;
  state.phase = { type: "preRoll" };
  draft.events.push({ type: "turnStarted", player: activePlayer(state), turn: 1 });
}

/** S1: tied leaders roll again. */
export function rollForStart(draft: Draft, actor: PlayerId): RuleResult {
  const { state } = draft;
  const { phase } = state;
  if (phase.type !== "startingRoll") return "WRONG_PHASE";
  if (!phase.contenders.includes(actor) || Object.hasOwn(phase.rolls, actor)) {
    return "NOT_YOUR_TURN";
  }
  const dice = rollPair(draft, "start");
  draft.events.push({ type: "startingRolled", player: actor, dice });
  const rolls = { ...phase.rolls, [actor]: dice[0] + dice[1] };
  if (phase.contenders.some((player) => !Object.hasOwn(rolls, player))) {
    state.phase = { ...phase, rolls };
    return null;
  }

  const highest = Math.max(...phase.contenders.map((player) => rolls[player] as number));
  const leaders = phase.contenders.filter((player) => rolls[player] === highest);
  if (leaders.length > 1) {
    state.phase = { type: "startingRoll", contenders: leaders, rolls: {} };
    draft.events.push({ type: "startingTied", players: leaders });
    return null;
  }
  const winner = leaders[0] as PlayerId;
  state.startingSeat = state.players.indexOf(winner);
  draft.events.push({ type: "startingPlayerChosen", player: winner });
  if (Object.keys(state.buildings).length > 0) {
    startFirstTurn(draft);
  } else {
    state.activeSeat = state.startingSeat;
    state.phase = { type: "setupSettlement", index: 0 };
  }
  return null;
}

/** S4: one card per adjacent producing hex. */
function grantStartingResources(draft: Draft, player: PlayerId, vertex: VertexId): void {
  const resources: ResourceCounts = emptyCounts();
  for (const hex of vertexHexes(vertex)) {
    const resource = TERRAIN_RESOURCE[tileOf(draft.state, hex).terrain];
    if (resource) resources[resource]++;
  }
  if (totalCards(resources) === 0) return;
  takeFromSupply(draft, player, resources);
  draft.events.push({ type: "startingResources", player, resources });
}

function addSettlement(draft: Draft, player: PlayerId, vertex: VertexId): void {
  draft.state.buildings = {
    ...draft.state.buildings,
    [vertex]: { owner: player, kind: "settlement" },
  };
  draft.events.push({ type: "settlementBuilt", player, vertex });
}

function addRoad(draft: Draft, player: PlayerId, edge: EdgeId): void {
  draft.state.roads = { ...draft.state.roads, [edge]: player };
  draft.events.push({ type: "roadBuilt", player, edge });
}

export function placeSetupSettlement(draft: Draft, actor: PlayerId, vertex: unknown): RuleResult {
  const { state } = draft;
  const { phase } = state;
  if (phase.type !== "setupSettlement") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  if (!isVertexId(vertex) || !isOpenVertex(state, vertex)) return "INVALID_LOCATION";
  addSettlement(draft, actor, vertex);
  if (phase.index >= state.players.length) grantStartingResources(draft, actor, vertex);
  state.phase = { type: "setupRoad", index: phase.index, vertex };
  return null;
}

export function placeSetupRoad(draft: Draft, actor: PlayerId, edge: unknown): RuleResult {
  const { state } = draft;
  const { phase } = state;
  if (phase.type !== "setupRoad") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  if (!isEdgeId(edge) || !setupRoadSpots(state, phase.vertex).includes(edge)) {
    return "INVALID_LOCATION";
  }
  addRoad(draft, actor, edge);
  updateLongestRoad(draft);
  const index = phase.index + 1;
  if (index === 2 * state.players.length) {
    startFirstTurn(draft);
  } else {
    state.activeSeat = setupSeat(state, index);
    state.phase = { type: "setupSettlement", index };
  }
  return null;
}

/** B4: fixed starting pieces; position n belongs to seat n. */
export function placeBeginnerPieces(draft: Draft): void {
  draft.state.players.forEach((player, seat) => {
    const position = BEGINNER_POSITIONS[seat];
    if (!position) return;
    addSettlement(draft, player, vertexId(...position.starred));
    addSettlement(draft, player, vertexId(...position.other));
    for (const road of position.roads) addRoad(draft, player, edgeId(...road));
    const resources = emptyCounts();
    for (const resource of position.resources) resources[resource]++;
    takeFromSupply(draft, player, resources);
  });
}
