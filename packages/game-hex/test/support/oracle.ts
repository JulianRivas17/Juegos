/**
 * Independent referee for single transitions. It restates the rules from
 * docs/RULES.md and must not import rule helpers from src.
 */
import { type HexAction, type HexEvent, type HexState } from "../../src/index.js";
import {
  KINDS,
  fail,
  expect,
  equal,
  sum,
  activeOf,
  nextRoadHolder,
  points,
  finalScore,
  handChanges,
} from "./oracle-rules.js";
import { expectedEvents, type Transition } from "./oracle-events.js";
import { expectedAfter } from "./oracle-expected.js";

/** The player action a system autoPlay stood for, read from the result. */
function resolve(before: HexState, after: HexState, action: HexAction): HexAction {
  if (action.type !== "autoPlay") return action;
  const added = (a: object, b: object) => Object.keys(b).find((key) => !Object.hasOwn(a, key))!;
  switch (before.phase.type) {
    case "startingRoll":
      return { type: "rollForStart" };
    case "setupSettlement":
      return { type: "placeSettlement", vertex: added(before.buildings, after.buildings) };
    case "setupRoad":
      return { type: "placeRoad", edge: added(before.roads, after.roads) };
    case "preRoll":
      return { type: "rollDice" };
    case "discard": {
      const change = handChanges(before, after)[action.player]!;
      const resources = Object.fromEntries(KINDS.map((kind) => [kind, -change[kind]]));
      return { type: "discard", resources };
    }
    case "moveRobber":
      return { type: "moveRobber", hex: after.robber };
    case "steal": {
      const changes = handChanges(before, after);
      const victim = before.phase.candidates.find((p) => sum(changes[p]!) < 0);
      // A victim without cards leaves no trace, so any empty-handed candidate fits.
      const empty = before.phase.candidates.find((p) => sum(before.hands[p]!.resources) === 0);
      return { type: "stealFrom", victim: victim ?? empty ?? fail("nothing was stolen") };
    }
    case "roadBuilding":
      return { type: "placeFreeRoad", edge: added(before.roads, after.roads) };
    case "main":
      return { type: "endTurn" };
    case "finished":
      return fail("action after the game finished");
  }
}

/** Checks one accepted action against the rules. */
export function checkTransition(
  before: HexState,
  after: HexState,
  move: { action: HexAction; actor: string },
  events: readonly HexEvent[],
): void {
  expect(before.phase.type !== "finished", "action accepted after the game finished");
  const action = resolve(before, after, move.action);
  const active = activeOf(before);
  const actor = move.action.type === "autoPlay" ? move.action.player : move.actor;
  const offTurn = ["rollForStart", "discard", "proposeTrade", "respondToTrade", "cancelTrade"];
  expect(offTurn.includes(action.type) || actor === active, `${action.type} out of turn`);
  equal(after.players, before.players, "seating");
  if (after.board !== before.board) equal(after.board, before.board, "board");

  const expected = expectedAfter(before, after, action, actor);
  const {
    hands,
    buildings,
    roads,
    cards,
    knights,
    played,
    deck,
    robber,
    cardPlayed,
    turn,
    seat,
    phase,
    offers,
  } = expected;

  for (const player of before.players) {
    const held = after.hands[player]!;
    for (const kind of KINDS) {
      const expected = before.hands[player]!.resources[kind] + hands[player]![kind];
      if (held.resources[kind] !== expected) {
        fail(`${action.type}: ${player} has ${held.resources[kind]} ${kind}, not ${expected}`);
      }
    }
    equal(held.cards, cards[player], `${player} cards`);
    equal(held.knightsPlayed, knights[player], `${player} knights`);
  }
  for (const kind of KINDS) {
    const moved = before.players.reduce((total, p) => total + hands[p]![kind], 0);
    equal(after.supply[kind], before.supply[kind] - moved, `${kind} supply`);
  }
  equal(after.buildings, buildings, "buildings");
  equal(after.roads, roads, "roads");
  equal(after.deck, deck, "deck");
  equal(after.playedProgress, played, "played cards");
  equal(after.robber, robber, "robber");
  equal(after.cardPlayedThisTurn, cardPlayed, "card limit flag");
  equal(after.turn, turn, "turn");
  equal(after.activeSeat, seat, "active seat");

  const piecesChanged = after.roads !== before.roads || after.buildings !== before.buildings;
  const roadHolder = piecesChanged ? nextRoadHolder(before, after) : before.awards.longestRoad;
  let army = before.awards.largestArmy;
  if (action.type === "playKnight" && knights[actor]! >= 3) {
    if (army === null || knights[actor]! > knights[army]!) army = actor;
  }
  equal(after.awards, { longestRoad: roadHolder, largestArmy: army }, "awards");

  equal(after.lastRoll, expected.lastRoll, "last roll");
  equal(after.startingSeat, expected.startingSeat, "starting seat");
  equal(after.nextOfferId, expected.nextOfferId, "next offer ID");

  const winner = activeOf(after);
  const won = after.turn > 0 && points(after, winner) >= 10;
  let result: Transition["result"] = null;
  if (won) {
    result = { winner, scores: after.players.map((player) => finalScore(after, player)) };
    // One entry per player, with every part of the breakdown.
    equal(after.phase, { type: "finished", ...result }, "finished phase");
    equal(after.offers, [], "offers after the game");
  } else {
    equal(after.phase, phase, "phase");
    equal(after.offers, offers, "offers");
  }

  const awards = { longestRoad: roadHolder, largestArmy: army };
  const wanted = expectedEvents({ before, action, actor, expected, awards, result });
  equal(events, wanted, `${action.type} events`);
}
