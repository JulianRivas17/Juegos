export const PLAYER_COLORS = ["crimson", "cobalt", "amber", "ivory"] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

export interface PiecePaint {
  /** Faces turned toward the light, then progressively away from it. */
  readonly top: string;
  readonly lit: string;
  readonly shade: string;
  readonly edge: string;
  readonly emblem: string;
}

export const PIECE_PAINT: Readonly<Record<PlayerColor, PiecePaint>> = {
  crimson: { top: "#e0575a", lit: "#b02a32", shade: "#761620", edge: "#3d060c", emblem: "#fff0d8" },
  cobalt: { top: "#5f91e0", lit: "#2b59ac", shade: "#193a75", edge: "#081a3f", emblem: "#fff0d8" },
  amber: { top: "#ffd057", lit: "#e8981a", shade: "#a9630a", edge: "#4f2a00", emblem: "#3d1f00" },
  ivory: { top: "#fffdf2", lit: "#e9ddbc", shade: "#b3a17a", edge: "#463619", emblem: "#4a3413" },
};

/** Each color owns a shape, so ownership never depends on color alone. */
export const EMBLEM_PATH: Readonly<Record<PlayerColor, string>> = {
  crimson: "M0-5A5 5 0 1 1 0 5A5 5 0 1 1 0-5Z",
  cobalt: "M0-6.5L5.5 0L0 6.5L-5.5 0Z",
  amber: "M0-6L6 4.5H-6Z",
  ivory: "M-2-6H2V-2H6V2H2V6H-2V2H-6V-2H-2Z",
};
