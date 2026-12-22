/**
 * Hills: clay country cut into terraces, with a pit where the clay is dug, a domed kiln and
 * rows of bricks drying in the sun. The kiln's smoke rises on the ambient layer.
 */
import { memo } from "react";

import type { Point } from "../coordinates.js";
import { blobPath } from "../shapes.js";
import { Patches, TileLight, ring, spot, type Ground } from "./common.js";

const GROUND: Ground = { base: "#b2633c", dark: "#8c4a2d", light: "#cf8a58" };

interface Layout {
  /** Terrace direction in degrees. */
  readonly angle: number;
  readonly kiln: number;
  readonly pit: number;
  readonly yard: number;
}

/** Spot indices: 0 top, 1 upper right, 2 lower right, 3 bottom, 4 lower left, 5 upper left. */
const LAYOUTS: readonly Layout[] = [
  { angle: -8, kiln: 5, pit: 3, yard: 1 },
  { angle: 12, kiln: 1, pit: 4, yard: 0 },
  { angle: -22, kiln: 3, pit: 0, yard: 5 },
];

const layout = (variant: number) => LAYOUTS[variant % LAYOUTS.length] as Layout;

/**
 * A domed hill cut into terraces: each level a lighter, smaller ellipse stepping up, with a
 * shaded riser below it and light catching its upper-left rim.
 */
function TerracedHill({ x, y, size, tilt }: Point & { size: number; tilt: number }) {
  const levels = [0, 1, 2, 3];
  const tones = ["#a9583a", "#ba6943", "#c97a4e", "#d78c5c"];
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}>
      <ellipse cx="10" cy="14" rx="74" ry="40" fill="#5a2412" fillOpacity="0.28" />
      {levels.map((level) => {
        const rx = 70 * (1 - level * 0.22);
        const ry = 40 * (1 - level * 0.22);
        const cy = -level * 9;
        return (
          <g key={level}>
            <ellipse cx="3" cy={cy + 6} rx={rx} ry={ry} fill="#7a3720" />
            <ellipse cy={cy} rx={rx} ry={ry} fill={tones[level]} />
            <path
              d={`M${-rx * 0.96} ${cy + ry * 0.1}A${rx} ${ry} 0 0 1 ${rx * 0.3} ${cy - ry * 0.95}`}
              fill="none"
              stroke="#f0ad7e"
              strokeWidth={2.4 - level * 0.3}
              strokeLinecap="round"
              strokeOpacity="0.75"
            />
          </g>
        );
      })}
    </g>
  );
}

/** Two hills per tile, placed away from the kiln and the pit. */
const HILL_PLACES: readonly (readonly [Point, Point])[] = [
  [
    { x: 44, y: -52 },
    { x: -48, y: 56 },
  ],
  [
    { x: -46, y: -50 },
    { x: 52, y: 48 },
  ],
  [
    { x: 48, y: -44 },
    { x: -50, y: 14 },
  ],
];

function ClayPit({ x, y, seed }: Point & { seed: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={blobPath(`${seed}-pit`, { x: 0, y: 0 }, 19, 11, 0.12)} fill="#6a2f1a" />
      <path d={blobPath(`${seed}-pit-wall`, { x: 2, y: 2 }, 16, 8.5, 0.12)} fill="#9a4b2c" />
      <path d={blobPath(`${seed}-pit-floor`, { x: 3, y: 3 }, 12, 6, 0.15)} fill="#c27148" />
      {/* Rain water at the bottom, catching the sky. */}
      <ellipse cx="6" cy="4" rx="6" ry="2.6" fill="#7fb0b0" />
      <ellipse cx="4.5" cy="3.4" rx="2.6" ry="0.9" fill="#d8f0ec" />
      {/* A spade left in the spoil heap. */}
      <path d="M-14 -6l-8-12" stroke="#5a3b1c" strokeWidth="2" strokeLinecap="round" />
      <path d="M-23-21l4-2 3 5-4 2Z" fill="#b9c0c4" />
    </g>
  );
}

function Kiln({ x, y }: Point) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="5" cy="11" rx="20" ry="5" fill="#3a1606" fillOpacity="0.4" />
      {/* Chimney behind the dome. */}
      <path d="M4-20h7v14H4Z" fill="#7a3a22" />
      <path d="M3-22h9v3H3Z" fill="#5c2814" />
      {/* Brick dome, lit on its upper left. */}
      <path d="M-15 10C-15-6-8-13 0-13S15-6 15 10Z" fill="#a24c2c" />
      <path d="M0-13C9-12 15-5 15 10H6C10 1 8-8 0-13Z" fill="#6e2f1b" />
      <path d="M-12 4H12M-14 -2H13M-10-8H9" stroke="#7a3520" strokeWidth="0.9" opacity="0.7" />
      <path
        d="M-11 3C-11-6-6-11 0-12"
        fill="none"
        stroke="#e48d62"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* The fire mouth, glowing. */}
      <path d="M-5 10V4q5-6 10 0v6Z" fill="#2b1208" />
      <path d="M-3.5 10V5.5q3.5-4 7 0V10Z" fill="#ff9a3c" />
      <path d="M-2 10V7q2-2 4 0v3Z" fill="#ffe08a" />
    </g>
  );
}

