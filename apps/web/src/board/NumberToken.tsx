import { memo } from "react";

/** A turned ivory disc with the production number and its probability pips. */
export function tokenPips(token: number): number {
  return 6 - Math.abs(7 - token);
}

export const NumberToken = memo(function NumberToken({ token }: { token: number }) {
  const hot = token === 6 || token === 8;
  const radius = hot ? 37 : 33;
  const ink = hot ? "#a51d18" : "#33220f";
  const pips = tokenPips(token);
  return (
    <g>
      <ellipse cx="8" cy="11" rx={radius + 8} ry={radius + 5} fill="url(#soft-shadow)" />
      {/* Dark core where the disc rests on the tile. */}
      <circle cx="2.5" cy="7.5" r={radius + 0.5} fill="#1d1004" fillOpacity="0.5" />
      <circle cy="5" r={radius} fill="#8d6b3b" />
      <path
        d={`M${radius} 0A${radius} ${radius} 0 0 1 ${-radius} 0V5A${radius} ${radius} 0 0 0 ${radius} 5Z`}
        fill="#5e4422"
        fillOpacity="0.6"
      />
      <circle r={radius} fill={hot ? "#f9ecc9" : "#f1e2bd"} stroke="#c9ab70" strokeWidth="1.5" />
      <path
        d={`M${-radius + 3} 0A${radius - 3} ${radius - 3} 0 0 1 0 ${-radius + 3}`}
        fill="none"
        stroke="#fffaf0"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle
        r={radius - 6}
        fill="none"
        stroke={hot ? "#b8862f" : "#b79a63"}
        strokeWidth={hot ? 2.5 : 1.2}
      />
      <text
        y={hot ? 7 : 6}
        textAnchor="middle"
        fill={ink}
        className="token-number"
        fontSize={hot ? 43 : 37}
      >
        {token}
      </text>
      <g fill={ink}>
        {Array.from({ length: pips }, (_, i) => (
          <circle key={i} cx={(i - (pips - 1) / 2) * 7.4} cy={radius - 13} r="3" />
        ))}
      </g>
    </g>
  );
});
