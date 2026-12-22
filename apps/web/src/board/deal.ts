/**
 * The opening deal, played with the Web Animations API on the elements already on the
 * board: tiles fall in spiral order, then the tokens, the pieces and the robber. Nothing is
 * re-rendered or remounted, and every animation is a transform or opacity the compositor runs.
 */

export const TILE_STEP_MS = 80;
export const TOKEN_START_MS = 1900;
export const TOKEN_STEP_MS = 75;
export const PIECE_START_MS = 3400;
export const PIECE_STEP_MS = 90;
export const ROBBER_START_MS = PIECE_START_MS + 1200;
export const DIM_START_MS = PIECE_START_MS + 1900;
/** From the first tile to the robber settling. */
export const DEAL_MS = PIECE_START_MS + 2600;

const SETTLE = "cubic-bezier(0.3, 1.25, 0.5, 1)";
const BOUNCE = "cubic-bezier(0.34, 1.56, 0.64, 1)";

const order = (node: Element, name: string) => Number(node.getAttribute(name) ?? 0);

/** Animations start in waves this long apart: every start or end changes the layer tree. */
const WAVE_MS = 250;

/**
 * Starts the deal inside `root` and returns a function that stops it. Each element waits
 * hidden by a plain inline opacity; its animation is created with the wave it belongs to, so
 * only a few elements are composited layers at a time and the layer tree changes rarely.
 */
export function playDeal(root: HTMLElement): () => void {
  const animations: Animation[] = [];
  const timers: number[] = [];
  // Inline opacity each element had before the deal, restored when it starts to move.
  const hidden = new Map<HTMLElement | SVGElement, string>();
  const run = (node: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    if (typeof node.animate !== "function") return;
    const element = node as HTMLElement | SVGElement;
    const { delay = 0, ...timing } = options;
    const previous = element.style.opacity;
    if (!timing.composite) {
      if (!hidden.has(element)) hidden.set(element, previous);
      element.style.opacity = "0";
    }
    const wave = Math.floor(delay / WAVE_MS) * WAVE_MS;
    timers.push(
      window.setTimeout(() => {
        animations.push(
          element.animate(keyframes, { ...timing, delay: delay - wave, fill: "backwards" }),
        );
        if (!timing.composite) element.style.opacity = hidden.get(element) ?? "";
      }, wave),
    );
  };
  for (const node of root.querySelectorAll("[data-deal-tile]")) {
    run(
      node,
      [
        { opacity: 0, transform: "translateY(-45%) scale(1.12)" },
        { opacity: 1, transform: "none" },
      ],
      { delay: order(node, "data-deal-tile") * TILE_STEP_MS, duration: 600, easing: SETTLE },
    );
  }
  for (const node of root.querySelectorAll("[data-deal-token]")) {
    run(
      node,
      [
        { opacity: 0, transform: "translateY(-70px) scale(1.3)" },
        { opacity: 1, transform: "none" },
      ],
      {
        delay: TOKEN_START_MS + order(node, "data-deal-token") * TOKEN_STEP_MS,
        duration: 520,
        easing: BOUNCE,
      },
    );
  }
  for (const node of root.querySelectorAll("[data-deal-piece]")) {
    run(
      node,
      [
        { opacity: 0, transform: "translateY(-55%)" },
        { opacity: 1, transform: "none" },
      ],
      {
        delay: PIECE_START_MS + order(node, "data-deal-piece") * PIECE_STEP_MS,
        duration: 520,
        easing: BOUNCE,
      },
    );
  }
  for (const node of root.querySelectorAll("[data-deal-robber]")) {
    // Added on top of the transform that places the robber on its hex.
    run(node, [{ transform: "translateY(-70%)" }, { transform: "translateY(0)" }], {
      delay: ROBBER_START_MS,
      duration: 950,
      easing: "cubic-bezier(0.45, 0, 0.3, 1)",
      composite: "add",
    });
    run(node, [{ opacity: 0 }, { opacity: 1 }], { delay: ROBBER_START_MS, duration: 300 });
  }
  for (const node of root.querySelectorAll("[data-deal-dim]")) {
    run(node, [{ opacity: 0 }, { opacity: 0.34 }], { delay: DIM_START_MS, duration: 500 });
  }
  return () => {
    timers.forEach((timer) => window.clearTimeout(timer));
    animations.forEach((animation) => animation.cancel());
    hidden.forEach((previous, element) => (element.style.opacity = previous));
  };
}
