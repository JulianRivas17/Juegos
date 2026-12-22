/** Hands of 0, 3, 10 and 26 cards stay readable: geometry, not only a picture. */
import { expect, test } from "@playwright/test";

for (const width of [390, 768, 1440]) {
  test(`hands are readable at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/studio#cards");
    const hands = page.locator(".hand-demo");
    await expect(hands).toHaveCount(4);
    await expect(hands.nth(0).getByText(/No cards|Todavía/)).toBeVisible();
    for (const index of [1, 2, 3]) {
      await hands.nth(index).scrollIntoViewIfNeeded();
      const report = await hands.nth(index).evaluate((demo) => {
        const groups = [...demo.querySelectorAll(".hand-group")];
        return groups.map((group, i) => {
          const card = group.querySelector(".hand-card:last-of-type") as HTMLElement;
          const box = card.getBoundingClientRect();
          const art = card.querySelector(".card-art")?.getBoundingClientRect();
          const title = card.querySelector(".card-title")?.getBoundingClientRect();
          const count = group.querySelector(".hand-count")?.getBoundingClientRect() ?? null;
          const next = groups[i + 1]
            ?.querySelector(".hand-card:last-of-type")
            ?.getBoundingClientRect();
          const visible =
            next && Math.abs(next.top - box.top) < box.height / 2
              ? Math.min(box.width, next.left - box.left)
              : box.width;
          const hit = (r: DOMRect) =>
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return {
            width: box.width,
            radius: parseFloat(getComputedStyle(card).borderTopLeftRadius) / box.width,
            art: art ? (art.width * art.height) / (box.width * box.height) : 0,
            titleInside: title ? title.right <= box.right + 1 && title.left >= box.left - 1 : false,
            visible,
            countShown: count === null || (count.top >= 0 && group.contains(hit(count))),
            titleShown: title ? group.contains(hit(title)) : false,
          };
        });
      });
      expect(report.length, `hand ${index}`).toBeGreaterThan(0);
      for (const [g, group] of report.entries()) {
        const where = `hand ${index} group ${g} at ${width}`;
        expect(group.width, where).toBeGreaterThanOrEqual(60);
        expect(group.radius, where).toBeGreaterThan(0.04);
        expect(group.radius, where).toBeLessThan(0.11);
        expect(group.art, where).toBeGreaterThan(0.35);
        expect(group.visible, where).toBeGreaterThanOrEqual(56);
        expect({ inside: group.titleInside, shown: group.titleShown }, where).toEqual({
          inside: true,
          shown: true,
        });
        expect(group.countShown, where).toBe(true);
      }
    }
    // The largest hand uses the width it has rather than piling up in the middle.
    const spread = await hands.nth(3).evaluate((demo) => {
      const boxes = [...demo.querySelectorAll(".hand-group")].map((g) => g.getBoundingClientRect());
      const own = demo.getBoundingClientRect();
      return (
        (Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left))) / own.width
      );
    });
    expect(spread).toBeGreaterThan(0.7);
  });
}
