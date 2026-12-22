import { describe, expect, it } from "vitest";

import {
  edgeHexes,
  edgeId,
  edgeVertices,
  hexGame,
  hexVertices,
  type HexState,
} from "../src/index.js";
import {
  act,
  at,
  counts,
  forceRoll,
  hex,
  mainState,
  place,
  reject,
  setHand,
} from "./support/scenario.js";

/** Hex (-1,-1) is the only hex numbered 12 (grain); (1,-2) the only 2 (wool). */
const GRAIN = hex(-1, -1);
const [g0, , g2, , g4] = hexVertices(GRAIN) as [string, string, string, string, string];

function preRoll(total: number, build: (state: HexState) => void = () => {}): HexState {
  const state = mainState();
  state.phase = { type: "preRoll" };
  build(state);
  forceRoll(state, total);
  return state;
}

const roll = (state: HexState) => act(state, { type: "rollDice" });

describe("turn structure", () => {
  it("T1 rolls once, then allows ending the turn", () => {
    const { state } = roll(preRoll(5));
    expect(state.phase.type).toBe("main");
    reject(state, { type: "rollDice" }, "WRONG_PHASE");
    reject(state, { type: "endTurn" }, "NOT_YOUR_TURN", "b");
    const next = act(state, { type: "endTurn" }).state;
    expect(next).toMatchObject({ activeSeat: 1, turn: 6, phase: { type: "preRoll" } });
    reject(next, { type: "endTurn" }, "WRONG_PHASE", "b");
    reject(next, { type: "rollDice" }, "NOT_YOUR_TURN", "a");
  });
});

describe("production", () => {
  it("P1 gives 1 card per settlement and 2 per city to every player", () => {
    const { state } = roll(
      preRoll(12, (s) => {
        place(s, "a", g0);
        place(s, "b", g2, "city");
        place(s, "c", g4);
      }),
    );
    expect(state.hands.a!.resources).toEqual(counts({ grain: 1 }));
    expect(state.hands.b!.resources).toEqual(counts({ grain: 2 }));
    expect(state.hands.c!.resources).toEqual(counts({ grain: 1 }));
    expect(state.supply.grain).toBe(15);
  });

  it("P1 produces nothing for other numbers", () => {
    const { state } = roll(preRoll(5, (s) => place(s, "a", g0)));
    expect(state.hands.a!.resources).toEqual(counts());
  });

  it("P2 blocks the hex holding the robber", () => {
    const { state } = roll(
      preRoll(12, (s) => {
        place(s, "a", g0);
        s.robber = GRAIN;
      }),
    );
    expect(state.hands.a!.resources).toEqual(counts());
  });

  it("P3 gives nobody anything when two claimants exceed the supply", () => {
    const { state, events } = roll(
      preRoll(12, (s) => {
        place(s, "a", g0, "city");
        place(s, "b", g2);
        setHand(s, "d", { grain: 17 });
      }),
    );
    expect(state.hands.a!.resources.grain).toBe(0);
    expect(state.hands.b!.resources.grain).toBe(0);
    expect(state.supply.grain).toBe(2);
    expect(events).toContainEqual({ type: "resourcesProduced", gains: {}, shortages: ["grain"] });
  });

  it("P3 gives a single claimant the remainder, even across several buildings", () => {
    const { state } = roll(
      preRoll(12, (s) => {
        place(s, "a", g0, "city");
        place(s, "a", g2, "city");
        setHand(s, "d", { grain: 16 });
      }),
    );
    expect(state.hands.a!.resources.grain).toBe(3);
    expect(state.supply.grain).toBe(0);
  });

  it("P3 evaluates resources independently", () => {
    // Hexes (1,0) lumber and (-1,1) ore are both numbered 3.
    const { state } = roll(
      preRoll(3, (s) => {
        place(s, "a", at(1, 0, "SE"));
        place(s, "b", at(-1, 1, "N"));
        setHand(s, "d", { ore: 19 });
      }),
    );
    expect(state.hands.a!.resources.lumber).toBe(1);
    expect(state.hands.b!.resources.ore).toBe(0);
  });

  it("P4 applies production without a player choice", () => {
    const state = preRoll(12, (s) => place(s, "b", g0));
    expect(hexGame.legalActions(state, "b")).toEqual([]);
    expect(roll(state).state.hands.b!.resources.grain).toBe(1);
  });
});

