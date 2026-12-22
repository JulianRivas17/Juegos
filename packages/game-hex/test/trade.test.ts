import { describe, expect, it } from "vitest";

import { edgeVertices, hexGame, type HarborType, type HexState } from "../src/index.js";
import {
  act,
  clone,
  counts,
  findPath,
  lay,
  mainState,
  reject,
  setHand,
} from "./support/scenario.js";

function findHarbor(state: HexState, type: HarborType): { vertex: string } {
  const harbor = state.board.harbors.find((candidate) => candidate.type === type)!;
  return { vertex: edgeVertices(harbor.edge)[0] };
}

function trading(): HexState {
  const state = mainState();
  setHand(state, "a", { brick: 4, wool: 2 });
  setHand(state, "b", { ore: 3, grain: 1 });
  setHand(state, "c", { ore: 1 });
  return state;
}

const offer = { type: "proposeTrade", give: { brick: 1 }, receive: { ore: 1 } } as const;
const supply = { type: "tradeWithSupply", give: "brick", receive: "ore" } as const;

describe("supply trade", () => {
  it("M4 trades 4:1 without a harbor", () => {
    const state = act(trading(), supply).state;
    expect(state.hands.a!.resources).toEqual(counts({ wool: 2, ore: 1 }));
    reject(trading(), { ...supply, give: "wool" }, "INSUFFICIENT_RESOURCES");
    reject(trading(), { ...supply, receive: "brick" }, "INVALID_TRADE");
  });

  it("M4 requires the received resource to be available", () => {
    const state = trading();
    setHand(state, "d", { ore: 15 });
    reject(state, supply, "SUPPLY_EMPTY");
  });

  it("M4 uses 3:1 and 2:1 harbors", () => {
    for (const [type, ratio] of [
      ["generic", 3],
      ["brick", 2],
    ] as const) {
      const state = trading();
      const { vertex } = findHarbor(state, type);
      state.buildings[vertex] = { owner: "a", kind: "settlement" };
      expect(act(state, supply).state.hands.a!.resources.brick).toBe(4 - ratio);
    }
    const other = trading();
    other.buildings[findHarbor(other, "lumber").vertex] = { owner: "a", kind: "settlement" };
    expect(act(other, supply).state.hands.a!.resources.brick).toBe(0);
  });

  it("T3 allows using a harbor right after building on it", () => {
    const state = mainState();
    const { vertex } = findHarbor(state, "brick");
    const road = findPath(2, [], (v) => v[0] === vertex);
    lay(state, "a", road.edges);
    setHand(state, "a", { brick: 3, lumber: 1, wool: 1, grain: 1 });
    reject(state, supply, "INSUFFICIENT_RESOURCES");
    const built = act(state, { type: "buildSettlement", vertex }).state;
    expect(act(built, supply).state.hands.a!.resources).toEqual(counts({ ore: 1 }));
    expect(edgeVertices(road.edges[0]!)).toContain(vertex);
  });

  it("M5 only lets the active player trade with the supply", () => {
    const state = trading();
    setHand(state, "b", { brick: 4 });
    reject(state, supply, "NOT_YOUR_TURN", "b");
  });
});

