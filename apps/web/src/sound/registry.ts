/**
 * Every sound the table makes. Files come from `scripts/make-sounds.mjs` (synthesized, no
 * recorded audio). Vite turns each import into a hashed URL; nothing loads until played.
 */
import award from "./assets/award.wav?url";
import card from "./assets/card.wav?url";
import city from "./assets/city.wav?url";
import coins from "./assets/coins.wav?url";
import dice from "./assets/dice.wav?url";
import error from "./assets/error.wav?url";
import robber from "./assets/robber.wav?url";
import sea from "./assets/sea.wav?url";
import turn from "./assets/turn.wav?url";
import victory from "./assets/victory.wav?url";
import wood from "./assets/wood.wav?url";

export const SOUND_CATEGORIES = ["effects", "interface", "ambience", "music"] as const;
export type SoundCategory = (typeof SOUND_CATEGORIES)[number];

export interface SoundSpec {
  readonly src: string;
  readonly category: SoundCategory;
  /** Mix level before the player's own volume, 0 to 1. */
  readonly volume: number;
  readonly loop?: boolean;
}

export const SOUNDS = {
  dice: { src: dice, category: "effects", volume: 0.9 },
  card: { src: card, category: "effects", volume: 0.7 },
  wood: { src: wood, category: "effects", volume: 0.85 },
  city: { src: city, category: "effects", volume: 0.85 },
  robber: { src: robber, category: "effects", volume: 0.8 },
  coins: { src: coins, category: "effects", volume: 0.7 },
  award: { src: award, category: "effects", volume: 0.8 },
  victory: { src: victory, category: "effects", volume: 0.9 },
  turn: { src: turn, category: "interface", volume: 0.7 },
  error: { src: error, category: "interface", volume: 0.6 },
  sea: { src: sea, category: "ambience", volume: 0.5, loop: true },
} as const satisfies Record<string, SoundSpec>;

export type SoundId = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];
