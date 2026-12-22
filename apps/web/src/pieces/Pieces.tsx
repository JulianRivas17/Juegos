/**
 * Painted wooden game pieces, seen from above with a slight tilt and lit from the top left.
 * Each is drawn around the board point it occupies.
 */
import { memo } from "react";

import { must } from "../must.js";
import { format, polygonPath } from "../board/shapes.js";
import { EMBLEM_PATH, PIECE_PAINT, type PlayerColor } from "./palette.js";

interface PieceProps {
  color: PlayerColor;
}

function Emblem({ color, x, y, scale = 1 }: PieceProps & { x: number; y: number; scale?: number }) {
  return (
    <path
      d={EMBLEM_PATH[color]}
      transform={`translate(${format(x)} ${format(y)}) scale(${scale})`}
      fill={PIECE_PAINT[color].emblem}
    />
  );
}

/** Shared light effects. Render once in the document that shows pieces. */
export function PieceDefs() {
  return (
    <>
      <radialGradient id="soft-shadow">
        <stop offset="0.45" stopColor="#150900" stopOpacity="0.55" />
        <stop offset="1" stopColor="#150900" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="contact-shadow">
        <stop offset="0.55" stopColor="#0d0500" stopOpacity="0.62" />
        <stop offset="1" stopColor="#0d0500" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="paint-sheen" x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0" stopColor="#fff6dd" stopOpacity="0.26" />
        <stop offset="0.45" stopColor="#fff6dd" stopOpacity="0" />
        <stop offset="1" stopColor="#1a0a00" stopOpacity="0.24" />
      </linearGradient>
      <linearGradient id="robber-wood" x1="0" y1="0" x2="1" y2="0.25">
        <stop offset="0" stopColor="#6a5776" />
        <stop offset="0.42" stopColor="#40324b" />
        <stop offset="1" stopColor="#1c1422" />
      </linearGradient>
      <linearGradient id="robber-base" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#8a6440" />
        <stop offset="1" stopColor="#3e2814" />
      </linearGradient>
    </>
  );
}

/**
 * Where wood meets the table: a soft shadow cast to the lower right and a dark core right
 * under the footprint. This, not an outline, is what lifts a piece off any terrain.
 */
function Footing({ x, y, width }: { x: number; y: number; width: number }) {
  return (
    <>
      <ellipse
        cx={x + width * 0.3}
        cy={y + 4}
        rx={width * 0.95}
        ry={width * 0.34}
        fill="url(#soft-shadow)"
      />
      <ellipse cx={x + 2} cy={y} rx={width * 0.62} ry={width * 0.16} fill="url(#contact-shadow)" />
    </>
  );
}

/** One painted face of a wooden block: base color, the fall of light and a thin tonal edge. */
function Face({ d, fill, edge }: { d: string; fill: string; edge: string }) {
  return (
    <>
      <path d={d} fill={fill} />
      <path d={d} fill="url(#paint-sheen)" />
      <path
        d={d}
        fill="none"
        stroke={edge}
        strokeWidth="0.9"
        strokeOpacity="0.6"
        strokeLinejoin="round"
      />
    </>
  );
}

/** Light catching the upper-left edges of a face. */
function RimLight({ d, color }: { d: string; color: string }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeOpacity="0.85"
    />
  );
}

export const Settlement = memo(function Settlement({ color }: PieceProps) {
  const paint = PIECE_PAINT[color];
  const face = { edge: paint.edge };
  return (
    <g data-piece="settlement" data-color={color}>
      <Footing x={2} y={18} width={26} />
      {/* Side wall, then the two roof slopes, then the gable that faces the viewer. */}
      <Face {...face} fill={paint.shade} d="M6 2L22-8V10L6 20Z" />
      <Face {...face} fill={paint.top} d="M-7-13L9-23L-6-7L-23 4Z" />
      <Face {...face} fill={paint.lit} d="M-7-13L9-23L24-7L8 4Z" />
      <path d="M-7-13L9-23L24-7L8 4Z" fill={paint.edge} fillOpacity="0.16" />
      <Face {...face} fill={paint.lit} d="M-20 2L-7-12L6 2V20H-20Z" />
      <path
        d="M-22 3.5L-7-13L8 3.5"
        fill="none"
        stroke={paint.top}
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M-7-13L9-23" stroke={paint.top} strokeWidth="1.8" strokeLinecap="round" />
      {/* Brush strokes and wood grain showing through the paint. */}
      <path
        d="M-17 16q6-1 11 0M-12 18h9M10 12l9-6M-1-13l9-5M13-10l6 6"
        stroke={paint.edge}
        strokeWidth="0.8"
        strokeOpacity="0.3"
        fill="none"
      />
      <RimLight d="M-19.4 19.4V2.4L-7.4-11.4" color={paint.top} />
      <path
        d="M-20 20H6L22 10"
        fill="none"
        stroke={paint.edge}
        strokeWidth="1.2"
        strokeOpacity="0.7"
      />
      <Emblem color={color} x={-7} y={9} scale={1.2} />
    </g>
  );
});

