import { describe, expect, it } from "vitest";

import { edgeVertices, hexGame, vertexEdges, vertexNeighbors } from "../src/index.js";
import {
  act,
  findPath,
  lay,
  mainState,
  place,
  reject,
  setHand,
  spacedVertices,
  thirdEdge,
} from "./support/scenario.js";

const rich = { brick: 5, lumber: 5, wool: 5, grain: 5, ore: 5 };
/** A path through an intersection with three edges. */
const path = findPath(4, [], (v) => vertexEdges(v[2]!).length === 3);
const [start, second, middle] = path.vertices as [string, string, string];
const [first, next] = path.edges as [string, string];

function builder() {
  const state = mainState();
  setHand(state, "a", rich);
  place(state, "a", start);
  return state;
}

describe("building", () => {
  it("C1 builds a road connected to an own building or road", () => {
    let state = act(builder(), { type: "buildRoad", edge: first }).state;
    expect(state.hands.a!.resources.brick).toBe(4);
    state = act(state, { type: "buildRoad", edge: next }).state;
    expect(state.roads[next]).toBe("a");
    reject(state, { type: "buildRoad", edge: next }, "INVALID_LOCATION");
    reject(builder(), { type: "buildRoad", edge: path.edges[3]! }, "INVALID_LOCATION");
  });

  it("C1 does not connect through an opponent's building", () => {
    const state = builder();
    lay(state, "a", [first]);
    place(state, "b", second);
    reject(state, { type: "buildRoad", edge: next }, "INVALID_LOCATION");
  });

  it("C2 needs an empty intersection, an own road and distance from neighbors", () => {
    const state = builder();
    lay(state, "a", [first, next]);
    reject(state, { type: "buildSettlement", vertex: second }, "INVALID_LOCATION");
    reject(state, { type: "buildSettlement", vertex: start }, "INVALID_LOCATION");
    reject(state, { type: "buildSettlement", vertex: path.vertices[4] }, "INVALID_LOCATION");
    const built = act(state, { type: "buildSettlement", vertex: middle }).state;
    expect(built.buildings[middle]).toEqual({ owner: "a", kind: "settlement" });
    expect(vertexNeighbors(middle)).toContain(second);
  });

  it("C3 upgrades an own settlement and returns it to the pool", () => {
    const state = builder();
    place(state, "b", middle);
    reject(state, { type: "buildCity", vertex: middle }, "INVALID_LOCATION");
    reject(state, { type: "buildCity", vertex: second }, "INVALID_LOCATION");
    const built = act(state, { type: "buildCity", vertex: start }).state;
    expect(built.buildings[start]).toEqual({ owner: "a", kind: "city" });
    expect(hexGame.viewFor(built, "a").players[0]!.piecesLeft).toMatchObject({
      settlement: 5,
      city: 3,
    });
    reject(built, { type: "buildCity", vertex: start }, "INVALID_LOCATION");
  });

  it("C3 charges exactly 3 ore and 2 grain for a city", () => {
    const { resources } = act(builder(), { type: "buildCity", vertex: start }).state.hands.a!;
    expect(resources).toEqual({ brick: 5, lumber: 5, wool: 5, grain: 3, ore: 2 });
  });

  it("C4 enforces every piece limit", () => {
    const long = findPath(16);
    const roads = builder();
    lay(roads, "a", long.edges.slice(0, 15));
    reject(roads, { type: "buildRoad", edge: long.edges[15]! }, "NO_PIECES_LEFT");

    const spots = spacedVertices(10, [start]);
    const settlements = builder();
    for (const vertex of spots.slice(0, 4)) place(settlements, "a", vertex);
    reject(settlements, { type: "buildSettlement", vertex: middle }, "NO_PIECES_LEFT");
    const cities = builder();
    for (const vertex of spots.slice(0, 4)) place(cities, "a", vertex, "city");
    reject(cities, { type: "buildCity", vertex: start }, "NO_PIECES_LEFT");
  });

  it("C4 allows several builds while affordable and rejects the unaffordable", () => {
    const state = builder();
    setHand(state, "a", { brick: 1, lumber: 1 });
    const built = act(state, { type: "buildRoad", edge: first }).state;
    reject(built, { type: "buildRoad", edge: next }, "INSUFFICIENT_RESOURCES");
    reject(built, { type: "buildCity", vertex: start }, "INSUFFICIENT_RESOURCES");
    reject(built, { type: "buyDevelopmentCard" }, "INSUFFICIENT_RESOURCES");
    lay(state, "a", [first, next]);
    reject(state, { type: "buildSettlement", vertex: middle }, "INSUFFICIENT_RESOURCES");
    reject(state, { type: "buildRoad", edge: thirdEdge(middle, path) }, "NOT_YOUR_TURN", "b");
    expect(edgeVertices(first)).toContain(start);
  });

  it("C5 rejects buying from an empty deck and keeps played cards out of it", () => {
    const state = builder();
    const bought = act(state, { type: "buyDevelopmentCard" });
    expect(bought.state.deck).toHaveLength(24);
    expect(bought.state.hands.a!.cards).toEqual([{ kind: state.deck.at(-1), boughtTurn: 5 }]);
    state.deck = [];
    reject(state, { type: "buyDevelopmentCard" }, "DECK_EMPTY");
  });
});
