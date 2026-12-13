import { addressInput, checkButton, expect, hasHorizontalScroll, headlineNumber, overflowingElements, scan, summaryCard, test } from "./fixtures";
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

// BUG (NOTE), src/lib/sellable.ts:83-87 (formatUsd): the short form starts at 1,000,000, but the test is made before
// rounding. A total between $999,999.50 and $999,999.99 is rounded up and printed in full, "$1,000,000": ten characters,
// the longest figure the screen can show. At 360 px, where the two numbers sit side by side in 132 px columns, it needs
// 137 px and breaks in the middle of the number. Fix: `if (abs >= 999_999.5)` for the short form ("$1M").
test("a paper value a few cents under a million is written short too, and stays on one line at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const answer = {
    address: W.solOnly,
    summary: { paperUsd: 999_999.7, sellableUsd: 999_999.6, keepRatio: 1, counts: { easy: 1, thin: 0, hard: 0, none: 0, blocked: 0 } },
    holdings: [],
    tokensFound: 0,
    tokensShown: 0,
    emptyAccounts: 0,
    nftLike: 0,
    dataMode: "keyless",
    asOf: new Date().toISOString(),
  };
  await page.route("**/api/scan?**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(answer) }));
  await page.goto("/");
  await addressInput(page).fill(W.solOnly);
  await checkButton(page).click();
  const paper = headlineNumber(page, "Paper value");
  await expect(paper).toBeVisible();
  const lines = await paper.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines, "lines the paper value takes").toBe(1);
  await expect(paper).toHaveText("$1M");
});
