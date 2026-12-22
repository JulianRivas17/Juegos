/**
 * Forest tiles: a static floor (ground, clearing, undergrowth, tree shadows) and a canopy
 * drawn on the ambient layer, grouped in depth bands that sway out of step.
 */
import { must } from "../../must.js";
import { memo } from "react";

import type { Point } from "../coordinates.js";
import { artRandom, between } from "../random.js";
import { blobPath } from "../shapes.js";

type TreeKind = "pine-a" | "pine-b" | "pine-c" | "oak-a" | "oak-b";

interface Tree extends Point {
  readonly kind: TreeKind;
  readonly size: number;
}

interface ForestLayout {
  readonly clearing: {
    readonly x: number;
    readonly y: number;
    readonly rx: number;
    readonly ry: number;
  };
  readonly trail: string | null;
  readonly stream: string | null;
  readonly trees: readonly Tree[];
}

const PINES: readonly TreeKind[] = ["pine-a", "pine-b", "pine-c"];
const OAKS: readonly TreeKind[] = ["oak-a", "oak-b"];

/** The number token sits in the middle, so trunks keep their distance from it. */
const TOKEN_CLEARANCE = 46;

function buildLayout(variant: number, seed: string): ForestLayout {
  const random = artRandom(`forest-${seed}`);
  const trees: Tree[] = [];
  const oakShare = must([0.08, 0.38, 0.2][variant]);
  // A jittered grid keeps the wood dense without regular rows.
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const x = -84 + column * 24 + (row % 2) * 12 + between(random, -6, 6);
      const y = -72 + row * 23 + between(random, -5, 5);
      if (Math.hypot(x, (y - 6) * 0.95) < TOKEN_CLEARANCE) continue;
      // Openings give each variant its own shape.
      if (variant === 0 && Math.hypot(x - 46, y - 34) < 30) continue;
      if (variant === 1 && Math.abs(x + y * 0.55 - 8) < 17 && y > 10) continue;
      if (variant === 2 && Math.hypot(x + 46, y - 32) < 32) continue;
      const pool = random() < oakShare ? OAKS : PINES;
      trees.push({
        x,
        y,
        kind: must(pool[Math.floor(random() * pool.length)]),
        size: between(random, 0.82, 1.14),
      });
    }
  }
  trees.sort((a, b) => a.y - b.y);
  return {
    trees,
    clearing: must(
      [
        { x: 14, y: 12, rx: 58, ry: 46 },
        { x: 0, y: 10, rx: 50, ry: 44 },
        { x: -18, y: 14, rx: 60, ry: 46 },
      ][variant],
    ),
    trail:
      variant === 1
        ? "M-6 36C-6 58-30 66-40 100"
        : variant === 0
          ? "M28 26C52 36 52 62 76 92"
          : null,
    stream: variant === 2 ? "M-100 8C-66 6-70 34-44 38S-30 70-42 100" : null,
  };
}

const cache = new Map<string, ForestLayout>();
function layoutFor(variant: number, seed: string): ForestLayout {
  const key = `${variant}:${seed}`;
  let layout = cache.get(key);
  if (!layout) {
    layout = buildLayout(variant, seed);
    cache.set(key, layout);
  }
  return layout;
}

interface ForestProps {
  variant: number;
  seed: string;
}

