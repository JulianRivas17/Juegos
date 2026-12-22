/** Path builders for hand-drawn outlines. */
import { must } from "../must.js";
import { polar, type Point } from "./coordinates.js";
import { artRandom, between } from "./random.js";

const POINTY_ANGLES = [-90, -30, 30, 90, 150, 210];
const ORIGIN: Point = { x: 0, y: 0 };

export const format = (value: number): string => value.toFixed(1);

export function polygonPath(points: readonly Point[]): string {
  return `M${points.map((p) => `${format(p.x)} ${format(p.y)}`).join("L")}Z`;
}

export function hexPath(radius: number, center: Point = ORIGIN): string {
  return polygonPath(POINTY_ANGLES.map((angle) => polar(center, radius, angle)));
}

/** A closed curve through the midpoints of the given points, which rounds every corner. */
export function smoothPath(points: readonly Point[]): string {
  const middle = (i: number): Point => {
    const a = must(points[i % points.length]);
    const b = must(points[(i + 1) % points.length]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const start = middle(points.length - 1);
  let path = `M${format(start.x)} ${format(start.y)}`;
  points.forEach((control, i) => {
    const end = middle(i);
    path += `Q${format(control.x)} ${format(control.y)} ${format(end.x)} ${format(end.y)}`;
  });
  return `${path}Z`;
}

/** An organic hexagon: the edges wander by up to `amplitude` units. */
export function wobblyHexPath(
  seed: string,
  radius: number,
  amplitude: number,
  center: Point = ORIGIN,
): string {
  const random = artRandom(seed);
  const points: Point[] = [];
  POINTY_ANGLES.forEach((angle, i) => {
    const from = polar(center, radius, angle);
    const to = polar(center, radius, must(POINTY_ANGLES[(i + 1) % 6]));
    for (let step = 0; step < 5; step++) {
      const t = step / 5;
      points.push({
        x: from.x + (to.x - from.x) * t + between(random, -amplitude, amplitude),
        y: from.y + (to.y - from.y) * t + between(random, -amplitude, amplitude),
      });
    }
  });
  return smoothPath(points);
}

/** An irregular round patch of ground. */
export function blobPath(
  seed: string,
  center: Point,
  radiusX: number,
  radiusY: number = radiusX,
  irregularity = 0.25,
): string {
  const random = artRandom(seed);
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2;
    const scale = 1 + between(random, -irregularity, irregularity);
    return {
      x: center.x + Math.cos(angle) * radiusX * scale,
      y: center.y + Math.sin(angle) * radiusY * scale,
    };
  });
  return smoothPath(points);
}
