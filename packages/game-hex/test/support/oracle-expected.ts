/**
 * Per action expectations of the oracle.
 */
import {
  EDGE_IDS,
  hexVertices,
  vertexEdges,
  vertexHexes,
  type DevelopmentCard,
  type HexAction,
  type HexState,
  type Phase,
  type Resource,
  type ResourceCounts,
} from "../../src/index.js";
import { nextInt, type RngState } from "@bgp/game-core";

import {
  KINDS,
  PRODUCES,
  COST,
  CARD_OF,
  type Hands,
  fail,
  expect,
  equal,
  sum,
  activeOf,
  roadsOf,
  connects,
  vacant,
  production,
  rate,
  handChanges,
} from "./oracle-rules.js";

/** Two dice read straight from a random stream. */
function diceFrom(stream: RngState): [number, number] {
  const first = nextInt(stream, 6);
  const second = nextInt(first.state, 6);
  return [first.value + 1, second.value + 1];
}

/** What an accepted action should leave behind, derived only from the state before. */
export function expectedAfter(before: HexState, after: HexState, action: HexAction, actor: string) {
  const active = activeOf(before);
  const seats = before.players.length;
  // What the action should leave behind; each case edits its own part.
  const hands: Hands = {};
  for (const player of before.players) {
    hands[player] = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
  }
  const buildings = { ...before.buildings };
  const roads = { ...before.roads };
  let cards = Object.fromEntries(before.players.map((p) => [p, before.hands[p]!.cards]));
  const knights = Object.fromEntries(
    before.players.map((p) => [p, before.hands[p]!.knightsPlayed]),
  );
  const played = { ...before.playedProgress };
  let deck = before.deck;
  let robber = before.robber;
  let cardPlayed = before.cardPlayedThisTurn;
  let turn = before.turn;
  let seat = before.activeSeat;
  let phase: Phase = before.phase;
  let offers = before.offers;
  let lastRoll = before.lastRoll;
  let startingSeat = before.startingSeat;
  let nextOfferId = before.nextOfferId;
  let startDice: [number, number] | null = null;
  let victim: string | null = null;

  const inPhase = (...types: Phase["type"][]) =>
    expect(types.includes(before.phase.type), `${action.type} during ${before.phase.type}`);
  const pay = (cost: Partial<ResourceCounts>) => {
    for (const kind of KINDS) {
      const amount = cost[kind] ?? 0;
      expect(before.hands[actor]!.resources[kind] >= amount, `${actor} cannot afford ${kind}`);
      hands[actor]![kind] -= amount;
    }
  };
  const transfer = (from: string, to: string, kind: Resource, amount: number) => {
    hands[from]![kind] -= amount;
    hands[to]![kind] += amount;
  };
  const stolenFrom = (target: string) => {
    victim = target;
    const changes = handChanges(before, after)[target]!;
    const held = sum(before.hands[target]!.resources);
    expect(sum(changes) === (held > 0 ? -1 : 0), "steal must move exactly one card");
    const kind = KINDS.find((k) => changes[k] < 0);
    if (kind) transfer(target, actor, kind, 1);
  };

  switch (action.type) {
    case "rollForStart": {
      inPhase("startingRoll");
      const current = before.phase as Extract<Phase, { type: "startingRoll" }>;
      expect(
        current.contenders.includes(actor) && !Object.hasOwn(current.rolls, actor),
        "unexpected starting roll",
      );
      startDice = diceFrom(before.rng.start);
      const rolls: Record<string, number> = {
        ...current.rolls,
        [actor]: startDice[0] + startDice[1],
      };
      if (current.contenders.some((p) => !Object.hasOwn(rolls, p))) {
        phase = { ...current, rolls };
        break;
      }
      const best = Math.max(...current.contenders.map((p) => rolls[p]!));
      const leaders = current.contenders.filter((p) => rolls[p] === best);
      if (leaders.length > 1) {
        phase = { type: "startingRoll", contenders: leaders, rolls: {} };
        break;
      }
      seat = before.players.indexOf(leaders[0]!);
      startingSeat = seat;
      if (Object.keys(before.buildings).length > 0) {
        turn = 1;
        phase = { type: "preRoll" };
      } else {
        phase = { type: "setupSettlement", index: 0 };
      }
      break;
    }
    case "placeSettlement": {
      inPhase("setupSettlement");
      const { index } = before.phase as Extract<Phase, { type: "setupSettlement" }>;
      expect(vacant(before, action.vertex), "setup settlement breaks the distance rule");
      buildings[action.vertex] = { owner: actor, kind: "settlement" };
      if (index >= seats) {
        for (const hex of vertexHexes(action.vertex)) {
          const kind = PRODUCES[before.board.hexes[hex]!.terrain];
          if (kind) hands[actor]![kind]++;
        }
      }
      phase = { type: "setupRoad", index, vertex: action.vertex };
      break;
    }
    case "placeRoad": {
      inPhase("setupRoad");
      const current = before.phase as Extract<Phase, { type: "setupRoad" }>;
      expect(
        !before.roads[action.edge] && vertexEdges(current.vertex).includes(action.edge),
        "setup road must touch the new settlement",
      );
      roads[action.edge] = actor;
      const index = current.index + 1;
      if (index === 2 * seats) {
        seat = before.startingSeat;
        turn = 1;
        phase = { type: "preRoll" };
      } else {
        const offset = index < seats ? index : 2 * seats - 1 - index;
        seat = (before.startingSeat + offset) % seats;
        phase = { type: "setupSettlement", index };
      }
      break;
    }
    case "rollDice": {
      inPhase("preRoll");
      lastRoll = diceFrom(before.rng.dice);
      const roll = lastRoll[0] + lastRoll[1];
      if (roll !== 7) {
        const owed = production(before, roll);
        for (const player of before.players) hands[player] = owed[player]!;
        phase = { type: "main" };
        break;
      }
      const owed: Record<string, number> = {};
      for (const player of before.players) {
        const held = sum(before.hands[player]!.resources);
        if (held > 7) owed[player] = Math.floor(held / 2);
      }
      phase = Object.keys(owed).length
        ? { type: "discard", owed }
        : { type: "moveRobber", returnTo: "main" };
      break;
    }
    case "discard": {
      inPhase("discard");
      const { owed } = before.phase as Extract<Phase, { type: "discard" }>;
      let total = 0;
      for (const kind of KINDS) {
        const amount = action.resources[kind] ?? 0;
        expect(amount >= 0 && amount <= before.hands[actor]!.resources[kind], "bad discard");
        hands[actor]![kind] -= amount;
        total += amount;
      }
      expect(total === owed[actor], "wrong discard size");
      const rest = Object.fromEntries(Object.entries(owed).filter(([p]) => p !== actor));
      phase = Object.keys(rest).length
        ? { type: "discard", owed: rest }
        : { type: "moveRobber", returnTo: "main" };
      break;
    }
    case "moveRobber": {
      inPhase("moveRobber");
      const { returnTo } = before.phase as Extract<Phase, { type: "moveRobber" }>;
      expect(action.hex !== before.robber, "robber must move");
      robber = action.hex;
      const candidates = before.players.filter(
        (p) => p !== actor && hexVertices(robber).some((v) => before.buildings[v]?.owner === p),
      );
      if (candidates.length > 1) phase = { type: "steal", candidates, returnTo };
      else {
        if (candidates[0]) stolenFrom(candidates[0]);
        phase = { type: returnTo };
      }
      break;
    }
    case "stealFrom": {
      inPhase("steal");
      const current = before.phase as Extract<Phase, { type: "steal" }>;
      expect(current.candidates.includes(action.victim), "invalid victim");
      stolenFrom(action.victim);
      phase = { type: current.returnTo };
      break;
    }
    case "buildRoad":
      inPhase("main");
      pay(COST.buildRoad);
      expect(connects(before, actor, action.edge), "road is not connected");
      expect(roadsOf(before, actor) < 15, "no road pieces left");
      roads[action.edge] = actor;
      break;
    case "buildSettlement":
      inPhase("main");
      pay(COST.buildSettlement);
      expect(vacant(before, action.vertex), "settlement breaks the distance rule");
      expect(
        vertexEdges(action.vertex).some((edge) => before.roads[edge] === actor),
        "settlement has no road",
      );
      buildings[action.vertex] = { owner: actor, kind: "settlement" };
      break;
    case "buildCity":
      inPhase("main");
      pay(COST.buildCity);
      equal(before.buildings[action.vertex], { owner: actor, kind: "settlement" }, "city site");
      buildings[action.vertex] = { owner: actor, kind: "city" };
      break;
    case "buyDevelopmentCard": {
      inPhase("main");
      pay(COST.buyDevelopmentCard);
      const card: DevelopmentCard = before.deck.at(-1) ?? fail("bought from an empty deck");
      deck = before.deck.slice(0, -1);
      cards = { ...cards, [actor]: [...cards[actor]!, { kind: card, boughtTurn: turn }] };
      break;
    }
    case "playKnight":
    case "playRoadBuilding":
    case "playYearOfPlenty":
    case "playMonopoly": {
      inPhase("preRoll", "main");
      expect(!before.cardPlayedThisTurn, "second development card in one turn");
      const kind = CARD_OF[action.type];
      const index = cards[actor]!.findIndex((c) => c.kind === kind && c.boughtTurn < turn);
      expect(index >= 0, `no playable ${kind}`);
      cards = { ...cards, [actor]: cards[actor]!.filter((_, i) => i !== index) };
      cardPlayed = true;
      const returnTo = before.phase.type as "preRoll" | "main";
      if (action.type === "playKnight") {
        knights[actor]!++;
        phase = { type: "moveRobber", returnTo };
      } else {
        played[kind as keyof typeof played]++;
      }
      if (action.type === "playRoadBuilding") {
        const left = 15 - roadsOf(before, actor);
        expect(left > 0 && EDGE_IDS.some((e) => connects(before, actor, e)), "no road fits");
        phase = { type: "roadBuilding", remaining: Math.min(2, left), returnTo };
      } else if (action.type === "playYearOfPlenty") {
        expect(
          action.resources.length === Math.min(2, sum(before.supply)),
          "wrong number of cards",
        );
        for (const resource of action.resources) hands[actor]![resource]++;
      } else if (action.type === "playMonopoly") {
        for (const player of before.players) {
          if (player === actor) continue;
          const held = before.hands[player]!.resources[action.resource];
          transfer(player, actor, action.resource, held);
        }
      }
      break;
    }
    case "placeFreeRoad": {
      inPhase("roadBuilding");
      const current = before.phase as Extract<Phase, { type: "roadBuilding" }>;
      expect(connects(before, actor, action.edge), "free road is not connected");
      roads[action.edge] = actor;
      const next = { ...before, roads };
      const remaining = current.remaining - 1;
      const more =
        remaining > 0 &&
        roadsOf(next, actor) < 15 &&
        EDGE_IDS.some((e) => connects(next, actor, e));
      phase = more ? { ...current, remaining } : { type: current.returnTo };
      break;
    }
    case "tradeWithSupply": {
      inPhase("main");
      expect(action.give !== action.receive, "traded a resource for itself");
      pay({ [action.give]: rate(before, actor, action.give) });
      hands[actor]![action.receive]++;
      break;
    }
    case "proposeTrade": {
      inPhase("main");
      const give = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0, ...action.give };
      const receive = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0, ...action.receive };
      expect(sum(give) > 0 && sum(receive) > 0, "gift offered");
      expect(
        KINDS.every((k) => !give[k] || !receive[k]),
        "same resource on both sides",
      );
      expect(
        KINDS.every((k) => before.hands[actor]!.resources[k] >= give[k]),
        "offer not covered",
      );
      expect(
        actor === active || before.offers.some((o) => o.from === active),
        "counteroffer without an offer",
      );
      offers = [
        ...before.offers.filter((o) => o.from !== actor),
        { id: before.nextOfferId, from: actor, give, receive, responses: {} },
      ];
      nextOfferId++;
      break;
    }
    case "respondToTrade": {
      inPhase("main");
      const offer = before.offers.find((o) => o.id === action.offerId) ?? fail("no offer");
      expect(offer.from !== actor, "answered own offer");
      if (offer.from !== active) {
        expect(actor === active && action.response === "decline", "players traded each other");
        offers = before.offers.filter((o) => o !== offer);
      } else {
        const responses = { ...offer.responses, [actor]: action.response };
        offers = before.offers.map((o) => (o === offer ? { ...offer, responses } : o));
      }
      break;
    }
    case "confirmTrade": {
      inPhase("main");
      const offer = before.offers.find((o) => o.id === action.offerId) ?? fail("no offer");
      const own = offer.from === actor;
      expect(
        own ? offer.responses[action.partner] === "accept" : offer.from === action.partner,
        "partner did not agree",
      );
      for (const kind of KINDS) {
        transfer(actor, action.partner, kind, own ? offer.give[kind] : offer.receive[kind]);
        transfer(action.partner, actor, kind, own ? offer.receive[kind] : offer.give[kind]);
      }
      offers = before.offers.filter((o) => o !== offer);
      break;
    }
    case "cancelTrade":
      inPhase("main");
      offers = before.offers.filter((o) => o.from !== actor);
      break;
    case "endTurn":
      inPhase("main");
      seat = (before.activeSeat + 1) % seats;
      turn++;
      cardPlayed = false;
      offers = [];
      lastRoll = null;
      phase = { type: "preRoll" };
      break;
    case "autoPlay":
      fail("unresolved autoPlay");
  }

  return {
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
    lastRoll,
    startingSeat,
    nextOfferId,
    startDice,
    victim: victim as string | null,
  };
}
