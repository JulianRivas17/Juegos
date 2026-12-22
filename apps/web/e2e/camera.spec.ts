/** Pan, zoom and target presses with real mouse and touch input. */
import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";

async function openBoard(page: Page, targets = "robber") {
  await page.goto("/studio#board");
  await expect(page.locator(".board")).toBeVisible();
  await page.getByLabel("Show targets").selectOption(targets);
  await expect(page.locator("[data-target]").first()).toBeAttached();
}

const transform = (page: Page) =>
  page.locator(".board-camera").evaluate((node) => getComputedStyle(node).transform);

async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Not laid out.");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function touch(
  cdp: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  points: { x: number; y: number }[],
) {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map((point, id) => ({ ...point, id })),
  });
}

async function touchDrag(cdp: CDPSession, from: { x: number; y: number }, dx: number, dy: number) {
  await touch(cdp, "touchStart", [from]);
  for (let step = 1; step <= 8; step++) {
    await touch(cdp, "touchMove", [{ x: from.x + (dx * step) / 8, y: from.y + (dy * step) / 8 }]);
  }
  await touch(cdp, "touchEnd", []);
}

async function tap(cdp: CDPSession, at: { x: number; y: number }) {
  await touch(cdp, "touchStart", [at]);
  await touch(cdp, "touchEnd", []);
}

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("the first tap after a touch pan still chooses", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Zoom in" }).click();
    const cdp = await page.context().newCDPSession(page);
    const viewport = await center(page.locator(".board-viewport"));
    await touchDrag(cdp, viewport, 40, 30);
    await tap(cdp, await center(page.locator("[data-target]").nth(9)));
    await expect(page.locator("[data-target][aria-pressed='true']")).toHaveCount(1);
  });

  test("the first tap after a pinch still chooses", async ({ page }) => {
    await openBoard(page);
    const cdp = await page.context().newCDPSession(page);
    const { x, y } = await center(page.locator(".board-viewport"));
    await touch(cdp, "touchStart", [
      { x: x - 30, y },
      { x: x + 30, y },
    ]);
    for (let step = 1; step <= 6; step++) {
      await touch(cdp, "touchMove", [
        { x: x - 30 - step * 8, y },
        { x: x + 30 + step * 8, y },
      ]);
    }
    await touch(cdp, "touchEnd", []);
    await tap(cdp, await center(page.locator("[data-target]").nth(9)));
    await expect(page.locator("[data-target][aria-pressed='true']")).toHaveCount(1);
  });

  test("the first tap after a cancelled touch still chooses", async ({ page }) => {
    await openBoard(page);
    const cdp = await page.context().newCDPSession(page);
    const viewport = await center(page.locator(".board-viewport"));
    await touch(cdp, "touchStart", [viewport]);
    await touch(cdp, "touchMove", [{ x: viewport.x + 30, y: viewport.y + 30 }]);
    await touch(cdp, "touchCancel", []);
    await tap(cdp, await center(page.locator("[data-target]").nth(9)));
    await expect(page.locator("[data-target][aria-pressed='true']")).toHaveCount(1);
  });
});

test.describe("mouse", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a press released outside the board ends the gesture", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Zoom in" }).click();
    const box = await page.locator(".board-viewport").boundingBox();
    if (!box) throw new Error("Not laid out.");
    // Press just inside the right edge, leave the board and release over the rail.
    await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    const before = await transform(page);
    // Hovering back with no button held must not pan.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3, { steps: 6 });
    expect(await transform(page)).toBe(before);
  });

  test("pressing a target does not move the board before release", async ({ page }) => {
    await openBoard(page);
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    const view = await page.locator(".board-viewport").boundingBox();
    if (!view) throw new Error("Not laid out.");
    // A target visible near the edge of the view, where reveal() would recenter.
    const near = await page.locator("[data-target]").evaluateAll(
      (nodes, frame) =>
        nodes.findIndex((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          const cx = x + width / 2;
          const cy = y + height / 2;
          const inside =
            cx > frame.x + 20 &&
            cx < frame.x + frame.width - 20 &&
            cy > frame.y + 20 &&
            cy < frame.y + frame.height - 20;
          const edge = cx < frame.x + frame.width * 0.15 || cx > frame.x + frame.width * 0.85;
          return inside && edge;
        }),
      view,
    );
    expect(near).toBeGreaterThanOrEqual(0);
    const before = await transform(page);
    await page.mouse.move(
      ...(Object.values(await center(page.locator("[data-target]").nth(near))) as [number, number]),
    );
    await page.mouse.down();
    await page.waitForTimeout(150);
    expect(await transform(page)).toBe(before);
    await page.mouse.up();
  });

  test("a target pressed and then dragged does not stay pressed", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Zoom in" }).click();
    const at = await center(page.locator("[data-target]").nth(9));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 50, at.y + 30, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(".target-marker[data-pressed]")).toHaveCount(0);
  });

  test("keyboard focus on a far target never scrolls the clipped viewport", async ({ page }) => {
    await openBoard(page);
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    await page.locator("[data-target][tabindex='0']").focus();
    for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowLeft"]) {
      await page.keyboard.press(key);
    }
    const scroll = await page
      .locator(".board-viewport")
      .evaluate((node) => [node.scrollLeft, node.scrollTop]);
    expect(scroll).toEqual([0, 0]);
  });

  test("a resize while zoomed keeps the board covering its frame", async ({ page }) => {
    await openBoard(page);
    const box = await page.locator(".board-viewport").boundingBox();
    if (!box) throw new Error("Not laid out.");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -1500);
    // Pan as far right as the bounds allow.
    await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 10, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.setViewportSize({ width: 800, height: 700 });
    await page.waitForTimeout(400);
    const fits = await page.evaluate(() => {
      const frame = document.querySelector(".board-viewport")?.getBoundingClientRect();
      const camera = document.querySelector(".board-camera")?.getBoundingClientRect();
      if (!frame || !camera) return false;
      return (
        camera.right >= frame.right - 1 &&
        camera.left <= frame.left + 1 &&
        camera.bottom >= frame.bottom - 1
      );
    });
    expect(fits).toBe(true);
  });
});
