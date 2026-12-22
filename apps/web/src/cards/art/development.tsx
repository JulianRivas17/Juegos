/** Development card and award illustrations. The knight lives with the original sample art. */

function Sky({ id, top, bottom }: { id: string; top: string; bottom: string }) {
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width="200" height="176" fill={`url(#${id})`} />
    </>
  );
}

/** Two wooden road pieces being set by a crew's wheelbarrow and a signpost. */
export function RoadCrewArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="crew-sky" top="#e9b07a" bottom="#f6dca8" />
      <path d="M0 92Q60 72 120 86T200 80V176H0Z" fill="#7fa04a" />
      <path d="M86 176C96 140 120 112 200 96V112C140 124 120 146 116 176Z" fill="#d8bd86" />
      <path
        d="M96 176C104 146 124 124 200 108"
        fill="none"
        stroke="#a5834a"
        strokeWidth="2"
        strokeDasharray="4 8"
      />
      {/* Two finished road pieces. */}
      {[
        [38, 120, -24],
        [70, 104, -24],
      ].map(([x, y, angle]) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${angle})`}>
          <ellipse cx="4" cy="12" rx="30" ry="5" fill="#2a1d12" opacity="0.35" />
          <path d="M-28-6h56v12h-56Z" fill="#b02a32" />
          <path d="M-28-6h56l4-5h-56Z" fill="#e0575a" />
          <path d="M28-6l4-5v12l-4 5Z" fill="#761620" />
        </g>
      ))}
      {/* Wheelbarrow of gravel. */}
      <g transform="translate(138 140)">
        <ellipse cx="0" cy="22" rx="34" ry="6" fill="#2a1d12" opacity="0.35" />
        <path d="M-30-4h44l-8 18h-30Z" fill="#7a5532" />
        <path d="M-28-4q22-14 40 0Z" fill="#9a8a72" />
        <path d="M14 2l24 14" stroke="#5a3b1c" strokeWidth="4" strokeLinecap="round" />
        <circle cx="-14" cy="18" r="8" fill="#3a2a1a" />
        <circle cx="-14" cy="18" r="3" fill="#a07448" />
      </g>
      <g transform="translate(166 72)">
        <path d="M0 0V40" stroke="#5a3b1c" strokeWidth="4" />
        <path d="M-4 4h28l6 6-6 6H-4Z" fill="#c08f52" stroke="#5a3b1c" strokeWidth="2" />
      </g>
    </svg>
  );
}

/** An overflowing basket: grain, fleece, bricks and fruit. */
export function HarvestArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="harvest-sky" top="#f4c27a" bottom="#fbe8c0" />
      <path d="M0 120Q100 100 200 118V176H0Z" fill="#9c7a3a" />
      <ellipse cx="100" cy="160" rx="74" ry="10" fill="#3a2204" opacity="0.4" />
      <g>
        {[-30, -14, 2, 18, 34].map((dx, i) => (
          <path
            key={dx}
            d={`M${100 + dx} 104Q${96 + dx * 1.4} ${70 - (i % 2) * 8} ${92 + dx * 1.8} ${46 + (i % 3) * 6}`}
            stroke="#c98f16"
            strokeWidth="3"
            fill="none"
          />
        ))}
        {[-38, -18, 6, 30, 50].map((dx, i) => (
          <ellipse
            key={dx}
            cx={92 + dx * 1.3}
            cy={46 + (i % 3) * 6}
            rx="5"
            ry="10"
            fill="#efc451"
            transform={`rotate(${dx / 2} ${92 + dx * 1.3} ${46 + (i % 3) * 6})`}
          />
        ))}
      </g>
      <circle cx="62" cy="100" r="14" fill="#f4eee0" />
      <circle cx="72" cy="92" r="10" fill="#fff" />
      <path
        d="M118 96h24v12h-24ZM126 84h24v12h-24Z"
        fill="#b04a2b"
        stroke="#7a2c18"
        strokeWidth="1.5"
      />
      <circle cx="104" cy="94" r="10" fill="#c23a2a" />
      <path d="M104 84q2-6 6-6" stroke="#5a3b1c" strokeWidth="2" fill="none" />
      <path d="M40 104h120l-14 54H54Z" fill="#a8743a" />
      <path d="M40 104h120l-3 10H43Z" fill="#d4a364" />
      <path d="M50 124h100M54 140h92" stroke="#7a4f22" strokeWidth="3" />
      <path d="M70 108l-6 50M100 108v50M130 108l6 50" stroke="#7a4f22" strokeWidth="2.5" />
    </svg>
  );
}

/** A market stall with a striped awning, scales and coins. */
export function MarketArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="market-sky" top="#8fb7c9" bottom="#f1dcb0" />
      <path d="M0 132H200V176H0Z" fill="#8d6b45" />
      <path d="M0 132H200" stroke="#5e4428" strokeWidth="3" />
      <path d="M34 60V140M166 60V140" stroke="#6b4422" strokeWidth="7" />
      <path d="M24 44h152l10 26H14Z" fill="#c0343a" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M${38 + i * 26} 44h13l5 26h-14Z`} fill="#f4e7c5" />
      ))}
      <path d="M14 70q11 10 22 0t22 0t22 0t22 0t22 0t22 0t22 0t22 0" fill="#c0343a" />
      <path d="M30 104h140v14H30Z" fill="#9a6a38" />
      <path d="M30 104h140l-4-6H34Z" fill="#c7955a" />
      {/* Scales. */}
      <path d="M100 98V74M78 78h44" stroke="#6b5222" strokeWidth="3" />
      <path d="M70 80l-8 14h16ZM130 80l-8 14h16Z" fill="none" stroke="#6b5222" strokeWidth="2" />
      <path d="M60 94q10 6 20 0ZM120 94q10 6 20 0Z" fill="#c99a3e" />
      {/* Coins and goods. */}
      <g fill="#e9bf4f" stroke="#7d5a1c" strokeWidth="1.5">
        <ellipse cx="54" cy="100" rx="9" ry="4" />
        <ellipse cx="54" cy="96" rx="9" ry="4" />
        <ellipse cx="148" cy="100" rx="9" ry="4" />
      </g>
      <path d="M150 140l14-12 14 12v14h-28Z" fill="#c9a86a" />
      <ellipse cx="44" cy="150" rx="16" ry="10" fill="#efc451" />
    </svg>
  );
}

