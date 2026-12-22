import { createRng, shuffle } from "@bgp/game-core";
import { describe, expect, it } from "vitest";

import { longestRoadHolder, longestTrail } from "../src/longest-road.js";
import {
  EDGE_IDS,
  edgeId,
  edgeVertices,
  hexEdges,
  hexGame,
  hexId,
  vertexEdges,
  type EdgeId,
  type HexState,
} from "../src/index.js";
import {
  act,
  findPath,
  giveCard,
  lay,
  mainState,
  place,
  reject,
  setHand,
  spacedVertices,
  thirdEdge,
  type Path,
} from "./support/scenario.js";

const open = () => false;
const ring = hexEdges(hexId(0, 0));
const touching = (path: Path) => [...path.vertices];

/** Splits blocked intersections into dead ends, then tests every edge subset. */
function bruteForce(edges: readonly EdgeId[], blocked: ReadonlySet<string>): number {
  let best = 0;
  for (let mask = 1; mask < 1 << edges.length; mask++) {
    const links = new Map<string, string[]>();
    let size = 0;
    edges.forEach((edge, i) => {
      if (!(mask & (1 << i))) return;
      size++;
      const [a, b] = edgeVertices(edge).map((v) => (blocked.has(v) ? `${v}/${i}` : v)) as [
        string,
        string,
      ];
      links.set(a, [...(links.get(a) ?? []), b]);
      links.set(b, [...(links.get(b) ?? []), a]);
    });
    if (size <= best) continue;
    const odd = [...links.values()].filter((list) => list.length % 2 === 1).length;
    if (odd > 2) continue;
    const seen = new Set<string>();
    const queue = [links.keys().next().value!];
    while (queue.length > 0) {
      const vertex = queue.pop()!;
      if (seen.has(vertex)) continue;
      seen.add(vertex);
      queue.push(...links.get(vertex)!);
    }
    if (seen.size === links.size) best = size;
  }
  return best;
}

describe("longest road measure", () => {
  it("L1 counts a path and a loop without reusing segments", () => {
    expect(longestTrail([], open)).toBe(0);
    expect(longestTrail(findPath(7).edges, open)).toBe(7);
    expect(longestTrail(ring, open)).toBe(6);
  });

  it("L1 handles a figure-eight of two hexes sharing an edge", () => {
    expect(longestTrail([...new Set([...ring, ...hexEdges(hexId(1, 0))])], open)).toBe(11);
  });

  it("L1 revisits an intersection when going round a loop and out", () => {
    const corner = edgeVertices(ring[0]!)[0];
    const tail = vertexEdges(corner).find((edge) => !ring.includes(edge))!;
    expect(longestTrail([...ring, tail], open)).toBe(7);
  });

  it("L1 takes the two longest of three branches", () => {
    const path = findPath(5, [], (v) => vertexEdges(v[3]!).length === 3);
    const branch = thirdEdge(path.vertices[3]!, path);
    expect(longestTrail([...path.edges, branch], open)).toBe(5);
    expect(longestTrail([...path.edges.slice(0, 3), path.edges[3]!, branch], open)).toBe(4);
  });

  it("L2 is broken by an opponent but may end or start at their building", () => {
    const path = findPath(6);
    const cut = path.vertices[2]!;
    expect(longestTrail(path.edges, (v) => v === cut)).toBe(4);
    const corner = edgeVertices(ring[0]!)[0];
    expect(longestTrail(ring, (v) => v === corner)).toBe(6);
  });

  it("L1 L2 agrees with a brute force on random small networks", () => {
    let rng = createRng("networks", "test");
    for (let i = 0; i < 400; i++) {
      // Grow a mostly connected network from a few adjacent hexes.
      const pool = [
        ...new Set([...ring, ...hexEdges(hexId(1, 0)), ...hexEdges(hexId(0, 1))]),
        edgeId(-1, 0, "NE"),
        edgeId(-1, 0, "SE"),
        EDGE_IDS[i % EDGE_IDS.length]!,
      ];
      const picked = shuffle([...new Set(pool)], rng);
      const edges = picked.items.slice(0, 3 + (i % 10));
      const vertices = shuffle([...new Set(edges.flatMap((e) => edgeVertices(e)))], picked.state);
      rng = vertices.state;
      const blocked = new Set(vertices.items.slice(0, i % 4));
      expect(longestTrail(edges, (v) => blocked.has(v))).toBe(bruteForce(edges, blocked));
    }
  });
});

