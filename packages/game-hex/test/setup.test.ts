import { nextInt } from "@bgp/game-core";
import { describe, expect, it } from "vitest";

import { TOKEN_SEQUENCE, hasAdjacentRedNumbers, spiralFrom, spiralTokens } from "../src/board.js";
import {
  DEVELOPMENT_CARD_COUNTS,
  HEX_IDS,
  TERRAIN_COUNTS,
  edgeHexes,
  edgeId,
  edgeVertices,
  hexGame,
  hexId,
  hexVertices,
  hexCoords,
  vertexHexes,
  vertexId,
  vertexNeighbors,
  type HexState,
  type Resource,
  type Terrain,
} from "../src/index.js";
import { PLAYERS, act, counts, reject } from "./support/scenario.js";

const setup = (board: "beginner" | "standard" | "random", seed: string, players = PLAYERS) =>
  hexGame.setup(players, { board }, seed);

function rollForStart(state: HexState): HexState {
  while (state.phase.type === "startingRoll") {
    const { contenders, rolls } = state.phase;
    const next = contenders.find((player) => !Object.hasOwn(rolls, player))!;
    state = act(state, { type: "rollForStart" }, next).state;
  }
  return state;
}

function tally(values: readonly unknown[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const value of values) result[String(value)] = (result[String(value)] ?? 0) + 1;
  return result;
}