describe("player trade", () => {
  it("M1 lets others accept and the active player confirm one of them", () => {
    let state = act(trading(), offer).state;
    state = act(state, { type: "respondToTrade", offerId: 1, response: "accept" }, "b").state;
    state = act(state, { type: "respondToTrade", offerId: 1, response: "decline" }, "c").state;
    reject(state, { type: "confirmTrade", offerId: 1, partner: "c" }, "INVALID_TRADE");
    reject(state, { type: "confirmTrade", offerId: 1, partner: "b" }, "NOT_YOUR_TURN", "b");
    reject(state, { type: "confirmTrade", offerId: 9, partner: "b" }, "UNKNOWN_OFFER");
    const done = act(state, { type: "confirmTrade", offerId: 1, partner: "b" }).state;
    expect(done.hands.a!.resources).toEqual(counts({ brick: 3, wool: 2, ore: 1 }));
    expect(done.hands.b!.resources).toEqual(counts({ ore: 2, grain: 1, brick: 1 }));
    expect(done.offers).toEqual([]);
  });

  it("M1 lets others counter the active player but not trade among themselves", () => {
    reject(trading(), offer, "NOT_YOUR_TURN", "b");
    let state = act(trading(), offer).state;
    state = act(state, { type: "proposeTrade", give: { ore: 2 }, receive: { wool: 1 } }, "b").state;
    reject(state, { type: "respondToTrade", offerId: 2, response: "accept" }, "NOT_YOUR_TURN", "c");
    reject(state, { type: "respondToTrade", offerId: 2, response: "accept" }, "INVALID_TRADE");
    reject(state, { type: "confirmTrade", offerId: 2, partner: "c" }, "INVALID_TRADE");
    const done = act(state, { type: "confirmTrade", offerId: 2, partner: "b" }).state;
    expect(done.hands.a!.resources).toEqual(counts({ brick: 4, wool: 1, ore: 2 }));
    const declined = act(state, { type: "respondToTrade", offerId: 2, response: "decline" }).state;
    expect(declined.offers.map((o) => o.id)).toEqual([1]);
  });

  it("M2 rejects gifts and the same resource on both sides", () => {
    const state = trading();
    for (const bad of [
      { give: { brick: 1 }, receive: {} },
      { give: {}, receive: { ore: 1 } },
      { give: { brick: 2 }, receive: { brick: 1 } },
      { give: { brick: 0 }, receive: { ore: 1 } },
    ]) {
      reject(state, { type: "proposeTrade", ...bad }, "INVALID_TRADE");
    }
    reject(state, { ...offer, give: { ore: 1 }, receive: { brick: 1 } }, "INSUFFICIENT_RESOURCES");
  });

  it("M2 revalidates both hands without revealing the other hand", () => {
    const offered = act(trading(), offer).state;
    reject(
      offered,
      { type: "respondToTrade", offerId: 1, response: "accept" },
      "INSUFFICIENT_RESOURCES",
      "d",
    );
    const accepted = act(
      offered,
      { type: "respondToTrade", offerId: 1, response: "accept" },
      "c",
    ).state;
    const broke = clone(accepted);
    setHand(broke, "c", {});
    const result = hexGame.apply(broke, { type: "confirmTrade", offerId: 1, partner: "c" }, "a");
    expect(result).toEqual({
      ok: false,
      error: { code: "TRADE_UNAVAILABLE", message: "This trade cannot be completed." },
    });
    const poor = clone(accepted);
    setHand(poor, "a", {});
    reject(poor, { type: "confirmTrade", offerId: 1, partner: "c" }, "INSUFFICIENT_RESOURCES");
  });

  it("M3 shows offers to every player", () => {
    const state = act(trading(), offer).state;
    for (const viewer of ["b", "c", "d", "spectator"]) {
      expect(hexGame.viewFor(state, viewer).offers).toEqual(state.offers);
    }
  });

  it("keeps one open offer per player, cancellable and cleared at end of turn", () => {
    let state = act(trading(), offer).state;
    state = act(state, { ...offer, give: { wool: 1 } }).state;
    expect(state.offers.map((o) => o.id)).toEqual([2]);
    reject(state, { type: "respondToTrade", offerId: 1, response: "accept" }, "UNKNOWN_OFFER", "b");
    reject(state, { type: "cancelTrade" }, "UNKNOWN_OFFER", "b");
    expect(act(state, { type: "cancelTrade" }).state.offers).toEqual([]);
    expect(act(state, { type: "endTurn" }).state.offers).toEqual([]);
  });

  it("allows trading only in the main phase", () => {
    const state = trading();
    state.phase = { type: "preRoll" };
    reject(state, offer, "WRONG_PHASE");
    reject(state, supply, "WRONG_PHASE");
  });
});