export const ForestGround = memo(function ForestGround({ variant, seed }: ForestProps) {
  const { clearing, trail, stream, trees } = layoutFor(variant, seed);
  const random = artRandom(`floor-${seed}`);
  const scatter = (count: number) =>
    Array.from({ length: count }, () => ({
      x: between(random, -76, 76),
      y: between(random, -76, 80),
    }));
  return (
    <g>
      <rect x="-100" y="-100" width="200" height="200" fill="#335c33" />
      {scatter(9).map((point, i) => (
        <path
          key={i}
          d={blobPath(`${seed}-moss-${i}`, point, between(random, 18, 34), between(random, 12, 22))}
          fill={["#264a2c", "#3f6d38", "#2c5530"][i % 3]}
        />
      ))}
      <path
        d={blobPath(`${seed}-clearing`, clearing, clearing.rx, clearing.ry, 0.16)}
        fill="#5d8440"
      />
      <path
        d={blobPath(
          `${seed}-sun`,
          { x: clearing.x - 8, y: clearing.y - 7 },
          clearing.rx * 0.66,
          clearing.ry * 0.6,
          0.22,
        )}
        fill="#7d9d4b"
      />
      {trail && (
        <g fill="none" strokeLinecap="round">
          <path d={trail} stroke="#6b5531" strokeWidth="11" />
          <path d={trail} stroke="#a98d56" strokeWidth="7" />
          <path d={trail} stroke="#c2a86c" strokeWidth="2" strokeDasharray="3 8" />
        </g>
      )}
      {stream && (
        <g fill="none" strokeLinecap="round">
          <path d={stream} stroke="#7b8a4e" strokeWidth="15" />
          <path d={stream} stroke="#2f7b80" strokeWidth="10" />
          <path d={stream} stroke="#9ad2c8" strokeWidth="2" strokeDasharray="10 14" />
        </g>
      )}
      {scatter(34).map((point, i) => (
        <use
          key={i}
          href={i % 3 === 0 ? "#forest-fern" : "#forest-bush"}
          transform={`translate(${point.x.toFixed(1)} ${point.y.toFixed(1)}) scale(${between(random, 0.7, 1.1).toFixed(2)})`}
        />
      ))}
      {variant === 0 && (
        <>
          <use href="#forest-logs" transform="translate(48 40)" />
          <use href="#forest-stump" transform="translate(30 52)" />
          <use href="#forest-stump" transform="translate(58 20) scale(0.8)" />
        </>
      )}
      {variant === 1 && <use href="#forest-rock" transform="translate(36 40)" />}
      {variant === 2 && (
        <>
          <use href="#forest-rock" transform="translate(-58 30) scale(0.9)" />
          <use href="#forest-mushrooms" transform="translate(30 44)" />
        </>
      )}
      <use href="#forest-mushrooms" transform="translate(-30 -32) scale(0.8)" />
      {trees.map((tree, i) => (
        <ellipse
          key={i}
          cx={(tree.x + 8 * tree.size).toFixed(1)}
          cy={(tree.y + 12 * tree.size).toFixed(1)}
          rx={(14 * tree.size).toFixed(1)}
          ry={(7 * tree.size).toFixed(1)}
          fill="#0b1f12"
          fillOpacity="0.42"
        />
      ))}
    </g>
  );
});

/** One depth half of the wood: layer 0 stands behind layer 1. */
export const ForestCanopy = memo(function ForestCanopy({
  variant,
  seed,
  layer,
}: ForestProps & { layer: 0 | 1 }) {
  const { trees } = layoutFor(variant, seed);
  const half = Math.ceil(trees.length / 2);
  return (
    <g>
      {trees.slice(layer * half, (layer + 1) * half).map((tree, i) => (
        <use
          key={i}
          href={`#${tree.kind}`}
          transform={`translate(${tree.x.toFixed(1)} ${tree.y.toFixed(1)}) scale(${tree.size.toFixed(2)})`}
        />
      ))}
    </g>
  );
});

/** A conifer drawn as overlapping ragged skirts, each with a lit left half. */
function Pine({ id, shade, mid, lit }: { id: string; shade: string; mid: string; lit: string }) {
  return (
    <g id={id}>
      <path d="M-2.5 6H2.5L2 13H-2Z" fill="#4a2f18" />
      <path d="M0-12L14 8L8 7L6 11L1 8L-4 12L-7 8L-14 9Z" fill={shade} />
      <path d="M0-12L0 8L-4 12L-7 8L-14 9Z" fill={mid} />
      <path d="M0-20L12-2L7-3L4 1L0-2L-5 2L-6-2L-12-1Z" fill={shade} />
      <path d="M0-20L0-2L-5 2L-6-2L-12-1Z" fill={lit} />
      <path d="M0-28L9-11L4-12L2-9L-2-12L-5-9L-9-11Z" fill={mid} />
      <path d="M0-28L-2-12L-5-9L-9-11Z" fill={lit} />
      <path d="M-2-22L-6-14M-3-10L-8-3" stroke="#a9c46a" strokeWidth="1.2" opacity="0.55" />
    </g>
  );
}

