/** Every card the game shows, with its kind, words and art. */
import { AWARD_POINTS, RESOURCES, type DevelopmentCard, type Resource } from "@bgp/game-hex/board";
import type { ComponentType } from "react";

import type { MessageKey } from "../i18n/messages.js";
import { KnightArt, LumberArt } from "./art.js";
import {
  GreatRoadArt,
  GuardArt,
  HarvestArt,
  MarketArt,
  MonumentArt,
  RoadCrewArt,
} from "./art/development.js";
import { BrickArt, GrainArt, OreArt, WoolArt } from "./art/resources.js";

/** Display order: the common card first, the hidden point last. */
export const DEVELOPMENT_CARDS: readonly DevelopmentCard[] = [
  "knight",
  "roadBuilding",
  "yearOfPlenty",
  "monopoly",
  "victoryPoint",
];

export type Award = "longestRoad" | "largestArmy";
export const AWARDS: readonly Award[] = ["longestRoad", "largestArmy"];

export type CardId = Resource | DevelopmentCard | Award;
export type CardKind = "resource" | "development" | "award";

export interface CardInfo {
  readonly id: CardId;
  readonly kind: CardKind;
  readonly name: MessageKey;
  /** Flavor for resources, the rule for everything else. */
  readonly text: MessageKey;
  readonly Art: ComponentType;
  /** Points printed on the card, if any. */
  readonly points?: number;
}

const ART: Record<CardId, ComponentType> = {
  lumber: LumberArt,
  brick: BrickArt,
  wool: WoolArt,
  grain: GrainArt,
  ore: OreArt,
  knight: KnightArt,
  roadBuilding: RoadCrewArt,
  yearOfPlenty: HarvestArt,
  monopoly: MarketArt,
  victoryPoint: MonumentArt,
  longestRoad: GreatRoadArt,
  largestArmy: GuardArt,
};

export const CARDS: Readonly<Record<CardId, CardInfo>> = Object.fromEntries([
  ...RESOURCES.map((id) => [
    id,
    { id, kind: "resource", name: `resource.${id}`, text: `cards.${id}.flavor`, Art: ART[id] },
  ]),
  ...DEVELOPMENT_CARDS.map((id) => [
    id,
    {
      id,
      kind: "development",
      name: `cards.${id}.name`,
      text: `cards.${id}.rule`,
      Art: ART[id],
      ...(id === "victoryPoint" ? { points: 1 } : {}),
    },
  ]),
  ...AWARDS.map((id) => [
    id,
    {
      id,
      kind: "award",
      name: `cards.${id}.name`,
      text: `cards.${id}.rule`,
      Art: ART[id],
      points: AWARD_POINTS,
    },
  ]),
]) as Record<CardId, CardInfo>;

export const CARD_IDS = Object.keys(CARDS) as CardId[];
