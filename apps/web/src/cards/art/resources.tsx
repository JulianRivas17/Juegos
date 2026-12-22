/** Resource card illustrations, lit from the top left. Lumber lives with the original sample art. */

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

export function BrickArt() {
  const brick = (x: number, y: number, key: string) => (
    <g key={key} transform={`translate(${x} ${y})`}>
      <path d="M0 0h34v14H0Z" fill="#b04a2b" />
      <path d="M0 0h34l7-6H7Z" fill="#dc7b52" />
      <path d="M34 0l7-6v14l-7 6Z" fill="#7a2c18" />
      <path d="M3 4h12M19 9h12" stroke="#8c3720" strokeWidth="1.4" opacity="0.7" />
    </g>
  );
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="brick-sky" top="#f3c58a" bottom="#e98a5a" />
      <circle cx="44" cy="58" r="22" fill="#ffe2a6" />
      <path d="M0 104Q50 80 100 96T200 88V176H0Z" fill="#b56a42" />
      {/* Kiln with its chimney and a thread of smoke. */}
      <path
        d="M130 70q12-8 4-22q-6-12 6-22"
        fill="none"
        stroke="#f8e6d0"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path d="M124 100V70h14v30Z" fill="#7a3a22" />
      <path d="M104 112C104 82 118 72 140 72S176 82 176 112Z" fill="#9c4a2c" />
      <path d="M140 72C160 74 176 86 176 112H150C158 96 154 82 140 72Z" fill="#6e2f1b" />
      <path d="M128 112V100q12-12 24 0v12Z" fill="#2b1208" />
      <path d="M132 112v-9q8-8 16 0v9Z" fill="#ff9a3c" opacity="0.85" />
      <path d="M0 132Q100 112 200 130V176H0Z" fill="#8f4f31" />
      <ellipse cx="78" cy="158" rx="70" ry="10" fill="#3a1606" opacity="0.4" />
      {brick(26, 146, "a")}
      {brick(62, 146, "b")}
      {brick(98, 146, "c")}
      {brick(44, 132, "d")}
      {brick(80, 132, "e")}
      {brick(62, 118, "f")}
      <path d="M150 160l14-2 4 6-14 3Z" fill="#c25a36" />
    </svg>
  );
}

