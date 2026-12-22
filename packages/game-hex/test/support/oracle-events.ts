/**
 * The exact events one accepted action must emit. The table is keyed by every
 * event type, so adding one fails to compile until it is described here. Keys are
 * in emission order.
 */
import { type FinalScore, type HexAction, type HexEvent, type HexState } from "../../src/index.js";
import type { expectedAfter } from "./oracle-expected.js";
import { CARD_OF, KINDS, fail, production, sum, type Hands } from "./oracle-rules.js";

export interface Transition {
  before: HexState;
  /** The resolved player action, never autoPlay. */
  action: HexAction;
  actor: string;
  expected: ReturnType<typeof expectedAfter>;
  awards: HexState["awards"];
  /** Null unless this action ends the game. */
  result: { winner: string; scores: FinalScore[] } | null;
}

type Builders = {
  [T in HexEvent["type"]]: (t: Transition) => Extract<HexEvent, { type: T }> | null;
};

const none = () => ({ brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 });
const negate = (counts: Hands[string]) => {
  const result = none();
  for (const kind of KINDS) result[kind] = 0 - counts[kind];
  return result;
};

/** The dice of this roll, for actions that roll. */
function dice({ action, expected }: Transition): [number, number] {
  const roll = action.type === "rollForStart" ? expected.startDice : expected.lastRoll;
  return roll ?? fail("no dice for a roll");
}

