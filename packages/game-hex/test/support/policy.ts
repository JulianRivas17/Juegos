/** A seeded, mildly greedy player, so that random games actually finish. */
import { nextInt, type RngState } from "@bgp/game-core";

import {
  RESOURCES,
  hexGame,
  type HexAction,
  type HexState,
  type ResourceCounts,
} from "../../src/index.js";

export interface Move {
  action: HexAction;
  actor: string;
}

export function createDice(rng: RngState) {
  let state = rng;
  const below = (max: number): number => {
    const next = nextInt(state, max);
    state = next.state;
    return next.value;
  };
  return {
    below,
    chance: (percent: number): boolean => below(100) < percent,
    pick: <T>(items: readonly T[]): T => items[below(items.length)] as T,
  };
}

type Dice = ReturnType<typeof createDice>;

function empty(): ResourceCounts {
  return { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
}

function cardsOf(hand: ResourceCounts) {
  return RESOURCES.flatMap((r) => Array<(typeof RESOURCES)[number]>(hand[r]).fill(r));
}

function randomDiscard(dice: Dice, hand: ResourceCounts, amount: number): HexAction {
  const pool = cardsOf(hand);
  const resources = empty();
  for (let i = 0; i < amount; i++) resources[pool.splice(dice.below(pool.length), 1)[0]!]++;
  return { type: "discard", resources };
}

function randomProposal(dice: Dice, hand: ResourceCounts): HexAction | null {
  const pool = cardsOf(hand);
  if (pool.length === 0) return null;
  const give = dice.pick(pool);
  const receive = dice.pick(RESOURCES.filter((r) => r !== give));
  return { type: "proposeTrade", give: { [give]: 1 }, receive: { [receive]: 1 } };
}

function tradeMove(dice: Dice, state: HexState, active: string): Move | null {
  const open = state.offers.some((offer) => offer.from === active);
  const actor = open && dice.chance(75) ? dice.pick(state.players) : active;
  const hand = state.hands[actor]!.resources;
  const answers = hexGame
    .legalActions(state, actor)
    .filter((a) => a.type === "respondToTrade" || a.type === "cancelTrade");
  if (answers.length > 0 && dice.chance(60)) return { actor, action: dice.pick(answers) };
  if (actor === active && !dice.chance(30)) return null;
  const action = randomProposal(dice, hand);
  return action ? { actor, action } : null;
}

function mainMove(dice: Dice, state: HexState, active: string): HexAction {
  const legal = hexGame.legalActions(state, active);
  const of = (type: HexAction["type"]) => legal.filter((a) => a.type === type);
  const settlementSpot = of("buildSettlement").length > 0;
  const preferences: [HexAction["type"], number][] = [
    ["confirmTrade", 80],
    ["buildCity", 95],
    ["buildSettlement", 95],
    ["playKnight", 40],
    ["playRoadBuilding", 40],
    ["playYearOfPlenty", 40],
    ["playMonopoly", 40],
    ["buyDevelopmentCard", 60],
    ["buildRoad", settlementSpot ? 5 : 40],
    ["tradeWithSupply", 70],
  ];
  const hand = state.hands[active]!.resources;
  for (const [type, percent] of preferences) {
    let options = of(type);
    if (type === "tradeWithSupply") {
      // Only swap for something still scarce. Three covers the largest single cost,
      // so a player short of ore for a city keeps trading for it.
      options = options.filter((a) => a.type === "tradeWithSupply" && hand[a.receive] < 3);
    }
    if (options.length > 0 && dice.chance(percent)) return dice.pick(options);
  }
  return { type: "endTurn" };
}

export function chooseMove(dice: Dice, state: HexState): Move {
  const { phase } = state;
  if (phase.type === "startingRoll") {
    const waiting = phase.contenders.filter((p) => !Object.hasOwn(phase.rolls, p));
    return { actor: dice.pick(waiting), action: { type: "rollForStart" } };
  }
  if (phase.type === "discard") {
    const player = dice.pick(Object.keys(phase.owed));
    if (dice.chance(20)) return { actor: "system", action: { type: "autoPlay", player } };
    const hand = state.hands[player]!.resources;
    return { actor: player, action: randomDiscard(dice, hand, phase.owed[player]!) };
  }
  const active = state.players[state.activeSeat]!;
  if (dice.chance(3)) return { actor: "system", action: { type: "autoPlay", player: active } };
  if (phase.type === "main") {
    if (dice.chance(12)) {
      const trade = tradeMove(dice, state, active);
      if (trade) return trade;
    }
    return { actor: active, action: mainMove(dice, state, active) };
  }
  const legal = hexGame.legalActions(state, active);
  if (phase.type === "preRoll") {
    const action = legal.length > 1 && dice.chance(20) ? dice.pick(legal) : legal[0]!;
    return { actor: active, action };
  }
  return { actor: active, action: dice.pick(legal) };
}
