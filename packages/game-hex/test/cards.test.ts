import { describe, expect, it } from "vitest";

import { hexGame, vertexEdges, type HexState } from "../src/index.js";
import {
  act,
  clone,
  counts,
  findPath,
  forceRoll,
  giveCard,
  hex,
  lay,
  mainState,
  place,
  reject,
  setHand,
} from "./support/scenario.js";

const path = findPath(16);
const PLAYS = [
  { type: "playKnight" },
  { type: "playRoadBuilding" },
  { type: "playYearOfPlenty", resources: ["ore", "ore"] },
  { type: "playMonopoly", resource: "ore" },
] as const;

function holding(...kinds: Parameters<typeof giveCard>[2][]): HexState {
  const state = mainState();
  for (const kind of kinds) giveCard(state, "a", kind);
  place(state, "a", path.vertices[0]!);
  return state;
}

describe("development card limits", () => {
  it("T2 plays at most one card per turn, before or after rolling", () => {
    const state = holding("monopoly", "knight", "knight");
    state.phase = { type: "preRoll" };
    const played = act(state, { type: "playMonopoly", resource: "ore" }).state;
    expect(played.phase.type).toBe("preRoll");
    reject(played, { type: "playKnight" }, "CARD_ALREADY_PLAYED");
    forceRoll(state, 5);
    expect(act(state, { type: "playKnight" }).state.phase).toEqual({
      type: "moveRobber",
      returnTo: "preRoll",
    });
  });

  it("T2 rejects cards bought this turn, missing cards and other players", () => {
    for (const action of PLAYS) {
      reject(mainState(), action, "NO_PLAYABLE_CARD");
      reject(holding(), action, "NO_PLAYABLE_CARD");
    }
    const fresh = mainState();
    giveCard(fresh, "a", "knight", 5);
    reject(fresh, { type: "playKnight" }, "NO_PLAYABLE_CARD");
    reject(holding("knight"), { type: "playKnight" }, "NOT_YOUR_TURN", "b");
    expect(hexGame.viewFor(fresh, "a").you!.developmentCards).toEqual([
      { kind: "knight", playable: false },
    ]);
  });
});

describe("knight", () => {
  it("D1 moves the robber without discards, stays counted and returns to pre-roll", () => {
    const state = holding("knight");
    state.phase = { type: "preRoll" };
    setHand(state, "b", { brick: 10 });
    const played = act(state, { type: "playKnight" }).state;
    expect(played.hands.a!.knightsPlayed).toBe(1);
    const moved = act(played, { type: "moveRobber", hex: hex(2, 0) }).state;
    expect(moved.phase).toEqual({ type: "preRoll" });
    expect(moved.hands.b!.resources.brick).toBe(10);
  });
});

describe("road building", () => {
  it("D2 places two free roads under the normal rules", () => {
    let state = act(holding("roadBuilding"), { type: "playRoadBuilding" }).state;
    expect(state.phase).toEqual({ type: "roadBuilding", remaining: 2, returnTo: "main" });
    reject(state, { type: "endTurn" }, "WRONG_PHASE");
    reject(state, { type: "placeFreeRoad", edge: path.edges[5]! }, "INVALID_LOCATION");
    reject(state, { type: "placeFreeRoad", edge: path.edges[0]! }, "NOT_YOUR_TURN", "b");
    state = act(state, { type: "placeFreeRoad", edge: path.edges[0]! }).state;
    state = act(state, { type: "placeFreeRoad", edge: path.edges[1]! }).state;
    expect(state.phase).toEqual({ type: "main" });
    expect(state.playedProgress.roadBuilding).toBe(1);
  });

  it("D2 places only one road when a single piece is left", () => {
    const state = holding("roadBuilding");
    lay(state, "a", path.edges.slice(0, 14));
    const played = act(state, { type: "playRoadBuilding" }).state;
    expect(played.phase).toMatchObject({ remaining: 1 });
    const done = act(played, { type: "placeFreeRoad", edge: path.edges[14]! }).state;
    expect(done.phase.type).toBe("main");
  });

  it("D2 ends early when no legal edge remains", () => {
    const state = holding("roadBuilding");
    state.phase = { type: "preRoll" };
    const start = path.vertices[0]!;
    // Leave one direction open and wall it off right after the first edge.
    lay(
      state,
      "b",
      vertexEdges(start).filter((edge) => edge !== path.edges[0]),
    );
    place(state, "b", path.vertices[1]!);
    const played = act(state, { type: "playRoadBuilding" }).state;
    const done = act(played, { type: "placeFreeRoad", edge: path.edges[0]! }).state;
    expect(done.phase).toEqual({ type: "preRoll" });
  });

  it("D2 rejects the card when no road can be placed", () => {
    const state = holding("roadBuilding");
    state.buildings = {};
    expect(hexGame.viewFor(state, "a").you!.developmentCards[0]!.playable).toBe(false);
    reject(state, { type: "playRoadBuilding" }, "INVALID_LOCATION");
    lay(state, "a", path.edges.slice(0, 15));
    reject(state, { type: "playRoadBuilding" }, "NO_PIECES_LEFT");
  });
});

