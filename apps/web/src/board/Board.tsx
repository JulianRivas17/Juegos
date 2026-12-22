/**
 * The island as a controlled component: it draws the `HexView` it is given and reports what
 * the player points at. It holds no game rules; callers pass legal targets and states.
 *
 * Layers, bottom to top: sea and frame, coast, tiles (each with its own ambient motion),
 * harbors and tokens, glows, pieces, targets. Moving things are separate boxes animated by
 * whole transforms, so the compositor moves them without repainting the island.
 */
import "./board.css";

import type { PlayerId } from "@bgp/game-core";
import type { Building, EdgeId, HexId, HexView, VertexId } from "@bgp/game-hex/board";
import { motion, useReducedMotion } from "motion/react";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";

import { useMessages } from "../i18n/useMessages.js";
import { must } from "../must.js";
import { City, PieceDefs, Road, Robber, Settlement } from "../pieces/Pieces.js";
import type { PlayerColor } from "../pieces/palette.js";
import { edgeGeometry, hexCenter, vertexPoint, type Point } from "./coordinates.js";
import { DEAL_MS, playDeal } from "./deal.js";
import { Harbor, harborRatio } from "./Harbor.js";
import { islandOf, viewBoxString } from "./island.js";
import { robberPoint } from "./layout.js";
import { NumberToken } from "./NumberToken.js";
import { Boat, Coast, Foam, SeaFrame, Waves } from "./Sea.js";
import { hexPath } from "./shapes.js";
import { BoardTargets, targetPoint, type BoardTargetsProps } from "./Targets.js";
import { FieldsSymbols } from "./terrain/Fields.js";
import { ForestSymbols } from "./terrain/Forest.js";
import { TileLightDefs } from "./terrain/common.js";
import { ArtClip, TileAmbient, TileBase } from "./Tile.js";
import { useCamera } from "./useCamera.js";

export type BoardView = Pick<HexView, "board" | "robber" | "buildings" | "roads">;

export interface BoardProps {
  view: BoardView;
  colors: Readonly<Record<PlayerId, PlayerColor>>;
  /** Trims the open sea and enlarges pieces, for narrow screens. */
  compact?: boolean;
  /** Hexes producing right now. */
  producing?: readonly HexId[];
  /** The paths of the current longest road, glowing in their owner's color. */
  longestRoad?: readonly EdgeId[];
  /** The most recently placed piece, marked until something else is placed. */
  lastPlaced?: VertexId | EdgeId | null;
  /** Change to a new positive number to deal the island in again. */
  opening?: number;
  /** Legal places for the current choice. */
  targets?: BoardTargetsProps | undefined;
  /** Color of the ghost piece shown on the target under the pointer or focus. */
  ghostColor?: PlayerColor | undefined;
  /** The top layer, for mapping board points to the screen. */
  overlayRef?: Ref<SVGSVGElement>;
}

/** Side of the square box each piece is drawn in, in board units. */
const PIECE_BOX = 200;
const KEY_PAN = 60;
/** Height of one row of the deal on phones, in board units: one row of hexes. */
const ROW_BAND = 150;
/** Side of the box each number token is drawn in, with room for its shadow. */
const TOKEN_BOX = 110;

const percent = (units: number) => `${((units / PIECE_BOX) * 100).toFixed(2)}%`;
/** A move in board units, written as a transform relative to the piece box. */
const shift = (x: number, y: number) => `translate(${percent(x)}, ${percent(y)})`;
const hop = (y: number, scale: number) => `translateY(${percent(y)}) scale(${scale})`;

/**
 * Size and anchor of each building around its corner. A city is drawn lower and a little
 * smaller, so the road leaving its corner upward stays visible.
 */
const BUILDING_FIT = {
  settlement: { scale: 1, lift: 2 },
  city: { scale: 0.86, lift: -3 },
} as const;

/** Gradients, clips and symbols shared by every tile and piece. Render once per page. */
export function BoardDefs() {
  return (
    <svg className="board-defs" aria-hidden="true">
      <defs>
        <radialGradient id="sea-gradient" cx="0.45" cy="0.42" r="0.6">
          <stop offset="0" stopColor="#2f9599" />
          <stop offset="0.6" stopColor="#146470" />
          <stop offset="1" stopColor="#0a3b47" />
        </radialGradient>
        <ArtClip />
        <TileLightDefs />
        <PieceDefs />
        <ForestSymbols />
        <FieldsSymbols />
      </defs>
    </svg>
  );
}

