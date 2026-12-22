// @vitest-environment jsdom
import { HEX_IDS, TERRAINS, VERTEX_IDS, hexGame, hexId, vertexEdges } from "@bgp/game-hex";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../src/App.js";
import { ErrorBoundary } from "../src/ui/ErrorBoundary.js";
import { Board } from "../src/board/Board.js";
import { VARIANT_COUNTS, terrainVariant } from "../src/board/terrain/variant.js";
import { clampCamera, isDrag, zoomAt } from "../src/board/useCamera.js";
import { Hand } from "../src/cards/Hand.js";
import { CARD_IDS, CARDS } from "../src/cards/catalog.js";
import { MESSAGES } from "../src/i18n/messages.js";
import report from "../src/sound/assets/report.json";
import { DEFAULT_SETTINGS, gainFor, parseSettings } from "../src/sound/player.js";
import { SOUNDS, SOUND_IDS } from "../src/sound/registry.js";
import Studio from "../src/studio/Studio.js";
import { STUDIO_MESSAGES } from "../src/studio/messages.js";
import { TARGET_MODES, legalTargets, studioGame } from "../src/studio/states.js";
import { Stepper, Toggle } from "../src/ui/controls.js";
import { LocaleContext } from "../src/i18n/useMessages.js";
import { PlayerPlate, TurnTimer } from "../src/ui/table.js";

afterEach(cleanup);

const game = studioGame("tests", 4, "beginner", "midgame");

