/** The wooden sea frame, the water and the coast around the island. */
import { memo, type CSSProperties } from "react";

import { hexCenter, polar, type Point } from "./coordinates.js";
import { viewBoxString, type Island, type ViewBox } from "./island.js";
import { blobPath, polygonPath, wobblyHexPath } from "./shapes.js";

const frameCorners = (radius: number): Point[] =>
  [0, 60, 120, 180, 240, 300].map((angle) => polar({ x: 0, y: 0 }, radius, angle));

export const SeaFrame = memo(function SeaFrame({ radius: SEA_RADIUS }: { radius: number }) {
  const water = polygonPath(frameCorners(SEA_RADIUS - 26));
  return (
    <g>
      <path
        d={polygonPath(frameCorners(SEA_RADIUS))}
        transform="translate(10 16)"
        fill="#0d0502"
        fillOpacity="0.55"
      />
      <path d={polygonPath(frameCorners(SEA_RADIUS))} transform="translate(0 9)" fill="#2a170a" />
      <path
        d={polygonPath(frameCorners(SEA_RADIUS))}
        fill="#6c431f"
        stroke="#a9763d"
        strokeWidth="3"
      />
      <path
        d={polygonPath(frameCorners(SEA_RADIUS - 11))}
        fill="none"
        stroke="#4a2c13"
        strokeWidth="6"
      />
      <path
        d={polygonPath(frameCorners(SEA_RADIUS - 21))}
        fill="none"
        stroke="#c99a3e"
        strokeWidth="5"
      />
      <path d={water} fill="url(#sea-gradient)" />
      {frameCorners(SEA_RADIUS - 12).map((corner, i) => (
        <g key={i} transform={`translate(${corner.x.toFixed(1)} ${corner.y.toFixed(1)})`}>
          <circle cx="2" cy="3" r="9" fill="#1c0e04" fillOpacity="0.5" />
          <circle r="9" fill="#c99a3e" />
          <circle cx="-2.5" cy="-2.5" r="3.5" fill="#f6dfa0" />
        </g>
      ))}
    </g>
  );
});

/** Slowly drifting wave marks. Plain HTML so the compositor moves them without repainting. */
export function Waves({ viewBox, radius: SEA_RADIUS }: { viewBox: ViewBox; radius: number }) {
  const clip = frameCorners(SEA_RADIUS - 28)
    .map(
      ({ x, y }) =>
        `${(((x - viewBox.x) / viewBox.width) * 100).toFixed(2)}% ${(((y - viewBox.y) / viewBox.height) * 100).toFixed(2)}%`,
    )
    .join(", ");
  const style: CSSProperties = { clipPath: `polygon(${clip})` };
  return (
    <div className="board-layer waves" style={style} aria-hidden="true">
      <div className="waves-sheet waves-slow" />
      <div className="waves-sheet waves-fast" />
    </div>
  );
}

/** A fishing boat riding the swell in the open water north of the island. */
export function Boat({ viewBox, radius }: { viewBox: ViewBox; radius: number }) {
  // Open water just inside the top of the frame.
  const top = -(radius * Math.sqrt(3)) / 2 + 16;
  const style: CSSProperties = {
    left: `${((-45 - viewBox.x) / viewBox.width) * 100}%`,
    top: `${((top - viewBox.y) / viewBox.height) * 100}%`,
    width: `${(100 / viewBox.width) * 100}%`,
  };
  return (
    <div className="boat" style={style} aria-hidden="true">
      <svg viewBox="-50 -52 100 80">
        <path
          d="M-44 18q14-6 28 0t28 0t28 0"
          fill="none"
          stroke="#cfeee4"
          strokeWidth="3"
          strokeLinecap="round"
          strokeOpacity="0.7"
        />
        <ellipse cx="8" cy="18" rx="36" ry="8" fill="#04181d" fillOpacity="0.35" />
        <path
          d="M-34 0H32L22 16H-22Z"
          fill="#8a5b2c"
          stroke="#2f1a0a"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M-34 0H32L29 5H-31Z" fill="#c08f52" />
        <path d="M-2 0V-46" stroke="#4f2f15" strokeWidth="3.5" />
        <path d="M-5-44C-24-32-30-18-28-6H-5Z" fill="#fbf1d6" />
        <path d="M1-42C18-32 24-20 23-6H1Z" fill="#d9c495" />
        <path d="M-2-46l14 4-14 5Z" fill="#b02a32" />
      </svg>
    </div>
  );
}

function coast(hexes: readonly string[], seed: string, radius: number, amplitude: number) {
  return hexes
    .map((id) => ({ id, center: hexCenter(id) }))
    .map(({ id, center }) => (
      <path key={id} d={wobblyHexPath(`${seed}-${id}`, radius, amplitude, center)} />
    ));
}

/** Foam rings breathe out of step. The coast above hides everything but their outer edge. */
export const Foam = memo(function Foam({ viewBox, island }: { viewBox: ViewBox; island: Island }) {
  return (
    <>
      {(["foam-a", "foam-b"] as const).map((name, i) => (
        <svg
          key={name}
          className={`board-layer ${name}`}
          viewBox={viewBoxString(viewBox)}
          aria-hidden="true"
        >
          <g
            fill="none"
            stroke="#e9f7ee"
            strokeWidth={i ? 4 : 8}
            strokeLinejoin="round"
            strokeDasharray={i ? "34 16 12 22" : "70 12 26 10"}
          >
            {coast(island.hexes, name, i ? 143 : 129, 5)}
          </g>
        </svg>
      ))}
    </>
  );
});

export const Coast = memo(function Coast({ island }: { island: Island }) {
  return (
    <g>
      <g fill="#3da5a0" opacity="0.5">
        {coast(island.hexes, "shallow-outer", 140, 8)}
      </g>
      <g fill="#72c2ae" opacity="0.7">
        {coast(island.hexes, "shallow-inner", 127, 6)}
      </g>
      <g fill="#8c6c3c">{coast(island.hexes, "beach-wet", 118, 4)}</g>
      <g fill="#d8bd82" transform="translate(-2 -5)">
        {coast(island.hexes, "beach-wet", 116, 4)}
      </g>
      <g fill="#ecd9a6" transform="translate(-3 -7)">
        {coast(island.hexes, "beach-dry", 108, 5)}
      </g>
      {[...island.coastal]
        .map((id) => ({ id, center: hexCenter(id) }))
        .map(({ id, center }) => {
          const out = Math.hypot(center.x, center.y);
          const x = center.x + (center.x / out) * 99;
          const y = center.y + (center.y / out) * 99;
          return (
            <g key={id}>
              <path
                d={blobPath(`rock-${id}`, { x: x + 3, y: y + 4 }, 11, 7)}
                fill="#33424a"
                fillOpacity="0.5"
              />
              <path d={blobPath(`rock-${id}`, { x, y }, 10, 7)} fill="#8d8a7a" />
              <path d={blobPath(`rock-top-${id}`, { x: x - 2, y: y - 2 }, 5, 3)} fill="#c3bea6" />
            </g>
          );
        })}
    </g>
  );
});