function Sheep({
  x,
  y,
  size = 1,
  flip = false,
}: {
  x: number;
  y: number;
  size?: number;
  flip?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`}>
      <ellipse cx="6" cy="20" rx="30" ry="5" fill="#2c4413" opacity="0.35" />
      <path
        d="M-14 10v12M-4 12v12M8 12v12M18 10v12"
        stroke="#3a2f29"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g fill="#f6f1e4">
        <circle cx="-12" cy="0" r="12" />
        <circle cx="2" cy="-6" r="13" />
        <circle cx="16" cy="0" r="12" />
        <circle cx="4" cy="8" r="13" />
      </g>
      <path d="M20-10a12 12 0 0 1 6 18c-6 8-18 10-30 9 14-2 26-12 24-27Z" fill="#d3c9b0" />
      <path
        d="M-18-8a11 11 0 0 1 14-8"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cx="-26" cy="0" rx="8" ry="10" fill="#3a2f29" />
      <ellipse cx="-27" cy="-9" rx="5" ry="2.4" fill="#3a2f29" transform="rotate(-25 -27 -9)" />
      <circle cx="-29" cy="-2" r="1.6" fill="#f6f1e4" />
    </g>
  );
}

export function WoolArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="wool-sky" top="#a9d6e6" bottom="#e9f0d0" />
      <g fill="#fff" opacity="0.9">
        <ellipse cx="54" cy="36" rx="26" ry="10" />
        <ellipse cx="70" cy="30" rx="16" ry="10" />
        <ellipse cx="150" cy="50" rx="22" ry="8" />
      </g>
      <path d="M0 100Q60 66 120 86T200 78V176H0Z" fill="#8fb456" />
      <path d="M0 128Q80 98 200 118V176H0Z" fill="#6f9a3e" />
      <path
        d="M150 96v-12M162 94v-12M174 92v-12M144 90l36-6M144 84l36-6"
        stroke="#7a5532"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <Sheep x={142} y={118} size={0.8} flip />
      <Sheep x={74} y={136} size={1.15} />
      <g transform="translate(26 156)">
        <ellipse cx="4" cy="8" rx="22" ry="5" fill="#2c4413" opacity="0.35" />
        <path d="M-18 8C-18-6-8-12 4-12S24-6 24 8Z" fill="#c9a86a" />
        <circle cx="-4" cy="-4" r="7" fill="#f4eee0" />
        <circle cx="8" cy="-6" r="7" fill="#eadfc8" />
      </g>
    </svg>
  );
}

function Sheaf({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <ellipse cx="10" cy="40" rx="28" ry="6" fill="#4a2b05" opacity="0.4" />
      <path d="M-18 40L-6 0L-14-30L0-18L14-32L6 0L20 40Q0 46-18 40Z" fill="#e2b043" />
      <path d="M2-18L14-32L6 0L20 40Q10 43 2 43Z" fill="#a8741f" />
      <path
        d="M-12 38L-2 2M-4 40L0 2M8 40L4 2M-10-24L-4-8M8-26L2-8"
        stroke="#fbe091"
        strokeWidth="2"
      />
      <path d="M-10 4Q0 10 10 4" fill="none" stroke="#7a4a16" strokeWidth="5" />
      {[-12, -4, 4, 12].map((dx) => (
        <ellipse
          key={dx}
          cx={dx}
          cy={-34 + Math.abs(dx) / 2}
          rx="3.4"
          ry="7"
          fill="#efc451"
          transform={`rotate(${dx * 2} ${dx} ${-34 + Math.abs(dx) / 2})`}
        />
      ))}
    </g>
  );
}

export function GrainArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="grain-sky" top="#9cc8d8" bottom="#fbe3a6" />
      <circle cx="152" cy="46" r="20" fill="#fff0b8" />
      <path d="M0 96Q100 78 200 92V176H0Z" fill="#d7a73b" />
      <g stroke="#b07f25" strokeWidth="3" opacity="0.6">
        {[104, 116, 130, 146, 164].map((y) => (
          <path key={y} d={`M0 ${y}Q100 ${y - 14} 200 ${y - 2}`} fill="none" />
        ))}
      </g>
      <path d="M0 150Q100 136 200 150V176H0Z" fill="#b8892c" />
      <Sheaf x={62} y={118} size={1.15} />
      <Sheaf x={132} y={124} size={0.95} />
    </svg>
  );
}

export function OreArt() {
  return (
    <svg viewBox="0 0 200 176" aria-hidden="true">
      <Sky id="ore-sky" top="#7a8ab0" bottom="#d9c3b0" />
      <path d="M-10 120L52 30L84 70L110 40L176 128Z" fill="#9a9ca6" />
      <path d="M110 40L176 128H120L128 92Z" fill="#62656f" />
      <path d="M52 30L64 48L56 52L48 46ZM110 40L118 54L106 56Z" fill="#f1efe6" />
      <path d="M0 120Q100 108 200 122V176H0Z" fill="#7b6a58" />
      {/* Mine mouth with timbers. */}
      <path d="M118 122V100q14-16 28 0v22Z" fill="#191419" />
      <path
        d="M114 124V98M150 124V98M110 96h44"
        stroke="#7a5532"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path d="M156 92v-8" stroke="#3a2a18" strokeWidth="2" />
      <circle cx="156" cy="96" r="5" fill="#ffc45c" />
      {/* Cart of ore on rails. */}
      <path d="M10 160L190 148" stroke="#4a3a2a" strokeWidth="3" />
      <ellipse cx="66" cy="160" rx="46" ry="6" fill="#2a1d12" opacity="0.4" />
      <path d="M30 126h70l-8 26H38Z" fill="#7a5532" />
      <path d="M30 126h70l-3 8H33Z" fill="#a07448" />
      <g stroke="#2a2d36" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M38 126l8-14 12 4 6 10Z" fill="#8f96a6" />
        <path d="M58 126l6-16 14 2 8 14Z" fill="#6b7282" />
        <path d="M76 126l6-10 12 4 2 6Z" fill="#a3aab8" />
      </g>
      <path d="M48 112l4-2M68 112l4 1" stroke="#dfe6f2" strokeWidth="2" strokeLinecap="round" />
      <circle cx="46" cy="154" r="7" fill="#3a2a1a" />
      <circle cx="84" cy="154" r="7" fill="#3a2a1a" />
    </svg>
  );
}
