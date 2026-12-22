import {
  DEVELOPMENT_CARD_COUNTS,
  PIECE_LIMITS,
  RESOURCES,
  RESOURCE_CARDS_PER_TYPE,
  isEdgeId,
  isHexId,
  isVertexId,
  vertexNeighbors,
  type HexState,
} from "../../src/index.js";
import { roadLength } from "../../src/longest-road.js";

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Invariant broken: ${message}`);
}

/** Returns a checker to run after every action of one game. */
export function createInvariantChecker() {
  let previous: HexState | null = null;
  let lengths = new Map<string, number>();

  return (state: HexState): void => {
    for (const resource of RESOURCES) {
      let total = state.supply[resource];
      check(total >= 0, `negative ${resource} supply`);
      for (const player of state.players) {
        const held = state.hands[player]!.resources[resource];
        check(held >= 0 && Number.isInteger(held), `bad ${resource} count`);
        total += held;
      }
      check(total === RESOURCE_CARDS_PER_TYPE, `${resource} total is ${total}`);
    }

    const cards: Record<string, number> = { ...state.playedProgress, knight: 0, victoryPoint: 0 };
    for (const kind of state.deck) cards[kind]!++;
    for (const player of state.players) {
      const hand = state.hands[player]!;
      cards.knight! += hand.knightsPlayed;
      for (const card of hand.cards) cards[card.kind]!++;
    }
    for (const [kind, expected] of Object.entries(DEVELOPMENT_CARD_COUNTS)) {
      check(cards[kind] === expected, `${kind} cards: ${cards[kind]}`);
    }
    check(isHexId(state.robber), "robber off the board");

    // Board checks only need to run again when the pieces change.
    if (previous?.roads !== state.roads || previous.buildings !== state.buildings) {
      const pieces = new Map<string, number>();
      const count = (key: string) => pieces.set(key, (pieces.get(key) ?? 0) + 1);
      for (const [vertex, building] of Object.entries(state.buildings)) {
        check(isVertexId(vertex) && state.players.includes(building.owner), "bad building");
        count(`${building.owner} ${building.kind}`);
        check(
          vertexNeighbors(vertex).every((n) => !state.buildings[n]),
          `distance rule at ${vertex}`,
        );
      }
      for (const [edge, owner] of Object.entries(state.roads)) {
        check(isEdgeId(edge) && state.players.includes(owner), "bad road");
        count(`${owner} road`);
      }
      for (const [key, used] of pieces) {
        const kind = key.split(" ")[1] as keyof typeof PIECE_LIMITS;
        check(used <= PIECE_LIMITS[kind], `too many pieces: ${key}`);
      }
      // Occupancy: a taken spot keeps its owner, and a city never reverts.
      for (const [vertex, before] of Object.entries(previous?.buildings ?? {})) {
        const after = state.buildings[vertex];
        check(after?.owner === before.owner, `building replaced at ${vertex}`);
        check(before.kind === "settlement" || after.kind === "city", "city reverted");
      }
      for (const [edge, owner] of Object.entries(previous?.roads ?? {})) {
        check(state.roads[edge] === owner, `road replaced at ${edge}`);
      }
      lengths = new Map(state.players.map((p) => [p, roadLength(state.roads, state.buildings, p)]));
    }

    const longest = Math.max(...lengths.values());
    const road = state.awards.longestRoad;
    if (road === null) {
      const leaders = [...lengths.values()].filter((n) => n === longest).length;
      check(longest < 5 || leaders > 1, "longest road not awarded");
    } else {
      check(longest >= 5 && lengths.get(road) === longest, "wrong longest road holder");
    }

    const knights = state.players.map((p) => state.hands[p]!.knightsPlayed);
    const army = state.awards.largestArmy;
    if (army === null) check(Math.max(...knights) < 3, "largest army not awarded");
    else {
      const held = state.hands[army]!.knightsPlayed;
      check(held >= 3 && held === Math.max(...knights), "wrong largest army holder");
    }
    previous = state;
  };
}