describe("longest road award", () => {
  const holder = (lengths: number[], current: string | null) =>
    longestRoadHolder(new Map(lengths.map((n, i) => ["abcd"[i]!, n])), current);

  it("L1 L3 L4 applies the threshold, ties and succession", () => {
    expect(holder([4, 3], null)).toBeNull();
    expect(holder([5, 3], null)).toBe("a");
    expect(holder([5, 5], "a")).toBe("a");
    expect(holder([5, 6], "a")).toBe("b");
    expect(holder([4, 6, 5], "a")).toBe("b");
    expect(holder([4, 5, 5], "a")).toBeNull();
    expect(holder([4, 4], "a")).toBeNull();
  });

  /** "a" holds a road of 7; "c" can settle on it to cut it after `cutAt` edges. */
  function contested(cutAt: number, rivals: number): HexState {
    const main = findPath(7, [], (v) => vertexEdges(v[cutAt]!).length === 3);
    const cut = main.vertices[cutAt]!;
    const spur = thirdEdge(cut, main);
    const state = mainState();
    lay(state, "a", main.edges);
    lay(state, "c", [spur]);
    const used = [...touching(main), ...edgeVertices(spur)];
    for (const rival of ["b", "d"].slice(0, rivals)) {
      const path = findPath(5, used);
      used.push(...touching(path));
      lay(state, rival, path.edges);
    }
    state.awards.longestRoad = "a";
    state.activeSeat = 2;
    setHand(state, "c", { brick: 1, lumber: 1, wool: 1, grain: 1 });
    return state;
  }

  const cutRoad = (state: HexState, cutAt: number) => {
    const vertex = findPath(7, [], (v) => vertexEdges(v[cutAt]!).length === 3).vertices[cutAt]!;
    return act(state, { type: "buildSettlement", vertex }, "c").state;
  };

  it("L4 lets the holder keep it when still tied after a break", () => {
    expect(cutRoad(contested(2, 1), 2).awards.longestRoad).toBe("a");
  });

  it("L4 passes it to a sole successor", () => {
    expect(cutRoad(contested(3, 1), 3).awards.longestRoad).toBe("b");
  });

  it("L4 sets it aside when others tie", () => {
    expect(cutRoad(contested(3, 2), 3).awards.longestRoad).toBeNull();
  });

  it("L2 is not broken by an own building", () => {
    const state = contested(3, 0);
    state.activeSeat = 0;
    setHand(state, "a", { brick: 1, lumber: 1, wool: 1, grain: 1 });
    delete state.roads[Object.keys(state.roads).find((e) => state.roads[e] === "c")!];
    const vertex = findPath(7, [], (v) => vertexEdges(v[3]!).length === 3).vertices[3]!;
    expect(act(state, { type: "buildSettlement", vertex }).state.awards.longestRoad).toBe("a");
  });

  it("L3 awards a fifth segment and requires a strictly longer challenger", () => {
    const first = findPath(5);
    const second = findPath(6, touching(first));
    const state = mainState();
    lay(state, "b", first.edges);
    lay(state, "a", second.edges.slice(0, 4));
    state.awards.longestRoad = "b";
    setHand(state, "a", { brick: 2, lumber: 2 });
    const tied = act(state, { type: "buildRoad", edge: second.edges[4]! }).state;
    expect(tied.awards.longestRoad).toBe("b");
    const longer = act(tied, { type: "buildRoad", edge: second.edges[5]! });
    expect(longer.state.awards.longestRoad).toBe("a");
    expect(longer.events).toContainEqual({ type: "longestRoadChanged", player: "a" });
  });
});

