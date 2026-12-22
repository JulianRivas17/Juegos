/** Original card illustrations, lit from the top left like the rest of the table. */

/** A tuft of curved grass blades rooted at one point. */
const tuft = (x: number, y: number, height: number) =>
  `M${x - 3} ${y}q-1-${height * 0.6}-5-${height * 0.85}` +
  `M${x} ${y}q1-${height * 0.7}-1-${height}` +
  `M${x + 3} ${y}q2-${height * 0.5}6-${height * 0.75}`;

const LOG_ENDS: readonly (readonly [number, number])[] = [
  [58, 138],
  [92, 140],
  [126, 138],
  [75, 110],
  [109, 111],
  [92, 83],
];

function CardPine({
  x,
  y,
  size,
  fill,
  lit,
}: {
  x: number;
  y: number;
  size: number;
  fill: string;
  lit: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M0-60L14-34H8L20-14H12L24 8H-24L-12-14H-20L-8-34H-14Z" fill={fill} />
      <path d="M0-60V8H-24L-12-14H-20L-8-34H-14Z" fill={lit} />
    </g>
  );
}

export function LumberArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <rect width="200" height="176" fill="#f0c878" />
      <rect width="200" height="56" fill="#e8a86a" opacity="0.55" />
      <circle cx="44" cy="38" r="22" fill="#fce6a6" />
      <path
        d="M70 26q16-8 30-1t34-3M122 46q14-6 26 0t36-2"
        stroke="#fbe0a8"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M0 82Q50 56 100 78T200 66V176H0Z" fill="#7d8f5c" />
      {[14, 42, 70, 128, 158, 188].map((x, i) => (
        <CardPine
          key={x}
          x={x}
          y={94 - (i % 2) * 6}
          size={0.85 + (i % 3) * 0.14}
          fill="#3f6448"
          lit="#567c52"
        />
      ))}
      <CardPine x={14} y={128} size={1.45} fill="#1d3f2a" lit="#33603a" />
      <CardPine x={184} y={124} size={1.65} fill="#1a3a27" lit="#2f5a36" />
      <path d="M0 124Q60 108 108 122T200 120V176H0Z" fill="#6e7f37" />
      <path d="M0 148Q70 132 200 150V176H0Z" fill="#54652b" />
      <ellipse cx="108" cy="160" rx="72" ry="12" fill="#241503" opacity="0.4" />
      {LOG_ENDS.map(([x, y]) => (
        <g key={`${x},${y}`}>
          <path
            d={`M${x} ${y - 17}L${x + 34} ${y - 26}A14 17 0 0 1 ${x + 34} ${y + 8}L${x} ${y + 17}Z`}
            fill="#6f431d"
          />
          <path
            d={`M${x} ${y - 17}L${x + 34} ${y - 26}q9 2 12 11L${x + 13} ${y - 6}Z`}
            fill="#9a6630"
          />
          <path
            d={`M${x + 8} ${y - 8}l28-8M${x + 12} ${y + 3}l28-8`}
            stroke="#4d2c10"
            strokeWidth="1.5"
          />
          <path
            d={`M${x + 16} ${y - 18}q3 8 0 18M${x + 24} ${y - 21}q3 8 0 18M${x + 6} ${y + 16}l26-9`}
            fill="none"
            stroke="#3f230c"
            strokeWidth="1.2"
            opacity="0.7"
          />
          <circle cx={x} cy={y} r="17" fill="#e8c48a" stroke="#6b421c" strokeWidth="3.5" />
          <g fill="none" stroke="#a9763d" strokeWidth="1.4">
            <circle cx={x + 1} cy={y + 1} r="10.5" />
            <circle cx={x + 1} cy={y + 1} r="5" />
          </g>
          <path d={`M${x} ${y}l9 9`} stroke="#8a5a28" strokeWidth="1.4" />
          <path
            d={`M${x - 12} ${y - 5}a13 13 0 0 1 8-8`}
            fill="none"
            stroke="#fff0cc"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      ))}
      <path
        d={[tuft(10, 176, 16), tuft(18, 176, 11), tuft(156, 176, 15), tuft(184, 175, 12)].join("")}
        fill="none"
        stroke="#9aab4a"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={[tuft(56, 175, 10), tuft(168, 162, 7)].join("")}
        fill="none"
        stroke="#b8c45c"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <g>
        <ellipse cx="36" cy="164" rx="20" ry="5" fill="#241503" opacity="0.4" />
        <path d="M22 146V162Q36 169 50 162V146Z" fill="#6b421c" />
        <ellipse cx="36" cy="146" rx="14" ry="5.5" fill="#d8b072" />
        <path d="M36 145L12 108" stroke="#8b5a2b" strokeWidth="5" strokeLinecap="round" />
        <path d="M28 137L42 133Q50 141 44 152Q34 150 28 137Z" fill="#b9c0c4" />
        <path d="M28 137L42 133L43 137L31 142Z" fill="#eef1f0" />
      </g>
    </svg>
  );
}

