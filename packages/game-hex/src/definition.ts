import { createRng, shuffle, type GameDefinition, type PlayerId } from "@bgp/game-core";

import { applyAction } from "./apply.js";
import { createBoard } from "./board.js";
import {
  DEVELOPMENT_CARD_COUNTS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RESOURCE_CARDS_PER_TYPE,
  type DevelopmentCard,
} from "./constants.js";
import type { Draft } from "./context.js";
import { HEX_IDS, type HexId } from "./geometry.js";
import { allowsStale, autoAction, gameResult, waitingOn } from "./flow.js";
import { legalActionsFor } from "./legal.js";
import { emptyCounts } from "./resources.js";
import { placeBeginnerPieces } from "./rules/setup.js";
import type { HexAction, HexEvent, HexOptions, HexState, VisibleHexEvent } from "./types.js";
import { eventFor, viewFor, type HexView } from "./views.js";

/** Raise when a change would make stored matches behave differently. */
export const ENGINE_VERSION = "1";

const BOARD_LAYOUTS: readonly unknown[] = ["beginner", "standard", "random"];

function validatePlayers(players: readonly PlayerId[]): void {
  if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new RangeError(`This game needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players.`);
  }
  // IDs are used as record keys, so object prototype names are reserved too.
  const reserved = (id: unknown) =>
    typeof id !== "string" || id === "" || id === "system" || id in Object.prototype;
  // Array.from turns holes in a sparse array into values that get checked.
  if (Array.from(players).some(reserved) || new Set(players).size !== players.length) {
    throw new RangeError("Player IDs must be unique, non-empty and not reserved.");
  }
}

function setup(players: readonly PlayerId[], options: HexOptions, seed: string): HexState {
  validatePlayers(players);
  if (!BOARD_LAYOUTS.includes(options?.board)) throw new RangeError("Unknown board layout.");
  if (typeof seed !== "string") throw new RangeError("The seed must be a string.");

  const { board } = createBoard(options.board, createRng(seed, "board"));
  const cards = (Object.keys(DEVELOPMENT_CARD_COUNTS) as DevelopmentCard[]).flatMap((kind) =>
    Array<DevelopmentCard>(DEVELOPMENT_CARD_COUNTS[kind]).fill(kind),
  );
  const deck = shuffle(cards, createRng(seed, "deck"));
  const supply = emptyCounts();
  for (const resource of Object.keys(supply) as (keyof typeof supply)[]) {
    supply[resource] = RESOURCE_CARDS_PER_TYPE;
  }

  const draft: Draft = {
    events: [],
    state: {
      players: [...players],
      rng: {
        start: createRng(seed, "start"),
        dice: createRng(seed, "dice"),
        steal: createRng(seed, "steal"),
        auto: createRng(seed, "auto"),
      },
      board,
      robber: HEX_IDS.find((hex) => board.hexes[hex]?.terrain === "desert") as HexId,
      buildings: {},
      roads: {},
      supply,
      deck: deck.items,
      playedProgress: { roadBuilding: 0, yearOfPlenty: 0, monopoly: 0 },
      hands: Object.fromEntries(
        players.map((player) => [
          player,
          { resources: emptyCounts(), cards: [], knightsPlayed: 0 },
        ]),
      ),
      turn: 0,
      startingSeat: 0,
      activeSeat: 0,
      cardPlayedThisTurn: false,
      lastRoll: null,
      awards: { longestRoad: null, largestArmy: null },
      offers: [],
      nextOfferId: 1,
      phase: { type: "startingRoll", contenders: [...players], rolls: {} },
    },
  };
  if (options.board === "beginner") placeBeginnerPieces(draft);
  return draft.state;
}

export const hexGame: GameDefinition<
  HexState,
  HexAction,
  HexEvent,
  HexView,
  VisibleHexEvent,
  HexOptions
> = {
  setup,
  apply: applyAction,
  viewFor,
  eventFor,
  legalActions: legalActionsFor,
  waitingOn,
  autoAction,
  allowsStale,
  result: gameResult,
};
