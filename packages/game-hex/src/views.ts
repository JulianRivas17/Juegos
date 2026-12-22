import type { PlayerId } from "@bgp/game-core";

import {
  RESOURCES,
  type DevelopmentCard,
  type Resource,
  type ResourceCounts,
} from "./constants.js";
import { activePlayer, handOf, isPlayer } from "./context.js";
import type { EdgeId, HexId, VertexId } from "./geometry.js";
import { roadLength } from "./longest-road.js";
import { totalCards } from "./resources.js";
import { cardPlays } from "./legal.js";
import { piecesLeft, publicPoints, scoreOf } from "./scoring.js";
import type {
  Awards,
  Board,
  Building,
  HexEvent,
  HexState,
  Phase,
  TradeOffer,
  VisibleHexEvent,
} from "./types.js";

export interface PublicPlayer {
  id: PlayerId;
  resourceCount: number;
  developmentCardCount: number;
  knightsPlayed: number;
  publicPoints: number;
  roadLength: number;
  piecesLeft: { road: number; settlement: number; city: number };
}

export interface OwnHand {
  resources: ResourceCounts;
  developmentCards: { kind: DevelopmentCard; playable: boolean }[];
  /** Includes hidden victory point cards. */
  totalPoints: number;
}

export interface HexView {
  /** Null for viewers who are not seated. */
  viewer: PlayerId | null;
  players: PublicPlayer[];
  board: Board;
  robber: HexId;
  buildings: Record<VertexId, Building>;
  roads: Record<EdgeId, PlayerId>;
  supplyAvailable: Record<Resource, boolean>;
  developmentCardsAvailable: boolean;
  turn: number;
  /** Null until the starting player is known. */
  activePlayer: PlayerId | null;
  cardPlayedThisTurn: boolean;
  lastRoll: [number, number] | null;
  awards: Awards;
  offers: TradeOffer[];
  /** Current requirements; the finished phase carries the revealed scores. */
  phase: Phase;
  you: OwnHand | null;
}

const PLAY_ACTIONS = {
  knight: "playKnight",
  roadBuilding: "playRoadBuilding",
  yearOfPlenty: "playYearOfPlenty",
  monopoly: "playMonopoly",
} as const;

function ownHand(state: HexState, player: PlayerId): OwnHand {
  const hand = handOf(state, player);
  const playable = new Set<string>(cardPlays(state, player).map((action) => action.type));
  return {
    resources: hand.resources,
    developmentCards: hand.cards.map(({ kind, boughtTurn }) => ({
      kind,
      playable:
        kind !== "victoryPoint" && boughtTurn < state.turn && playable.has(PLAY_ACTIONS[kind]),
    })),
    totalPoints: scoreOf(state, player).total,
  };
}

export function viewFor(state: HexState, viewer: PlayerId): HexView {
  const seated = isPlayer(state, viewer);
  const supplyAvailable = Object.fromEntries(
    RESOURCES.map((resource) => [resource, state.supply[resource] > 0]),
  ) as Record<Resource, boolean>;
  return {
    viewer: seated ? viewer : null,
    players: state.players.map((id) => {
      const hand = handOf(state, id);
      return {
        id,
        resourceCount: totalCards(hand.resources),
        developmentCardCount: hand.cards.length,
        knightsPlayed: hand.knightsPlayed,
        publicPoints: publicPoints(state, id),
        roadLength: roadLength(state.roads, state.buildings, id),
        piecesLeft: piecesLeft(state, id),
      };
    }),
    board: state.board,
    robber: state.robber,
    buildings: state.buildings,
    roads: state.roads,
    supplyAvailable,
    developmentCardsAvailable: state.deck.length > 0,
    turn: state.turn,
    activePlayer: state.phase.type === "startingRoll" ? null : activePlayer(state),
    cardPlayedThisTurn: state.cardPlayedThisTurn,
    lastRoll: state.lastRoll,
    awards: state.awards,
    offers: state.offers,
    phase: state.phase,
    you: seated ? ownHand(state, viewer) : null,
  };
}

/** Removes stolen resource and bought card types from everyone else. */
export function eventFor(event: HexEvent, viewer: PlayerId): VisibleHexEvent {
  if (event.type === "resourceStolen" && viewer !== event.thief && viewer !== event.victim) {
    const { type, thief, victim, stolen } = event;
    return { type, thief, victim, stolen };
  }
  if (event.type === "developmentCardBought" && viewer !== event.player) {
    return { type: event.type, player: event.player };
  }
  return event;
}