export const City = memo(function City({ color }: PieceProps) {
  const paint = PIECE_PAINT[color];
  const face = { edge: paint.edge };
  return (
    <g data-piece="city" data-color={color}>
      <Footing x={4} y={22} width={38} />
      {/* Low hall on the right. */}
      <Face {...face} fill={paint.shade} d="M27 6L33-7L41-2V15L27 24Z" />
      <Face {...face} fill={paint.top} d="M0 7L9-7H34L27 7Z" />
      <Face {...face} fill={paint.lit} d="M0 7H27V24H0Z" />
      <path d="M0 7H27" stroke={paint.top} strokeWidth="2.2" />
      <g fill={paint.edge} opacity="0.8">
        <path d="M8 19v-5q3-4 6 0v5ZM18 19v-5q3-4 6 0v5Z" />
      </g>
      {/* Tall tower on the left. */}
      <Face {...face} fill={paint.shade} d="M-2-12L11-21V16L-2 24Z" />
      <Face {...face} fill={paint.top} d="M-17-28L-4-37L-17-22L-34-9Z" />
      <Face {...face} fill={paint.lit} d="M-17-28L-4-37L14-20L1-11Z" />
      <path d="M-17-28L-4-37L14-20L1-11Z" fill={paint.edge} fillOpacity="0.16" />
      <Face {...face} fill={paint.lit} d="M-32-11L-17-27L-2-11V24H-32Z" />
      <path
        d="M-33-10L-17-28L0-10"
        fill="none"
        stroke={paint.top}
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <RimLight d="M-31.4 23.4V-10.6L-17.4-26.4" color={paint.top} />
      <path
        d="M-32 24H27L41 15"
        fill="none"
        stroke={paint.edge}
        strokeWidth="1.2"
        strokeOpacity="0.7"
      />
      <Emblem color={color} x={-17} y={3} scale={1.45} />
    </g>
  );
});

const ROAD_HALF_LENGTH = 33;
const ROAD_HALF_WIDTH = 8.5;
const ROAD_DEPTH = 7;

/** A square-cut wooden bar. Its thickness always falls downward, whatever its angle. */
export const Road = memo(function Road({ color, angle }: PieceProps & { angle: number }) {
  const paint = PIECE_PAINT[color];
  const radians = (angle * Math.PI) / 180;
  const along = { x: Math.cos(radians), y: Math.sin(radians) };
  const across = { x: -along.y, y: along.x };
  const at = (length: number, width: number, drop = 0) => ({
    x: along.x * length + across.x * width,
    y: along.y * length + across.y * width + drop - ROAD_DEPTH / 2,
  });
  const top = [
    at(-ROAD_HALF_LENGTH, -ROAD_HALF_WIDTH),
    at(ROAD_HALF_LENGTH, -ROAD_HALF_WIDTH),
    at(ROAD_HALF_LENGTH, ROAD_HALF_WIDTH),
    at(-ROAD_HALF_LENGTH, ROAD_HALF_WIDTH),
  ];
  const bottom = top.map(({ x, y }) => ({ x, y: y + ROAD_DEPTH }));
  const sides = top.map((point, i) => {
    const next = (i + 1) % 4;
    return polygonPath([point, must(top[next]), must(bottom[next]), must(bottom[i])]);
  });
  // An edge catches the light when its outward normal points up or left.
  const litEdges = top.flatMap((point, i) => {
    const next = must(top[(i + 1) % 4]);
    const normal = { x: next.y - point.y, y: point.x - next.x };
    return normal.x + normal.y * 1.4 < 0
      ? [`M${format(point.x)} ${format(point.y)}L${format(next.x)} ${format(next.y)}`]
      : [];
  });
  return (
    <g data-piece="road" data-color={color}>
      <path
        d={polygonPath(bottom.map(({ x, y }) => ({ x: x + 5, y: y + 4 })))}
        fill="#160b03"
        opacity="0.3"
        stroke="#160b03"
        strokeOpacity="0.16"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d={polygonPath(bottom.map(({ x, y }) => ({ x: x + 1.5, y: y + 1.5 })))}
        fill="#0d0500"
        fillOpacity="0.5"
      />
      <g
        fill={paint.shade}
        stroke={paint.edge}
        strokeWidth="0.9"
        strokeOpacity="0.6"
        strokeLinejoin="round"
      >
        <path d={polygonPath(bottom)} />
        {sides.map((side) => (
          <path key={side} d={side} />
        ))}
      </g>
      <path d={polygonPath(top)} fill={paint.lit} />
      <path d={polygonPath(top)} fill="url(#paint-sheen)" />
      <path
        d={polygonPath(top)}
        fill="none"
        stroke={paint.edge}
        strokeWidth="0.8"
        strokeOpacity="0.5"
      />
      <path
        d={litEdges.join("")}
        stroke={paint.top}
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.9"
      />
      {[-17, 0, 17].map((offset) => {
        const point = at(offset, 0);
        return <Emblem key={offset} color={color} x={point.x} y={point.y} scale={0.85} />;
      })}
    </g>
  );
});

