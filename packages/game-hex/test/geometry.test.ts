import { describe, expect, it } from "vitest";

import { BEGINNER_POSITIONS } from "../src/beginner.js";
import {
  EDGE_IDS,
  HEX_IDS,
  VERTEX_IDS,
  edgeHexes,
  edgeId,
  edgeVertices,
  hexCoords,
  hexEdges,
  hexVertices,
  vertexEdges,
  vertexHexes,
  vertexId,
  vertexNeighbors,
} from "../src/index.js";

describe("board topology", () => {
  it("has 19 hexes, 54 vertices and 72 edges", () => {
    expect(new Set(HEX_IDS).size).toBe(19);
    expect(new Set(VERTEX_IDS).size).toBe(54);
    expect(new Set(EDGE_IDS).size).toBe(72);
  });

  it("uses the same ID from every hex that touches a vertex or edge", () => {
    expect(vertexId(0, 0, "N")).toBe(vertexId(0, -1, "SE"));
    expect(vertexId(0, 0, "N")).toBe(vertexId(1, -1, "SW"));
    expect(edgeId(0, 0, "E")).toBe(edgeId(1, 0, "W"));
    expect(edgeId(0, 0, "NE")).toBe(edgeId(1, -1, "SW"));
    expect(edgeId(0, 0, "NW")).toBe(edgeId(0, -1, "SE"));
  });

  it("keeps adjacency consistent", () => {
    for (const hex of HEX_IDS) {
      expect(hexVertices(hex)).toHaveLength(6);
      expect(hexEdges(hex)).toHaveLength(6);
      for (const vertex of hexVertices(hex)) expect(vertexHexes(vertex)).toContain(hex);
      for (const edge of hexEdges(hex)) expect(edgeHexes(edge)).toContain(hex);
    }
    for (const vertex of VERTEX_IDS) {
      expect([2, 3]).toContain(vertexEdges(vertex).length);
      expect(vertexNeighbors(vertex)).toHaveLength(vertexEdges(vertex).length);
    }
    for (const edge of EDGE_IDS) {
      const [a, b] = edgeVertices(edge);
      expect(vertexNeighbors(a)).toContain(b);
      expect(vertexEdges(b)).toContain(edge);
    }
    expect(EDGE_IDS.filter((edge) => edgeHexes(edge).length === 1)).toHaveLength(30);
  });

  it("describes the island in axial coordinates", () => {
    for (const hex of HEX_IDS) {
      const { q, r } = hexCoords(hex);
      expect(Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))).toBeLessThanOrEqual(2);
    }
    expect(() => hexCoords("h9,9")).toThrow(RangeError);
  });

  it("has one beginner position per seat", () => {
    expect(BEGINNER_POSITIONS).toHaveLength(4);
  });
});