export function KnightArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <defs>
        <linearGradient id="knight-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2e2a50" />
          <stop offset="0.45" stopColor="#8a4d6b" />
          <stop offset="0.8" stopColor="#e88a55" />
        </linearGradient>
        <linearGradient id="knight-steel" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="#eef4f6" />
          <stop offset="0.45" stopColor="#a5b0bd" />
          <stop offset="1" stopColor="#465064" />
        </linearGradient>
      </defs>
      <rect width="200" height="176" fill="url(#knight-sky)" />
      <circle cx="42" cy="92" r="38" fill="#ffd58a" opacity="0.3" />
      <circle cx="42" cy="92" r="27" fill="#ffdf9c" />
      <path
        d="M14 44q14-7 30-2t36-2M118 26q16-6 30 0t40-3"
        stroke="#d98a86"
        strokeWidth="5"
        strokeLinecap="round"
        fill="none"
        opacity="0.55"
      />
      <path d="M0 112Q22 92 48 100Q70 84 96 102Q140 78 200 90V176H0Z" fill="#59415c" />
      <path d="M164 92V58h5v6h5v-6h6v6h5v-6h5v36ZM172 58l6-16 7 16Z" fill="#35263f" />
      <path d="M177 68h4v8h-4Z" fill="#ffd58a" />
      <path d="M0 134Q60 108 108 126T200 122V176H0Z" fill="#33253a" />
      <path d="M0 154Q80 136 200 156V176H0Z" fill="#20172a" />
      {/* Cape billowing behind. */}
      <path d="M76 122C48 128 34 154 24 176H92Z" fill="#8f1f2b" />
      <path d="M76 122C62 142 58 158 56 176H92Z" fill="#661421" />
      {/* Lance and pennant. */}
      <path d="M163 176L147 8" stroke="#4a2c12" strokeWidth="6" />
      <path d="M162 174L146 9" stroke="#b9854a" strokeWidth="2" />
      <path d="M147 13C132 8 122 22 104 18Q118 27 108 40C126 42 134 30 150 36Z" fill="#c0343a" />
      <path d="M147 13C132 8 122 22 104 18Q114 22 112 27C126 28 136 18 149 24Z" fill="#e8685c" />
      <path d="M147-1l-5 13h10Z" fill="#dfe6e8" />
      {/* Body armor. */}
      <path d="M62 176C60 142 74 122 100 122S140 142 142 176Z" fill="url(#knight-steel)" />
      <path d="M84 132L100 176L118 132Q100 140 84 132Z" fill="#2e5c46" />
      <path d="M100 138V176L118 132Z" fill="#1f4434" />
      {/* Arm: shoulder plate on the body, upper arm down to the elbow, forearm up to the lance. */}
      <g stroke="#2c3344" strokeWidth="1.5" strokeLinejoin="round">
        <path
          d="M122 130C134 134 142 144 145 156L159 152C156 138 146 126 132 122Z"
          fill="#8f9aa8"
        />
        <path
          d="M145 156C149 146 150 134 151 124L165 127C164 139 162 150 159 154Z"
          fill="url(#knight-steel)"
        />
        <circle cx="152" cy="154" r="7" fill="#a5b0bd" />
        <path
          d="M108 126C120 114 140 116 148 132C142 144 128 146 118 140C112 136 108 132 108 126Z"
          fill="url(#knight-steel)"
        />
      </g>
      <path
        d="M114 128C122 120 134 120 142 128"
        fill="none"
        stroke="#eef4f6"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M150 154a5 5 0 0 1 5-5" fill="none" stroke="#eef4f6" strokeWidth="1.6" />
      {/* Gauntlet closed around the shaft. */}
      <path
        d="M149 110q9-5 18 1l-1 16q-9 4-17-2Z"
        fill="#7b4c28"
        stroke="#2f1a0a"
        strokeWidth="1.5"
      />
      <path d="M151 114l15 2M150 119l15 2M150 124l14 2" stroke="#3f230e" strokeWidth="1.3" />
      {/* Plume, gorget and helmet. */}
      <path
        d="M98 48C96 18 132 8 152 40C138 30 128 34 134 54C122 38 112 40 112 54Z"
        fill="#c0343a"
      />
      <path d="M100 44C106 22 128 16 142 30C124 28 114 34 113 48Z" fill="#ee7a68" />
      <path d="M76 116Q100 134 126 116L130 130Q100 148 72 130Z" fill="#596377" />
      <path
        d="M72 78C72 54 84 44 100 44S128 54 128 78L126 114Q101 134 74 114Z"
        fill="url(#knight-steel)"
        stroke="#2c3344"
        strokeWidth="1.5"
      />
      <path d="M74 80H126V87H104L103 111H97L96 87H74Z" fill="#171221" />
      <path
        d="M100 45V78M73 93L95 97M127 93L105 97M75 76H125"
        stroke="#c99a3e"
        strokeWidth="2.6"
        fill="none"
      />
      <path
        d="M79 70Q82 54 96 50"
        stroke="#fff"
        strokeWidth="3.5"
        fill="none"
        strokeLinecap="round"
      />
      <g fill="#333b4d">
        <circle cx="110" cy="102" r="1.8" />
        <circle cx="117" cy="100" r="1.8" />
        <circle cx="110" cy="109" r="1.8" />
        <circle cx="117" cy="107" r="1.8" />
      </g>
      {/* Shield held before the body. */}
      <path d="M38 116Q68 124 96 114Q102 156 70 176Q38 160 38 116Z" fill="#160e1c" opacity="0.4" />
      <path d="M32 112Q62 120 90 110Q96 152 64 172Q32 156 32 112Z" fill="#c99a3e" />
      <path d="M32 112Q62 120 90 110L90 116Q62 126 32 118Z" fill="#f4dc92" />
      <path d="M38 120Q62 126 84 117Q87 150 63 164Q39 151 38 120Z" fill="#2e6049" />
      <path d="M63 123Q75 122 84 117Q87 150 63 164Z" fill="#1d4433" />
      <path
        d="M62 128c5 3 4 7 2 8 7 0 9 5 4 8 7 2 6 8-1 8 3 5-2 8-5 5l1 8h-3l-1-8c-5 3-9-1-5-5-7-1-7-7-1-8-5-4-2-9 5-8-3-2-2-6 4-8z"
        fill="#f0d48a"
      />
    </svg>
  );
}

