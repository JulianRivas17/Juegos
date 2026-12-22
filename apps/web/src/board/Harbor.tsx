import type { Harbor as HarborData, HarborType } from "@bgp/game-hex/board";
import { memo } from "react";

import { edgeGeometry, type Point } from "./coordinates.js";
import { format } from "./shapes.js";

export const harborRatio = (type: HarborType): "2:1" | "3:1" =>
  type === "generic" ? "3:1" : "2:1";

const SIGN_DISTANCE = 84;

export function ResourceIcon({ type }: { type: HarborType }) {
  switch (type) {
    case "lumber":
      return (
        <g>
          <path d="M-9-6H8V6H-9Z" fill="#7b4a22" />
          <path d="M-9-6H8V-2H-9Z" fill="#a0692f" />
          <ellipse cx="-9" rx="4" ry="6" fill="#e2bc80" stroke="#6b421c" strokeWidth="1.2" />
          <ellipse cx="-9" rx="1.6" ry="2.6" fill="none" stroke="#8a5f2e" />
        </g>
      );
    case "grain":
      return (
        <g fill="#c98f16" stroke="#7d5408" strokeWidth="0.8">
          <path d="M0 10V-4" strokeWidth="2" />
          <ellipse cy="-7" rx="2.6" ry="5" />
          {[-3, 3].map((y) => (
            <g key={y}>
              <ellipse cx="-4" cy={y - 2} rx="2.4" ry="4.6" transform={`rotate(-38 -4 ${y - 2})`} />
              <ellipse cx="4" cy={y - 2} rx="2.4" ry="4.6" transform={`rotate(38 4 ${y - 2})`} />
            </g>
          ))}
        </g>
      );
    case "wool":
      return (
        <g>
          <path
            d="M-9 4C-14 2-12-5-7-4C-8-10 0-12 2-7C7-11 13-6 9-2C14 0 12 7 7 5C6 10-1 10-2 6C-5 10-11 9-9 4Z"
            fill="#fbf6e9"
            stroke="#7a6a50"
            strokeWidth="1.5"
          />
          <path d="M-3-2c3-2 5 2 2 3M4 1c2-1 3 1 1 2" fill="none" stroke="#a5957a" />
        </g>
      );
    case "brick":
      return (
        <g fill="#b5502f" stroke="#6e2a17" strokeWidth="1.2">
          <path d="M-12 1H-1V9H-12ZM1 1H12V9H1ZM-6-8H6V0H-6Z" />
          <path d="M-5-7H5M-11 2H-2M2 2H11" stroke="#e08a62" />
        </g>
      );
    case "ore":
      return (
        <g stroke="#343844" strokeWidth="1.2" strokeLinejoin="round">
          <path d="M-12 8L-8-4L-2-9L3-1L-1 8Z" fill="#9aa0ae" />
          <path d="M-1 8L3-1L8-6L13 8Z" fill="#676d7d" />
          <path d="M-8-4L-4 0L-1 8M3-1L7 2" fill="none" />
        </g>
      );
    case "generic":
      return (
        <g>
          <path d="M0-11L3-3L11 0L3 3L0 11L-3 3L-11 0L-3-3Z" fill="#b8862f" stroke="#6b4a12" />
          <circle r="2.6" fill="#f6e7bd" />
        </g>
      );
  }
}

function Pier({ from, to }: { from: Point; to: Point }) {
  const line = `M${format(from.x)} ${format(from.y)}L${format(to.x)} ${format(to.y)}`;
  return (
    <g fill="none">
      <path d={line} transform="translate(7 10)" stroke="#04181d" strokeWidth="13" opacity="0.35" />
      <path d={line} transform="translate(0 5)" stroke="#4a2c14" strokeWidth="14" />
      <path d={line} stroke="#a6763f" strokeWidth="14" />
      <path d={line} stroke="#6f4620" strokeWidth="14" strokeDasharray="1.6 7" />
      <path d={line} transform="translate(-2 -4)" stroke="#d6a866" strokeWidth="2" />
      <g stroke="none">
        <ellipse cx={format(to.x)} cy={format(to.y + 3)} rx="6.5" ry="7" fill="#3f2510" />
        <ellipse cx={format(to.x)} cy={format(to.y - 2)} rx="6.5" ry="4.5" fill="#c08f52" />
      </g>
    </g>
  );
}

export const Harbor = memo(function Harbor({
  harbor,
  label,
  outward,
}: {
  harbor: HarborData;
  label: string;
  /** Unit vector from the land toward the sea at this harbor. */
  outward: Point;
}) {
  const { from, to, middle } = edgeGeometry(harbor.edge);
  const normal = outward;
  const sign = {
    x: middle.x + normal.x * SIGN_DISTANCE,
    y: middle.y + normal.y * SIGN_DISTANCE,
  };
  // Both jetties run all the way to the sign, so it clearly belongs to these two corners.
  const pierEnd = (start: Point): Point => ({
    x: sign.x + (start.x - middle.x) * 0.34,
    y: sign.y + (start.y - middle.y) * 0.34,
  });
  return (
    <g role="img" aria-label={label}>
      <Pier from={from} to={pierEnd(from)} />
      <Pier from={to} to={pierEnd(to)} />
      <g transform={`translate(${format(sign.x)} ${format(sign.y)})`}>
        <rect x="-32" y="-28" width="76" height="68" rx="12" fill="#04181d" fillOpacity="0.35" />
        <rect x="-38" y="-31" width="76" height="68" rx="12" fill="#4f2f15" />
        <rect x="-38" y="-35" width="76" height="68" rx="12" fill="#8a5b2c" />
        <rect
          x="-32"
          y="-29"
          width="64"
          height="56"
          rx="7"
          fill="#f4e7c5"
          stroke="#c99a3e"
          strokeWidth="2"
        />
        <g transform="translate(0 -13) scale(1.15)">
          <ResourceIcon type={harbor.type} />
        </g>
        <text y="21" textAnchor="middle" className="harbor-ratio" fontSize="27" fill="#33220f">
          {harborRatio(harbor.type)}
        </text>
      </g>
    </g>
  );
});
