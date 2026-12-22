/**
 * Field tiles: ploughed parcels, a path and stooks on the static layer, and standing wheat
 * on the ambient layer, one swaying group per row so the wind reads as a wave.
 */
import { must } from "../../must.js";
import { memo } from "react";

import type { Point } from "../coordinates.js";
import { artRandom, between } from "../random.js";
import { blobPath, format, polygonPath } from "../shapes.js";

interface Parcel {
  readonly outline: readonly Point[];
  /** Direction of the rows in degrees. */
  readonly angle: number;
  readonly soil: string;
  /** Harvested parcels show stubble and hold the stooks. */
  readonly standing: boolean;
}

interface FieldLayout {
  readonly parcels: readonly Parcel[];
  readonly path: string;
  readonly stooks: readonly Point[];
}

const p = (x: number, y: number): Point => ({ x, y });

const LAYOUTS: readonly FieldLayout[] = [
  {
    parcels: [
      {
        outline: [p(-100, -100), p(10, -100), p(-6, -30), p(-100, -2)],
        angle: -18,
        soil: "#b98a2b",
        standing: true,
      },
      {
        outline: [p(10, -100), p(100, -100), p(100, 2), p(-6, -30)],
        angle: 26,
        soil: "#dbb458",
        standing: false,
      },
      {
        outline: [p(-100, -2), p(-6, -30), p(4, 50), p(-40, 100), p(-100, 100)],
        angle: 74,
        soil: "#cfa445",
        standing: false,
      },
      {
        outline: [p(-6, -30), p(100, 2), p(100, 100), p(-40, 100), p(4, 50)],
        angle: 8,
        soil: "#b3822a",
        standing: true,
      },
    ],
    path: "M-100 6C-50-14-34-36 6-32S62-4 100 0",
    stooks: [p(-56, 26), p(-28, 52), p(-58, 58), p(52, -40)],
  },
  {
    parcels: [
      {
        outline: [p(-100, -100), p(100, -100), p(100, -34), p(-100, -10)],
        angle: -6,
        soil: "#c2922f",
        standing: true,
      },
      {
        outline: [p(-100, -10), p(-14, -20), p(-28, 46), p(-100, 56)],
        angle: 62,
        soil: "#b18029",
        standing: true,
      },
      {
        outline: [p(-14, -20), p(100, -34), p(100, 56), p(-28, 46)],
        angle: -58,
        soil: "#d6ad52",
        standing: false,
      },
      {
        outline: [p(-100, 56), p(-28, 46), p(100, 56), p(100, 100), p(-100, 100)],
        angle: 2,
        soil: "#d0a748",
        standing: false,
      },
    ],
    path: "M-100 58C-44 36-10 62 30 52S76 48 100 58",
    stooks: [p(-34, 68), p(4, 72), p(46, 20), p(62, -4)],
  },
  {
    parcels: [
      {
        outline: [p(-100, -100), p(-8, -100), p(-26, 100), p(-100, 100)],
        angle: 22,
        soil: "#b8862b",
        standing: true,
      },
      {
        outline: [p(-8, -100), p(100, -100), p(100, -4), p(-16, 6)],
        angle: -34,
        soil: "#c6962f",
        standing: true,
      },
      {
        outline: [p(-16, 6), p(100, -4), p(100, 100), p(-26, 100)],
        angle: -62,
        soil: "#d1a847",
        standing: false,
      },
    ],
    path: "M-4-100C-22-52 4-28-16 6S-14 66-30 100",
    stooks: [p(34, 38), p(56, 16), p(20, 62)],
  },
];

interface Row {
  readonly y: number;
  readonly tufts: readonly { x: number; y: number; size: number; kind: number }[];
}

function insidePolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = must(polygon[i]);
    const b = must(polygon[j]);
    if (a.y > point.y !== b.y > point.y) {
      if (point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

/** Wheat stands in rows that follow each parcel, grouped by height on the tile. */
function wheatRows(variant: number, seed: string): readonly Row[] {
  const random = artRandom(`wheat-${seed}`);
  const layout = must(LAYOUTS[variant]);
  const tufts: { x: number; y: number; size: number; kind: number }[] = [];
  layout.parcels.forEach((parcel) => {
    if (!parcel.standing) return;
    const radians = (parcel.angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    for (let across = -140; across <= 140; across += 20) {
      for (let along = -140; along <= 140; along += 15) {
        const x = along * cos - across * sin + between(random, -1.5, 1.5);
        const y = along * sin + across * cos + between(random, -1.5, 1.5);
        const point = { x, y };
        if (Math.abs(x) > 92 || y < -96 || y > 92) continue;
        if (!insidePolygon(point, parcel.outline)) continue;
        // Keep the token and the parcel borders clear.
        if (Math.hypot(x, y) < 52) continue;
        if (layout.stooks.some((s) => Math.hypot(x - s.x, y - s.y) < 17)) continue;
        tufts.push({ x, y, size: between(random, 0.95, 1.12), kind: random() < 0.7 ? 0 : 1 });
      }
    }
  });
  const rows = new Map<number, Row["tufts"][number][]>();
  for (const tuft of tufts.sort((a, b) => a.y - b.y)) {
    const band = Math.round(tuft.y / 22);
    const row = rows.get(band);
    if (row) row.push(tuft);
    else rows.set(band, [tuft]);
  }
  return [...rows].map(([band, list]) => ({ y: band * 22, tufts: list }));
}

const cache = new Map<string, readonly Row[]>();
function rowsFor(variant: number, seed: string): readonly Row[] {
  const key = `${variant}:${seed}`;
  let rows = cache.get(key);
  if (!rows) {
    rows = wheatRows(variant, seed);
    cache.set(key, rows);
  }
  return rows;
}

interface FieldsProps {
  variant: number;
  seed: string;
}

export const FieldsGround = memo(function FieldsGround({ variant, seed }: FieldsProps) {
  const layout = must(LAYOUTS[variant]);
  const random = artRandom(`soil-${seed}`);
  return (
    <g>
      {layout.parcels.map((parcel, i) => (
        <g key={i}>
          <path d={polygonPath(parcel.outline)} fill={parcel.soil} />
          {/* Standing wheat reads as one calm mass, the tufts only texture it. */}
          {parcel.standing && (
            <path d={polygonPath(parcel.outline)} fill="#e0b44a" fillOpacity="0.55" />
          )}
          <clipPath id={`parcel-${seed}-${i}`}>
            <path d={polygonPath(parcel.outline)} />
          </clipPath>
          <g clipPath={`url(#parcel-${seed}-${i})`}>
            <g transform={`rotate(${parcel.angle})`} fill="none" strokeLinecap="round">
              {Array.from({ length: 19 }, (_, row) => {
                // Furrows run just under each line of standing wheat.
                const y = format(-175 + row * 20);
                return (
                  <g key={row}>
                    <path
                      d={`M-150 ${y}q75 3 150 0t150 0`}
                      stroke="#8a5a22"
                      strokeWidth="5"
                      opacity={parcel.standing ? 0.18 : 0.3}
                    />
                    <path
                      d={`M-150 ${Number(y) - 4}q75 3 150 0t150 0`}
                      stroke="#f3d27a"
                      strokeWidth="2.2"
                      opacity="0.35"
                    />
                    {!parcel.standing && (
                      <path
                        d={`M-150 ${Number(y) + 6}h300`}
                        stroke="#f4dc8c"
                        strokeWidth="2.4"
                        strokeDasharray="1.5 7"
                        opacity="0.55"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          </g>
          <path
            d={polygonPath(parcel.outline)}
            fill="none"
            stroke="#8b7a34"
            strokeWidth="2.6"
            strokeOpacity="0.75"
            strokeLinejoin="round"
          />
        </g>
      ))}
      <g fill="none" strokeLinecap="round">
        <path d={layout.path} stroke="#6d5222" strokeWidth="17" />
        <path d={layout.path} stroke="#d8bd86" strokeWidth="12.5" />
        <path d={layout.path} stroke="#ead39a" strokeWidth="3.5" />
        <path d={layout.path} stroke="#a5834a" strokeWidth="1.2" strokeDasharray="2 9" />
      </g>
      {Array.from({ length: 10 }, (_, i) => {
        const x = between(random, -80, 80);
        const y = between(random, -84, 84);
        return (
          <path
            key={i}
            d={blobPath(
              `${seed}-grass-${i}`,
              { x, y },
              between(random, 3, 6),
              between(random, 2, 3.5),
            )}
            fill={i % 4 === 0 ? "#b4472f" : "#7d8a31"}
            fillOpacity={i % 4 === 0 ? 0.85 : 0.6}
          />
        );
      })}
      {variant === 1 && (
        <g transform="translate(0 -4)">
          {[-72, -54, -36].map((x) => (
            <g key={x} transform={`translate(${x} ${34 - (x + 72) * 0.18})`}>
              <path d="M1 3l12 5" stroke="#3b2408" strokeWidth="3" opacity="0.3" />
              <path d="M0 4V-9" stroke="#6b421c" strokeWidth="4" strokeLinecap="round" />
              <path d="M0-6l18-3.2M0-1l18-3.2" stroke="#8f6030" strokeWidth="2.4" />
            </g>
          ))}
        </g>
      )}
      {variant === 2 && <use href="#haystack" transform="translate(46 56)" />}
      {layout.stooks.map((stook, i) => (
        <use
          key={i}
          href="#stook"
          transform={`translate(${stook.x} ${stook.y}) scale(${i === 1 ? 1.35 : 1.18})`}
        />
      ))}
    </g>
  );
});

/** Every other row, so two layers swaying out of step read as wind crossing the field. */
export const FieldsWheat = memo(function FieldsWheat({
  variant,
  seed,
  layer,
}: FieldsProps & { layer: 0 | 1 }) {
  return (
    <g>
      {rowsFor(variant, seed)
        .filter((_, index) => index % 2 === layer)
        .flatMap((row) =>
          row.tufts.map((tuft, i) => (
            <use
              key={`${row.y}-${i}`}
              href={`#wheat-${tuft.kind}`}
              transform={`translate(${format(tuft.x)} ${format(tuft.y)}) scale(${tuft.size.toFixed(2)})`}
            />
          )),
        )}
    </g>
  );
});

function Tuft({
  id,
  stalk,
  ear,
  glint,
}: {
  id: string;
  stalk: string;
  ear: string;
  glint: string;
}) {
  return (
    <g id={id}>
      <ellipse cx="4" cy="3" rx="7" ry="2.6" fill="#7a4e10" fillOpacity="0.18" />
      <path d="M-1 3Q-3-4-6-9M0 3V-11M1 3Q3-4 6-9" fill="none" stroke={stalk} strokeWidth="1.8" />
      <g fill={ear}>
        <ellipse cx="-6.4" cy="-11" rx="2.3" ry="4.6" transform="rotate(-24 -6.4 -11)" />
        <ellipse cx="0" cy="-14" rx="2.4" ry="5" />
        <ellipse cx="6.4" cy="-11" rx="2.3" ry="4.6" transform="rotate(24 6.4 -11)" />
      </g>
      <path
        d="M-7.6-12l1.4 3M-1-17v5M5.4-13l1 3"
        stroke={glint}
        strokeWidth="1.1"
        opacity="0.7"
        strokeLinecap="round"
      />
    </g>
  );
}

export function FieldsSymbols() {
  return (
    <>
      <Tuft id="wheat-0" stalk="#b98a2e" ear="#e8bb46" glint="#fbe3a0" />
      <Tuft id="wheat-1" stalk="#ad7f2a" ear="#dcaa3c" glint="#f6d888" />
      <g id="stook">
        <ellipse cx="9" cy="10" rx="16" ry="6" fill="#4a2b05" fillOpacity="0.42" />
        <path d="M-13 11L-4-8L-7-17L0-13L7-18L4-8L13 11Q0 15-13 11Z" fill="#dba93b" />
        <path d="M2-13L7-18L4-8L13 11Q7 13 2 13Z" fill="#a8741f" />
        <path d="M-10 11L-3-7M-4 12L-1-7M-3-10L-5-15M1-10v-4" stroke="#fbdc80" strokeWidth="1.6" />
        <path d="M-6-6Q0-3 6-6" fill="none" stroke="#7a4a16" strokeWidth="3" />
      </g>
      <g id="haystack">
        <ellipse cx="10" cy="9" rx="22" ry="8" fill="#4a2b05" fillOpacity="0.4" />
        <path d="M-19 9C-19-9-9-19 0-19S19-9 19 9Q0 16-19 9Z" fill="#dcab3c" />
        <path d="M2-19C13-17 19-6 19 9Q12 12 5 13C13 1 12-12 2-19Z" fill="#a9761f" />
        <path
          d="M-13 3q5-12 13-16M-8 9q2-10 10-15M-15 8q2-5 5-8"
          fill="none"
          stroke="#f8d87c"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path d="M0-19l-3-6M0-19l3-5" stroke="#a9761f" strokeWidth="2" />
      </g>
    </>
  );
}
