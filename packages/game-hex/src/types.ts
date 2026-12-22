import type { PlayerId, RngState } from "@bgp/game-core";

import type { DevelopmentCard, Resource, ResourceCounts, Terrain } from "./constants.js";
import type { EdgeId, HexId, VertexId } from "./geometry.js";

export type BoardLayout = "beginner" | "standard" | "random";

export interface HexOptions {
  board: BoardLayout;
}

export interface HexTile {
  terrain: Terrain;
  token: number | null;
}

export type HarborType = Resource | "generic";

export interface Harbor {
  edge: EdgeId;
  type: HarborType;
}

export interface Board {
  hexes: Record<HexId, HexTile>;
  harbors: Harbor[];
}

export interface Building {
  owner: PlayerId;
  kind: "settlement" | "city";
}

export interface HeldCard {
  kind: DevelopmentCard;
  boughtTurn: number;
}

export interface PlayerState {
  resources: ResourceCounts;
  cards: HeldCard[];
  knightsPlayed: number;
}

export interface TradeOffer {
  id: number;
  from: PlayerId;
  /** Cards the proposer hands over. */
  give: ResourceCounts;
  /** Cards the proposer wants back. */
  receive: ResourceCounts;
  responses: Record<PlayerId, "accept" | "decline">;
}

export interface FinalScore {
  player: PlayerId;
  total: number;
  settlements: number;
  cities: number;
  victoryPointCards: number;
  longestRoad: boolean;
  largestArmy: boolean;
}

export type ResumePhase = "preRoll" | "main";

export type Phase =
  | { type: "startingRoll"; contenders: PlayerId[]; rolls: Record<PlayerId, number> }
  | { type: "setupSettlement"; index: number }
  | { type: "setupRoad"; index: number; vertex: VertexId }
  | { type: "preRoll" }
  | { type: "discard"; owed: Record<PlayerId, number> }
  | { type: "moveRobber"; returnTo: ResumePhase }
  | { type: "steal"; candidates: PlayerId[]; returnTo: ResumePhase }
  | { type: "main" }
  | { type: "roadBuilding"; remaining: number; returnTo: ResumePhase }
  | { type: "finished"; winner: PlayerId; scores: FinalScore[] };

export interface Awards {
  longestRoad: PlayerId | null;
  largestArmy: PlayerId | null;
}

export type RngStream = "start" | "dice" | "steal" | "auto";

export interface HexState {
  players: PlayerId[];
  /**
   * One secret stream per purpose, so that stealing or autoPlay never changes later
   * dice. The seed and the board and deck streams are discarded after setup.
   */
  rng: Record<RngStream, RngState>;
  board: Board;
  robber: HexId;
  buildings: Record<VertexId, Building>;
  roads: Record<EdgeId, PlayerId>;
  supply: ResourceCounts;
  deck: DevelopmentCard[];
  playedProgress: Record<"roadBuilding" | "yearOfPlenty" | "monopoly", number>;
  hands: Record<PlayerId, PlayerState>;
  /** 0 until the first regular turn starts. */
  turn: number;
  startingSeat: number;
  activeSeat: number;
  cardPlayedThisTurn: boolean;
  lastRoll: [number, number] | null;
  awards: Awards;
  offers: TradeOffer[];
  nextOfferId: number;
  phase: Phase;
}

export type HexAction =
  | { type: "rollForStart" }
  | { type: "placeSettlement"; vertex: VertexId }
  | { type: "placeRoad"; edge: EdgeId }
  | { type: "rollDice" }
  | { type: "discard"; resources: Partial<ResourceCounts> }
  | { type: "moveRobber"; hex: HexId }
  | { type: "stealFrom"; victim: PlayerId }
  | { type: "buildRoad"; edge: EdgeId }
  | { type: "buildSettlement"; vertex: VertexId }
  | { type: "buildCity"; vertex: VertexId }
  | { type: "buyDevelopmentCard" }
  | { type: "playKnight" }
  | { type: "playRoadBuilding" }
  | { type: "placeFreeRoad"; edge: EdgeId }
  | { type: "playYearOfPlenty"; resources: Resource[] }
  | { type: "playMonopoly"; resource: Resource }
  | { type: "tradeWithSupply"; give: Resource; receive: Resource }
  | { type: "proposeTrade"; give: Partial<ResourceCounts>; receive: Partial<ResourceCounts> }
  | { type: "respondToTrade"; offerId: number; response: "accept" | "decline" }
  | { type: "confirmTrade"; offerId: number; partner: PlayerId }
  | { type: "cancelTrade" }
  | { type: "endTurn" }
  | { type: "autoPlay"; player: PlayerId };

export type HexEvent =
  | { type: "startingRolled"; player: PlayerId; dice: [number, number] }
  | { type: "startingTied"; players: PlayerId[] }
  | { type: "startingPlayerChosen"; player: PlayerId }
  | { type: "settlementBuilt"; player: PlayerId; vertex: VertexId }
  | { type: "cityBuilt"; player: PlayerId; vertex: VertexId }
  | { type: "roadBuilt"; player: PlayerId; edge: EdgeId }
  | { type: "startingResources"; player: PlayerId; resources: ResourceCounts }
  | { type: "turnStarted"; player: PlayerId; turn: number }
  | { type: "diceRolled"; player: PlayerId; dice: [number, number] }
  | {
      type: "resourcesProduced";
      gains: Record<PlayerId, ResourceCounts>;
      shortages: Resource[];
    }
  | { type: "cardsDiscarded"; player: PlayerId; resources: ResourceCounts }
  | { type: "robberMoved"; player: PlayerId; hex: HexId }
  | {
      type: "resourceStolen";
      thief: PlayerId;
      victim: PlayerId;
      /** False when the victim had no cards. */
      stolen: boolean;
      resource: Resource | null;
    }
  | { type: "developmentCardBought"; player: PlayerId; card: DevelopmentCard }
  | {
      type: "developmentCardPlayed";
      player: PlayerId;
      card: Exclude<DevelopmentCard, "victoryPoint">;
    }
  | { type: "yearOfPlentyTaken"; player: PlayerId; resources: ResourceCounts }
  | {
      type: "monopolyTaken";
      player: PlayerId;
      resource: Resource;
      taken: Record<PlayerId, number>;
    }
  | {
      type: "supplyTraded";
      player: PlayerId;
      give: Resource;
      amount: number;
      receive: Resource;
    }
  | { type: "tradeProposed"; offer: TradeOffer }
  | { type: "tradeResponded"; offerId: number; player: PlayerId; response: "accept" | "decline" }
  | { type: "tradeCancelled"; offerId: number }
  | {
      type: "tradeCompleted";
      /** The offer this trade closed. */
      offerId: number;
      from: PlayerId;
      to: PlayerId;
      give: ResourceCounts;
      receive: ResourceCounts;
    }
  | { type: "longestRoadChanged"; player: PlayerId | null }
  | { type: "largestArmyChanged"; player: PlayerId }
  | { type: "gameFinished"; winner: PlayerId; scores: FinalScore[] };

type Redacted<E, K extends keyof E> = Omit<E, K> & Partial<Pick<E, K>>;

export type VisibleHexEvent =
  | Exclude<HexEvent, { type: "resourceStolen" | "developmentCardBought" }>
  | Redacted<Extract<HexEvent, { type: "resourceStolen" }>, "resource">
  | Redacted<Extract<HexEvent, { type: "developmentCardBought" }>, "card">;