describe("components and board setup", () => {
  it("B1 shuffles terrain and harbor types on fixed harbor locations", () => {
    const beginner = setup("beginner", "x");
    const shuffled = setup("standard", "x");
    expect(tally(Object.values(shuffled.board.hexes).map((h) => h.terrain))).toEqual(
      TERRAIN_COUNTS,
    );
    expect(shuffled.board.harbors.map((h) => h.edge)).toEqual(
      beginner.board.harbors.map((h) => h.edge),
    );
    expect(tally(shuffled.board.harbors.map((h) => h.type))).toEqual(
      tally(beginner.board.harbors.map((h) => h.type)),
    );
    expect(setup("standard", "y").board).not.toEqual(shuffled.board);
    expect(setup("standard", "x")).toEqual(shuffled);
  });

  it("has 18 distinct coastal harbor vertices", () => {
    const { harbors } = setup("beginner", "x").board;
    expect(new Set(harbors.flatMap((h) => edgeVertices(h.edge))).size).toBe(18);
    for (const harbor of harbors) expect(edgeHexes(harbor.edge)).toHaveLength(1);
  });

  it("B2 spirals from (0,-2) with the desert at (-1,0) in letter order", () => {
    const terrain = Object.fromEntries(HEX_IDS.map((h) => [h, "fields" as Terrain]));
    terrain[hexId(-1, 0)] = "desert";
    expect(spiralFrom(0)[0]).toBe(hexId(0, -2));
    const tokens = spiralTokens(terrain, 0);
    const run = spiralFrom(0).map((h) => tokens[h]);
    expect(tokens[hexId(-1, 0)]).toBeNull();
    expect(run.filter((token) => token !== null)).toEqual([
      5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11,
    ]);
    expect(tokens[hexId(-1, -1)]).toBe(2);
    expect(tokens[hexId(0, 0)]).toBe(11);
  });

  it("B2 visits every hex once, along neighbors, from each of the six corners", () => {
    const starts = new Set<string>();
    for (let corner = 0; corner < 6; corner++) {
      const path = spiralFrom(corner);
      starts.add(path[0]!);
      expect(new Set(path).size).toBe(19);
      for (let i = 1; i < path.length; i++) {
        const shared = hexVertices(path[i]!).filter((v) => hexVertices(path[i - 1]!).includes(v));
        expect(shared).toHaveLength(2);
      }
    }
    expect(starts.size).toBe(6);
  });

  it("B3 never places red numbers next to each other on the random board", () => {
    for (let i = 0; i < 200; i++) {
      const { hexes } = setup("random", `random-${i}`).board;
      const tokens = Object.fromEntries(HEX_IDS.map((h) => [h, hexes[h]!.token]));
      expect(hasAdjacentRedNumbers(tokens)).toBe(false);
      expect(
        Object.values(tokens)
          .filter((t) => t !== null)
          .sort(),
      ).toEqual([...TOKEN_SEQUENCE].sort());
    }
    expect(hasAdjacentRedNumbers({ [hexId(0, 0)]: 6, [hexId(1, 0)]: 8 })).toBe(true);
  });

  it("B4 matches Appendix A: terrain, tokens, harbors, pieces and resources", () => {
    const state = setup("beginner", "x");
    const code = {
      fields: "F",
      forest: "L",
      pasture: "W",
      hills: "B",
      mountains: "O",
      desert: "D",
    };
    const layout = HEX_IDS.map((h) => {
      const tile = state.board.hexes[h]!;
      return `${code[tile.terrain]}${tile.token ?? ""}`;
    });
    expect(layout.join(" ")).toBe("O10 W2 L9 F12 B6 W4 B10 F9 L11 D L3 O8 L8 O3 F4 W5 B5 F6 W11");
    const types = Object.fromEntries(state.board.harbors.map((h) => [h.edge, h.type]));
    expect(types[edgeId(1, -2, "NE")]).toBe("grain");
    expect(types[edgeId(-1, -1, "W")]).toBe("lumber");
    expect(types[edgeId(1, 1, "SE")]).toBe("wool");

    expect(state.buildings[vertexId(-1, -1, "SE")]).toEqual({ owner: "a", kind: "settlement" });
    expect(state.buildings[vertexId(0, -2, "SE")]).toEqual({ owner: "d", kind: "settlement" });
    expect(state.roads[edgeId(2, -2, "SW")]).toBe("b");
    expect(state.roads[edgeId(0, 1, "E")]).toBe("c");
    expect(Object.keys(state.buildings)).toHaveLength(8);
    expect(Object.keys(state.roads)).toHaveLength(8);
    expect(state.hands.a!.resources).toEqual(counts({ grain: 1, brick: 1, lumber: 1 }));
    expect(state.hands.b!.resources).toEqual(counts({ ore: 1, grain: 2 }));
    expect(state.hands.c!.resources).toEqual(counts({ lumber: 1, ore: 1, brick: 1 }));
    expect(state.hands.d!.resources).toEqual(counts({ grain: 1, lumber: 2 }));
    expect(state.supply.grain).toBe(15);
    for (const vertex of Object.keys(state.buildings)) {
      for (const neighbor of vertexNeighbors(vertex)) {
        expect(state.buildings[neighbor]).toBeUndefined();
      }
    }
  });

  it("B4 leaves position 4 unused with three players and goes to pre-roll", () => {
    const state = rollForStart(setup("beginner", "three", ["a", "b", "c"]));
    expect(Object.keys(state.buildings)).toHaveLength(6);
    expect(state.phase).toEqual({ type: "preRoll" });
    expect(state.turn).toBe(1);
  });

  it("B5 starts the robber in the desert", () => {
    for (const layout of ["beginner", "standard", "random"] as const) {
      const state = setup(layout, "robber");
      expect(state.board.hexes[state.robber]!.terrain).toBe("desert");
    }
  });

  it("starts with a full supply and a 25 card deck", () => {
    const state = setup("standard", "x");
    expect(Object.values(state.supply)).toEqual([19, 19, 19, 19, 19]);
    expect(tally(state.deck)).toEqual(DEVELOPMENT_CARD_COUNTS);
  });

  it("rejects invalid player lists and options", () => {
    const invalid = [
      ["a", "b"],
      ["a", "b", "c", "d", "e"],
      ["a", "a", "b"],
      ["a", "b", ""],
      ["a", "b", "system"],
      ["a", "b", "__proto__"],
      ["a", "b", "constructor"],
    ];
    for (const players of invalid) {
      expect(() => setup("standard", "x", players)).toThrow(RangeError);
    }
    expect(() => setup("huge" as never, "x")).toThrow(RangeError);
    expect(() => hexGame.setup(PLAYERS, null as never, "x")).toThrow(RangeError);
  });
});

