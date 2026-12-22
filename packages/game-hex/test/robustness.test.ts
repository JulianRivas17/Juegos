import { describe, expect, it } from "vitest";

import {
  VERTEX_IDS,
  hexGame,
  hexId,
  hexVertices,
  vertexEdges,
  type HexState,
} from "../src/index.js";
import { PLAYERS, act, giveCard, mainState, place, reject, setHand } from "./support/scenario.js";

const BAD_IDS = [undefined, null, 5, "", "nope", "__proto__", "constructor", "toString", {}, []];
const BAD_COUNTS = [
  undefined,
  null,
  5,
  "brick",
  [1],
  { gold: 1 },
  { brick: -1 },
  { brick: 1.5 },
  { brick: Number.NaN },
  { brick: Number.POSITIVE_INFINITY },
  { brick: "1" },
  JSON.parse('{"__proto__": 1}') as unknown,
  { constructor: 1 },
];

function phased(phase: HexState["phase"]): HexState {
  const state = mainState();
  state.phase = phase;
  setHand(state, "a", { brick: 8, ore: 4 });
  for (const kind of ["knight", "monopoly", "yearOfPlenty"] as const) giveCard(state, "a", kind);
  return state;
}

function code(state: HexState, action: unknown, actor = "a"): string {
  const result = hexGame.apply(state, action as never, actor);
  return result.ok ? "accepted" : result.error.code;
}

describe("malformed input returns typed errors and never throws", () => {
  it("rejects malformed actions and actors", () => {
    const state = mainState();
    for (const action of [undefined, null, 1, "endTurn", [], {}, { type: "__proto__" }]) {
      expect(code(state, action)).toBe("MALFORMED_ACTION");
    }
    expect(code(state, { type: "toString" })).toBe("MALFORMED_ACTION");
    for (const actor of ["zed", "__proto__", "constructor", ""]) {
      expect(code(state, { type: "endTurn" }, actor)).toBe("UNKNOWN_PLAYER");
    }
  });

  it("rejects unknown IDs in every location and player field", () => {
    const cases: [HexState["phase"], string, string][] = [
      [{ type: "main" }, "buildRoad", "edge"],
      [{ type: "main" }, "buildSettlement", "vertex"],
      [{ type: "main" }, "buildCity", "vertex"],
      [{ type: "moveRobber", returnTo: "main" }, "moveRobber", "hex"],
      [{ type: "steal", candidates: ["b"], returnTo: "main" }, "stealFrom", "victim"],
      [{ type: "roadBuilding", remaining: 2, returnTo: "main" }, "placeFreeRoad", "edge"],
      [{ type: "setupSettlement", index: 0 }, "placeSettlement", "vertex"],
      [{ type: "setupRoad", index: 0, vertex: "v1,-2" }, "placeRoad", "edge"],
      [{ type: "main" }, "playMonopoly", "resource"],
      [{ type: "main" }, "playYearOfPlenty", "resources"],
    ];
    for (const [phase, type, field] of cases) {
      const state = phased(phase);
      for (const value of BAD_IDS) {
        expect([
          "INVALID_LOCATION",
          "INVALID_VICTIM",
          "MALFORMED_ACTION",
          "SUPPLY_EMPTY",
        ]).toContain(code(state, { type, [field]: value }));
      }
    }
  });

  it("rejects malformed card counts", () => {
    const discard = phased({ type: "discard", owed: { a: 6 } });
    const main = phased({ type: "main" });
    for (const value of BAD_COUNTS) {
      expect(code(discard, { type: "discard", resources: value })).toBe("INVALID_DISCARD");
      expect(code(main, { type: "proposeTrade", give: value, receive: { wool: 1 } })).toBe(
        "MALFORMED_ACTION",
      );
    }
    for (const value of BAD_IDS) {
      expect(code(main, { type: "tradeWithSupply", give: value, receive: "ore" })).toBe(
        "MALFORMED_ACTION",
      );
      expect(code(main, { type: "respondToTrade", offerId: value, response: "accept" })).toBe(
        "UNKNOWN_OFFER",
      );
      expect(code(main, { type: "confirmTrade", offerId: value, partner: value })).toBe(
        "UNKNOWN_OFFER",
      );
    }
    expect(code(main, { type: "respondToTrade", offerId: 1, response: "maybe" })).toBe(
      "MALFORMED_ACTION",
    );
  });
});

