/**
 * Mountains: compact lit peaks with snow, scree and one landmark per variant (a mine, a tarn
 * below a waterfall, a quarry). Mist drifts across on the ambient layer.
 */
import { memo } from "react";

import type { Point } from "../coordinates.js";
import { blobPath } from "../shapes.js";
import { Patches, TileLight, ring, spot, type Ground } from "./common.js";

const GROUND: Ground = { base: "#6e7179", dark: "#4b4e59", light: "#9a9ca5" };

interface Layout {
  readonly peaks: readonly (readonly [spot: number, size: number])[];
  readonly landmark: "mine" | "tarn" | "quarry";
  readonly at: number;
}

const LAYOUTS: readonly Layout[] = [
  {
    peaks: [
      [5, 1],
      [0, 0.85],
      [2, 0.9],
    ],
    landmark: "mine",
    at: 4,
  },
  {
    peaks: [
      [0, 1],
      [1, 0.8],
      [4, 0.9],
    ],
    landmark: "tarn",
    at: 3,
  },
  {
    peaks: [
      [5, 0.9],
      [2, 1],
      [3, 0.8],
    ],
    landmark: "quarry",
    at: 1,
  },
];

const layout = (variant: number) => LAYOUTS[variant % LAYOUTS.length] as Layout;

/** A compact peak whose base stays inside the landmark ring, lit on its left flank. */
function Peak({ x, y, size }: Point & { size: number }) {
  return (
    <g transform={`translate(${x} ${y + 10}) scale(${size * 0.92})`}>
      <path d="M-30 16L44 6L58 18L8 24Z" fill="#14161f" fillOpacity="0.3" />
      <path d="M-34 16L-6-34L4-24L10-32L36 16L8 22Z" fill={GROUND.light} />
      <path d="M10-32L36 16L8 22L14-4L6-18Z" fill={GROUND.dark} />
      <path
        d="M-6-34L-14 0L-4 18"
        fill="none"
        stroke="#6b6e78"
        strokeWidth="2"
        strokeOpacity="0.6"
      />
      <path d="M-6-34L4-24L10-32L16-17L8-19L4-11L-3-18L-16-19Z" fill="#f1efe6" />
      <path d="M10-32L16-17L8-19Z" fill="#bfc2ca" />
      <path
        d="M-28 12L-8-30"
        fill="none"
        stroke="#c9cbd1"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>
  );
}

function Landmark({ kind, x, y, seed }: Point & { kind: Layout["landmark"]; seed: string }) {
  if (kind === "mine") {
    return (
      <g transform={`translate(${x} ${y})`}>
        <path d="M-9 8V-3Q0-12 9-3V8Z" fill="#17141c" />
        <path
          d="M-11 8V-5M11 8V-5M-13-6H13"
          stroke="#7a5532"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path d="M6 9l13-4M7 12l13-4" stroke="#4a3a2a" strokeWidth="1.5" />
        <path d="M14 1h7v5h-7Z" fill="#5a3b1c" />
        <path d="M14 1l2-3h3l2 3Z" fill="#8da6c4" />
      </g>
    );
  }
  if (kind === "tarn") {
    return (
      <g transform={`translate(${x} ${y})`}>
        <path
          d="M-2-22C-4-12 2-8-1 0"
          stroke="#d6eef0"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
        <path d={blobPath(`${seed}-tarn-rim`, { x: 0, y: 4 }, 17, 9, 0.12)} fill="#4b4e59" />
        <path d={blobPath(`${seed}-tarn`, { x: 0, y: 3 }, 14, 7, 0.12)} fill="#3c7f93" />
        <ellipse cx="-4" cy="1" rx="6" ry="2" fill="#a6d8e2" fillOpacity="0.8" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-18 8L-14-8H14L18 8Z" fill="#5a5d68" />
      <path d="M-14-8H14L10-14H-10Z" fill="#b5b7bd" />
      {[-12, -3, 6].map((bx) => (
        <g key={bx} transform={`translate(${bx} 2)`}>
          <path d="M0 0h7v5H0Z" fill="#c6c8cd" />
          <path d="M0 0h7l2-2H2Z" fill="#e3e4e8" />
          <path d="M7 0l2-2v5l-2 2Z" fill="#8b8e97" />
        </g>
      ))}
      <path d="M16-6l6-8" stroke="#5a3b1c" strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

export const MountainsGround = memo(function MountainsGround({
  variant,
  seed,
}: {
  variant: number;
  seed: string;
}) {
  const { peaks, landmark, at } = layout(variant);
  return (
    <g>
      <rect x="-100" y="-100" width="200" height="200" fill={GROUND.base} />
      <Patches seed={seed} ground={GROUND} count={10} opacity={0.4} />
      {/* A dark far ridge, so the peaks stand in a range rather than on a plain. */}
      <path
        d="M-100-40L-70-62L-48-48L-22-70L4-52L30-74L56-50L78-64L100-44V-20H-100Z"
        fill="#555864"
        fillOpacity="0.7"
      />
      <path
        d="M-100 44L-74 30L-50 42L-24 26L2 40L28 24L54 40L80 28L100 40V100H-100Z"
        fill="#5d606b"
        fillOpacity="0.55"
      />
      {ring(`${seed}-scree`, 16, 46, 86).map(({ x, y }, i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d="M-3 2L-1-2L3-1L4 2Z" fill="#a6a9b0" />
          <path d="M1-1.6L3-1L4 2H1Z" fill="#595c66" />
        </g>
      ))}
      {[...peaks]
        .sort(([a], [b]) => spot(a).y - spot(b).y)
        .map(([index, size]) => (
          <Peak key={index} {...spot(index)} size={size} />
        ))}
      <g transform={`translate(${spot(at).x} ${spot(at).y}) scale(1.3)`}>
        <Landmark kind={landmark} x={0} y={0} seed={seed} />
      </g>
      <TileLight />
    </g>
  );
});

/** Two soft banks of mist that drift across the tile. */
export const MountainsAmbient = memo(function MountainsAmbient({ variant }: { variant: number }) {
  return (
    <g fill="#eef1f4" transform={`translate(0 ${(variant - 1) * 10})`}>
      <ellipse cx="-30" cy="-36" rx="34" ry="7" fillOpacity="0.28" />
      <ellipse cx="-14" cy="-40" rx="20" ry="5" fillOpacity="0.22" />
      <ellipse cx="34" cy="46" rx="30" ry="6" fillOpacity="0.22" />
    </g>
  );
});