export function ResourceBack() {
  return (
    <svg viewBox="0 0 200 290" preserveAspectRatio="none" aria-hidden="true">
      <rect width="200" height="290" fill="#14545c" />
      <g fill="none" stroke="#1f6c70" strokeWidth="3">
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M-10 ${14 + i * 23}q27-18 55 0t55 0t55 0t55 0`} />
        ))}
      </g>
      <rect
        x="11"
        y="11"
        width="178"
        height="268"
        rx="10"
        fill="none"
        stroke="#c99a3e"
        strokeWidth="4"
      />
      <rect
        x="19"
        y="19"
        width="162"
        height="252"
        rx="6"
        fill="none"
        stroke="#c99a3e"
        strokeWidth="1.5"
      />
      <g transform="translate(100 145)">
        <circle r="54" fill="#0e3f46" stroke="#c99a3e" strokeWidth="4" />
        <circle r="44" fill="none" stroke="#f0d48a" strokeWidth="1.5" strokeDasharray="2 6" />
        <path d="M0-50L9-9L50 0L9 9L0 50L-9 9L-50 0L-9-9Z" fill="#c99a3e" />
        <path d="M0-50V0H-50L-9-9ZM50 0H0V50L9 9Z" fill="#f0d48a" />
        <path d="M27-27L7-3L27 27L3 7L-27 27L-7 3L-27-27L-3-7Z" fill="#8a6422" />
        <circle r="8" fill="#14545c" stroke="#f0d48a" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function DevelopmentBack() {
  return (
    <svg viewBox="0 0 200 290" preserveAspectRatio="none" aria-hidden="true">
      <rect width="200" height="290" fill="#3b2244" />
      <g fill="#573562">
        {Array.from({ length: 48 }, (_, i) => (
          <path
            key={i}
            transform={`translate(${20 + (i % 6) * 32} ${22 + Math.floor(i / 6) * 35})`}
            d="M0-7L2-2L7 0L2 2L0 7L-2 2L-7 0L-2-2Z"
          />
        ))}
      </g>
      <rect
        x="11"
        y="11"
        width="178"
        height="268"
        rx="10"
        fill="none"
        stroke="#c99a3e"
        strokeWidth="4"
      />
      <rect
        x="19"
        y="19"
        width="162"
        height="252"
        rx="6"
        fill="none"
        stroke="#c99a3e"
        strokeWidth="1.5"
      />
      <g transform="translate(100 148)">
        <circle r="62" fill="#2a1631" stroke="#c99a3e" strokeWidth="4" />
        <circle r="40" fill="#f6c877" opacity="0.22" />
        <path d="M-12-30Q0-48 12-30" fill="none" stroke="#f0d48a" strokeWidth="4" />
        <path d="M-22-30H22L17-21H-17Z" fill="#c99a3e" />
        <path d="M-17-21H17L22 24H-22Z" fill="#f6c877" />
        <path d="M0-14C10 0 12 8 0 16C-12 8-8 0 0-14Z" fill="#c4552f" />
        <path d="M-17-21L-22 24M17-21L22 24M0-21V-14M0 16V24" stroke="#8a6422" strokeWidth="4" />
        <path d="M-26 24H26V33H-26Z" fill="#c99a3e" />
        <path d="M-26 24H26V27H-26Z" fill="#f0d48a" />
      </g>
    </svg>
  );
}
