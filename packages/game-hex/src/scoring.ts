import type { PlayerId } from "@bgp/game-core";

import { AWARD_POINTS, LARGEST_ARMY_MINIMUM, PIECE_LIMITS, WINNING_POINTS } from "./constants.js";
import { activePlayer, handOf, type Draft } from "./context.js";
import { longestRoadHolder, roadLength } from "./longest-road.js";
import type { FinalScore, HexState } from "./types.js";

export function piecesLeft(state: HexState, player: PlayerId) {
  let settlements = 0;
  let cities = 0;
  let roads = 0;
  for (const building of Object.values(state.buildings)) {
    if (building.owner !== player) continue;
    if (building.kind === "city") cities++;
    else settlements++;
  }
  for (const owner of Object.values(state.roads)) if (owner === player) roads++;
  return {
    road: PIECE_LIMITS.road - roads,
    settlement: PIECE_LIMITS.settlement - settlements,
    city: PIECE_LIMITS.city - cities,
  };
}

export function scoreOf(state: HexState, player: PlayerId): FinalScore {
  const left = piecesLeft(state, player);
  const settlements = PIECE_LIMITS.settlement - left.settlement;
  const cities = PIECE_LIMITS.city - left.city;
  const victoryPointCards = handOf(state, player).cards.filter(
    (card) => card.kind === "victoryPoint",
  ).length;
  const longestRoad = state.awards.longestRoad === player;
  const largestArmy = state.awards.largestArmy === player;
  const total =
    settlements +
    2 * cities +
    victoryPointCards +
    (longestRoad ? AWARD_POINTS : 0) +
    (largestArmy ? AWARD_POINTS : 0);
  return { player, total, settlements, cities, victoryPointCards, longestRoad, largestArmy };
}

export function publicPoints(state: HexState, player: PlayerId): number {
  const score = scoreOf(state, player);
  return score.total - score.victoryPointCards;
}

/** Call after any change to roads or buildings. */
export function updateLongestRoad(draft: Draft): void {
  const { state } = draft;
  const lengths = new Map(
    state.players.map((player) => [player, roadLength(state.roads, state.buildings, player)]),
  );
  const holder = longestRoadHolder(lengths, state.awards.longestRoad);
  if (holder === state.awards.longestRoad) return;
  state.awards = { ...state.awards, longestRoad: holder };
  draft.events.push({ type: "longestRoadChanged", player: holder });
}

/** A1: call after a knight is played. */
export function updateLargestArmy(draft: Draft, player: PlayerId): void {
  const { state } = draft;
  const knights = handOf(state, player).knightsPlayed;
  const holder = state.awards.largestArmy;
  if (holder === player || knights < LARGEST_ARMY_MINIMUM) return;
  if (holder !== null && knights <= handOf(state, holder).knightsPlayed) return;
  state.awards = { ...state.awards, largestArmy: player };
  draft.events.push({ type: "largestArmyChanged", player });
}

/** V1, V2: only the active player can win, once regular turns have started. */
export function checkVictory(draft: Draft): void {
  const { state } = draft;
  if (state.turn === 0 || state.phase.type === "finished") return;
  const winner = activePlayer(state);
  if (scoreOf(state, winner).total < WINNING_POINTS) return;
  const scores = state.players.map((player) => scoreOf(state, player));
  state.phase = { type: "finished", winner, scores };
  state.offers = [];
  draft.events.push({ type: "gameFinished", winner, scores });
}