/** One piece drawn around the middle of its box. */
function PieceSvg({
  scale,
  label,
  children,
}: {
  scale: number;
  label?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={`${-PIECE_BOX / 2} ${-PIECE_BOX / 2} ${PIECE_BOX} ${PIECE_BOX}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <g transform={`scale(${scale.toFixed(3)})`}>{children}</g>
    </svg>
  );
}

/** A puff of dust where a piece lands: its own box that spreads and fades on the compositor. */
function Dust() {
  return (
    <motion.div
      className="piece-motion"
      initial={{ opacity: 0, transform: "scale(0.35)" }}
      animate={{ opacity: [0, 0.85, 0], transform: ["scale(0.35)", "scale(1)", "scale(1.15)"] }}
      transition={{ delay: 0.3, duration: 0.8, ease: "easeOut" }}
    >
      <svg
        viewBox={`${-PIECE_BOX / 2} ${-PIECE_BOX / 2} ${PIECE_BOX} ${PIECE_BOX}`}
        aria-hidden="true"
      >
        <g fill="#f3e2b4">
          {Array.from({ length: 9 }, (_, i) => {
            const angle = (i / 9) * Math.PI * 2;
            return (
              <circle
                key={i}
                cx={(Math.cos(angle) * 52).toFixed(1)}
                cy={(16 + Math.sin(angle) * 24).toFixed(1)}
                r={15 + (i % 3) * 5}
              />
            );
          })}
        </g>
      </svg>
    </motion.div>
  );
}

/** A soft brass halo under the piece placed last. */
function LastPlacedHalo() {
  return (
    <svg
      className="last-placed"
      viewBox={`${-PIECE_BOX / 2} ${-PIECE_BOX / 2} ${PIECE_BOX} ${PIECE_BOX}`}
      aria-hidden="true"
    >
      <ellipse cx="4" cy="16" rx="46" ry="20" fill="#ffe7a0" opacity="0.32" />
      <ellipse cx="4" cy="16" rx="46" ry="20" fill="none" stroke="#fff3c4" strokeWidth="3" />
    </svg>
  );
}

/** The piece a target would receive, drawn translucent where it would stand. */
function ghostFor(
  kind: BoardTargetsProps["kind"],
  id: string,
  color: PlayerColor,
  pending: boolean,
  scale: number,
): { anchor: Point; node: ReactNode } | null {
  const point = targetPoint(kind, id);
  let piece: ReactNode;
  let anchor = point;
  if (kind === "road") piece = <Road color={color} angle={edgeGeometry(id as EdgeId).angle} />;
  else if (kind === "settlement" || kind === "city") {
    const fit = BUILDING_FIT[kind];
    anchor = { x: point.x, y: point.y - fit.lift };
    piece = kind === "city" ? <City color={color} /> : <Settlement color={color} />;
    scale *= fit.scale;
  } else if (kind === "robber") {
    anchor = robberPoint(id as HexId, true);
    piece = <Robber />;
  } else return null;
  return {
    anchor,
    node: (
      <div className="ghost" data-pending={pending || undefined}>
        <PieceSvg scale={scale}>{piece}</PieceSvg>
      </div>
    ),
  };
}

export const Board = memo(function Board({
  view,
  colors,
  compact = false,
  producing = [],
  longestRoad = [],
  lastPlaced = null,
  opening = 0,
  targets,
  ghostColor,
  overlayRef,
}: BoardProps) {
  const { board, robber, buildings, roads } = view;
  const t = useMessages();
  const reduced = useReducedMotion() ?? false;
  const island = islandOf(Object.keys(board.hexes));
  const frame = compact ? island.compactView : island.wideView;
  const viewBox = viewBoxString(frame);
  // Small screens get slightly oversized pieces so shapes and emblems stay readable.
  const pieceScale = compact ? 1.32 : 1.05;

  // The deal lasts until the last piece has landed; after that, play animates normally again.
  const [dealt, setDealt] = useState(0);
  useEffect(() => {
    if (opening === 0) return;
    const timer = window.setTimeout(() => setDealt(opening), DEAL_MS);
    return () => window.clearTimeout(timer);
  }, [opening]);
  const dealing = opening > 0 && opening !== dealt && !reduced;
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (opening === 0 || reduced || !root.current) return;
    return playDeal(root.current);
  }, [opening, reduced]);

  // Pieces that appear after the first paint drop onto the table.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const frameId = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frameId);
  }, []);
  const drop = !reduced && (settled || dealing);

  // What was already on the table at load or after the deal: it neither puffs dust nor hops.
  const [start, setStart] = useState(() => ({ opening, buildings }));
  if (start.opening !== opening) setStart({ opening, buildings });
  const isNew = (vertex: VertexId, kind: Building["kind"]) =>
    start.buildings[vertex]?.kind !== kind;
  // The robber hops whenever it moves, measured against where it stood a moment ago, so a
  // move back to an earlier hex hops too. A new deal places it without a hop.
  const [robberAt, setRobberAt] = useState({ hex: robber, moved: false, opening });
  if (robberAt.opening !== opening) setRobberAt({ hex: robber, moved: false, opening });
  else if (robberAt.hex !== robber) setRobberAt({ hex: robber, moved: true, opening });
  const hopping = drop && !dealing && robberAt.moved;

  // Pan and zoom, and the board units that make one 44 px touch target at this size.
  const viewport = useRef<HTMLDivElement>(null);
  const { camera, zoomBy, panBy, reset, reveal } = useCamera(viewport);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = viewport.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const touchUnits = width > 0 ? (44 * frame.width) / (width * camera.scale) : 44;

  const [preview, setPreview] = useState<string | null>(null);
  const onFocusPoint = (point: Point) =>
    reveal((point.x - frame.x) / frame.width, (point.y - frame.y) / frame.height);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [KEY_PAN, 0],
      ArrowRight: [-KEY_PAN, 0],
      ArrowUp: [0, KEY_PAN],
      ArrowDown: [0, -KEY_PAN],
    };
    const move = pan[event.key];
    if (move) panBy(...move);
    else if (event.key === "+" || event.key === "=") zoomBy(1.25);
    else if (event.key === "-") zoomBy(0.8);
    else if (event.key === "0") reset();
    else return;
    event.preventDefault();
  };

  const place = (point: Point, size = PIECE_BOX) => ({
    left: `${((point.x - size / 2 - frame.x) / frame.width) * 100}%`,
    top: `${((point.y - size / 2 - frame.y) / frame.height) * 100}%`,
    width: `${(size / frame.width) * 100}%`,
    height: `${(size / frame.height) * 100}%`,
  });

  // A piece placed during play drops in with a spring; the deal animates pieces itself.
  const pieceDrop = (deal: number | undefined) =>
    ({
      initial: drop && !dealing ? { opacity: 0, transform: shift(0, -110) } : false,
      animate: { opacity: 1, transform: shift(0, 0) },
      transition: { type: "spring", stiffness: 320, damping: 17, opacity: { duration: 0.15 } },
      ...(deal === undefined ? {} : { "data-deal-piece": deal }),
    }) as const;

  /**
   * Items grouped by board row, in the same element tree on every screen size, so crossing the
   * phone breakpoint never remounts a tile or piece. On phones each row is one full-size box that
   * falls in the deal as a single flattened layer; elsewhere the row box is `display: contents`
   * and every item carries its own place in the deal. Row orders are spread over the range the
   * single items would use, so the deal keeps its length.
   */
  const dealRows = <T,>(
    items: readonly T[],
    row: (item: T) => number,
    attribute: string,
    offset: number,
    render: (item: T, own: boolean, index: number) => ReactNode,
  ): ReactNode => {
    const rows = new Map<number, [T, number][]>();
    items.forEach((item, index) => {
      const key = Math.round(row(item) / ROW_BAND);
      rows.set(key, [...(rows.get(key) ?? []), [item, index]]);
    });
    const ordered = [...rows].sort(([a], [b]) => a - b);
    return ordered.map(([key, list], index) => (
      <div
        key={`row-${key}`}
        className={compact ? "deal-row" : "deal-row deal-row-flat"}
        {...(compact
          ? { [attribute]: offset + Math.round((index * items.length) / ordered.length) }
          : {})}
      >
        {list.map(([item, at]) => render(item, !compact, at))}
      </div>
    ));
  };
  const rowOfHex = (hex: HexId) => hexCenter(hex).y;

  const standing = robberPoint(robber, must(board.hexes[robber]).token !== null);
  // Pieces lower on the table are drawn later so they overlap the ones behind.
  const byDepth = Object.entries(buildings).sort(
    ([a], [b]) => vertexPoint(a).y - vertexPoint(b).y || vertexPoint(a).x - vertexPoint(b).x,
  );
  const roadOwner = longestRoad[0] ? roads[longestRoad[0]] : undefined;
  const ghostId = targets?.pending ?? (targets?.disabled ? null : preview);
  const ghostVisible =
    ghostId !== null && ghostColor !== undefined && targets && targets.ids.includes(ghostId);
  const ghost = ghostVisible
    ? ghostFor(
        targets.kind,
        ghostId,
        ghostColor,
        targets.pending === ghostId,
        targets.kind === "road" ? (compact ? 1.08 : 1) : pieceScale,
      )
    : null;

  return (
    <div ref={root} className="board" style={{ aspectRatio: `${frame.width} / ${frame.height}` }}>
      <div
        ref={viewport}
        className="board-viewport"
        role="group"
        aria-label={t("board.label")}
        aria-roledescription={t("board.roledescription")}
        aria-describedby="board-help"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <div
          className="board-camera"
          data-moving={camera.scale !== 1 || undefined}
          style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}
        >
          <BoardDefs />
          <svg className="board-layer" viewBox={viewBox} aria-hidden="true">
            <SeaFrame radius={island.seaRadius} />
          </svg>
          <Waves viewBox={frame} radius={island.seaRadius} />
          <Foam viewBox={frame} island={island} />
          <Boat viewBox={frame} radius={island.seaRadius} />
          <svg className="board-layer" viewBox={viewBox} aria-hidden="true">
            <Coast island={island} />
          </svg>

          <div className="board-layer" data-dealing={dealing || undefined} aria-hidden="true">
            {dealRows(island.depth, rowOfHex, "data-deal-tile", 0, (hex, own) => (
              <div
                key={hex}
                className="tile-box"
                style={place(hexCenter(hex))}
                data-hex={hex}
                data-deal-tile={own ? island.spiral.indexOf(hex) : undefined}
              >
                <svg viewBox="-100 -100 200 200">
                  <TileBase hex={hex} terrain={must(board.hexes[hex]).terrain} />
                </svg>
              </div>
            ))}
          </div>

          {/* Ambient motion above every tile base, so moving layers never sit between tiles. */}
          <div className="board-layer" data-dealing={dealing || undefined} aria-hidden="true">
            {dealRows(island.depth, rowOfHex, "data-deal-tile", 0, (hex, own) => (
              <div
                key={hex}
                className="tile-box"
                style={place(hexCenter(hex))}
                data-deal-tile={own ? island.spiral.indexOf(hex) : undefined}
              >
                <TileAmbient hex={hex} terrain={must(board.hexes[hex]).terrain} single={compact} />
              </div>
            ))}
          </div>

          <svg className="board-layer" viewBox={viewBox}>
            <motion.path
              key={`dim-${robber}`}
              d={hexPath(90, hexCenter(robber))}
              fill="#0c0714"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.34 }}
              transition={{ delay: drop && !dealing ? 0.7 : 0, duration: 0.5 }}
              data-blocked={robber}
              data-deal-dim=""
            />
            {board.harbors.map((harbor) => (
              <Harbor
                key={harbor.edge}
                harbor={harbor}
                outward={island.outward(harbor.edge)}
                label={t("board.harbor", {
                  type: t(`resource.${harbor.type}`),
                  ratio: harborRatio(harbor.type),
                })}
              />
            ))}
          </svg>

          {/* Tokens are boxes of their own, so their fall in the deal runs on the compositor. */}
          <div className="board-layer">
            {dealRows(island.spiral, rowOfHex, "data-deal-token", 0, (hex, own, order) => {
              const token = must(board.hexes[hex]).token;
              if (token === null) return null;
              return (
                <div
                  key={hex}
                  className="token-box"
                  style={place(hexCenter(hex), TOKEN_BOX)}
                  data-deal-token={own ? order : undefined}
                >
                  <svg
                    viewBox={`${-TOKEN_BOX / 2} ${-TOKEN_BOX / 2} ${TOKEN_BOX} ${TOKEN_BOX}`}
                    aria-hidden="true"
                  >
                    <NumberToken token={token} />
                  </svg>
                </div>
              );
            })}
          </div>

          {producing.length > 0 && (
            <motion.svg
              key={producing.join(" ")}
              className="board-layer glow-layer"
              viewBox={viewBox}
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: reduced ? 1 : [0, 1, 0.55, 1, 0.8] }}
              transition={{ duration: 1.6 }}
            >
              {producing.map((hex) => (
                <g key={hex} data-glow={hex}>
                  <path d={hexPath(90, hexCenter(hex))} fill="#ffe58a" opacity="0.3" />
                  <path
                    d={hexPath(94, hexCenter(hex))}
                    fill="none"
                    stroke="#ffd75a"
                    strokeWidth="18"
                    opacity="0.5"
                  />
                  <path
                    d={hexPath(94, hexCenter(hex))}
                    fill="none"
                    stroke="#fff3b8"
                    strokeWidth="6.5"
                  />
                </g>
              ))}
            </motion.svg>
          )}

          {longestRoad.length > 0 && roadOwner && (
            <svg
              className="board-layer road-glow"
              viewBox={viewBox}
              aria-hidden="true"
              data-longest-road={roadOwner}
            >
              <g fill="none" strokeLinecap="round">
                {longestRoad.map((edge) => {
                  const { from, to } = edgeGeometry(edge);
                  const d = `M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
                  return (
                    <g key={edge}>
                      {/* A wide warm halo with a pale core reads against any player color. */}
                      <path d={d} stroke="#ffcf4a" strokeWidth="50" opacity="0.28" />
                      <path d={d} stroke="#fffbe6" strokeWidth="30" opacity="0.7" />
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          <div className="board-layer">
            {dealRows(
              Object.entries(roads),
              ([edge]) => edgeGeometry(edge).middle.y,
              "data-deal-piece",
              0,
              ([edge, owner], own, index) => {
                const { middle, angle } = edgeGeometry(edge);
                return (
                  <div key={edge} className="piece-box" style={place(middle)} data-edge={edge}>
                    {lastPlaced === edge && (
                      <div className="last-placed road-halo" style={{ rotate: `${angle}deg` }} />
                    )}
                    <motion.div className="piece-motion" {...pieceDrop(own ? index : undefined)}>
                      <PieceSvg scale={compact ? 1.08 : 1}>
                        <Road color={must(colors[owner])} angle={angle} />
                      </PieceSvg>
                    </motion.div>
                  </div>
                );
              },
            )}

            {dealRows(
              byDepth,
              ([vertex]) => vertexPoint(vertex).y,
              "data-deal-piece",
              8,
              ([vertex, building], own, index) => {
                const { x, y } = vertexPoint(vertex);
                const Piece = building.kind === "city" ? City : Settlement;
                const fit = BUILDING_FIT[building.kind];
                return (
                  <div
                    key={`${vertex}-${building.kind}`}
                    className="piece-box"
                    style={place({ x, y: y - fit.lift })}
                    data-vertex={vertex}
                  >
                    {lastPlaced === vertex && <LastPlacedHalo />}
                    {drop && !dealing && isNew(vertex, building.kind) && <Dust />}
                    <motion.div
                      className="piece-motion"
                      {...pieceDrop(own ? index + 8 : undefined)}
                    >
                      <PieceSvg scale={pieceScale * fit.scale}>
                        <Piece color={must(colors[building.owner])} />
                      </PieceSvg>
                    </motion.div>
                  </div>
                );
              },
            )}

            <div className="piece-box" style={place({ x: 0, y: 0 })}>
              <motion.div
                className="piece-motion"
                initial={false}
                animate={{ transform: shift(standing.x, standing.y) }}
                transition={{ duration: 0.95, ease: [0.45, 0, 0.3, 1] }}
                data-robber={robber}
                data-deal-robber=""
              >
                <motion.div
                  key={robber}
                  className="piece-motion"
                  data-hopping={hopping || undefined}
                  initial={hopping ? { transform: hop(0, 1) } : false}
                  animate={
                    hopping
                      ? {
                          transform: [
                            hop(0, 1),
                            hop(-130, 1.3),
                            hop(-120, 1.25),
                            hop(0, 1),
                            hop(-14, 1),
                            hop(0, 1),
                          ],
                        }
                      : {}
                  }
                  transition={{ duration: 1.25, times: [0, 0.3, 0.55, 0.78, 0.89, 1] }}
                >
                  <PieceSvg scale={pieceScale} label={t("piece.robber")}>
                    <Robber />
                  </PieceSvg>
                </motion.div>
              </motion.div>
            </div>

            {ghost && (
              <div className="piece-box ghost-box" style={place(ghost.anchor)}>
                {ghost.node}
              </div>
            )}
          </div>

          <svg className="board-layer layer-play" viewBox={viewBox} ref={overlayRef}>
            {targets && targets.ids.length > 0 && (
              <BoardTargets
                {...targets}
                touchUnits={touchUnits}
                onPreview={setPreview}
                onFocusPoint={onFocusPoint}
              />
            )}
          </svg>
        </div>
      </div>

      <p id="board-help" className="visually-hidden">
        {t("board.help")}
      </p>
      <div className="board-zoom" role="group" aria-label={t("board.zoom")}>
        <button
          type="button"
          className="icon-button"
          aria-label={t("board.zoomIn")}
          onClick={() => zoomBy(1.4)}
        >
          <span aria-hidden="true">+</span>
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={t("board.zoomOut")}
          onClick={() => zoomBy(1 / 1.4)}
        >
          <span aria-hidden="true">−</span>
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={t("board.zoomReset")}
          disabled={camera.scale === 1 && camera.x === 0 && camera.y === 0}
          onClick={reset}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
});
