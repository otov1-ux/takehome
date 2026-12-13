import type { Locator, Page } from "@playwright/test";
import { addressInput, allRows, checkButton, detail, expect, hasHorizontalScroll, headlineNumber, headlineSentence, noPriceGroup, overflowingElements, results, row, rowAmounts, rowChip, rowToggle, scan, summaryCard, test } from "./fixtures";
import { M, W } from "./scenarios.mjs";

// Token names, symbols and icons are written by whoever created the token, and balances and prices can be
// anything. None of it may break the page, pass for something it is not, or widen the screen.

const BAD_TEXT = /NaN|Infinity|undefined|\bnull\b|\[object /;
const WIDTHS = [320, 390, 768, 1280];
/** Characters that change the direction text is drawn in. */
const DIRECTION_MARKS = /[‎‏‪-‮⁦-⁩]/;

// W.hostileText: 16 tokens of 1,000 at $1 into $1,000,000 pools: $1,000 on paper, 1000 / (1 + 1500/1e6) = $998.50
// sellable ("$999": whole dollars from $100 up), Easy to sell. They keep their account order, above 1 SOL ($150).
// Three more have no usable price and sit in the collapsed group.
const TEXT_ROW = { html: 0, long: 1, longWords: 2, emoji: 3, arabic: 4, hebrew: 5, rlo: 6, imgJs: 7, imgData: 8, img404: 9, imgHttp: 10, imgHttpx: 11, imgRelative: 12, imgLocal: 13, emptyText: 14, whitespace: 15 };

const symbolOf = (r: Locator) => rowToggle(r).locator("> span.min-w-0 > span").nth(0);
const nameOf = (r: Locator) => rowToggle(r).locator("> span.min-w-0 > span").nth(1);
const deadRow = (page: Page, text: string) => noPriceGroup(page).locator("li").filter({ hasText: text });

/** Where the two headline numbers' text actually ends up, in page pixels. */
async function headlineBoxes(page: Page) {
  return summaryCard(page).evaluate((card) => {
    const textBox = (p: Element) => {
      const range = document.createRange();
      range.selectNodeContents(p);
      const r = range.getBoundingClientRect();
      return { left: r.left, right: r.right };
    };
    const [paper, sellable] = Array.from(card.querySelectorAll("p.tabular-nums"));
    const cardBox = card.getBoundingClientRect();
    return { paper: textBox(paper), sellable: textBox(sellable), cardLeft: cardBox.left, cardRight: cardBox.right };
  });
}

test.describe("hostile token text", () => {
  test("HTML and script in a name or symbol are shown as text and never run", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await scan(page, W.hostileText);
    const r = allRows(page).nth(TEXT_ROW.html);
    // Symbols are cut at 24 characters: the 25-character payload loses its last one.
    await expect(symbolOf(r)).toHaveText("<script>alert(1)</script");
    await expect(nameOf(r)).toHaveText('<img src=x onerror="window.__xss=1"><b>bold</b>');

    // Nothing from the payloads became an element.
    await expect(results(page).locator("script, b, img[src='x'], svg")).toHaveCount(0);
    await rowToggle(r).click();
    await expect(r.getByText(M.hHtml)).toBeVisible();
    await expect(results(page).locator("script, b, img[src='x'], svg")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(dialogs).toEqual([]);
  });

  test("an icon URL that is not https with a real host name, or that 404s, falls back to initials", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.hostileText);
    for (const key of ["imgJs", "imgData", "img404", "imgHttp", "imgHttpx", "imgRelative", "imgLocal"] as const) {
      const r = allRows(page).nth(TEXT_ROW[key]);
      await expect(r.locator("img"), `${key}: no <img> left`).toHaveCount(0);
      await expect(rowToggle(r).locator("> span").first(), `${key}: initials`).toHaveText("IM");
    }
    // Every icon that is on screen was loaded over https.
    const sources = await results(page).locator("img").evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src));
    for (const src of sources) expect(src).toMatch(/^https:\/\//);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("the API passes on only https icon URLs with a real host name: no other scheme, no address on this machine", async ({ request }) => {
    const json = await (await request.get(`/api/scan?address=${W.hostileText}`)).json();
    const image = (mint: string) => (json.holdings as { mint: string; image: string | null }[]).find((h) => h.mint === mint)?.image;
    for (const mint of [M.hImgJs, M.hImgData, M.hImgHttp, M.hImgHttpx, M.hImgRelative, M.hImgLocal]) expect(image(mint), mint).toBeNull();
    expect(image(M.hImg404)).toMatch(/^https:\/\/icons\.test\//); // a well-formed URL; that it 404s is for the browser to find out
    const images = (json.holdings as { image: string | null }[]).map((h) => h.image).filter(Boolean) as string[];
    for (const src of images) expect(src).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//);
  });

  test("300-character names and symbols are cut to 60 and 24 characters and never widen the page", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await scan(page, W.hostileText);
      expect(await hasHorizontalScroll(page), `horizontal scroll at ${width}px`).toBe(false);
      expect(await overflowingElements(page), `elements off screen at ${width}px`).toEqual([]);
      await expect(symbolOf(allRows(page).nth(TEXT_ROW.long))).toHaveText("W".repeat(24));
      await expect(nameOf(allRows(page).nth(TEXT_ROW.long))).toHaveText("M".repeat(60));
      await expect(nameOf(allRows(page).nth(TEXT_ROW.longWords))).toHaveText("very long token name very long token name very long token na");
      for (const key of ["long", "longWords"] as const) {
        const r = allRows(page).nth(TEXT_ROW[key]);
        const box = await rowToggle(r).boundingBox();
        expect(box, `${key} row at ${width}px`).not.toBeNull();
        expect(box!.x + box!.width, `${key} row right edge at ${width}px`).toBeLessThanOrEqual(width);
        expect(box!.height, `${key} row height at ${width}px`).toBeLessThan(90);
        // The amounts are still fully on screen, and not squeezed out by the name.
        const amounts = await rowAmounts(r).boundingBox();
        expect(amounts!.x + amounts!.width).toBeLessThanOrEqual(width);
        await expect(rowAmounts(r)).toHaveText("est. $999of $1,000");
      }
    }
  });

  test("emoji and right-to-left names render, with the amounts where they belong", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await page.setViewportSize({ width: 390, height: 900 });
    await scan(page, W.hostileText);
    await expect(symbolOf(allRows(page).nth(TEXT_ROW.emoji))).toHaveText("🚀🌕💎");
    await expect(nameOf(allRows(page).nth(TEXT_ROW.emoji))).toHaveText("🚀🌕 Moon Dog 🐶 to the 💎🙌 moon");
    await expect(symbolOf(allRows(page).nth(TEXT_ROW.arabic))).toHaveText("قمر");
    await expect(nameOf(allRows(page).nth(TEXT_ROW.arabic))).toHaveText("عملة القمر الرائعة جدا للجميع");
    await expect(symbolOf(allRows(page).nth(TEXT_ROW.hebrew))).toHaveText("ירח");
    for (const key of ["emoji", "arabic", "hebrew", "rlo", "whitespace"] as const) {
      const toggle = rowToggle(allRows(page).nth(TEXT_ROW[key]));
      const amounts = await rowAmounts(allRows(page).nth(TEXT_ROW[key])).boundingBox();
      const icon = await toggle.locator("> :first-child").boundingBox();
      // Icon on the left, amounts on the right, whatever the text direction of the name.
      expect(icon!.x, `${key}: icon on the left`).toBeLessThan(80);
      expect(amounts!.x, `${key}: amounts on the right`).toBeGreaterThan(200);
      await expect(rowAmounts(allRows(page).nth(TEXT_ROW[key]))).toHaveText("est. $999of $1,000");
    }
  });

  test("direction-override characters are removed, so 'DSU' cannot be drawn as 'USD'", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.hostileText);
    const r = allRows(page).nth(TEXT_ROW.rlo);
    await expect(symbolOf(r)).toHaveText("DSU");
    await expect(nameOf(r)).toHaveText("niocegnahcxe verified");
    expect(await rowToggle(r).evaluate((el) => el.textContent ?? "")).not.toMatch(DIRECTION_MARKS);
    const json = await (await request.get(`/api/scan?address=${W.hostileText}`)).json();
    for (const h of json.holdings as { symbol: string; name: string }[]) expect(`${h.symbol}${h.name}`).not.toMatch(DIRECTION_MARKS);
  });

  test("line breaks, tabs and zero-width characters are removed from names and symbols", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.hostileText);
    const r = allRows(page).nth(TEXT_ROW.whitespace);
    await expect(symbolOf(r)).toHaveText("ABC");
    await expect(nameOf(r)).toHaveText("line1line2zero-width");
    expect(await nameOf(r).evaluate((el) => el.textContent ?? "")).not.toMatch(/[\u0000-\u001F​-‍﻿]/);
  });

  test("a token with an empty name and symbol still gets a label", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.hostileText);
    const r = allRows(page).nth(TEXT_ROW.emptyText);
    await expect(symbolOf(r)).toHaveText("?");
    await expect(nameOf(r)).toHaveText("Unknown token");
    await expect(rowToggle(r).locator("> span").first()).toHaveText("?"); // the icon
    await expect(rowAmounts(r)).toHaveText("est. $999of $1,000");
  });

  test("nulls, non-numbers and negative numbers from the price API: no NaN, Infinity, undefined or null on screen", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.hostileText);
    await expect(noPriceGroup(page).locator("summary")).toHaveText("3 tokens with no price, or worth less than a cent");
    await noPriceGroup(page).locator("summary").click();
    await expect(page.locator("body")).not.toContainText(BAD_TEXT);

    // All nulls: listed as an unknown token with no price.
    const nulls = deadRow(page, "Unknown token");
    await rowToggle(nulls).click();
    await expect(symbolOf(nulls)).toHaveText("?");
    await expect(detail(nulls, "Price")).toHaveText("none");
    await expect(detail(nulls, "In trading pools")).toHaveText("none");
    await expect(detail(nulls, "Traded in 24 hours")).toHaveText("none");
    await expect(detail(nulls, "Balance")).toHaveText("1,000");

    // "NaN", "Infinity" and "abc" where numbers belong: treated as missing.
    const notNumbers = row(page, "NOTNUM");
    await rowToggle(notNumbers).click();
    await expect(detail(notNumbers, "Price")).toHaveText("none");
    await expect(detail(notNumbers, "In trading pools")).toHaveText("none");
    await expect(detail(notNumbers, "Traded in 24 hours")).toHaveText("none");

    // A negative price is no price: counted as $0.
    const negative = row(page, "NEG");
    await expect(rowAmounts(negative)).toHaveText("est. $0of $0");
    await expect(rowChip(negative)).toHaveText("No market");
    await rowToggle(negative).click();
    await expect(detail(negative, "Price")).toHaveText("none");

    // Every row opened in turn: still nothing broken on screen.
    const rows = allRows(page);
    for (let i = 0; i < (await rows.count()); i++) {
      await rowToggle(rows.nth(i)).click();
      await expect(rows.nth(i)).not.toContainText(BAD_TEXT);
    }

    const json = await (await request.get(`/api/scan?address=${W.hostileText}`)).json();
    for (const h of json.holdings) {
      for (const key of ["amount", "paperUsd", "sellableUsd", "keepRatio"]) expect(Number.isFinite(h[key]), `${h.symbol}.${key}`).toBe(true);
    }
    // 16 x $1,000 + 1 SOL at $150; 16 x 998.5022 + 150.00 sellable.
    expect(json.summary.paperUsd).toBeCloseTo(16_150, 6);
    expect(json.summary.sellableUsd).toBeCloseTo(16_126.036, 2);
  });

  // BUG (NOTE), src/lib/coingecko.ts:147-151 (`num`): a negative number from the price API is kept. A negative price is
  // then treated as no price, but the row's numbers read "In trading pools -$100" and "Traded in 24 hours -$5.00",
  // and with a real price and a negative volume the reason would read "about -$5.00 changed hands". A pool cannot
  // hold less than nothing: such figures are missing data. Fix: `return Number.isFinite(n) && n >= 0 ? n : null;`.
  test("a negative pool size or volume from the price API is shown as none, not as a negative dollar amount", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.hostileText);
    await noPriceGroup(page).locator("summary").click();
    const negative = row(page, "NEG");
    await rowToggle(negative).click();
    await expect(detail(negative, "In trading pools")).toHaveText("none");
    await expect(detail(negative, "Traded in 24 hours")).toHaveText("none");
  });
});