/** A stone monument on a plinth, crowned with a laurel wreath. */
export function MonumentArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="monument-sky" top="#3f4f80" bottom="#e9a86a" />
      <g stroke="#ffe2a6" strokeWidth="3" opacity="0.35">
        {[-60, -35, -12, 12, 35, 60].map((angle) => (
          <path
            key={angle}
            d={`M100 60L${100 + Math.sin((angle * Math.PI) / 180) * 120} ${60 - Math.cos((angle * Math.PI) / 180) * 120}`}
          />
        ))}
      </g>
      <path d="M0 140Q100 124 200 140V176H0Z" fill="#5a4a6a" />
      <ellipse cx="108" cy="160" rx="64" ry="9" fill="#1c1426" opacity="0.5" />
      <path d="M58 140h84v18H58Z" fill="#b9b1a2" />
      <path d="M58 140h84l-6-8H64Z" fill="#ddd6c6" />
      <path d="M142 140l-6-8v26l6 0Z" fill="#8a8274" />
      <path d="M86 132L92 34h16l6 98Z" fill="#cfc8b8" />
      <path d="M100 34h8l6 98h-14Z" fill="#9a9284" />
      <path d="M92 34l8-14 8 14Z" fill="#e6dfcf" />
      <g fill="none" stroke="#5e8a3a" strokeWidth="4" strokeLinecap="round">
        <path d="M82 88q-6 18 18 26q24-8 18-26" />
      </g>
      <g fill="#7fb04e">
        {[0, 1, 2, 3].map((i) => (
          <ellipse
            key={`l${i}`}
            cx={84 + i * 3}
            cy={94 + i * 5}
            rx="3"
            ry="6"
            transform={`rotate(-40 ${84 + i * 3} ${94 + i * 5})`}
          />
        ))}
        {[0, 1, 2, 3].map((i) => (
          <ellipse
            key={`r${i}`}
            cx={116 - i * 3}
            cy={94 + i * 5}
            rx="3"
            ry="6"
            transform={`rotate(40 ${116 - i * 3} ${94 + i * 5})`}
          />
        ))}
      </g>
      <circle cx="100" cy="76" r="6" fill="#f0d48a" stroke="#7d5a1c" strokeWidth="1.5" />
    </svg>
  );
}

