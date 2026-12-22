/**
 * Pasture: rolling meadow with one landmark per variant (a dry-stone wall and a tree, a pond,
 * a shepherd's hut). The sheep graze on the ambient layer, shifting slowly.
 */
import { memo } from "react";

import type { Point } from "../coordinates.js";
import { blobPath } from "../shapes.js";
import { Patches, TileLight, ring, spot, type Ground } from "./common.js";

const GROUND: Ground = { base: "#86a94a", dark: "#6c8f3c", light: "#a2c060" };

interface Layout {
  readonly landmark: "wall" | "pond" | "hut";
  readonly at: number;
  readonly sheep: readonly number[];
}

const LAYOUTS: readonly Layout[] = [
  { landmark: "wall", at: 4, sheep: [0, 2, 5] },
  { landmark: "pond", at: 1, sheep: [3, 5] },
  { landmark: "hut", at: 5, sheep: [1, 2, 3] },
];

const layout = (variant: number) => LAYOUTS[variant % LAYOUTS.length] as Layout;

function Tree({ x, y }: Point) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="7" cy="9" rx="13" ry="4" fill="#24360f" fillOpacity="0.35" />
      <path d="M-1 8V-2h3v10Z" fill="#5a3b1c" />
      <circle cx="0" cy="-8" r="10" fill="#4f7a32" />
      <circle cx="4" cy="-5" r="7" fill="#3c6326" />
      <circle cx="-4" cy="-12" r="5" fill="#6f9a45" />
    </g>
  );
}

function Landmark({ kind, x, y, seed }: Point & { kind: Layout["landmark"]; seed: string }) {
  if (kind === "wall") {
    return (
      <g>
        <g fill="none" strokeLinecap="round" transform={`translate(${x} ${y})`}>
          <path
            d="M-26 14C-14 4-2 10 10 0S24-12 30-10"
            stroke="#4c5a2e"
            strokeWidth="7"
            opacity="0.35"
            transform="translate(2 3)"
          />
          <path
            d="M-26 14C-14 4-2 10 10 0S24-12 30-10"
            stroke="#c9c0a4"
            strokeWidth="5.5"
            strokeDasharray="5 1.6"
          />
          <path
            d="M-26 12C-14 2-2 8 10-2S24-14 30-12"
            stroke="#ece4c8"
            strokeWidth="1.6"
            strokeDasharray="4 3"
          />
        </g>
        <Tree x={x + 12} y={y - 16} />
      </g>
    );
  }
  if (kind === "pond") {
    return (
      <g transform={`translate(${x} ${y})`}>
        <path d={blobPath(`${seed}-pond-bank`, { x: 0, y: 1 }, 19, 11, 0.12)} fill="#5b7a34" />
        <path d={blobPath(`${seed}-pond`, { x: 0, y: 0 }, 16, 9, 0.12)} fill="#3f8f95" />
        <ellipse cx="-4" cy="-2" rx="7" ry="2.4" fill="#a9dcd8" fillOpacity="0.8" />
        <g stroke="#4c6b25" strokeWidth="1.6" strokeLinecap="round">
          <path d="M12 2v-9M15 3v-7M10 4v-5" />
        </g>
        <g fill="#7a5532">
          <ellipse cx="12" cy="-8" rx="1.2" ry="2.6" />
          <ellipse cx="15" cy="-5" rx="1.2" ry="2.6" />
        </g>
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="6" cy="9" rx="17" ry="4.5" fill="#24360f" fillOpacity="0.35" />
      <path d="M-11 9V-2h20V9Z" fill="#c9bfa4" />
      <path d="M9-2V9h4V0Z" fill="#9c927a" />
      <path d="M-14-1L-1-13 13-1Z" fill="#c69a3e" />
      <path d="M-1-13L13-1H8Z" fill="#8f6a24" />
      <path d="M-12-2L-1-12" stroke="#ecc66a" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M-4 9V2h5v7Z" fill="#4a3424" />
      <path d="M4 1h4v3h-4Z" fill="#3a2a1a" />
    </g>
  );
}

export const PastureGround = memo(function PastureGround({
  variant,
  seed,
}: {
  variant: number;
  seed: string;
}) {
  const { landmark, at } = layout(variant);
  return (
    <g>
      <rect x="-100" y="-100" width="200" height="200" fill={GROUND.base} />
      {/* Two gentle swells, each lit on its upper-left flank. */}
      <path
        d="M-100 -20C-60 -60 -10 -70 40 -48S100 -40 100 -40V-100H-100Z"
        fill="#9cba59"
        fillOpacity="0.6"
      />
      <path
        d="M-100 70C-50 40 10 44 60 62S100 70 100 70V100H-100Z"
        fill="#6f933e"
        fillOpacity="0.55"
      />
      <Patches seed={seed} ground={GROUND} count={8} opacity={0.35} />
      {ring(`${seed}-grass`, 16).map(({ x, y }, i) => (
        <path
          key={i}
          transform={`translate(${x} ${y})`}
          d="M-4 0Q-4-4-6-7M0 0V-8M4 0Q4-4 6-7"
          stroke="#5e822f"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
          strokeOpacity="0.6"
        />
      ))}
      {ring(`${seed}-flowers`, 14, 50, 86).map(({ x, y }, i) => (
        <circle key={i} cx={x} cy={y} r="1.7" fill={i % 3 ? "#fff6d8" : "#f2c84b"} />
      ))}
      <Landmark kind={landmark} {...spot(at)} seed={seed} />
      <TileLight />
    </g>
  );
});

function Sheep({ x, y, flip }: Point & { flip: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <ellipse cx="4" cy="8" rx="13" ry="3.6" fill="#24360f" fillOpacity="0.32" />
      <path d="M-6 4v5M-1 5v5M4 5v5M8 4v5" stroke="#3a2f29" strokeWidth="2" strokeLinecap="round" />
      <g fill="#f3eee0">
        <circle cx="-6" cy="-1" r="5.5" />
        <circle cx="0" cy="-3" r="6" />
        <circle cx="6" cy="-1" r="5.5" />
        <circle cx="1" cy="2.5" r="6" />
      </g>
      <path d="M8 -4a5.5 5.5 0 0 1 3 7c-2 3-7 5-12 5a6 6 0 0 0 9-12Z" fill="#cfc6ae" />
      <path
        d="M-9-4a5 5 0 0 1 7-4"
        fill="none"
        stroke="#fffdf6"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <ellipse cx="-12" cy="-1" rx="3.6" ry="4.4" fill="#3a2f29" />
      <ellipse
        cx="-11.5"
        cy="-5"
        rx="2.4"
        ry="1.2"
        fill="#3a2f29"
        transform="rotate(-25 -11.5 -5)"
      />
    </g>
  );
}

export const PastureAmbient = memo(function PastureAmbient({ variant }: { variant: number }) {
  return (
    <g>
      {layout(variant).sheep.map((index, i) => (
        <Sheep key={index} {...spot(index)} flip={i % 2 === 1} />
      ))}
    </g>
  );
});