describe("largest army", () => {
  function knights(mine: number, theirs: number, current: string | null): HexState {
    const state = mainState();
    giveCard(state, "a", "knight");
    state.hands.a!.knightsPlayed = mine;
    state.hands.b!.knightsPlayed = theirs;
    state.awards.largestArmy = current;
    return state;
  }
  const play = (state: HexState) => act(state, { type: "playKnight" }).state.awards.largestArmy;

  it("A1 goes to the first player with 3 knights", () => {
    expect(play(knights(1, 0, null))).toBeNull();
    expect(play(knights(2, 0, null))).toBe("a");
  });

  it("A1 needs strictly more knights to take it", () => {
    expect(play(knights(2, 3, "b"))).toBe("b");
    expect(play(knights(3, 3, "b"))).toBe("a");
  });
});

describe("victory", () => {
  /** Nine points for `player`: four cities and one settlement. */
  function ninePoints(state: HexState, player: string, avoid: string[] = []): void {
    spacedVertices(5, avoid).forEach((vertex, i) =>
      place(state, player, vertex, i < 4 ? "city" : "settlement"),
    );
  }

  it("V1 wins at once with a victory point card bought at 9 points", () => {
    const state = mainState();
    ninePoints(state, "a");
    state.deck.sort((x) => (x === "victoryPoint" ? 1 : -1));
    setHand(state, "a", { ore: 1, wool: 1, grain: 1 });
    const { state: done, events } = act(state, { type: "buyDevelopmentCard" });
    expect(done.phase).toMatchObject({ type: "finished", winner: "a" });
    expect(events.at(-1)).toMatchObject({ type: "gameFinished", winner: "a" });
    const view = hexGame.viewFor(done, "b");
    expect(view.phase.type === "finished" && view.phase.scores[0]).toMatchObject({
      total: 10,
      victoryPointCards: 1,
    });
    reject(done, { type: "endTurn" }, "GAME_FINISHED");
    reject(done, { type: "autoPlay", player: "a" }, "GAME_FINISHED", "system");
    expect(hexGame.legalActions(done, "a")).toEqual([]);
  });

  it("V1 wins mid-phase as soon as the knight gives Largest Army", () => {
    const state = mainState();
    spacedVertices(4).forEach((v) => place(state, "a", v, "city"));
    giveCard(state, "a", "knight");
    state.hands.a!.knightsPlayed = 2;
    state.phase = { type: "preRoll" };
    expect(act(state, { type: "playKnight" }).state.phase).toMatchObject({ winner: "a" });
  });

  it("V2 waits for the own turn when reaching 10 on another turn", () => {
    const main = findPath(7, [], (v) => vertexEdges(v[3]!).length === 3);
    const cut = main.vertices[3]!;
    const spur = thirdEdge(cut, main);
    const other = findPath(5, [...touching(main), ...edgeVertices(spur)]);
    const state = mainState();
    lay(state, "c", main.edges);
    lay(state, "a", [spur]);
    lay(state, "b", other.edges);
    state.awards.longestRoad = "c";
    // Eight points from buildings far enough from the cut.
    spacedVertices(4, [cut]).forEach((v) => place(state, "b", v, "city"));
    setHand(state, "a", { brick: 1, lumber: 1, wool: 1, grain: 1 });
    const built = act(state, { type: "buildSettlement", vertex: cut }).state;
    expect(built.awards.longestRoad).toBe("b");
    expect(built.phase.type).toBe("main");
    const next = act(built, { type: "endTurn" });
    expect(next.state.phase).toMatchObject({ type: "finished", winner: "b" });
    expect(next.events.map((e) => e.type)).toEqual(["turnStarted", "gameFinished"]);
  });

  it("V1 does not finish below 10 points", () => {
    const state = mainState();
    ninePoints(state, "a");
    expect(act(state, { type: "endTurn" }).state.phase.type).toBe("preRoll");
  });
});
