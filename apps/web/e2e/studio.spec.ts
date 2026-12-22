import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

const SECTIONS = ["board", "terrain", "pieces", "cards", "components", "sound"] as const;
const SIZES = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function open(page: Page, section: string) {
  await page.goto(`/studio#${section}`);
  await expect(page.getByRole("navigation", { name: "Studio sections" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(section, "i") })).toHaveAttribute(
    "aria-current",
    "page",
  );
}

for (const viewport of SIZES) {
  test(`every section is clean and fits at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize(viewport);
    for (const section of SECTIONS) {
      await open(page, section);
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, section).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
}

for (const section of SECTIONS) {
  test(`the ${section} section passes automated accessibility checks`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, section);
    await page.waitForTimeout(400);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const summary = results.violations.map(
      (v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`,
    );
    expect(summary).toEqual([]);
  });
}

test("a legal place can be chosen and confirmed with the keyboard alone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "board");
  await page.getByLabel("Show targets").selectOption("robber");
  const targets = page.locator("[data-target]");
  await expect(targets.first()).toBeAttached();
  // Tab moves through the controls; the targets are a single stop in the board.
  await page.locator("[data-target][tabindex='0']").focus();
  const first = await page.evaluate(() => document.activeElement?.getAttribute("data-target"));
  await page.keyboard.press("ArrowRight");
  const second = await page.evaluate(() => document.activeElement?.getAttribute("data-target"));
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await page.keyboard.press("Enter");
  await expect(page.locator(`[data-target="${second}"]`)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator(`[data-robber="${second}"]`)).toBeAttached();
});

test("dragging pans the board without choosing; a tap chooses", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "board");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByLabel("Show targets").selectOption("robber");
  const camera = page.locator(".board-camera");
  const before = await camera.evaluate((node) => getComputedStyle(node).transform);
  const target = page.locator("[data-target]").nth(4);
  const box = await target.boundingBox();
  if (!box) throw new Error("The target is not laid out.");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 25, { steps: 6 });
  await page.mouse.up();
  expect(await camera.evaluate((node) => getComputedStyle(node).transform)).not.toBe(before);
  await expect(page.locator("[data-target][aria-pressed='true']")).toHaveCount(0);
  await target.click();
  await expect(page.locator("[data-target][aria-pressed='true']")).toHaveCount(1);
});

test("the wheel zooms and the reset control restores the view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "board");
  const reset = page.getByRole("button", { name: "Reset view" });
  await expect(reset).toBeDisabled();
  const box = await page.locator(".board-viewport").boundingBox();
  if (!box) throw new Error("The board is not laid out.");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(reset).toBeDisabled();
});

test("after the opening is replayed, new pieces still land promptly", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "board");
  await page.getByRole("button", { name: "Replay opening" }).click();
  // Let the whole deal finish before playing again.
  await page.waitForTimeout(6500);
  await page.getByLabel("Show targets").selectOption("road");
  const roads = page.locator('.board [data-piece="road"]');
  const before = await roads.count();
  await page.locator("[data-target]").first().click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(roads).toHaveCount(before + 1);
  // A piece held back by the deal stays invisible for seconds; a normal drop lands well within this.
  await expect
    .poll(
      () =>
        page
          .locator(".board .piece-motion:has(> svg [data-piece])")
          .evaluateAll((nodes) =>
            Math.min(...nodes.map((node) => Number(getComputedStyle(node).opacity))),
          ),
      { timeout: 2500 },
    )
    .toBeGreaterThan(0.99);
});

/*
 * Visual regression with a fixed seed and frozen motion. Rendering differs between
 * operating systems (fonts, anti-aliasing), so baselines are kept per platform and the
 * comparison only runs where a baseline exists. CI on Linux has none yet: see the report.
 */
const FROZEN = `*, *::before, *::after { animation: none !important; transition: none !important; }`;

for (const section of ["board", "terrain", "cards", "components"] as const) {
  test(`${section} looks as approved`, async ({ page }, info) => {
    const baseline = info.snapshotPath(`${section}.png`);
    test.skip(
      !existsSync(baseline) && !info.config.updateSnapshots.includes("all"),
      "no baseline for this platform",
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, section);
    await page.addStyleTag({ content: FROZEN });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    await expect(page).toHaveScreenshot(`${section}.png`, { maxDiffPixelRatio: 0.01 });
  });
}

for (const name of ["Open dialog", "Open sheet"]) {
  test(`"${name}" shows an accessible, focus-trapping overlay`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "components");
    const trigger = page.getByRole("button", { name });
    await trigger.click();
    const overlay = page.getByRole("dialog");
    await expect(overlay).toBeVisible();
    await expect(overlay).toContainText(/./);
    const results = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    // Focus stays inside while it is open and returns to the trigger after Escape.
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    expect(await overlay.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(overlay).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}

test("hands look as approved", async ({ page }, info) => {
  const baseline = info.snapshotPath("hands.png");
  test.skip(
    !existsSync(baseline) && !info.config.updateSnapshots.includes("all"),
    "no baseline for this platform",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "cards");
  await page.addStyleTag({ content: FROZEN });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await expect(page.locator(".hands")).toHaveScreenshot("hands.png", { maxDiffPixelRatio: 0.01 });
});
