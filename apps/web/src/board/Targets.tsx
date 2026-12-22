/**
 * Legal places to act on: a visible marker for each, a larger invisible hit area, and one
 * tab stop for the whole group with the arrow keys walking between neighbors. The caller
 * decides what is legal; nothing here knows the rules.
 */
import type { EdgeId, HexId, VertexId } from "@bgp/game-hex/board";
import { Fragment, useRef, useState, type KeyboardEvent } from "react";

import { must } from "../must.js";
import { HEX_RADIUS, edgeGeometry, hexCenter, vertexPoint, type Point } from "./coordinates.js";
import { format, hexPath } from "./shapes.js";

export type TargetKind = "settlement" | "city" | "road" | "robber";

export interface BoardTargetsProps {
  kind: TargetKind;
  ids: readonly string[];
  label: (id: string) => string;
  onSelect: (id: string) => void;
  /** A choice waiting for confirmation. */
  pending?: string | null | undefined;
  /** Shown but not selectable, for example while another player decides. */
  disabled?: boolean | undefined;
}

interface GroupProps extends BoardTargetsProps {
  /** Board units that make 44 CSS pixels at the current size and zoom. */
  touchUnits: number;
  onPreview: (id: string | null) => void;
  onFocusPoint: (point: Point) => void;
}

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** The closest target lying in the direction of the arrow key. */
export function nextInDirection(from: number, points: readonly Point[], direction: Point): number {
  let best = from;
  let bestScore = Infinity;
  const origin = must(points[from]);
  points.forEach((point, index) => {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const along = dx * direction.x + dy * direction.y;
    if (along <= 1) return;
    const score = along + 2 * Math.abs(dx * direction.y - dy * direction.x);
    if (score < bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}

export const targetPoint = (kind: TargetKind, id: string): Point =>
  kind === "road"
    ? edgeGeometry(id as EdgeId).middle
    : kind === "robber"
      ? hexCenter(id as HexId)
      : vertexPoint(id as VertexId);

const circlePath = ({ x, y }: Point, radius: number) =>
  `M${format(x - radius)} ${format(y)}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0Z`;

/** A capsule along a path, `halfWidth` to each side, covering the middle share of it. */
function edgeCapsule(id: EdgeId, share: number, halfWidth: number): string {
  const { from, to, middle } = edgeGeometry(id);
  const trim = (end: Point) => ({
    x: middle.x + (end.x - middle.x) * share,
    y: middle.y + (end.y - middle.y) * share,
  });
  const a = trim(from);
  const b = trim(to);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const nx = (-(b.y - a.y) / length) * halfWidth;
  const ny = ((b.x - a.x) / length) * halfWidth;
  return `M${format(a.x + nx)} ${format(a.y + ny)}L${format(b.x + nx)} ${format(b.y + ny)}L${format(b.x - nx)} ${format(b.y - ny)}L${format(a.x - nx)} ${format(a.y - ny)}Z`;
}

function shapes(kind: TargetKind, id: string, touchUnits: number) {
  const half = touchUnits / 2;
  switch (kind) {
    case "road":
      // Neighboring paths meet at a corner, so a hit area never reaches past 70 % of its path.
      return {
        marker: edgeCapsule(id as EdgeId, 0.42, 6),
        hit: edgeCapsule(id as EdgeId, 0.7, Math.min(Math.max(half, 16), 34)),
      };
    case "settlement":
    case "city":
      // Legal corners are at least two paths apart; 48 keeps neighbors from overlapping.
      return {
        marker: circlePath(vertexPoint(id as VertexId), 13),
        hit: circlePath(vertexPoint(id as VertexId), Math.min(Math.max(half, 24), 48)),
      };
    default:
      return {
        marker: hexPath(HEX_RADIUS * 0.8, hexCenter(id as HexId)),
        hit: hexPath(HEX_RADIUS * 0.9, hexCenter(id as HexId)),
      };
  }
}

export function BoardTargets({
  kind,
  ids,
  label,
  onSelect,
  pending,
  disabled = false,
  touchUnits,
  onPreview,
  onFocusPoint,
}: GroupProps) {
  const [active, setActive] = useState(0);
  const [pressed, setPressed] = useState<string | null>(null);
  const nodes = useRef<(SVGPathElement | null)[]>([]);
  const current = Math.min(active, ids.length - 1);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const direction = ARROWS[event.key];
    if (direction) {
      const next = nextInDirection(
        index,
        ids.map((id) => targetPoint(kind, id)),
        direction,
      );
      setActive(next);
      nodes.current[next]?.focus({ preventScroll: true });
    } else if (event.key === "Enter" || event.key === " ") {
      if (!disabled) onSelect(must(ids[index]));
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <g
      className={`targets targets-${kind}`}
      data-disabled={disabled || undefined}
      role="group"
      onPointerLeave={() => onPreview(null)}
    >
      {ids.map((id, index) => (
        <Fragment key={id}>
          <path
            className="target-marker"
            d={shapes(kind, id, touchUnits).marker}
            data-pending={pending === id || undefined}
            data-pressed={pressed === id || undefined}
          />
          <path
            ref={(node) => {
              nodes.current[index] = node;
            }}
            className="target"
            d={shapes(kind, id, touchUnits).hit}
            role="button"
            tabIndex={index === current ? 0 : -1}
            aria-label={label(id)}
            aria-disabled={disabled || undefined}
            aria-pressed={pending === id}
            data-target={id}
            onClick={() => !disabled && onSelect(id)}
            onPointerEnter={() => onPreview(id)}
            onPointerDown={() => setPressed(id)}
            onPointerUp={() => setPressed(null)}
            onPointerCancel={() => setPressed(null)}
            // A press that turns into a drag leaves the target or hands its capture to the board.
            onPointerLeave={() => setPressed(null)}
            onLostPointerCapture={() => setPressed(null)}
            onFocus={(event) => {
              setActive(index);
              onPreview(id);
              // Only keyboard focus moves the view; a press must not shift the board under it.
              if (event.currentTarget.matches(":focus-visible"))
                onFocusPoint(targetPoint(kind, id));
            }}
            onBlur={() => onPreview(null)}
            onKeyDown={(event) => onKeyDown(event, index)}
          />
        </Fragment>
      ))}
    </g>
  );
}