/** Bricks laid out on edge in rows to dry, with one stack ready to carry. */
/**
 * Bricks drying on a trodden earth yard: two rows of real brick shapes, each with a lit top, a
 * shaded end and a shadow, and a finished stack beside them.
 */
function DryingYard({ x, y }: Point) {
  const brick = (bx: number, by: number) => (
    <g key={`${bx},${by}`} transform={`translate(${bx} ${by})`}>
      <path d="M1.5 5.5h9v1.6h-9Z" fill="#3a1606" fillOpacity="0.35" />
      <path d="M0 1.5h8.5v4H0Z" fill="#b5502f" />
      <path d="M0 1.5h8.5l1.5-1.5H1.5Z" fill="#e3875c" />
      <path d="M8.5 1.5L10 0v4l-1.5 1.5Z" fill="#7a2e1a" />
    </g>
  );
  return (
    <g transform={`translate(${x - 16} ${y - 9})`}>
      <path d="M-4-4C6-7 26-7 36-3L37 18C24 21 6 21-5 18Z" fill="#7c3d24" />
      <path d="M-4-4C6-7 26-7 36-3" fill="none" stroke="#c97a52" strokeWidth="1.2" />
      {[0, 9].flatMap((row) => [0, 11, 22].map((column) => brick(column + (row ? 4 : 0), row)))}
      <g transform="translate(26 4)">
        <ellipse cx="6" cy="11" rx="9" ry="2.4" fill="#3a1606" fillOpacity="0.4" />
        {[0, 1, 2, 3].map((level) => (
          <g key={level} transform={`translate(0 ${8 - level * 3.4})`}>
            <path d="M0 0h9v3.4H0Z" fill="#a8452a" />
            <path d="M0 0h9l1.5-1.5H1.5Z" fill="#dc7d55" />
            <path d="M9 0l1.5-1.5v3.4L9 3.4Z" fill="#6e2716" />
          </g>
        ))}
      </g>
    </g>
  );
}

export const HillsGround = memo(function HillsGround({
  variant,
  seed,
}: {
  variant: number;
  seed: string;
}) {
  const { angle, kiln, pit, yard } = layout(variant);
  return (
    <g>
      <rect x="-100" y="-100" width="200" height="200" fill={GROUND.base} />
      <Patches seed={seed} ground={GROUND} count={8} opacity={0.3} />
      {(HILL_PLACES[variant % HILL_PLACES.length] as readonly [Point, Point]).map((place, i) => (
        <TerracedHill key={i} {...place} size={i ? 0.62 : 0.72} tilt={angle} />
      ))}
      {ring(`${seed}-scrub`, 9, 50, 86).map((point, i) => (
        <g key={i} transform={`translate(${point.x} ${point.y})`}>
          <path
            d={blobPath(`${seed}-scrub-${i}`, { x: 1, y: 2 }, 5, 3)}
            fill="#4a1e0c"
            fillOpacity="0.3"
          />
          <path d={blobPath(`${seed}-scrub-${i}`, { x: 0, y: 0 }, 4.5, 3.2)} fill="#76803a" />
          <circle cx="-1.2" cy="-1" r="1.4" fill="#a3ad55" />
        </g>
      ))}
      {/* Landmarks are drawn larger than life so they read at phone size. */}
      <g transform={`translate(${spot(pit).x} ${spot(pit).y}) scale(1.3)`}>
        <ClayPit x={0} y={0} seed={seed} />
      </g>
      <g transform={`translate(${spot(yard).x} ${spot(yard).y}) scale(1.3)`}>
        <DryingYard x={0} y={0} />
      </g>
      <g transform={`translate(${spot(kiln).x} ${spot(kiln).y}) scale(1.35)`}>
        <Kiln x={0} y={0} />
      </g>
      <TileLight />
    </g>
  );
});

/** Light smoke from the kiln chimney, drifting up and away. */
export const HillsAmbient = memo(function HillsAmbient({ variant }: { variant: number }) {
  const { x, y } = spot(layout(variant).kiln);
  return (
    <g transform={`translate(${x + 10} ${y - 30}) scale(1.35)`} fill="#f6e9d8">
      <circle r="4" fillOpacity="0.55" />
      <circle cx="3" cy="-7" r="5.5" fillOpacity="0.42" />
      <circle cx="1" cy="-15" r="7" fillOpacity="0.28" />
      <circle cx="5" cy="-24" r="8" fillOpacity="0.16" />
    </g>
  );
});
