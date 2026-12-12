import { expect, hasHorizontalScroll, headlineNumber, overflowingElements, scan, summaryCard, test } from "./fixtures";
import { W } from "./scenarios.mjs";

// A token with a made-up price and a huge balance is this app's headline case, and it used to run the
// "Paper value" number into the "Sellable now" number on a phone. Dollar amounts from a million up are now
// written short ("$1.25B"), and below 360 px the two numbers sit one above the other.
// W.bigFake: 0.01 SOL ($1.50) + 5,000,000,000 SPAM at a made-up $0.25 with nothing in its pools.
// W.hostileNum: balances and prices at the edge of what a number can hold.

/** True when the text of an element is wider than the element itself. */
const spills = (el: Element) => el.scrollWidth > el.clientWidth + 1;

for (const width of [320, 360, 390, 430]) {
  test(`a paper value of $1.25 billion fits the card at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await scan(page, W.bigFake);
    const paper = headlineNumber(page, "Paper value");
    const sellable = headlineNumber(page, "Sellable now (est.)");
    await expect(paper).toHaveText("$1.25B");
    await expect(sellable).toHaveText("$1.50");
    expect(await paper.evaluate(spills)).toBe(false);
    expect(await sellable.evaluate(spills)).toBe(false);
    const a = await paper.boundingBox();
    const b = await sellable.boundingBox();
    if (!a || !b) throw new Error("headline numbers are not on screen");
    if (width < 360) {
      expect(b.y).toBeGreaterThanOrEqual(a.y + a.height); // one above the other
    } else {
      expect(Math.abs(a.y - b.y)).toBeLessThan(1); // side by side, on one line
      expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    }
    expect(await hasHorizontalScroll(page)).toBe(false);
    expect(await overflowingElements(page)).toEqual([]);
  });

  test(`numbers at the edge of what can be shown do not push the page sideways at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await scan(page, W.hostileNum);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$999T+");
    await expect(summaryCard(page)).toContainText("would lose roughly $999T+");
    expect(await hasHorizontalScroll(page)).toBe(false);
    expect(await overflowingElements(page)).toEqual([]);
  });
}
