/**
 * The board driven by real engine states: choose a seed, player count, layout and stage; ask
 * the engine for legal places; pick one, confirm it, and the engine applies the move.
 */
import type { PlayerId } from "@bgp/game-core";
import {
  hexGame,
  longestRoadPath,
  type BoardLayout,
  type HexState,
  type HexView,
} from "@bgp/game-hex";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Board } from "../../board/Board.js";
import { cornerHexes, describeHex, describeHexes, pathHexes } from "../../board/labels.js";
import { Hand } from "../../cards/Hand.js";
import type { CardId } from "../../cards/catalog.js";
import { Die } from "../../dice/Die.js";
import type { DieValue } from "../../dice/orientation.js";
import { useMessages } from "../../i18n/useMessages.js";
import { useMediaQuery } from "../../motion/useMediaQuery.js";
import { must } from "../../must.js";
import { playSound } from "../../sound/player.js";
import { Button, Select, TextField, Toggle } from "../../ui/controls.js";
import { PlayerPlate } from "../../ui/table.js";
import { useStudioMessages, type StudioKey } from "../messages.js";
import {
  STAGES,
  TARGET_MODES,
  legalTargets,
  studioGame,
  type Stage,
  type TargetMode,
} from "../states.js";

const LAYOUTS: readonly BoardLayout[] = ["beginner", "standard", "random"];
const NAMES: Readonly<Record<PlayerId, string>> = {
  you: "Mara",
  ana: "Ana",
  ben: "Ben",
  cleo: "Cleo",
};

export function BoardSection() {
  const ts = useStudioMessages();
  const [seed, setSeed] = useState("harbor-1");
  const [players, setPlayers] = useState<3 | 4>(4);
  const [layout, setLayout] = useState<BoardLayout>("random");
  const [stage, setStage] = useState<Stage>("midgame");
  const controls = (
    <form className="toolbar" onSubmit={(event) => event.preventDefault()}>
      <TextField
        label={ts("controls.seed")}
        value={seed}
        onChange={(event) => setSeed(event.target.value || "seed")}
      />
      <Button onClick={() => setSeed(`seed-${Math.floor(Math.random() * 1e6)}`)}>
        {ts("controls.newSeed")}
      </Button>
      <Select
        label={ts("controls.players")}
        value={String(players)}
        options={[
          { value: "3", label: "3" },
          { value: "4", label: "4" },
        ]}
        onChange={(event) => setPlayers(event.target.value === "3" ? 3 : 4)}
      />
      <Select
        label={ts("controls.layout")}
        value={layout}
        options={LAYOUTS.map((value) => ({
          value,
          label: ts(`controls.layout.${value}` as StudioKey),
        }))}
        onChange={(event) => setLayout(event.target.value as BoardLayout)}
      />
      <Select
        label={ts("controls.stage")}
        value={stage}
        options={STAGES.map((value) => ({
          value,
          label: ts(`controls.stage.${value}` as StudioKey),
        }))}
        onChange={(event) => setStage(event.target.value as Stage)}
      />
    </form>
  );
  return (
    <div className="board-section">
      {/* A new game resets everything played on the old one. */}
      <Table
        key={`${seed}|${players}|${layout}|${stage}`}
        seed={seed}
        players={players}
        layout={layout}
        stage={stage}
        controls={controls}
      />
    </div>
  );
}