function Oak({ id, shade, mid, lit }: { id: string; shade: string; mid: string; lit: string }) {
  return (
    <g id={id}>
      <path d="M-2.5 4H2.5L3 13H-3Z" fill="#4a2f18" />
      <path
        d="M-13-2C-16-10-9-16-4-14C-2-22 10-20 10-13C17-12 17-2 12 1C14 8 4 12 0 7C-7 12-15 5-13-2Z"
        fill={shade}
      />
      <path
        d="M-12-3C-14-9-8-14-3-12C-1-19 9-18 8-11C12-9 10-2 5-1C4 5-5 6-7 2C-12 4-14 0-12-3Z"
        fill={mid}
      />
      <path d="M-9-7C-8-11-4-12-2-9C0-15 7-14 6-9C3-10 1-7 0-5C-3-6-6-4-9-7Z" fill={lit} />
      <path
        d="M-7-1l3-1M2 1l3-2M-2-15l3-1"
        stroke="#c4d478"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </g>
  );
}

export function ForestSymbols() {
  return (
    <>
      <Pine id="pine-a" shade="#14321f" mid="#1f4a2c" lit="#36693a" />
      <Pine id="pine-b" shade="#1b3d24" mid="#2e5c30" lit="#53803c" />
      <Pine id="pine-c" shade="#123634" mid="#1d5046" lit="#3a7359" />
      <Oak id="oak-a" shade="#24471f" mid="#4a7530" lit="#7b9e3d" />
      <Oak id="oak-b" shade="#3a4a1c" mid="#6d7f2b" lit="#a3a73c" />
      <g id="forest-bush">
        <ellipse cx="2" cy="3" rx="7" ry="3" fill="#0b1f12" fillOpacity="0.3" />
        <path d="M-7 2C-9-3-3-6-1-3C1-7 8-4 6 0C9 3 3 6 0 3C-3 6-8 5-7 2Z" fill="#3c6b2f" />
        <path d="M-5 0C-5-3-2-4-1-2C0-4 4-3 3-1C0-2-2 1-5 0Z" fill="#6d9440" />
      </g>
      <g id="forest-fern" fill="none" stroke="#86a84a" strokeWidth="1.8" strokeLinecap="round">
        <path d="M0 4Q-3-3-8-3M0 4Q0-4 1-7M0 4Q3-2 8-2" />
      </g>
      <g id="forest-stump">
        <ellipse cx="3" cy="4" rx="8" ry="3.5" fill="#0b1f12" fillOpacity="0.35" />
        <path d="M-6-2V3C-4 6 4 6 6 3V-2Z" fill="#5d3c1f" />
        <ellipse cy="-2" rx="6" ry="3.4" fill="#d0a768" />
        <ellipse cy="-2" rx="3" ry="1.6" fill="none" stroke="#8a6233" />
      </g>
      <g id="forest-logs">
        <ellipse cx="3" cy="8" rx="20" ry="6" fill="#0b1f12" fillOpacity="0.35" />
        {[
          [-9, 3],
          [3, 4],
          [-3, -4],
        ].map(([x, y]) => (
          <g key={`${x},${y}`} transform={`translate(${x} ${y})`}>
            <path d="M0-4.5H15V4.5H0Z" fill="#74491f" />
            <path d="M0-4.5H15V-1.5H0Z" fill="#94652f" />
            <ellipse rx="3.5" ry="4.5" fill="#dcb577" />
            <ellipse rx="1.6" ry="2.2" fill="none" stroke="#8a6233" />
          </g>
        ))}
      </g>
      <g id="forest-rock">
        <ellipse cx="4" cy="5" rx="12" ry="5" fill="#0b1f12" fillOpacity="0.35" />
        <path d="M-10 4L-7-5L2-8L10-1L8 5Z" fill="#6c7268" />
        <path d="M-10 4L-7-5L2-8L0 0Z" fill="#a0a695" />
      </g>
      <g id="forest-mushrooms">
        <path d="M-4 0V4M4 2V5" stroke="#efe2c2" strokeWidth="2.4" />
        <path d="M-8 0Q-4-7 0 0ZM1 2Q4-3 7 2Z" fill="#b23b2a" />
        <path d="M-6-2h1M-3-3h1" stroke="#f6ecd2" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </>
  );
}
