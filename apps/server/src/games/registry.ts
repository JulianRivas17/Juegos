import type { GameDefinition } from "@bgp/game-core";
import { ENGINE_VERSION, MAX_PLAYERS, MIN_PLAYERS, hexGame } from "@bgp/game-hex";
import { z } from "zod";

/** A game seen from outside: the server only passes its values around. */
export type AnyGame = GameDefinition<unknown, { type: string }, unknown, unknown, unknown, unknown>;

export interface RegisteredGame {
  id: string;
  engineVersion: string;
  definition: AnyGame;
  minPlayers: number;
  maxPlayers: number;
  colors: readonly string[];
  optionsSchema: z.ZodType<Record<string, unknown>>;
  defaultOptions: Record<string, unknown>;
}

const hex: RegisteredGame = {
  id: "hex",
  engineVersion: ENGINE_VERSION,
  definition: hexGame as unknown as AnyGame,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  colors: ["red", "blue", "white", "orange"],
  optionsSchema: z.strictObject({ board: z.enum(["beginner", "standard", "random"]) }),
  defaultOptions: { board: "standard" },
};

export type GameRegistry = ReadonlyMap<string, RegisteredGame>;

export const gameRegistry: GameRegistry = new Map([[hex.id, hex]]);