describe("Board", () => {
  it("draws every tile, token, harbor, piece and the robber of a real view", () => {
    const { container } = render(<Board view={game.view} colors={game.colors} />);
    expect(container.querySelectorAll("[data-terrain]")).toHaveLength(19);
    expect(container.querySelectorAll(".token-number")).toHaveLength(18);
    expect(screen.getAllByRole("img", { name: /harbor/ })).toHaveLength(9);
    expect(container.querySelectorAll('[data-piece="road"]')).toHaveLength(
      Object.keys(game.view.roads).length,
    );
    const buildings = Object.values(game.view.buildings);
    expect(container.querySelectorAll('[data-piece="settlement"]')).toHaveLength(
      buildings.filter((b) => b.kind === "settlement").length,
    );
    expect(container.querySelectorAll('[data-piece="city"]')).toHaveLength(
      buildings.filter((b) => b.kind === "city").length,
    );
    expect(screen.getByRole("img", { name: "Robber" })).toBeTruthy();
    expect(container.querySelector(`[data-blocked="${game.view.robber}"]`)).toBeTruthy();
  });

  it("draws an island of any size, not only the base 19 hexes", () => {
    const hexes: Record<string, { terrain: "pasture"; token: number | null }> = {};
    for (let q = -3; q <= 3; q++)
      for (let r = -3; r <= 3; r++)
        if (Math.abs(q + r) <= 3) hexes[hexId(q, r)] = { terrain: "pasture", token: 5 };
    const view = {
      ...game.view,
      board: { hexes, harbors: [] },
      robber: "h0,0",
      buildings: {},
      roads: {},
    };
    const { container } = render(<Board view={view} colors={game.colors} />);
    expect(container.querySelectorAll("[data-terrain]")).toHaveLength(37);
  });

  it.each(TARGET_MODES)("offers exactly the engine's legal %s places", (mode) => {
    const targets = legalTargets(game.state, mode);
    expect(targets).not.toBeNull();
    // An empty answer would make the comparison below pass without proving anything.
    expect(targets!.ids.length, mode).toBeGreaterThan(0);
    const legal = hexGame.legalActions(targets!.state, targets!.player);
    const expected = legal
      .map((action) =>
        "vertex" in action &&
        ((mode === "settlement" && action.type === "buildSettlement") ||
          (mode === "city" && action.type === "buildCity"))
          ? action.vertex
          : "edge" in action && mode === "road" && action.type === "buildRoad"
            ? action.edge
            : "hex" in action && mode === "robber"
              ? action.hex
              : null,
      )
      .filter(Boolean);
    const onSelect = vi.fn();
    const { container } = render(
      <Board
        view={game.view}
        colors={game.colors}
        targets={{ kind: mode, ids: targets!.ids, label: (id) => id, onSelect }}
        ghostColor="crimson"
      />,
    );
    const drawn = [...container.querySelectorAll("[data-target]")].map((node) =>
      node.getAttribute("data-target"),
    );
    expect(new Set(drawn)).toEqual(new Set(expected));
    expect(drawn.length).toBe(expected.length);
    if (drawn.length > 0) {
      const buttons = screen.getAllByRole("button", { name: /^[hve]/ });
      expect(buttons.filter((node) => node.getAttribute("tabindex") === "0")).toHaveLength(1);
      fireEvent.keyDown(buttons[0]!, { key: "Enter" });
      expect(onSelect).toHaveBeenCalledWith(buttons[0]!.getAttribute("data-target"));
    }
  });

  it("offers every corner for the first settlement and only its paths for the first road", () => {
    const setup = studioGame("fresh", 4, "random", "setup");
    // Play only the starting rolls, until the first player must place a settlement.
    let state = setup.state;
    while (state.phase.type === "startingRoll") {
      const player = hexGame.waitingOn(state).players[0]!;
      const rolled = hexGame.apply(state, { type: "rollForStart" }, player);
      if (!rolled.ok) throw new Error(rolled.error.message);
      state = rolled.value.state;
    }
    expect(state.phase.type).toBe("setupSettlement");
    const corners = legalTargets(state, "settlement")!;
    // Nothing is built yet, so every corner of the island is legal: known without the engine.
    expect(new Set(corners.ids)).toEqual(new Set(VERTEX_IDS));
    const vertex = corners.ids[0]!;
    const placed = hexGame.apply(corners.state, corners.actions.get(vertex)!, corners.player);
    expect(placed.ok).toBe(true);
    const roads = legalTargets(placed.ok ? placed.value.state : state, "road")!;
    // The first road must touch the settlement just placed: exactly the paths at that corner.
    expect(new Set(roads.ids)).toEqual(new Set(vertexEdges(vertex)));
    const { container } = render(
      <Board
        view={setup.view}
        colors={setup.colors}
        targets={{ kind: "settlement", ids: corners.ids, label: (id) => id, onSelect: () => {} }}
      />,
    );
    expect(container.querySelectorAll("[data-target]")).toHaveLength(54);
  });

  it("offers every hex but its own for the robber", () => {
    const robber = legalTargets(game.state, "robber")!;
    expect(new Set(robber.ids)).toEqual(new Set(HEX_IDS.filter((hex) => hex !== game.view.robber)));
  });

  it("shows a pending choice and refuses selection while disabled", () => {
    const targets = legalTargets(game.state, "robber")!;
    const onSelect = vi.fn();
    const pending = targets.ids[0]!;
    const { container } = render(
      <Board
        view={game.view}
        colors={game.colors}
        ghostColor="cobalt"
        targets={{
          kind: "robber",
          ids: targets.ids,
          label: (id) => id,
          onSelect,
          pending,
          disabled: true,
        }}
      />,
    );
    expect(
      container.querySelector(`[data-target="${pending}"]`)?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(container.querySelector(".ghost[data-pending]")).toBeTruthy();
    fireEvent.click(container.querySelector(`[data-target="${pending}"]`)!);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks producing hexes, the longest road and the last placed piece", () => {
    const [edge] = Object.keys(game.view.roads);
    const [vertex] = Object.keys(game.view.buildings);
    const { container } = render(
      <Board
        view={game.view}
        colors={game.colors}
        producing={["h0,0"]}
        longestRoad={[edge!]}
        lastPlaced={vertex!}
      />,
    );
    expect(container.querySelector('[data-glow="h0,0"]')).toBeTruthy();
    expect(container.querySelector("[data-longest-road]")).toBeTruthy();
    expect(container.querySelector(".last-placed")).toBeTruthy();
  });

  it("hops the robber on every move, also back to a hex it stood on before", async () => {
    const [a, b] = ["h0,0", "h1,0"];
    const props = { colors: game.colors };
    const { container, rerender } = render(<Board view={{ ...game.view, robber: a }} {...props} />);
    // Pieces only drop and hop once the first frame has been painted.
    await act(
      async () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))),
    );
    const hopping = () => container.querySelector("[data-robber] > [data-hopping]") !== null;
    expect(hopping()).toBe(false);
    rerender(<Board view={{ ...game.view, robber: b }} {...props} />);
    expect(hopping()).toBe(true);
    rerender(<Board view={{ ...game.view, robber: a }} {...props} />);
    expect(hopping()).toBe(true);
  });

  it("zooms and resets from its view controls", () => {
    render(<Board view={game.view} colors={game.colors} />);
    const reset = screen.getByRole("button", { name: "Reset view" });
    expect((reset as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect((reset as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(reset);
    expect((reset as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("camera", () => {
  it("only treats movement past the threshold as a drag, more forgiving on touch", () => {
    expect(isDrag(3, 3, "mouse")).toBe(false);
    expect(isDrag(5, 4, "mouse")).toBe(true);
    expect(isDrag(6, 6, "touch")).toBe(false);
    expect(isDrag(9, 8, "touch")).toBe(true);
  });

  it("keeps the zoomed board covering its frame and zooms around the pointer", () => {
    expect(clampCamera({ x: 50, y: 50, scale: 2 }, 100, 100)).toEqual({ x: 0, y: 0, scale: 2 });
    expect(clampCamera({ x: -500, y: 0, scale: 2 }, 100, 100)).toEqual({ x: -100, y: 0, scale: 2 });
    expect(clampCamera({ x: 0, y: 0, scale: 9 }, 100, 100).scale).toBe(3);
    const zoomed = zoomAt({ x: 0, y: 0, scale: 1 }, 2, 40, 40);
    expect(zoomed).toEqual({ x: -40, y: -40, scale: 2 });
  });
});

describe("terrain variants", () => {
  it("are stable, use every variant and never repeat between neighbors", () => {
    const variants = HEX_IDS.map((hex) => terrainVariant(hex));
    expect(variants).toEqual(HEX_IDS.map((hex) => terrainVariant(hex)));
    expect(new Set(variants).size).toBe(3);
    for (let q = -4; q <= 4; q++) {
      for (let r = -4; r <= 4; r++) {
        const here = terrainVariant(hexId(q, r));
        for (const [dq, dr] of [
          [1, 0],
          [0, 1],
          [1, -1],
        ] as const)
          expect(terrainVariant(hexId(q + dq, r + dr))).not.toBe(here);
      }
    }
    for (const terrain of TERRAINS) {
      const seen = new Set(HEX_IDS.map((hex) => terrainVariant(hex, terrain)));
      expect(seen.size).toBe(VARIANT_COUNTS[terrain]);
    }
  });
});

describe("cards", () => {
  it("covers five resources, five development cards and two awards", () => {
    const kinds = CARD_IDS.map((id) => CARDS[id].kind);
    expect(kinds.filter((kind) => kind === "resource")).toHaveLength(5);
    expect(kinds.filter((kind) => kind === "development")).toHaveLength(5);
    expect(kinds.filter((kind) => kind === "award")).toHaveLength(2);
  });

  it("groups a large hand and announces the total", () => {
    render(
      <Hand
        cards={{ brick: 7, lumber: 5, wool: 4, grain: 3, ore: 2, knight: 3 }}
        onSelect={() => {}}
      />,
    );
    const hand = screen.getByRole("group", { name: /24 cards/ });
    expect(within(hand).getAllByRole("button")).toHaveLength(6);
    expect(within(hand).getByRole("button", { name: "7 × Brick" })).toBeTruthy();
  });

  it("marks unplayable cards with a reason and does not select them", () => {
    const onSelect = vi.fn();
    render(
      <Hand
        cards={{ knight: 1, wool: 2 }}
        onSelect={onSelect}
        disabled={{ knight: "Bought this turn" }}
      />,
    );
    // The reason is the description only: it is not repeated in the name.
    const knight = screen.getByRole("button", {
      name: "1 × Knight",
      description: "Bought this turn",
    });
    expect(knight.getAttribute("aria-disabled")).toBe("true");
    expect(knight.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(knight.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Bought this turn",
    );
    fireEvent.click(knight);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Wool/ }));
    expect(onSelect).toHaveBeenCalledWith("wool");
  });

  it("shows an empty hand as such", () => {
    render(<Hand cards={{}} />);
    expect(screen.getByText(MESSAGES.en["hand.empty"])).toBeTruthy();
  });
});

describe("message catalogs", () => {
  it("translate every key into Spanish, with the same placeholders", () => {
    for (const catalogs of [MESSAGES, STUDIO_MESSAGES] as const) {
      const english = catalogs.en as Record<string, string>;
      const spanish = catalogs.es as Record<string, string>;
      expect(Object.keys(spanish).sort()).toEqual(Object.keys(english).sort());
      for (const [key, text] of Object.entries(english)) {
        const holes = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();
        expect(spanish[key]?.trim(), key).toBeTruthy();
        expect(holes(spanish[key]!), key).toEqual(holes(text));
      }
    }
  });
});

describe("sound", () => {
  const levels = report as Record<
    string,
    { seconds: number; bytes: number; peakDb: number; clipped: number }
  >;

  it("registers every required sound with a measured, unclipped, small file", () => {
    expect(new Set(SOUND_IDS)).toEqual(
      new Set([
        "dice",
        "card",
        "wood",
        "city",
        "robber",
        "coins",
        "turn",
        "award",
        "victory",
        "error",
        "sea",
      ]),
    );
    for (const id of SOUND_IDS) {
      const row = levels[id];
      expect(row, id).toBeDefined();
      expect(row!.clipped, id).toBe(0);
      expect(row!.peakDb, id).toBeLessThanOrEqual(-0.9);
      expect(row!.bytes, id).toBeLessThan(110_000);
      expect(row!.seconds, id).toBeLessThan(id === "sea" ? 10 : 2.5);
    }
    expect(SOUNDS.sea.category).toBe("ambience");
  });

  it("keeps ambience off by default and honors mute and category volume", () => {
    expect(gainFor("sea", DEFAULT_SETTINGS)).toBe(0);
    expect(gainFor("dice", DEFAULT_SETTINGS)).toBeGreaterThan(0);
    expect(gainFor("dice", { ...DEFAULT_SETTINGS, muted: true })).toBe(0);
    expect(
      gainFor("error", {
        ...DEFAULT_SETTINGS,
        volume: { ...DEFAULT_SETTINGS.volume, interface: 0 },
      }),
    ).toBe(0);
  });

  it("repairs malformed stored settings", () => {
    expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
    const fixed = parseSettings(
      JSON.stringify({ muted: "yes", volume: { effects: 7, ambience: -1 } }),
    );
    expect(fixed.muted).toBe(false);
    expect(fixed.volume.effects).toBe(1);
    expect(fixed.volume.ambience).toBe(0);
  });
});

describe("interface components", () => {
  it("steps counts within bounds by button and by arrow key", () => {
    const onChange = vi.fn();
    render(<Stepper name="Brick" value={0} max={2} onChange={onChange} />);
    expect(
      (screen.getByRole("button", { name: "One fewer Brick" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "One more Brick" }));
    expect(onChange).toHaveBeenLastCalledWith(1);
    cleanup();
    // From the middle of the range, each key moves the count; the ends clamp.
    const keys = vi.fn();
    render(<Stepper name="Ore" value={2} min={0} max={4} onChange={keys} />);
    const spin = screen.getByRole("spinbutton");
    for (const [key, expected] of [
      ["ArrowUp", 3],
      ["ArrowRight", 3],
      ["ArrowDown", 1],
      ["ArrowLeft", 1],
      ["Home", 0],
      ["End", 4],
    ] as const) {
      keys.mockClear();
      fireEvent.keyDown(spin, { key });
      expect(keys, key).toHaveBeenCalledExactlyOnceWith(expected);
    }
    keys.mockClear();
    fireEvent.keyDown(spin, { key: "a" });
    expect(keys).not.toHaveBeenCalled();
  });

  it("flips a switch and labels a player plate fully", () => {
    const onChange = vi.fn();
    render(<Toggle label="Ready" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Ready" }));
    expect(onChange).toHaveBeenCalledWith(true);
    render(
      <PlayerPlate
        name="Ana"
        color="cobalt"
        points={5}
        resources={3}
        developments={1}
        knights={2}
        road={6}
        online
        active
        host
      />,
    );
    const plate = screen.getByRole("article", { name: "Ana" });
    expect(plate.getAttribute("aria-current")).toBe("true");
    expect(within(plate).getByLabelText("2 knights played")).toBeTruthy();
    expect(within(plate).getByText("Host")).toBeTruthy();
  });
});

describe("counts in words", () => {
  it("uses the singular for one, in English and Spanish, also in labels", () => {
    for (const [locale, words] of [
      [
        "en",
        [
          "1 point",
          "1 resource card",
          "1 development card",
          "1 knight played",
          "Your turn",
          "1 second left",
        ],
      ],
      [
        "es",
        [
          "1 punto",
          "1 carta de recurso",
          "1 carta de desarrollo",
          "1 caballero jugado",
          "Tu turno",
          "Queda 1 segundo",
        ],
      ],
    ] as const) {
      const { container, unmount } = render(
        <LocaleContext.Provider value={locale}>
          <PlayerPlate
            name="Mara"
            color="crimson"
            points={1}
            resources={1}
            developments={1}
            knights={1}
            road={1}
            online
            active
            you
          />
          <TurnTimer seconds={1} total={60} />
        </LocaleContext.Provider>,
      );
      const text = [
        container.textContent ?? "",
        ...[...container.querySelectorAll("[aria-label]")].map(
          (n) => n.getAttribute("aria-label") ?? "",
        ),
      ].join(" | ");
      for (const word of words) expect(text, locale).toContain(word);
      expect(text).not.toMatch(
        /\b1 (points|resource cards|development cards|knights|seconds|puntos|cartas|caballeros|segundos)/,
      );
      unmount();
    }
  });
});

describe("error boundary", () => {
  it("replaces a crashed tree with a translated message and a reload action", () => {
    const reload = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Broken = () => {
      throw new Error("boom");
    };
    render(
      <LocaleContext.Provider value="es">
        <ErrorBoundary onReload={reload}>
          <Broken />
        </ErrorBoundary>
      </LocaleContext.Provider>,
    );
    expect(screen.getByRole("alert").textContent).toContain(MESSAGES.es["error.title"]);
    fireEvent.click(screen.getByRole("button", { name: MESSAGES.es["error.reload"] }));
    expect(reload).toHaveBeenCalled();
  });
});

describe("App and Studio", () => {
  it("renders the production entry", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: MESSAGES.en["app.title"] })).toBeTruthy();
  });

  it.each(["board", "terrain", "pieces", "cards", "components", "sound"])(
    "renders the %s section",
    async (section) => {
      window.location.hash = `#${section}`;
      render(<Studio />);
      await act(async () => {});
      expect(screen.getByRole("navigation", { name: "Studio sections" })).toBeTruthy();
      expect(screen.getByRole("link", { current: "page" }).getAttribute("href")).toBe(
        `#${section}`,
      );
      fireEvent.click(screen.getByRole("button", { name: "ES" }));
      expect(screen.getByRole("heading", { name: "Estudio de la isla" })).toBeTruthy();
    },
  );
});