/**
 * The robber: a turned wooden pawn shaped as a cloaked, hooded figure. The hood and the dark
 * face opening are the silhouette that must read at phone size.
 */
export const Robber = memo(function Robber() {
  const cloak =
    "M-10-16C-15-13-17-6-16 2C-16 11-19 18-22 24Q0 31 22 24C19 18 16 11 16 2C17-6 15-13 10-16Z";
  const hood = "M2-53C-9-52-17-42-17-30C-17-20-10-13 0-13C10-13 17-20 17-30C17-41 11-49 2-53Z";
  return (
    <g data-piece="robber">
      <Footing x={2} y={28} width={30} />
      {/* Turned base: side band, then the top face. */}
      <path d="M-24 23V29C-24 38 24 38 24 29V23Z" fill="url(#robber-base)" />
      <ellipse cy="23" rx="24" ry="8.5" fill="#a27a4c" />
      <ellipse cy="23" rx="24" ry="8.5" fill="none" stroke="#2c1a0b" strokeOpacity="0.5" />
      <path
        d="M-22 26Q-8 34 12 32"
        fill="none"
        stroke="#d1a877"
        strokeWidth="1.4"
        strokeOpacity="0.7"
      />
      {/* Cloak, falling from the shoulders and flaring onto the base. */}
      <path d={cloak} fill="url(#robber-wood)" />
      <path
        d="M5-14C11-3 14 10 13 27Q18 26 22 24C19 18 16 11 16 2C17-6 15-13 10-16Z"
        fill="#150e19"
        fillOpacity="0.55"
      />
      <path
        d="M-6-9C-8 2-9 14-11 26M3-9C4 3 4 15 3 28"
        fill="none"
        stroke="#150e19"
        strokeWidth="1.3"
        strokeOpacity="0.55"
        strokeLinecap="round"
      />
      {/* Hood, with its fold over the brow and the face lost in shadow. */}
      <path d={hood} fill="url(#robber-wood)" />
      <path
        d="M2-53C11-49 17-41 17-30C17-20 10-13 0-13C9-19 12-36 2-53Z"
        fill="#150e19"
        fillOpacity="0.5"
      />
      <path d="M-10-21C-11-32-6-38 0-38C7-38 10-31 9-21C5-17-6-17-10-21Z" fill="#0b070d" />
      <path
        d="M-10-21C-11-32-6-38 0-38C7-38 10-31 9-21"
        fill="none"
        stroke="#7b6888"
        strokeWidth="1.1"
        strokeOpacity="0.7"
      />
      <g fill="#d99a3c" opacity="0.85">
        <ellipse cx="-4.5" cy="-26" rx="1.7" ry="1.3" />
        <ellipse cx="3" cy="-26" rx="1.7" ry="1.3" />
      </g>
      {/* Thin tonal edge and light catching the upper-left of the wood. */}
      <path d={cloak} fill="none" stroke="#0b070d" strokeWidth="0.9" strokeOpacity="0.6" />
      <path d={hood} fill="none" stroke="#0b070d" strokeWidth="0.9" strokeOpacity="0.6" />
      <path
        d="M-14-33C-13-44-6-51 2-52M-15 4C-15 12-17 18-20 23"
        fill="none"
        stroke="#c9b6d6"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
      <path
        d="M-15-4Q0 2 15-4"
        fill="none"
        stroke="#a07c4a"
        strokeWidth="2.2"
        strokeOpacity="0.8"
      />
    </g>
  );
});