describe("initial placement", () => {
  it("S1 lets the highest roll start and keeps seat order", () => {
    const state = rollForStart(setup("standard", "start"));
    expect(state.phase).toEqual({ type: "setupSettlement", index: 0 });
    expect(state.activeSeat).toBe(state.startingSeat);
  });

  it("S1 makes only the tied leaders roll again", () => {
    let tied: HexState | undefined;
    for (let i = 0; !tied && i < 200; i++) {
      let state = setup("standard", `tie-${i}`);
      for (const player of PLAYERS) state = act(state, { type: "rollForStart" }, player).state;
      if (state.phase.type === "startingRoll") tied = state;
    }
    const phase = tied!.phase as Extract<HexState["phase"], { type: "startingRoll" }>;
    expect(phase.contenders.length).toBeGreaterThan(1);
    const outsider = PLAYERS.find((p) => !phase.contenders.includes(p));
    if (outsider) reject(tied!, { type: "rollForStart" }, "NOT_YOUR_TURN", outsider);
    expect(rollForStart(tied!).phase.type).toBe("setupSettlement");
  });

  it("S1 rejects a second roll and other actions", () => {
    const state = setup("standard", "start");
    const rolled = act(state, { type: "rollForStart" }, "a").state;
    reject(rolled, { type: "rollForStart" }, "NOT_YOUR_TURN", "a");
    reject(state, { type: "rollDice" }, "WRONG_PHASE");
  });

  it("S2 S3 S4 S5 runs the snake order and grants second settlement resources", () => {
    let state = rollForStart(setup("standard", "snake"));
    const start = state.startingSeat;
    const order: string[] = [];
    const gained: Record<string, number> = {};
    while (state.turn === 0) {
      const player = state.players[state.activeSeat]!;
      const [settle] = hexGame.legalActions(state, player);
      order.push(player);
      const settled = act(state, settle!, player);
      for (const event of settled.events) {
        if (event.type !== "startingResources") continue;
        gained[player] = Object.values(event.resources).reduce((a, b) => a + b, 0);
      }
      if (order.length <= 4) expect(gained).toEqual({});
      const vertex = (settle as { vertex: string }).vertex;
      reject(settled.state, settle, "WRONG_PHASE", player);
      const roads = hexGame.legalActions(settled.state, player);
      for (const road of roads) {
        expect(edgeVertices((road as { edge: string }).edge)).toContain(vertex);
      }
      state = act(settled.state, roads[0]!, player).state;
    }
    const seats = [0, 1, 2, 3, 3, 2, 1, 0].map((i) => PLAYERS[(start + i) % 4]);
    expect(order).toEqual(seats);
    for (const player of PLAYERS) {
      const total = Object.values(state.hands[player]!.resources).reduce((a, b) => a + b, 0);
      expect(total).toBe(gained[player] ?? 0);
    }
    expect(state.phase).toEqual({ type: "preRoll" });
    expect(state.activeSeat).toBe(start);
  });

  it("S2 S5 rejects wrong players, close settlements and detached roads", () => {
    const state = rollForStart(setup("standard", "rules"));
    const player = state.players[state.activeSeat]!;
    const other = state.players[(state.activeSeat + 1) % 4]!;
    const vertex = vertexId(0, 0, "N");
    reject(state, { type: "placeSettlement", vertex }, "NOT_YOUR_TURN", other);
    reject(state, { type: "placeSettlement", vertex: "v0,0" }, "INVALID_LOCATION", player);
    const settled = act(state, { type: "placeSettlement", vertex }, player).state;
    reject(settled, { type: "placeRoad", edge: edgeId(2, 0, "E") }, "INVALID_LOCATION", player);
    const next = act(settled, hexGame.legalActions(settled, player)[0]!, player).state;
    const second = next.players[next.activeSeat]!;
    reject(next, { type: "placeSettlement", vertex }, "INVALID_LOCATION", second);
    reject(
      next,
      { type: "placeSettlement", vertex: vertexNeighbors(vertex)[0] },
      "INVALID_LOCATION",
      second,
    );
  });
});

const PRODUCED: Partial<Record<Terrain, Resource>> = {
  hills: "brick",
  forest: "lumber",
  pasture: "wool",
  fields: "grain",
  mountains: "ore",
};

