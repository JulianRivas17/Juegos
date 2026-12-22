export const RESOURCES = ["brick", "lumber", "wool", "grain", "ore"] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResourceCounts = Record<Resource, number>;

export const TERRAINS = ["hills", "forest", "pasture", "fields", "mountains", "desert"] as const;
export type Terrain = (typeof TERRAINS)[number];

export const TERRAIN_RESOURCE: Readonly<Record<Terrain, Resource | null>> = {
  hills: "brick",
  forest: "lumber",
  pasture: "wool",
  fields: "grain",
  mountains: "ore",
  desert: null,
};

export const TERRAIN_COUNTS: Readonly<Record<Terrain, number>> = {
  fields: 4,
  forest: 4,
  pasture: 4,
  hills: 3,
  mountains: 3,
  desert: 1,
};

export type DevelopmentCard =
  "knight" | "victoryPoint" | "roadBuilding" | "yearOfPlenty" | "monopoly";

export const DEVELOPMENT_CARD_COUNTS: Readonly<Record<DevelopmentCard, number>> = {
  knight: 14,
  victoryPoint: 5,
  roadBuilding: 2,
  yearOfPlenty: 2,
  monopoly: 2,
};

export const RESOURCE_CARDS_PER_TYPE = 19;
export const PIECE_LIMITS = { road: 15, settlement: 5, city: 4 } as const;

export const COSTS = {
  road: { brick: 1, lumber: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { ore: 3, grain: 2 },
  developmentCard: { ore: 1, wool: 1, grain: 1 },
} as const satisfies Record<string, Partial<ResourceCounts>>;

export const WINNING_POINTS = 10;
export const LONGEST_ROAD_MINIMUM = 5;
export const LARGEST_ARMY_MINIMUM = 3;
export const AWARD_POINTS = 2;
export const MAX_HAND_ON_SEVEN = 7;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 4;