/** A road winding through hills past a milestone. */
export function GreatRoadArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="road-sky" top="#f0b97a" bottom="#fbe6bf" />
      <path d="M0 80Q50 56 110 72T200 64V176H0Z" fill="#8fb456" />
      <path d="M0 116Q70 92 200 108V176H0Z" fill="#6f9a3e" />
      <path
        d="M118 66C126 74 100 80 108 92S154 104 120 122S30 140 40 176H90C80 150 150 136 150 118S120 98 128 88S138 72 122 66Z"
        fill="#d8bd86"
      />
      <path
        d="M122 70C128 78 108 84 114 94S148 108 128 122S56 142 62 176"
        fill="none"
        stroke="#a5834a"
        strokeWidth="2"
        strokeDasharray="5 9"
      />
      <g transform="translate(160 128)">
        <ellipse cx="6" cy="22" rx="18" ry="4" fill="#2a1d12" opacity="0.4" />
        <path d="M-12 22V-6q12-16 24 0V22Z" fill="#b9b1a2" />
        <path d="M2-14q10 2 10 8V22H2Z" fill="#8a8274" />
        <text
          x="0"
          y="12"
          textAnchor="middle"
          fontSize="18"
          fontWeight="800"
          fill="#4a3a2a"
          fontFamily="Georgia, serif"
        >
          5
        </text>
      </g>
      <g fill="#2f5a36">
        <path d="M30 96l10-26 10 26Z" />
        <path d="M44 100l8-20 8 20Z" />
      </g>
    </svg>
  );
}

/** A shield on crossed spears with three helmets of the guard below. */
export function GuardArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="guard-sky" top="#5a3f6a" bottom="#c97a5a" />
      <path d="M0 136Q100 120 200 136V176H0Z" fill="#3d2c45" />
      <path
        d="M40 150L160 26M160 150L40 26"
        stroke="#5a3b1c"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path d="M156 22l10-8-2 12ZM44 22l-10-8 2 12Z" fill="#dfe6e8" />
      <path d="M64 44Q100 54 136 44Q142 110 100 140Q58 110 64 44Z" fill="#c99a3e" />
      <path d="M72 52Q100 60 128 52Q132 106 100 130Q68 106 72 52Z" fill="#2e6049" />
      <path d="M100 58Q116 56 128 52Q132 106 100 130Z" fill="#1d4433" />
      <path d="M86 78h28M100 66v40" stroke="#f0d48a" strokeWidth="6" strokeLinecap="round" />
      {[52, 100, 148].map((x) => (
        <g key={x} transform={`translate(${x} 154)`}>
          <path d="M-12 8V-4q12-16 24 0V8Z" fill="#a5b0bd" stroke="#2c3344" strokeWidth="1.5" />
          <path d="M-12 0h24v3h-24Z" fill="#171221" />
          <path d="M-8-8q4-6 10-6" stroke="#eef4f6" strokeWidth="2" fill="none" />
        </g>
      ))}
    </svg>
  );
}