function Table({
  seed,
  players,
  layout,
  stage,
  controls,
}: {
  seed: string;
  players: 3 | 4;
  layout: BoardLayout;
  stage: Stage;
  controls: ReactNode;
}) {
  const t = useMessages();
  const ts = useStudioMessages();
  const compact = useMediaQuery("(max-width: 700px)");
  const game = studioGame(seed, players, layout, stage);
  const [state, setState] = useState<HexState>(game.state);
  const [mode, setMode] = useState<TargetMode | "none">("none");
  const [pending, setPending] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const [longest, setLongest] = useState(true);
  const [lastPlaced, setLastPlaced] = useState<string | null>(null);
  const [opening, setOpening] = useState(0);
  const [roll, setRoll] = useState<{ dice: [DieValue, DieValue]; count: number }>({
    dice: [3, 4],
    count: 0,
  });
  const [producing, setProducing] = useState<string[]>([]);
  const [placed, setPlaced] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The crowded stress test is drawn from its own view; every other stage from the state.
  const view: HexView =
    stage === "crowded" && state === game.state ? game.view : hexGame.viewFor(state, game.viewer);
  const targets = useMemo(
    () => (mode === "none" ? null : legalTargets(state, mode)),
    [state, mode],
  );
  const active = hexGame.waitingOn(state).players[0] ?? null;

  const holder =
    view.awards.longestRoad ??
    [...view.players].sort((a, b) => b.roadLength - a.roadLength)[0]?.id ??
    null;
  const longestRoad = longest && holder ? longestRoadPath(view.roads, view.buildings, holder) : [];

  const label = (id: string) => {
    if (mode === "robber") return t("board.target.robber", { hex: describeHex(t, view.board, id) });
    if (mode === "road")
      return t("board.target.road", {
        hexes: describeHexes(t, view.board, pathHexes(view.board, id)),
      });
    return t(mode === "city" ? "board.target.city" : "board.target.settlement", {
      hexes: describeHexes(t, view.board, cornerHexes(view.board, id)),
    });
  };

  const confirm = () => {
    if (!pending || !targets) return;
    const action = must(targets.actions.get(pending));
    const result = hexGame.apply(targets.state, action, targets.player);
    if (!result.ok) {
      void playSound("error");
      return;
    }
    setState(result.value.state);
    setLastPlaced(mode === "robber" ? null : pending);
    setPending(null);
    setPlaced(true);
    void playSound(mode === "robber" ? "robber" : mode === "city" ? "city" : "wood");
  };

  const rollDice = () => {
    const a = (1 + Math.floor(Math.random() * 6)) as DieValue;
    const b = (1 + Math.floor(Math.random() * 6)) as DieValue;
    setRoll((current) => ({ dice: [a, b], count: current.count + 1 }));
    void playSound("dice");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const total = a + b;
      setProducing(
        Object.entries(view.board.hexes)
          .filter(([hex, tile]) => tile.token === total && hex !== view.robber)
          .map(([hex]) => hex),
      );
      timer.current = window.setTimeout(() => setProducing([]), 2600);
    }, 1300);
  };

  const finished = hexGame.result(state) !== null;
  const status = finished
    ? ts("board.status.finished", { moves: game.moves })
    : ts("board.status.moves", { moves: game.moves, player: NAMES[active ?? ""] ?? "—" });

  const hand: Partial<Record<CardId, number>> = { ...(view.you?.resources ?? {}) };
  for (const card of view.you?.developmentCards ?? []) hand[card.kind] = (hand[card.kind] ?? 0) + 1;

  return (
    <div className="table-layout">
      <div className="table-board">
        <Board
          view={view}
          colors={game.colors}
          compact={compact}
          producing={producing}
          longestRoad={longestRoad}
          lastPlaced={lastPlaced}
          opening={opening}
          ghostColor={targets ? game.colors[targets.player] : undefined}
          targets={
            targets && targets.ids.length > 0 && mode !== "none"
              ? {
                  kind: mode,
                  ids: targets.ids,
                  label,
                  pending,
                  disabled,
                  onSelect: (id) => {
                    setPending(id);
                    void playSound("card");
                  },
                }
              : undefined
          }
        />
      </div>

      <aside className="table-rail">
        {controls}
        <section className="panel" aria-labelledby="play-title">
          <h2 id="play-title" className="panel-title">
            {ts("section.board")}
          </h2>
          <p className="status" role="status">
            {status}{" "}
            {roll.count > 0 && ts("board.status.rolled", { total: roll.dice[0] + roll.dice[1] })}
          </p>
          <div
            className="dice-tray"
            role="img"
            aria-label={t("dice.result", { first: roll.dice[0], second: roll.dice[1] })}
          >
            <Die value={roll.dice[0]} throwIndex={roll.count} />
            <Die value={roll.dice[1]} throwIndex={roll.count} spin={-1} />
          </div>
          <div className="controls">
            <Button variant="primary" size="lg" onClick={rollDice}>
              {ts("controls.roll")}
            </Button>
            <Button onClick={() => setOpening((n) => n + 1)}>{ts("controls.opening")}</Button>
          </div>
          <Select
            label={ts("controls.targets")}
            value={mode}
            options={[
              { value: "none", label: ts("controls.targets.none") },
              ...TARGET_MODES.map((value) => ({
                value,
                label: ts(`controls.targets.${value}` as StudioKey),
              })),
            ]}
            onChange={(event) => {
              setMode(event.target.value as TargetMode | "none");
              setPending(null);
            }}
          />
          <p className="status-detail" aria-live="polite">
            {targets
              ? targets.ids.length > 0
                ? `${ts(targets.ids.length === 1 ? "board.status.targets.one" : "board.status.targets", { count: targets.ids.length, player: NAMES[targets.player] ?? "" })} ${ts("board.status.probe", { player: NAMES[targets.player] ?? "" })}`
                : ts("board.status.noTargets")
              : mode !== "none"
                ? ts("board.status.noTargets")
                : ""}
            {pending && ` ${ts("board.status.pending")}`}
            {placed && !pending && ` ${ts("board.status.placed")}`}
          </p>
          {pending && (
            <div className="confirm-bar">
              <Button variant="primary" onClick={confirm}>
                {ts("controls.confirm")}
              </Button>
              <Button variant="quiet" onClick={() => setPending(null)}>
                {ts("controls.cancel")}
              </Button>
            </div>
          )}
          <div className="toggles">
            <Toggle label={ts("controls.disabled")} checked={disabled} onChange={setDisabled} />
            <Toggle label={ts("controls.longest")} checked={longest} onChange={setLongest} />
          </div>
        </section>

        <section className="panel" aria-labelledby="players-title">
          <h2 id="players-title" className="panel-title">
            {ts("board.players")}
          </h2>
          <div className="plates">
            {view.players.map((player, index) => (
              <PlayerPlate
                key={player.id}
                name={NAMES[player.id] ?? player.id}
                color={must(game.colors[player.id])}
                points={player.publicPoints}
                resources={player.resourceCount}
                developments={player.developmentCardCount}
                knights={player.knightsPlayed}
                road={player.roadLength}
                online={index !== 2}
                active={player.id === active}
                host={index === 0}
                you={player.id === game.viewer}
              />
            ))}
          </div>
        </section>

        <section className="panel" aria-labelledby="hand-title">
          <h2 id="hand-title" className="panel-title">
            {ts("board.hand", { player: NAMES[game.viewer] ?? "" })}
          </h2>
          <Hand cards={hand} />
        </section>
      </aside>
    </div>
  );
}