const BUILDERS: Builders = {
  startingRolled: (t) =>
    t.action.type === "rollForStart"
      ? { type: "startingRolled", player: t.actor, dice: dice(t) }
      : null,
  startingTied: ({ before, action, expected }) => {
    const { phase } = expected;
    // A tie is the only roll that leaves a starting phase with no rolls.
    return action.type === "rollForStart" &&
      before.phase.type === "startingRoll" &&
      phase.type === "startingRoll" &&
      Object.keys(phase.rolls).length === 0
      ? { type: "startingTied", players: phase.contenders }
      : null;
  },
  startingPlayerChosen: ({ before, action, expected }) =>
    action.type === "rollForStart" && expected.phase.type !== "startingRoll"
      ? { type: "startingPlayerChosen", player: before.players[expected.startingSeat]! }
      : null,
  settlementBuilt: ({ action, actor }) =>
    action.type === "placeSettlement" || action.type === "buildSettlement"
      ? { type: "settlementBuilt", player: actor, vertex: action.vertex }
      : null,
  cityBuilt: ({ action, actor }) =>
    action.type === "buildCity"
      ? { type: "cityBuilt", player: actor, vertex: action.vertex }
      : null,
  roadBuilt: ({ action, actor }) =>
    action.type === "placeRoad" || action.type === "buildRoad" || action.type === "placeFreeRoad"
      ? { type: "roadBuilt", player: actor, edge: action.edge }
      : null,
  startingResources: ({ action, actor, expected }) =>
    action.type === "placeSettlement" && sum(expected.hands[actor]!) > 0
      ? { type: "startingResources", player: actor, resources: expected.hands[actor]! }
      : null,
  diceRolled: (t) =>
    t.action.type === "rollDice" ? { type: "diceRolled", player: t.actor, dice: dice(t) } : null,
  resourcesProduced: (t) => {
    if (t.action.type !== "rollDice") return null;
    const [first, second] = dice(t);
    if (first + second === 7) return null;
    const { before } = t;
    const gains = Object.fromEntries(
      Object.entries(t.expected.hands).filter(([, counts]) => sum(counts) > 0),
    );
    // Demand before rationing: what the roll would yield with an unlimited supply.
    const unlimited = { brick: 999, lumber: 999, wool: 999, grain: 999, ore: 999 };
    const demand = production({ ...before, supply: unlimited }, first + second);
    const shortages = KINDS.filter(
      (kind) =>
        before.players.reduce((total, p) => total + demand[p]![kind], 0) > before.supply[kind],
    );
    return { type: "resourcesProduced", gains, shortages };
  },
  cardsDiscarded: ({ action, actor, expected }) =>
    action.type === "discard"
      ? { type: "cardsDiscarded", player: actor, resources: negate(expected.hands[actor]!) }
      : null,
  robberMoved: ({ action, actor }) =>
    action.type === "moveRobber" ? { type: "robberMoved", player: actor, hex: action.hex } : null,
  resourceStolen: ({ actor, expected }) => {
    const { victim } = expected;
    if (victim === null) return null;
    const resource = KINDS.find((kind) => expected.hands[victim]![kind] < 0) ?? null;
    return { type: "resourceStolen", thief: actor, victim, stolen: resource !== null, resource };
  },
  developmentCardBought: ({ before, action, actor }) =>
    action.type === "buyDevelopmentCard"
      ? { type: "developmentCardBought", player: actor, card: before.deck.at(-1)! }
      : null,
  developmentCardPlayed: ({ action, actor }) =>
    action.type === "playKnight" ||
    action.type === "playRoadBuilding" ||
    action.type === "playYearOfPlenty" ||
    action.type === "playMonopoly"
      ? { type: "developmentCardPlayed", player: actor, card: CARD_OF[action.type] }
      : null,
  yearOfPlentyTaken: ({ action, actor, expected }) =>
    action.type === "playYearOfPlenty"
      ? { type: "yearOfPlentyTaken", player: actor, resources: expected.hands[actor]! }
      : null,
  monopolyTaken: ({ before, action, actor, expected }) => {
    if (action.type !== "playMonopoly") return null;
    const { resource } = action;
    const taken = Object.fromEntries(
      before.players
        .filter((p) => p !== actor && expected.hands[p]![resource] < 0)
        .map((p) => [p, -expected.hands[p]![resource]]),
    );
    return { type: "monopolyTaken", player: actor, resource, taken };
  },
  supplyTraded: ({ action, actor, expected }) =>
    action.type === "tradeWithSupply"
      ? {
          type: "supplyTraded",
          player: actor,
          give: action.give,
          amount: -expected.hands[actor]![action.give],
          receive: action.receive,
        }
      : null,
  tradeProposed: ({ action, expected }) =>
    action.type === "proposeTrade"
      ? { type: "tradeProposed", offer: expected.offers.at(-1)! }
      : null,
  tradeResponded: ({ action, actor }) =>
    action.type === "respondToTrade"
      ? {
          type: "tradeResponded",
          offerId: action.offerId,
          player: actor,
          response: action.response,
        }
      : null,
  tradeCancelled: ({ before, action, actor }) =>
    action.type === "cancelTrade"
      ? { type: "tradeCancelled", offerId: before.offers.find((o) => o.from === actor)!.id }
      : null,
  tradeCompleted: ({ action, actor, expected }) => {
    if (action.type !== "confirmTrade") return null;
    const change = expected.hands[actor]!;
    const give = none();
    const receive = none();
    for (const kind of KINDS) {
      give[kind] = Math.max(0, -change[kind]);
      receive[kind] = Math.max(0, change[kind]);
    }
    const { offerId, partner } = action;
    return { type: "tradeCompleted", offerId, from: actor, to: partner, give, receive };
  },
  longestRoadChanged: ({ before, awards }) =>
    awards.longestRoad !== before.awards.longestRoad
      ? { type: "longestRoadChanged", player: awards.longestRoad }
      : null,
  largestArmyChanged: ({ before, awards }) =>
    awards.largestArmy !== before.awards.largestArmy
      ? { type: "largestArmyChanged", player: awards.largestArmy! }
      : null,
  turnStarted: ({ before, expected }) =>
    expected.turn !== before.turn
      ? { type: "turnStarted", player: before.players[expected.seat]!, turn: expected.turn }
      : null,
  gameFinished: ({ result }) => (result ? { type: "gameFinished", ...result } : null),
};

export function expectedEvents(transition: Transition): HexEvent[] {
  return Object.values(BUILDERS).flatMap((build) => build(transition) ?? []);
}
