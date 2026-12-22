/** Components about the people at the table: plates, the turn timer and chat. */
import type { ReactNode } from "react";

import { counted, useMessages } from "../i18n/useMessages.js";
import { EMBLEM_PATH, PIECE_PAINT, type PlayerColor } from "../pieces/palette.js";

export function Emblem({ color, size = 18 }: { color: PlayerColor; size?: number }) {
  const paint = PIECE_PAINT[color];
  return (
    <svg className="emblem" width={size} height={size} viewBox="-10 -10 20 20" aria-hidden="true">
      <circle r="9.5" fill={paint.lit} stroke={paint.edge} strokeWidth="1" />
      <path d={EMBLEM_PATH[color]} fill={paint.emblem} />
    </svg>
  );
}

export interface PlayerPlateProps {
  name: string;
  color: PlayerColor;
  points: number;
  resources: number;
  developments: number;
  knights: number;
  road: number;
  online: boolean;
  active?: boolean;
  host?: boolean;
  you?: boolean;
  /** Awards and other marks shown beside the name. */
  extra?: ReactNode;
}

function Stat({ label, value, children }: { label: string; value: number; children: ReactNode }) {
  return (
    <li className="plate-stat" aria-label={label}>
      <span aria-hidden="true">{children}</span>
      <b aria-hidden="true">{value}</b>
    </li>
  );
}

export function PlayerPlate(props: PlayerPlateProps) {
  const t = useMessages();
  const {
    name,
    color,
    points,
    resources,
    developments,
    knights,
    road,
    online,
    active,
    host,
    you,
    extra,
  } = props;
  return (
    <article
      className="plate"
      data-color={color}
      data-active={active || undefined}
      data-offline={!online || undefined}
      aria-label={`${name}${you ? ` (${t("player.you")})` : ""}`}
      aria-current={active ? "true" : undefined}
    >
      <div className="plate-head">
        <Emblem color={color} size={26} />
        <span className="plate-name">
          {name}
          {you && <span className="plate-you"> ({t("player.you")})</span>}
        </span>
        <span
          className="plate-points"
          aria-label={t(counted("player.points", points), { count: points })}
        >
          {points}
        </span>
      </div>
      <ul className="plate-stats">
        <Stat
          label={t(counted("player.resources", resources), { count: resources })}
          value={resources}
        >
          <svg viewBox="0 0 16 16">
            <rect x="3" y="2" width="10" height="13" rx="2" fill="currentColor" />
          </svg>
        </Stat>
        <Stat
          label={t(counted("player.developments", developments), { count: developments })}
          value={developments}
        >
          <svg viewBox="0 0 16 16">
            <rect
              x="3"
              y="2"
              width="10"
              height="13"
              rx="2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M8 5l1.2 2.4 2.6.4-1.9 1.8.5 2.6L8 11l-2.4 1.2.5-2.6-1.9-1.8 2.6-.4Z"
              fill="currentColor"
            />
          </svg>
        </Stat>
        <Stat label={t(counted("player.knights", knights), { count: knights })} value={knights}>
          <svg viewBox="0 0 16 16">
            <path d="M3 2h10v6c0 4-3 6-5 7-2-1-5-3-5-7Z" fill="currentColor" />
          </svg>
        </Stat>
        <Stat label={t("player.road", { count: road })} value={road}>
          <svg viewBox="0 0 16 16">
            <path d="M2 12L14 4" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
          </svg>
        </Stat>
      </ul>
      <div className="plate-tags">
        <span className="plate-status" data-online={online || undefined}>
          <i aria-hidden="true" />
          {online ? t("player.online") : t("player.offline")}
        </span>
        {host && <span className="badge badge-parchment">{t("player.host")}</span>}
        {active && (
          <span className="badge badge-brass">{t(you ? "player.yourTurn" : "player.turn")}</span>
        )}
        {extra}
      </div>
    </article>
  );
}

/** A brass ring that empties as the turn runs out. Announced only at the last ten seconds. */
export function TurnTimer({
  seconds,
  total,
  paused = false,
}: {
  seconds: number;
  total: number;
  paused?: boolean;
}) {
  const t = useMessages();
  const share = Math.max(0, Math.min(1, seconds / total));
  const circumference = 2 * Math.PI * 20;
  const urgent = seconds <= 10;
  return (
    <div className="timer" data-urgent={urgent || undefined} data-paused={paused || undefined}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="20" className="timer-track" />
        <circle
          cx="24"
          cy="24"
          r="20"
          className="timer-fill"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - share)}
        />
      </svg>
      <span className="timer-value" aria-hidden="true">
        {paused ? "‖" : seconds}
      </span>
      <span className="visually-hidden" role="timer" aria-live={urgent ? "polite" : "off"}>
        {t("timer.label")}:{" "}
        {paused ? t("timer.paused") : t(counted("timer.left", seconds), { seconds })}
      </span>
    </div>
  );
}

export function ChatBubble({
  name,
  color,
  children,
  own = false,
  system = false,
}: {
  name: string;
  color?: PlayerColor;
  children: ReactNode;
  own?: boolean;
  system?: boolean;
}) {
  const t = useMessages();
  return (
    <div
      className="chat"
      data-own={own || undefined}
      data-system={system || undefined}
      data-color={color}
    >
      {color && !system && <Emblem color={color} size={20} />}
      <div className="chat-bubble">
        <span className="chat-name">{system ? t("chat.system") : t("chat.from", { name })}</span>
        <p>{children}</p>
      </div>
    </div>
  );
}
