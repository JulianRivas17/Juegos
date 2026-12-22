import {
  EDGE_IDS,
  HEX_IDS,
  VERTEX_IDS,
  edgeVertices,
  hexCoords,
  hexId,
  vertexHexes,
  vertexId,
} from "@bgp/game-hex";
import { describe, expect, it } from "vitest";

import {
  CORNER_ANGLES,
  HEX_RADIUS,
  VERTEX_DIRECTIONS,
  edgeEnds,
  edgeGeometry,
  hexCenter,
  polar,
  vertexPoint,
} from "../src/board/coordinates.js";
import { islandOf } from "../src/board/island.js";

const key = ({ x, y }: { x: number; y: number }) => `${x.toFixed(3)},${y.toFixed(3)}`;

/** Every hex within `radius` of the middle. */
const disc = (radius: number) => {
  const hexes: string[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (Math.abs(q + r) <= radius) hexes.push(hexId(q, r));
    }
  }
  return hexes;
};

describe("board geometry", () => {
  it("agrees with the engine on the base island", () => {
    const island = islandOf(HEX_IDS);
    expect(new Set(island.vertices)).toEqual(new Set(VERTEX_IDS));
    expect(new Set(island.edges)).toEqual(new Set(EDGE_IDS));
    expect(new Set(VERTEX_IDS.map((id) => key(vertexPoint(id)))).size).toBe(54);
    expect(new Set(EDGE_IDS.map((id) => key(edgeGeometry(id).middle))).size).toBe(72);
    for (const edge of EDGE_IDS)
      expect(new Set(edgeEnds(edge))).toEqual(new Set(edgeVertices(edge)));
  });

  it("reads each corner's position from its ID, matching the hex corner", () => {
    for (const hex of HEX_IDS) {
      const { q, r } = hexCoords(hex);
      for (const direction of VERTEX_DIRECTIONS) {
        const corner = polar(hexCenter(hex), HEX_RADIUS, CORNER_ANGLES[direction]);
        const point = vertexPoint(vertexId(q, r, direction));
        expect(point.x).toBeCloseTo(corner.x, 6);
        expect(point.y).toBeCloseTo(corner.y, 6);
      }
    }
    for (const vertex of VERTEX_IDS) {
      for (const hex of vertexHexes(vertex)) {
        const center = hexCenter(hex);
        const point = vertexPoint(vertex);
        expect(Math.hypot(point.x - center.x, point.y - center.y)).toBeCloseTo(HEX_RADIUS, 6);
      }
    }
  });

  it("handles islands of any size and shape", () => {
    const large = islandOf(disc(3));
    expect(large.hexes).toHaveLength(37);
    expect(large.vertices).toHaveLength(96);
    expect(large.edges).toHaveLength(132);
    expect(large.coastal.size).toBe(18);
    // A 30-hex island that is not a disc: radius 3 without seven hexes on its eastern side.
    const thirty = disc(3).filter((id) => {
      const { q, r } = { q: Number(id.slice(1).split(",")[0]), r: Number(id.split(",")[1]) };
      return !(q === 3 || (q === 2 && (r >= 0 || r === -3)));
    });
    const odd = islandOf(thirty);
    expect(odd.hexes).toHaveLength(30);
    expect(odd.spiral).toHaveLength(30);
    expect(new Set(odd.depth)).toEqual(new Set(odd.hexes));
    expect(large.seaRadius).toBeGreaterThan(islandOf(HEX_IDS).seaRadius);
  });

  it("frames the whole island with room for the harbors", () => {
    for (const hexes of [HEX_IDS, disc(3)]) {
      const island = islandOf(hexes);
      for (const view of [island.wideView, island.compactView]) {
        for (const hex of hexes) {
          const { x, y } = hexCenter(hex);
          expect(x - HEX_RADIUS).toBeGreaterThan(view.x);
          expect(x + HEX_RADIUS).toBeLessThan(view.x + view.width);
          expect(y - HEX_RADIUS).toBeGreaterThan(view.y);
          expect(y + HEX_RADIUS).toBeLessThan(view.y + view.height);
        }
      }
    }
  });

  it("points coastal normals away from the land", () => {
    const island = islandOf(disc(3));
    const coast = island.edges.filter((edge) => {
      const { middle } = edgeGeometry(edge);
      return Math.hypot(middle.x, middle.y) > 5.5 * HEX_RADIUS;
    });
    expect(coast.length).toBeGreaterThan(0);
    for (const edge of coast) {
      const { middle } = edgeGeometry(edge);
      const normal = island.outward(edge);
      const outside = { x: middle.x + normal.x * 10, y: middle.y + normal.y * 10 };
      expect(Math.hypot(outside.x, outside.y)).toBeGreaterThan(Math.hypot(middle.x, middle.y));
    }
  });

  it("rejects malformed IDs", () => {
    expect(() => hexCenter("x1,2")).toThrow(RangeError);
    expect(() => vertexPoint("v1")).toThrow(RangeError);
    expect(() => edgeEnds("e1")).toThrow(RangeError);
  });
});