describe("rolling a seven", () => {
  const seven = () =>
    preRoll(7, (s) => {
      setHand(s, "a", { brick: 7 });
      setHand(s, "b", { lumber: 8 });
      setHand(s, "c", { wool: 5, grain: 4 });
      place(s, "b", g0);
      place(s, "c", g2);
    });

  it("R1 makes hands of 8 and 9 discard 4 and hands of 7 nothing", () => {
    const { state } = roll(seven());
    expect(state.phase).toEqual({ type: "discard", owed: { b: 4, c: 4 } });
    reject(state, { type: "discard", resources: { brick: 3 } }, "NOTHING_OWED", "a");
    reject(state, { type: "discard", resources: { lumber: 3 } }, "INVALID_DISCARD", "b");
    reject(state, { type: "discard", resources: { lumber: 5 } }, "INVALID_DISCARD", "b");
    reject(state, { type: "discard", resources: { brick: 4 } }, "INVALID_DISCARD", "b");
  });

  it("R1 accepts discards in any order", () => {
    let { state } = roll(seven());
    state = act(state, { type: "discard", resources: { wool: 3, grain: 1 } }, "c").state;
    reject(state, { type: "discard", resources: { wool: 1 } }, "NOTHING_OWED", "c");
    state = act(state, { type: "discard", resources: { lumber: 4 } }, "b").state;
    expect(state.phase).toEqual({ type: "moveRobber", returnTo: "main" });
    expect(state.supply.lumber).toBe(15);
  });

  it("R1 goes straight to the robber when nobody holds more than 7", () => {
    const { state } = roll(preRoll(7, (s) => setHand(s, "a", { ore: 7 })));
    expect(state.phase.type).toBe("moveRobber");
  });

  it("R2 requires a different hex and allows the desert", () => {
    const { state } = roll(preRoll(7));
    reject(state, { type: "moveRobber", hex: state.robber }, "INVALID_LOCATION");
    reject(state, { type: "moveRobber", hex: GRAIN }, "NOT_YOUR_TURN", "b");
    const moved = act(state, { type: "moveRobber", hex: GRAIN }).state;
    expect(moved.phase.type).toBe("main");
    const back: HexState = { ...moved, phase: { type: "moveRobber", returnTo: "main" } };
    expect(act(back, { type: "moveRobber", hex: hex(0, 0) }).state.robber).toBe(hex(0, 0));
  });

  function robbing(build: (state: HexState) => void) {
    const state = mainState();
    state.phase = { type: "moveRobber", returnTo: "main" };
    build(state);
    return act(state, { type: "moveRobber", hex: GRAIN });
  }

  it("R3 lets the active player choose among several opponents", () => {
    const { state } = robbing((s) => {
      place(s, "a", g4);
      place(s, "b", g0);
      place(s, "c", g2);
      setHand(s, "c", { ore: 1 });
    });
    expect(state.phase).toEqual({ type: "steal", candidates: ["b", "c"], returnTo: "main" });
    reject(state, { type: "stealFrom", victim: "a" }, "INVALID_VICTIM");
    reject(state, { type: "stealFrom", victim: "d" }, "INVALID_VICTIM");
    reject(state, { type: "stealFrom", victim: "c" }, "NOT_YOUR_TURN", "b");
    const after = act(state, { type: "stealFrom", victim: "c" }).state;
    expect(after.hands.a!.resources).toEqual(counts({ ore: 1 }));
    expect(after.hands.c!.resources).toEqual(counts());
    const empty = act(state, { type: "stealFrom", victim: "b" });
    expect(empty.events).toContainEqual({
      type: "resourceStolen",
      thief: "a",
      victim: "b",
      stolen: false,
      resource: null,
    });
  });

  it("R3 steals automatically from a single opponent and skips with none", () => {
    const one = robbing((s) => {
      place(s, "b", g0);
      setHand(s, "b", { wool: 2 });
    });
    expect(one.state.phase.type).toBe("main");
    expect(one.state.hands.a!.resources.wool).toBe(1);
    const none = robbing((s) => place(s, "a", g0));
    expect(none.state.phase.type).toBe("main");
    expect(none.events.map((e) => e.type)).toEqual(["robberMoved"]);
  });

  it("R4 forbids trading and building until the seven is resolved", () => {
    const { state } = roll(seven());
    for (const action of [
      { type: "endTurn" },
      { type: "buyDevelopmentCard" },
      { type: "tradeWithSupply", give: "brick", receive: "ore" },
      { type: "proposeTrade", give: { brick: 1 }, receive: { ore: 1 } },
    ]) {
      reject(state, action, "WRONG_PHASE");
    }
  });
});

describe("robber and harbors", () => {
  it("P2 keeps a harbor working while the robber is on its hex", () => {
    const state = mainState();
    const harbor = state.board.harbors.find((candidate) => candidate.type === "brick")!;
    place(state, "a", edgeVertices(harbor.edge)[0]);
    state.robber = edgeHexes(harbor.edge)[0]!;
    setHand(state, "a", { brick: 2 });
    const done = act(state, { type: "tradeWithSupply", give: "brick", receive: "ore" }).state;
    expect(done.hands.a!.resources).toEqual(counts({ ore: 1 }));
  });
});

describe("actions while a seven is unresolved", () => {
  const actions = [
    { type: "buildRoad", edge: edgeId(0, 0, "E") },
    { type: "buildSettlement", vertex: at(0, 0, "N") },
    { type: "buildCity", vertex: g0 },
    { type: "buyDevelopmentCard" },
    { type: "tradeWithSupply", give: "brick", receive: "ore" },
    { type: "proposeTrade", give: { brick: 1 }, receive: { ore: 1 } },
    { type: "respondToTrade", offerId: 1, response: "decline" },
    { type: "confirmTrade", offerId: 1, partner: "b" },
    { type: "cancelTrade" },
    { type: "endTurn" },
  ];

  it.each<HexState["phase"]>([
    { type: "discard", owed: { a: 6 } },
    { type: "moveRobber", returnTo: "main" },
    { type: "steal", candidates: ["b", "c"], returnTo: "main" },
  ])("R4 rejects trading, building and ending the turn during $type", (phase) => {
    const state = mainState();
    setHand(state, "a", { brick: 4, lumber: 2, wool: 2, grain: 2, ore: 3 });
    place(state, "a", g0);
    state.offers = [
      { id: 1, from: "a", give: counts({ brick: 1 }), receive: counts({ ore: 1 }), responses: {} },
    ];
    state.phase = phase;
    for (const action of actions) reject(state, action, "WRONG_PHASE");
  });
});
