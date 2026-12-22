/**
 * Shared pieces of terrain art. Tile space runs from -90 to 90; the number token covers the
 * middle (radius 45), pieces stand on corners and paths (beyond radius 76). Landmarks therefore
 * sit on a ring of radius 60, aimed at corners, where nothing else is drawn on top of them.
 */
import type { Point } from "../coordinates.js";
import { artRandom, between } from "../random.js";
import { blobPath } from "../shapes.js";

/** Six landmark spots, one toward each corner, clockwise from the top. */
export const SPOTS: readonly Point[] = [-90, -30, 30, 90, 150, 210].map((angle) => ({
  x: Math.round(Math.cos((angle * Math.PI) / 180) * 60),
  y: Math.round(Math.sin((angle * Math.PI) / 180) * 60),
}));

export const spot = (index: number): Point => SPOTS[((index % 6) + 6) % 6] as Point;

export interface Ground {
  readonly base: string;
  readonly dark: string;
  readonly light: string;
}

/** Broad, soft patches of tone that keep a ground from looking flat. */
export function Patches({
  seed,
  ground,
  count = 10,
  opacity = 0.45,
}: {
  seed: string;
  ground: Ground;
  count?: number;
  opacity?: number;
}) {
  const random = artRandom(`${seed}-patches`);
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <path
          key={i}
          d={blobPath(
            `${seed}-patch-${i}`,
            { x: between(random, -70, 70), y: between(random, -70, 70) },
            between(random, 20, 38),
            between(random, 12, 22),
          )}
          fill={i % 2 ? ground.light : ground.dark}
          fillOpacity={opacity}
        />
      ))}
    </>
  );
}

/** Points scattered in a ring, clear of the token. */
export function ring(seed: string, count: number, inner = 48, outer = 84): Point[] {
  const random = artRandom(seed);
  return Array.from({ length: count }, () => {
    const angle = between(random, 0, Math.PI * 2);
    const distance = between(random, inner, outer);
    return {
      x: +(Math.cos(angle) * distance).toFixed(1),
      y: +(Math.sin(angle) * distance).toFixed(1),
    };
  });
}

/** Light falling from the top left across the whole tile, and a darker lower-right. */
export function TileLightDefs() {
  return (
    <linearGradient id="tile-light" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#fff4d6" stopOpacity="0.16" />
      <stop offset="0.5" stopColor="#fff4d6" stopOpacity="0" />
      <stop offset="1" stopColor="#1a0c00" stopOpacity="0.18" />
    </linearGradient>
  );
}

/** Uses the gradient above, which the board defines once. */
export function TileLight() {
  return <rect x="-100" y="-100" width="200" height="200" fill="url(#tile-light)" />;
}