test.describe("hostile numbers", () => {
  // W.hostileNum, largest first:
  //   NBOTH  1e15 tokens at $1,000,000 = $1e21 on paper; 1e21 / (1 + 1.5e21/1e6) = $666,666.67 sellable   Hard to sell
  //   NBIG   1e15 tokens at $1         = $1e15;          1e15 / (1 + 1.5e15/1e6) = $666,666.67            Hard to sell
  //   WBTC   2 at $95,000              = $190,000;       190000 / (1 + 285000/5e8) = $189,891.76          Easy to sell
  //   NTINY  1e15 tokens at 1e-12      = $1,000;         $998.50                                           Easy to sell
  //   SOL    1 at $150                 = $150;           $150.00
  //   NSCI   1,000 at $0.0000001       = $0.0001   and   NDUST  0.000001 at 1e-12: under a cent, in the collapsed group
  //   sellable in all: $1,524,373.59 = "$1.52M". Paper is past what is written out: "$999T+".
  test("a balance of 1e15 and a price of 1e-12: no NaN, Infinity or undefined anywhere, row by row", async ({ page, request }) => {
    await scan(page, W.hostileNum);
    await expect(page.locator("body")).not.toContainText(BAD_TEXT);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$999T+");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$1.52M");
    await expect(headlineSentence(page)).toHaveText(
      "Less than 1% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $999T+. 2 tokens are in markets too small to take them at their price.",
    );
    await expect(noPriceGroup(page).locator("summary")).toHaveText("2 tokens with no price, or worth less than a cent");
    await noPriceGroup(page).locator("summary").click();
    const rows = allRows(page);
    await expect(rows).toHaveCount(7);
    for (let i = 0; i < 7; i++) {
      await rowToggle(rows.nth(i)).click();
      await expect(rows.nth(i)).not.toContainText(BAD_TEXT);
    }

    const tiny = row(page, "NTINY");
    await expect(rowAmounts(tiny)).toHaveText("est. $999of $1,000");
    await expect(rowChip(tiny)).toHaveText("Easy to sell");
    await rowToggle(tiny).click();
    // One thousand trillion tokens, written short.
    await expect(detail(tiny, "Balance")).toHaveText(/^1,?000T$/);
    await expect(detail(tiny, "Price")).toHaveText("$0.000000000001");

    const big = row(page, "NBIG");
    await expect(rowAmounts(big)).toHaveText("est. $666,667of $999T+");
    // A market of $1,000,000 against a holding of a thousand trillion dollars: a sale would keep almost nothing.
    await expect(rowChip(big)).toHaveText("Almost no market");
    const both = row(page, "NBOTH");
    await expect(rowAmounts(both)).toHaveText("est. $666,667of $999T+");
    await expect(rowChip(both)).toHaveText("Almost no market");

    const json = await (await request.get(`/api/scan?address=${W.hostileNum}`)).json();
    for (const h of json.holdings) {
      for (const key of ["amount", "paperUsd", "sellableUsd", "keepRatio", "priceUsd"]) expect(Number.isFinite(h[key]), `${h.symbol}.${key}`).toBe(true);
    }
    expect(json.summary.sellableUsd).toBeCloseTo(1_524_373.59, 0);
  });

  for (const [symbol, why, written] of [
    ["WBTC", "a $95,000 price", "$95,000.00"],
    ["NSCI", "a $0.0000001 price", "$0.0000001"],
    ["NTINY", "a 1e-12 price", "$0.000000000001"],
  ] as const) {
    test(`${why} is written out, not shown in exponent notation`, async ({ page }) => {
      await scan(page, W.hostileNum);
      await noPriceGroup(page).locator("summary").click();
      const r = row(page, symbol);
      await rowToggle(r).click();
      await expect(detail(r, "Price")).toHaveText(written);
    });
  }

  test("a wrapped bitcoin: two tokens at $95,000 read as $190,000 in a deep market", async ({ page }) => {
    await scan(page, W.hostileNum);
    const r = row(page, "WBTC");
    await expect(rowAmounts(r)).toHaveText("est. $189,892of $190,000");
    await expect(rowChip(r)).toHaveText("Easy to sell");
  });

  test("a tiny balance is not shown as 0", async ({ page }) => {
    await scan(page, W.hostileNum);
    await noPriceGroup(page).locator("summary").click();
    const dust = row(page, "NDUST");
    await rowToggle(dust).click();
    await expect(detail(dust, "Balance")).toHaveText("0.000001");
  });

  // 320 to 430 px are in phone-layout.spec.ts.
  for (const width of [768, 1280]) {
    test(`absurd values do not make the page scroll sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await scan(page, W.hostileNum);
      expect(await hasHorizontalScroll(page)).toBe(false);
      expect(await overflowingElements(page)).toEqual([]);
    });
  }
});

test.describe("large but realistic values", () => {
  // The app's own example case, scaled up: spam with a made-up price of $0.25, a balance of 5,000,000,000 and
  // $0.30 in its pools. Paper value $1,250,000,001.50 (with 0.01 SOL), sellable $1.50.
  test("a $1.25 billion fake-priced token: the numbers are right", async ({ page }) => {
    await scan(page, W.bigFake);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$1.25B");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$1.50");
    await expect(headlineSentence(page)).toHaveText(
      "Less than 1% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1.25B. 1 token has no price, or no market behind its price.",
    );
    const claim = row(page, "CLAIM");
    await expect(rowAmounts(claim)).toHaveText("est. $0of $1.25B");
    await expect(rowChip(claim)).toHaveText("No market");
    await rowToggle(claim).click();
    await expect(detail(claim, "Balance")).toHaveText("5B");
    await expect(detail(claim, "Price")).toHaveText("$0.25");
    await expect(detail(claim, "In trading pools")).toHaveText("$0.30");
    await expect(detail(claim, "Traded in 24 hours")).toHaveText("$0");
  });

  // 320 to 430 px are in phone-layout.spec.ts.
  test("a $1.25 billion paper value fits at 768px and 1280px", async ({ page }) => {
    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await scan(page, W.bigFake);
      const b = await headlineBoxes(page);
      expect(b.paper.right, `${width}px: paper value ends before the sellable value starts`).toBeLessThanOrEqual(b.sellable.left);
      expect(b.sellable.right, `${width}px: sellable value stays inside the card`).toBeLessThanOrEqual(b.cardRight);
      expect(await hasHorizontalScroll(page)).toBe(false);
    }
  });

  // A real, large position: 1 SOL ($150) + 12,345,678 BLUE at $1 into a $900,000,000 pool.
  //   paper 12,345,828 = "$12.35M";  BLUE sells for 12,345,678 / (1 + 18,518,517/9e8) = 12,096,773, kept 97.98%: Thin market
  //   sellable 12,096,923 = "$12.1M";  98%;  gap 248,905
  test("a $12 million wallet: the numbers are right and fit at every width", async ({ page }) => {
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await scan(page, W.whale);
      await expect(headlineNumber(page, "Paper value")).toHaveText("$12.35M");
      await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$12.1M");
      await expect(headlineSentence(page)).toHaveText(
        "About 98% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $248,905. 1 token is in a market too small to take it at its price.",
      );
      const b = await headlineBoxes(page);
      if (width >= 360) expect(b.paper.right, `${width}px: no collision`).toBeLessThanOrEqual(b.sellable.left);
      expect(b.sellable.right, `${width}px: inside the card`).toBeLessThanOrEqual(b.cardRight);
      expect(b.paper.right, `${width}px: inside the card`).toBeLessThanOrEqual(b.cardRight);
      expect(await hasHorizontalScroll(page)).toBe(false);
      expect(await overflowingElements(page)).toEqual([]);
    }
    const blue = row(page, "BLUE");
    await expect(rowAmounts(blue)).toHaveText("est. $12.1Mof $12.35M");
    await expect(rowChip(blue)).toHaveText("Thin market");
  });
});

test.describe("wrong JSON types from the price API", () => {
  // Round 1: a symbol that arrived as a number crashed the page ("a.symbol.replace is not a function").
  test("a numeric symbol does not take the page down: the token is listed without a name", async ({ page }) => {
    await page.goto("/");
    await addressInput(page).fill(W.badTypes);
    await checkButton(page).click();
    await expect(summaryCard(page)).toBeVisible();
    await expect(page.getByText("This page couldn’t load")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "How much of your Solana wallet could you actually sell?" })).toHaveCount(1);
    // 1,000 tokens at $1 and 1 SOL.
    const r = allRows(page).nth(0);
    await expect(symbolOf(r)).toHaveText("?");
    await expect(nameOf(r)).toHaveText("Unknown token");
    await expect(rowAmounts(r)).toHaveText("est. $999of $1,000");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$1,150");
  });
});
