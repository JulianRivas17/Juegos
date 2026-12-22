import type { GameError } from "@bgp/game-core";

export const ERROR_MESSAGES = {
  MALFORMED_ACTION: "The action is malformed.",
  UNKNOWN_PLAYER: "That player is not in this game.",
  SYSTEM_ONLY: "Only the system can send this action.",
  PLAYER_ONLY: "The system cannot send player actions.",
  GAME_FINISHED: "The game is over.",
  WRONG_PHASE: "That action is not available right now.",
  NOT_YOUR_TURN: "It is not your turn.",
  NOTHING_OWED: "That player has nothing to resolve.",
  NO_SAFE_DEFAULT: "No safe default action exists.",
  INVALID_LOCATION: "That location is not allowed.",
  NO_PIECES_LEFT: "You have no pieces of that type left.",
  INSUFFICIENT_RESOURCES: "You do not have the required cards.",
  INVALID_DISCARD: "That is not a valid discard.",
  INVALID_VICTIM: "You cannot steal from that player.",
  SUPPLY_EMPTY: "The supply cannot provide those cards.",
  DECK_EMPTY: "No development cards are left.",
  NO_PLAYABLE_CARD: "You have no card of that type that can be played.",
  CARD_ALREADY_PLAYED: "Only one development card can be played per turn.",
  INVALID_TRADE: "That trade is not allowed.",
  UNKNOWN_OFFER: "That offer is not open.",
  TRADE_UNAVAILABLE: "This trade cannot be completed.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export function gameError(code: ErrorCode): GameError {
  return { code, message: ERROR_MESSAGES[code] };
}