describe("year of plenty", () => {
  const play = (resources: unknown) => ({ type: "playYearOfPlenty", resources });

  it("D3 takes two cards, the same or different", () => {
    for (const resources of [
      ["ore", "ore"],
      ["ore", "wool"],
    ]) {
      const state = hexGame.apply(holding("yearOfPlenty"), play(resources) as never, "a");
      expect(state.ok && Object.values(state.value.state.hands.a!.resources)).toContain(
        resources[0] === resources[1] ? 2 : 1,
      );
    }
  });

  it("D3 is subject to availability", () => {
    const state = holding("yearOfPlenty");
    setHand(state, "d", { ore: 18 });
    reject(state, play(["ore", "ore"]), "SUPPLY_EMPTY");
    reject(state, play(["ore"]), "SUPPLY_EMPTY");
    reject(state, play(["ore", "ore", "ore"]), "MALFORMED_ACTION");
    reject(state, play(["gold", "ore"]), "MALFORMED_ACTION");
  });

  it("D3 takes what is left when fewer than two cards remain in total", () => {
    const state = holding("yearOfPlenty");
    setHand(state, "b", { brick: 19, lumber: 19, wool: 19 });
    setHand(state, "c", { grain: 19, ore: 18 });
    reject(state, play(["ore", "ore"]), "SUPPLY_EMPTY");
    expect(act(state, play(["ore"]) as never).state.hands.a!.resources).toEqual(counts({ ore: 1 }));
    setHand(state, "c", { grain: 19, ore: 19 });
    reject(state, play([]), "SUPPLY_EMPTY");
  });
});

describe("monopoly and victory point cards", () => {
  it("D4 takes every opponent's cards of the named resource", () => {
    const state = holding("monopoly");
    setHand(state, "b", { ore: 3, wool: 1 });
    setHand(state, "c", { ore: 2 });
    const done = act(state, { type: "playMonopoly", resource: "ore" }).state;
    expect(done.hands.a!.resources).toEqual(counts({ ore: 5 }));
    expect(done.hands.b!.resources).toEqual(counts({ wool: 1 }));
    reject(state, { type: "playMonopoly", resource: "gold" }, "MALFORMED_ACTION");
  });

  it("D5 counts hidden victory points only for the owner and cannot be played", () => {
    const state = holding("victoryPoint");
    expect(hexGame.viewFor(state, "a").you!.totalPoints).toBe(2);
    expect(hexGame.viewFor(state, "b").players[0]!.publicPoints).toBe(1);
    expect(hexGame.legalActions(state, "a")).toEqual([{ type: "endTurn" }]);
  });
});

describe("card limit across turns", () => {
  it("T2 resets the one card limit on the player's next turn", () => {
    let state = holding("monopoly", "monopoly");
    state = act(state, { type: "playMonopoly", resource: "ore" }).state;
    reject(state, { type: "playMonopoly", resource: "ore" }, "CARD_ALREADY_PLAYED");
    state = act(state, { type: "endTurn" }).state;
    for (const player of ["b", "c", "d"]) {
      state = clone(state);
      forceRoll(state, 5);
      state = act(state, { type: "rollDice" }, player).state;
      state = act(state, { type: "endTurn" }, player).state;
    }
    expect(state.cardPlayedThisTurn).toBe(false);
    const again = act(state, { type: "playMonopoly", resource: "ore" }).state;
    expect(again.playedProgress.monopoly).toBe(2);
  });
});

describe("played progress cards", () => {
  it("C5 never returns them to the deck", () => {
    for (const action of PLAYS.slice(1)) {
      const state = holding("roadBuilding", "yearOfPlenty", "monopoly");
      const done = act(state, action as never).state;
      expect(done.deck).toEqual(state.deck);
      expect(done.hands.a!.cards).toHaveLength(2);
      expect(Object.values(done.playedProgress).reduce((a, b) => a + b, 0)).toBe(1);
    }
  });
});