describe("system actions", () => {
  it("accepts autoPlay only from the system and nothing else from it", () => {
    const state = mainState();
    reject(state, { type: "autoPlay", player: "a" }, "SYSTEM_ONLY");
    reject(state, { type: "endTurn" }, "PLAYER_ONLY", "system");
    reject(state, { type: "autoPlay", player: "zed" }, "UNKNOWN_PLAYER", "system");
    reject(state, { type: "autoPlay", player: "b" }, "NOTHING_OWED", "system");
  });

  it("performs the safe default for whatever is owed", () => {
    let state = hexGame.setup(PLAYERS, { board: "standard" }, "auto");
    for (let i = 0; i < 2000 && state.turn < 30 && state.phase.type !== "finished"; i++) {
      const owing = PLAYERS.find(
        (player) => hexGame.apply(state, { type: "autoPlay", player }, "system").ok,
      )!;
      state = act(state, { type: "autoPlay", player: owing }, "system" as never).state;
    }
    expect(state.turn).toBe(30);
  });

  it("serializes mid-game and continues identically", () => {
    let state = hexGame.setup(PLAYERS, { board: "random" }, "json");
    let copy = JSON.parse(JSON.stringify(state)) as HexState;
    for (let i = 0; i < 200; i++) {
      const player = PLAYERS.find(
        (p) => hexGame.apply(state, { type: "autoPlay", player: p }, "system").ok,
      )!;
      const action = { type: "autoPlay", player } as const;
      state = act(state, action, "system").state;
      copy = act(JSON.parse(JSON.stringify(copy)) as HexState, action, "system").state;
      expect(copy).toEqual(state);
    }
  });
});

describe("sparse arrays", () => {
  it("rejects holes in card lists and player lists", () => {
    const state = mainState();
    giveCard(state, "a", "yearOfPlenty");
    const sparse = [new Array(2), new Array(1), Object.assign(new Array(2), { 1: "ore" })];
    for (const resources of sparse) {
      // Applied directly: a JSON copy would turn holes into nulls.
      const result = hexGame.apply(state, { type: "playYearOfPlenty", resources }, "a");
      expect(result.ok ? "accepted" : result.error.code).toBe("MALFORMED_ACTION");
    }
    const players = Object.assign(new Array(3), { 0: "a", 2: "c" }) as string[];
    expect(() => hexGame.setup(players, { board: "standard" }, "x")).toThrow(RangeError);
  });
});

describe("autoPlay without any option", () => {
  it.each<HexState["phase"]>([
    { type: "steal", candidates: [], returnTo: "main" },
    { type: "roadBuilding", remaining: 1, returnTo: "main" },
    { type: "setupRoad", index: 0, vertex: VERTEX_IDS[0]! },
  ])("returns a typed error during $type instead of throwing", (phase) => {
    const state = mainState();
    state.phase = phase;
    // Take every edge of the corner, so a setup road has nowhere to go.
    for (const edge of vertexEdges(VERTEX_IDS[0]!)) state.roads[edge] = "b";
    reject(state, { type: "autoPlay", player: "a" }, "NO_SAFE_DEFAULT", "system");
  });
});

describe("random streams", () => {
  it("keeps only the streams still needed, and never the seed", () => {
    const state = hexGame.setup(PLAYERS, { board: "random" }, "very-secret-seed");
    expect(Object.keys(state.rng).sort()).toEqual(["auto", "dice", "start", "steal"]);
    expect(JSON.stringify(state)).not.toContain("very-secret-seed");
  });

  it("does not let knights, stealing or autoPlay change later dice", () => {
    const start = mainState();
    start.phase = { type: "preRoll" };
    giveCard(start, "a", "knight");
    place(start, "b", hexVertices(hexId(2, 0))[0]!);
    setHand(start, "b", { wool: 3 });

    const laterRolls = (from: HexState) => {
      const rolls: unknown[] = [];
      let state = from;
      for (let i = 0; i < 8; i++) {
        const player = state.players[state.activeSeat]!;
        state = act(state, { type: "rollDice" }, player).state;
        rolls.push(state.lastRoll);
        // Skip whatever a seven would require; only the dice matter here.
        state.phase = { type: "main" };
        state = act(state, { type: "endTurn" }, player).state;
      }
      return rolls;
    };

    let automatic = act(start, { type: "playKnight" }).state;
    automatic = act(automatic, { type: "autoPlay", player: "a" }, "system").state;
    expect(automatic.rng.auto.counter).toBeGreaterThan(start.rng.auto.counter);
    let stolen = act(start, { type: "playKnight" }).state;
    stolen = act(stolen, { type: "moveRobber", hex: hexId(2, 0) }).state;
    expect(stolen.rng.steal.counter).toBeGreaterThan(start.rng.steal.counter);

    const expected = laterRolls(start);
    expect(laterRolls(automatic)).toEqual(expected);
    expect(laterRolls(stolen)).toEqual(expected);
  });
});