describe("starting roll outcome", () => {
  it("S1 starts the highest roller and rerolls only the tied highest players", () => {
    let ties = 0;
    for (let i = 0; i < 150; i++) {
      let state = setup("standard", `highest-${i}`);
      while (state.phase.type === "startingRoll") {
        const { contenders } = state.phase;
        const totals: Record<string, number> = {};
        for (const player of contenders) {
          // Read this player's dice from the start stream before they are rolled.
          const first = nextInt(state.rng.start, 6);
          const second = nextInt(first.state, 6);
          totals[player] = first.value + second.value + 2;
          state = act(state, { type: "rollForStart" }, player).state;
        }
        const best = Math.max(...Object.values(totals));
        const leaders = contenders.filter((player) => totals[player] === best);
        if (leaders.length > 1) {
          ties++;
          expect(state.phase).toEqual({ type: "startingRoll", contenders: leaders, rolls: {} });
        } else {
          expect(state.phase.type).toBe("setupSettlement");
          expect(state.players[state.startingSeat]).toBe(leaders[0]);
          expect(state.activeSeat).toBe(state.startingSeat);
        }
      }
    }
    expect(ties).toBeGreaterThan(10);
  });
});

describe("starting resources", () => {
  it("S4 grants exactly the resources next to each second settlement", () => {
    for (let i = 0; i < 40; i++) {
      let state = rollForStart(setup("standard", `resources-${i}`));
      const second: Record<string, string> = {};
      let placed = 0;
      while (state.turn === 0) {
        const player = state.players[state.activeSeat]!;
        const options = hexGame.legalActions(state, player);
        const action = options[(i * 7 + placed) % options.length]!;
        if (action.type === "placeSettlement" && placed++ >= PLAYERS.length) {
          second[player] = action.vertex;
        }
        state = act(state, action, player).state;
      }
      const supply = counts({ brick: 19, lumber: 19, wool: 19, grain: 19, ore: 19 });
      for (const player of PLAYERS) {
        const expected = counts();
        for (const hex of vertexHexes(second[player]!)) {
          const resource = PRODUCED[state.board.hexes[hex]!.terrain];
          if (!resource) continue;
          expected[resource]++;
          supply[resource]--;
        }
        expect(state.hands[player]!.resources).toEqual(expected);
      }
      expect(state.supply).toEqual(supply);
    }
  });
});

/** Spiral paths derived from screen angles, independently of the board module. */
function spiralsByAngle(): string[][] {
  const distance = (hex: string) => {
    const { q, r } = hexCoords(hex);
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  };
  // Screen y grows downward, so it is negated to make angles run counterclockwise.
  const angle = (hex: string) => {
    const { q, r } = hexCoords(hex);
    const radians = Math.atan2((-r * Math.sqrt(3)) / 2, q + r / 2);
    return (radians + 2 * Math.PI) % (2 * Math.PI);
  };
  const ring = (radius: number) =>
    HEX_IDS.filter((hex) => distance(hex) === radius).sort((a, b) => angle(a) - angle(b));
  const from = (hexes: string[], start: string) => {
    const index = hexes.indexOf(start);
    return [...hexes.slice(index), ...hexes.slice(0, index)];
  };
  const corners = ring(2).filter((hex) => {
    const { q, r } = hexCoords(hex);
    return [q, r, q + r].filter((value) => value === 0).length === 1;
  });
  return corners.map((corner) => {
    const { q, r } = hexCoords(corner);
    return [...from(ring(2), corner), ...from(ring(1), hexId(q / 2, r / 2)), hexId(0, 0)];
  });
}

describe("standard board from setup", () => {
  it("B2 follows the spiral from one corner for every desert position", () => {
    const letters = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
    const spirals = spiralsByAngle();
    expect(spirals).toHaveLength(6);
    const corners = new Set<number>();
    const deserts = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const state = setup("standard", `spiral-${i}`);
      const matching = spirals.flatMap((path, corner) => {
        const run = path
          .map((hex) => state.board.hexes[hex]!)
          .filter((tile) => tile.terrain !== "desert")
          .map((tile) => tile.token);
        return run.join() === letters.join() ? [corner] : [];
      });
      expect(matching).toHaveLength(1);
      corners.add(matching[0]!);
      deserts.add(state.robber);
      expect(state.board.hexes[state.robber]!.token).toBeNull();
    }
    expect(corners.size).toBe(6);
    expect(deserts.size).toBe(19);
  });
});
