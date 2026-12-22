/**
 * Desert: broad dunes sweeping across the tile, each with a lit windward face, a shaded lee and
 * a crisp crest, plus two landmarks per variant (a sandstone arch and boulders; a dry lakebed,
 * a dead tree and an old well). The middle stays calm, because the robber stands there when
 * no number does. Blowing sand streaks drift on the ambient layer.
 */
import { memo } from "react";

import { blobPath } from "../shapes.js";
import { Patches, TileLight, ring, spot, type Ground } from "./common.js";

const GROUND: Ground = { base: "#d3ab66", dark: "#b0864a", light: "#e8c98c" };

type Landmark = "arch" | "boulders" | "lakebed" | "well";

interface Layout {
  /** Dune bands: vertical offset and tilt in degrees. */
  readonly bands: readonly (readonly [y: number, tilt: number])[];
  readonly landmarks: readonly (readonly [kind: Landmark, spot: number])[];
}

const LAYOUTS: readonly Layout[] = [
  {
    bands: [
      [-62, -8],
      [-8, -4],
      [50, -10],
    ],
    landmarks: [
      ["arch", 1],
      ["boulders", 4],
    ],
  },
  {
    bands: [
      [-56, 10],
      [4, 6],
      [58, 12],
    ],
    landmarks: [
      ["lakebed", 4],
      ["well", 1],
    ],
  },
];

const layout = (variant: number) => LAYOUTS[variant % LAYOUTS.length] as Layout;

/** One dune band across the tile: lit face, shaded lee, crest line and a long soft shadow. */
function DuneBand({ y, tilt }: { y: number; tilt: number }) {
  return (
    <g transform={`translate(0 ${y}) rotate(${tilt})`}>
      <path
        d="M-120 22C-80 14-50 30-10 20S60 14 120 24V40H-120Z"
        fill="#9a733c"
        fillOpacity="0.35"
      />
      <path
        d="M-120 18C-90-6-60-12-30-4S30 2 60-10S110-6 120 4V22C80 16 50 26 10 18S-80 14-120 22Z"
        fill="#ebcb8c"
      />
      <path
        d="M-30-4C-10 2 20 6 60-10C40 4 30 18 10 18S-20 14-40 16C-26 10-24 4-30-4ZM60-10C80-16 110-6 120 4V22C100 18 80 20 70 16C80 8 76-2 60-10Z"
        fill="#b58a4c"
      />
      <path
        d="M-120 18C-90-6-60-12-30-4S30 2 60-10S110-6 120 4"
        fill="none"
        stroke="#fff1c8"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M-90 8q14-5 28 0M-56 2q12-4 24 0M20 0q12-5 24 0"
        fill="none"
        stroke="#c99f5e"
        strokeWidth="1.4"
      />
    </g>
  );
}

function Landmark({ kind, seed }: { kind: Landmark; seed: string }) {
  switch (kind) {
    case "arch":
      return (
        <g>
          <ellipse cx="6" cy="10" rx="20" ry="4" fill="#5a3f17" fillOpacity="0.35" />
          <path
            d="M-16 10V-4C-16-16-6-20 0-20S16-16 16-4V10H8V-2C8-8 4-11 0-11S-8-8-8-2V10Z"
            fill="#c98a57"
          />
          <path d="M8 10V-2C8-8 4-11 0-11C8-12 16-10 16-4V10Z" fill="#94582f" />
          <path
            d="M-14-6C-12-15-6-18 0-19"
            fill="none"
            stroke="#f3c08f"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M-15 0h7M9 2h6M-15 6h6" stroke="#a46a40" strokeWidth="1" />
        </g>
      );
    case "boulders":
      return (
        <g>
          <ellipse cx="6" cy="8" rx="18" ry="4" fill="#5a3f17" fillOpacity="0.35" />
          <path d="M-14 7C-15-2-9-8-2-7S8 0 7 7Z" fill="#b9946a" />
          <path d="M-2-7C4-6 8 0 7 7H0C4 2 3-3-2-7Z" fill="#8a6a46" />
          <path d="M4 8C4 2 8-1 12 0S18 4 17 8Z" fill="#c4a37a" />
          <path d="M12 0C15 1 18 4 17 8H13C15 5 15 2 12 0Z" fill="#94744f" />
          <path
            d="M-11 0C-10-4-7-6-3-6"
            fill="none"
            stroke="#eed7b2"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      );
    case "lakebed":
      return (
        <g>
          <path d={blobPath(`${seed}-lake`, { x: 0, y: 2 }, 20, 10, 0.12)} fill="#e4d1a4" />
          <path
            d={blobPath(`${seed}-lake-rim`, { x: 1, y: 3 }, 20, 10, 0.12)}
            fill="none"
            stroke="#a68a58"
            strokeWidth="1.4"
          />
          <path
            d="M-14 2L-6 0L0 5L8 1L14 4M-6 0L-4-6M0 5L2 10M8 1L10-5M-10 7L-6 0"
            fill="none"
            stroke="#a07f4c"
            strokeWidth="1.3"
          />
          <g transform="translate(16 -6)" fill="none" stroke="#f4ead6" strokeLinecap="round">
            <path d="M0 10V-6" strokeWidth="2.8" />
            <path d="M0-2l-7-7M0-4l6-8M-4-6l-3 1M3-9l4-1" strokeWidth="1.6" />
          </g>
        </g>
      );
    case "well":
      return (
        <g>
          <ellipse cx="4" cy="9" rx="15" ry="4" fill="#5a3f17" fillOpacity="0.35" />
          <path d="M-10 8V-1h20v9Z" fill="#b29770" />
          <path d="M4-1h6v9H4Z" fill="#8c7350" />
          <ellipse cy="-1" rx="10" ry="3.4" fill="#cdb48a" />
          <ellipse cy="-1" rx="6.5" ry="2" fill="#2f2418" />
          <path
            d="M-9-1V-12M9-1V-12M-11-12H11"
            stroke="#6b4a2a"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M-8 4h6M2 6h6" stroke="#8c7350" strokeWidth="1" />
        </g>
      );
  }
}

export const DesertGround = memo(function DesertGround({
  variant,
  seed,
}: {
  variant: number;
  seed: string;
}) {
  const { bands, landmarks } = layout(variant);
  return (
    <g>
      <rect x="-100" y="-100" width="200" height="200" fill={GROUND.base} />
      <Patches seed={seed} ground={GROUND} count={6} opacity={0.3} />
      {bands.map(([y, tilt]) => (
        <DuneBand key={y} y={y} tilt={tilt} />
      ))}
      {ring(`${seed}-pebbles`, 14, 46, 86).map(({ x, y }, i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i % 3 === 0 ? 2 : 1.3}
          fill={i % 2 ? "#8f6f40" : "#f3e3bb"}
        />
      ))}
      {landmarks.map(([kind, at]) => (
        <g key={kind} transform={`translate(${spot(at).x} ${spot(at).y}) scale(1.7)`}>
          <Landmark kind={kind} seed={seed} />
        </g>
      ))}
      <TileLight />
    </g>
  );
});

/** Thin streaks of blowing sand. */
export const DesertAmbient = memo(function DesertAmbient({ variant }: { variant: number }) {
  return (
    <g
      stroke="#fff4d8"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeOpacity="0.6"
      fill="none"
      transform={variant ? "scale(-1 1)" : undefined}
    >
      <path d="M-70-20h26M-60-14h14M30 24h28M42 30h12M-20 60h22" />
    </g>
  );
});
