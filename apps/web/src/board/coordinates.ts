/**
 * Converts engine board IDs into SVG user-space positions. Every board drawing starts here.
 *
 * Positions are read from the IDs themselves (a hex is `h{q},{r}`, a corner `v{x},{y}` on a
 * lattice three times finer, a path `e{corner}|{corner}`), never from the engine's fixed
 * topology, so any island size can be drawn.
 */
import type { EdgeId, HexId, VertexDirection, VertexId } from "@bgp/game-hex/board";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Axial {
  readonly q: number;
  readonly r: number;
}

/** Circumradius of one hex in SVG units. */
export const HEX_RADIUS = 100;
export const HEX_WIDTH = Math.sqrt(3) * HEX_RADIUS;

export function axialToPoint(q: number, r: number): Point {
  return { x: HEX_WIDTH * (q + r / 2), y: 1.5 * HEX_RADIUS * r };
}

/** Corner angles in degrees, clockwise from the positive x axis (SVG y grows downward). */
export const CORNER_ANGLES: Readonly<Record<VertexDirection, number>> = {
  NE: -30,
  SE: 30,
  S: 90,
  SW: 150,
  NW: 210,
  N: 270,
};
export const VERTEX_DIRECTIONS = Object.keys(CORNER_ANGLES) as VertexDirection[];

export function polar(center: Point, radius: number, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  return {
    x: center.x + radius * Math.cos(radians),
    y: center.y + radius * Math.sin(radians),
  };
}

function pair(id: string, prefix: string): [number, number] {
  const match = /^([-\d]+),([-\d]+)$/.exec(id.startsWith(prefix) ? id.slice(1) : "");
  if (!match) throw new RangeError(`Unknown board ID: ${id}`);
  return [Number(match[1]), Number(match[2])];
}

export function hexAxial(id: HexId): Axial {
  const [q, r] = pair(id, "h");
  return { q, r };
}

export function hexCenter(id: HexId): Point {
  const { q, r } = hexAxial(id);
  return axialToPoint(q, r);
}

export function vertexPoint(id: VertexId): Point {
  const [x, y] = pair(id, "v");
  return axialToPoint(x / 3, y / 3);
}

/** Both ends of a path, read from its ID. */
export function edgeEnds(id: EdgeId): readonly [VertexId, VertexId] {
  const [a, b] = id.startsWith("e") ? id.slice(1).split("|") : [];
  if (!a || !b) throw new RangeError(`Unknown board ID: ${id}`);
  return [a, b];
}

export interface EdgeGeometry {
  readonly from: Point;
  readonly to: Point;
  readonly middle: Point;
  /** Degrees in (-90, 90], clockwise from the positive x axis. */
  readonly angle: number;
}

const edgeCache = new Map<EdgeId, EdgeGeometry>();

export function edgeGeometry(id: EdgeId): EdgeGeometry {
  const cached = edgeCache.get(id);
  if (cached) return cached;
  const [a, b] = edgeEnds(id);
  let from = vertexPoint(a);
  let to = vertexPoint(b);
  if (to.x < from.x - 0.001 || (Math.abs(to.x - from.x) < 0.001 && to.y < from.y)) {
    [from, to] = [to, from];
  }
  const geometry = {
    from,
    to,
    middle: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    angle: (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI,
  };
  edgeCache.set(id, geometry);
  return geometry;
}
