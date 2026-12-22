/** The opening deal and the phone layout switch keep the board's pieces in place. */
import { expect, test, type Page } from "@playwright/test";

const DEAL_MS = 6500;

async function openBoard(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/studio#board");
  await expect(page.locator(".board [data-piece]").first()).toBeAttached();
  await page.waitForTimeout(1500);
}

/** Every animated or deal-related element ends where it belongs: opaque, untransformed, still. */
async function settledEverywhere(page: Page) {
  return page.evaluate(() => {
    const nodes = [
      ...document.querySelectorAll(
        ".board .deal-row, .board [data-deal-tile], .board [data-deal-token], .board [data-deal-piece]",
      ),
    ] as HTMLElement[];
    const wrong = nodes.filter((node) => {
      const style = getComputedStyle(node);
      const moving = node.getAnimations().filter((a) => a.playState !== "finished").length > 0;
      const transformed = !["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(style.transform);
      return (
        Number(style.opacity) < 0.999 ||
        moving ||
        (node.classList.contains("deal-row") && transformed)
      );
    });
    return { checked: nodes.length, wrong: wrong.map((node) => node.className || node.tagName) };
  });
}

test("crossing the phone breakpoint keeps every piece and replays nothing", async ({ page }) => {
  await openBoard(page, 390);
  // Tag the current piece nodes so a remount would show up as untagged nodes.
  const count = await page.evaluate(() => {
    const pieces = [...document.querySelectorAll(".board [data-piece]")];
    pieces.forEach((node, i) => node.setAttribute("data-probe", String(i)));
    return pieces.length;
  });
  expect(count).toBeGreaterThan(0);
  for (const width of [844, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(400);
  }
  const after = await page.evaluate(() => {
    const pieces = [...document.querySelectorAll(".board [data-piece]")];
    const moving = [...document.querySelectorAll(".board .piece-motion")].filter(
      (node) => node.getAnimations({ subtree: false }).length > 0,
    ).length;
    return {
      total: pieces.length,
      tagged: pieces.filter((node) => node.hasAttribute("data-probe")).length,
      moving,
    };
  });
  expect(after).toEqual({ total: count, tagged: count, moving: 0 });
});

test("a breakpoint change in the middle of the deal still ends with everything in place", async ({
  page,
}) => {
  await openBoard(page, 390);
  await page.getByRole("button", { name: "Replay opening" }).click();
  await page.waitForTimeout(1200);
  await page.setViewportSize({ width: 844, height: 844 });
  await page.waitForTimeout(DEAL_MS + 500);
  const result = await settledEverywhere(page);
  expect(result.checked).toBeGreaterThan(0);
  expect(result.wrong).toEqual([]);
});

test("a phone deal replayed mid-way leaves every row settled", async ({ page }) => {
  await openBoard(page, 390);
  await page.getByRole("button", { name: "Replay opening" }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Replay opening" }).click();
  await page.waitForTimeout(DEAL_MS + 500);
  const rows = await page.locator(".board .deal-row").count();
  expect(rows).toBeGreaterThan(0);
  const result = await settledEverywhere(page);
  expect(result.wrong).toEqual([]);
});
