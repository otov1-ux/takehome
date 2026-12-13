import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import {
  addressInput,
  allRows,
  check,
  checkButton,
  errorAlert,
  expect,
  facts,
  failedRequest,
  hasHorizontalScroll,
  headlineNumber,
  headlineSentence,
  methodNote,
  noPriceGroup,
  openRow,
  overflowingElements,
  quoteButton,
  quoteLine,
  results,
  row,
  rowAmounts,
  rowChip,
  rowToggle,
  scan,
  skeleton,
  summaryCard,
  liveQuote,
  test,
} from "./fixtures";
import { EXAMPLES, W } from "./scenarios.mjs";
import { injectWallets } from "./wallets";

const WIDTHS = [320, 390, 768, 1280];
/** Screenshots of the main states are saved here at 390 and 1280 px. Override with E2E_SCREENSHOT_DIR. */
const SHOT_DIR = process.env.E2E_SCREENSHOT_DIR ?? path.join(__dirname, ".results", "screenshots");
const SHOT_WIDTHS = [390, 1280];

// W.layout, largest first (see the table in happy-path.spec.ts for the formula):
//   FAKE   31,501.87 on paper   0 sellable        No market       QUIET    500      499.63   Thin market
//   HARD    4,500               2,117.65          Hard to sell    SOL      225      225.00   Easy to sell (1.5 SOL)
//   THIN    2,800               2,601.35          Thin market     NOPE and an unlisted token: no price, in the collapsed group
//   EASY    2,000               1,999.40          Easy to sell
//   FROZ    1,000               0 (frozen)        Can't sell
//   SPRD    1,000                 998.50          Easy to sell
//   paper 43,526.87, sellable 8,441.53 = 19%, gap 35,085.35; 3 tokens without a market, 1 that can't be sold.

async function shot(page: Page, name: string, width: number) {
  if (!SHOT_WIDTHS.includes(width)) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}-${width}.png`), fullPage: true });
}

/**
 * Elements whose own text does not fit their box: either cut off by `overflow: hidden` without an ellipsis,
 * or spilling out sideways over whatever is next to them. Text cut short on purpose with an ellipsis is not listed.
 */
async function textThatDoesNotFit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
      if (!ownText) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "inline" || cs.display === "contents") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue; // visually hidden
      if (cs.textOverflow === "ellipsis") continue;
      const sideways = el.scrollWidth > el.clientWidth + 1;
      const cutOffBelow = cs.overflowY !== "visible" && el.scrollHeight > el.clientHeight + 1;
      if (sideways || cutOffBelow) {
        out.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 40)}" needs ${el.scrollWidth}x${el.scrollHeight}, has ${el.clientWidth}x${el.clientHeight}`);
      }
    }
    return out;
  });
}

/** Text cut short with an ellipsis right now. */
async function ellipsised(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) =>
    Array.from(root.querySelectorAll<HTMLElement>("*"))
      .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
      .map((el) => (el.textContent ?? "").trim()),
  );
}

async function expectSoundLayout(page: Page, where: string) {
  expect(await hasHorizontalScroll(page), `${where}: page scrolls sideways`).toBe(false);
  expect(await overflowingElements(page), `${where}: elements outside the viewport`).toEqual([]);
  expect(await textThatDoesNotFit(page), `${where}: text that does not fit its box`).toEqual([]);
}

const height = async (l: Locator) => Math.round(((await l.boundingBox())?.height ?? 0) * 10) / 10;

/**
 * Height of everything on screen that can be pressed, as "label: px". Links and buttons that are part of a sentence
 * (drawn inline, like the data credit and "Show that token") are listed apart: a line of text is their natural size.
 */
async function pressTargets(page: Page): Promise<{ standalone: string[]; inSentence: string[] }> {
  return page.evaluate(() => {
    const standalone: string[] = [];
    const inSentence: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("button, a[href], input, summary, select, textarea"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40) || el.getAttribute("placeholder") || el.tagName;
      const entry = `${label}: ${Math.round(r.height * 10) / 10}`;
      const parent = el.parentElement;
      const hasTextBeside = parent ? Array.from(parent.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 1) : false;
      if ((el.tagName === "A" || el.tagName === "BUTTON") && parent?.tagName === "P" && hasTextBeside) inSentence.push(entry);
      else standalone.push(entry);
    }
    return { standalone, inSentence };
  });
}
const below = (entries: string[], px: number) => entries.filter((e) => Number(e.slice(e.lastIndexOf(":") + 1)) < px);

test.describe("layout at 320, 390, 768 and 1280 px", () => {
  for (const width of WIDTHS) {
    test(`${width}px: the brackets of the GeckoTerminal credit stay on the lines of the link's first and last words`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.happy);
      const gaps = await summaryCard(page)
        .getByRole("link", { name: "on-chain data provided by GeckoTerminal" })
        .evaluate((a) => {
          const middle = (r: DOMRect) => r.top + r.height / 2;
          const charRect = (node: ChildNode | null, at: "first" | "last") => {
            if (!node || node.nodeType !== Node.TEXT_NODE) return null;
            const text = node.textContent ?? "";
            const i = at === "first" ? text.indexOf("(") : text.lastIndexOf(")");
            if (i < 0) return null;
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            return range.getBoundingClientRect();
          };
          const parts = a.getClientRects();
          const open = charRect(a.previousSibling, "first");
          const close = charRect(a.nextSibling, "last");
          return {
            open: open ? Math.abs(middle(open) - middle(parts[0])) : null,
            close: close ? Math.abs(middle(close) - middle(parts[parts.length - 1])) : null,
          };
        });
      expect(gaps.open, "opening bracket found next to the link").not.toBeNull();
      expect(gaps.close, "closing bracket found next to the link").not.toBeNull();
      expect(gaps.open!, "opening bracket on the line of the link's first word").toBeLessThan(4);
      expect(gaps.close!, "closing bracket on the line of the link's last word").toBeLessThan(4);
    });

    test(`${width}px: idle, error and loading states fit`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(checkButton(page)).toBeVisible();
      await expectSoundLayout(page, "idle");
      await shot(page, "01-idle", width);

      await check(page, "this is not an address");
      await expect(errorAlert(page)).toBeVisible();
      await expectSoundLayout(page, "error");
      await shot(page, "02-error", width);

      await check(page, W.slowRpc);
      await expect(skeleton(page)).toBeVisible();
      await expectSoundLayout(page, "loading");
      await shot(page, "03-loading", width);
      await expect(summaryCard(page)).toBeVisible();
    });

    test(`${width}px: results, open rows with a live quote, holder facts and a frozen token, and the no-price group fit`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.layout);
      await expect(allRows(page)).toHaveCount(10);
      await expect(allRows(page).filter({ visible: true })).toHaveCount(8);
      await expect(headlineNumber(page, "Paper value")).toHaveText("$43,527");
      await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$8,442");
      await expect(headlineSentence(page)).toHaveText(
        "About 19% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $35,085. 3 tokens are in markets too small to take them at their price. 3 tokens have no price, or no market behind their price. 1 token can't be sold at all: frozen in this wallet. Show that token",
      );
      await expectSoundLayout(page, "results");
      await shot(page, "04-results", width);

      const thin = await openRow(page, "THIN");
      await quoteButton(thin).click();
      await expect(quoteLine(thin)).toHaveText(liveQuote("$2,640"));
      await expectSoundLayout(page, "open row with quote");
      await shot(page, "05-row-open-quote", width);

      const fake = await openRow(page, "FAKE");
      await quoteButton(fake).click();
      await expect(quoteLine(fake)).toHaveText("No buyer found: Jupiter could not find a market that would take this amount right now.");
      await expectSoundLayout(page, "open fake-price row, no buyer");
      await shot(page, "06-row-open-no-buyer", width);

      const hard = await openRow(page, "HARD"); // the row with the most reasons
      await hard.getByRole("button", { name: "25%" }).click();
      await expectSoundLayout(page, "open row with three reasons");

      const held = await openRow(page, "SPRD");
      await expect(facts(held).locator("li")).toHaveText(["Its 10 biggest holders own 12% of it.", "250,000 wallets hold it."]);
      await expectSoundLayout(page, "open row with holder facts");

      // The jump from the summary to the token that can't be sold.
      await summaryCard(page).getByRole("button", { name: "Show that token" }).click();
      const frozen = row(page, "FROZ");
      await expect(rowToggle(frozen)).toHaveAttribute("aria-expanded", "true");
      await expect(rowToggle(frozen)).toBeInViewport();
      await expectSoundLayout(page, "frozen token open");
      await shot(page, "07-frozen-token-open", width);

      await noPriceGroup(page).locator("summary").click();
      await rowToggle(row(page, "NOPE")).click();
      await methodNote(page).locator("summary").click();
      await expectSoundLayout(page, "no-price group and method note open");
      await shot(page, "08-no-price-group-open", width);
    });

    test(`${width}px: empty wallet, upstream error and wallet buttons fit`, async ({ page, consoleAllow }) => {
      consoleAllow.push(failedRequest(502));
      await page.setViewportSize({ width, height: 844 });
      await injectWallets(page, [
        { name: "Phantasm", accounts: [{ address: W.walletA }] },
        { name: "Solflair", accounts: [{ address: W.walletB }] },
      ]);
      await scan(page, W.empty);
      await expectSoundLayout(page, "empty wallet with two wallet buttons");
      await shot(page, "09-empty-wallet-and-connect-buttons", width);

      await check(page, W.rpc500);
      await expect(errorAlert(page)).toHaveText("Could not read this wallet from Solana right now. Try again in a moment.");
      await expectSoundLayout(page, "upstream error");
      await shot(page, "10-upstream-error", width);
    });

    test(`${width}px: the not-found page fits and leads back to the app`, async ({ page, consoleAllow }) => {
      consoleAllow.push(failedRequest(404));
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/no-such-page");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page doesn't exist.");
      await expectSoundLayout(page, "not found");
      await shot(page, "11-not-found", width);
      const back = page.getByRole("link", { name: "Check a wallet" });
      expect(await height(back), "link back").toBeGreaterThanOrEqual(40);
      await back.click();
      await expect(checkButton(page)).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/");
    });

    test(`${width}px: the form and the rows are at least 40 px tall`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.layout);
      expect(await height(addressInput(page)), "address field").toBeGreaterThanOrEqual(40);
      expect(await height(checkButton(page)), "Check wallet").toBeGreaterThanOrEqual(40);
      for (const toggle of await allRows(page).locator("> button[aria-expanded]").all()) {
        if (await toggle.isVisible()) expect(await height(toggle), "token row").toBeGreaterThanOrEqual(40);
      }
      expect(await height(noPriceGroup(page).locator("summary")), "no-price group toggle").toBeGreaterThanOrEqual(40);
    });

    test(`${width}px: every button, field and link is at least 24 px tall (the WCAG 2.2 minimum), with any pointer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
      await scan(page, W.layout);
      await openRow(page, "THIN");
      const targets = await pressTargets(page);
      expect(below(targets.standalone, 24)).toEqual([]);
      expect(below(targets.inSentence, 24)).toEqual([]);
    });
  }

  test("screenshots for the report: hostile names, large values, keyboard focus, phone at 320 px", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    for (const width of SHOT_WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.hostileText);
      await shot(page, "12-hostile-names", width);
      await scan(page, W.bigFake);
      await shot(page, "13-large-fake-priced-value", width);
      await scan(page, W.hostileNum);
      await rowToggle(row(page, "WBTC")).click();
      await shot(page, "14-extreme-numbers-and-price-format", width);
      await scan(page, W.layout);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await shot(page, "15-keyboard-focus-ring", width);
    }
    await page.setViewportSize({ width: 320, height: 844 });
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await scan(page, W.layout);
    await page.screenshot({ path: path.join(SHOT_DIR, "16-results-320.png"), fullPage: true });
    await scan(page, W.whale);
    await page.screenshot({ path: path.join(SHOT_DIR, "17-twelve-million-wallet-320.png"), fullPage: true });
  });

  test("ordinary token names are shown in full from 390 px up; symbols are never cut", async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.layout);
      const cut = await ellipsised(results(page));
      const symbols = ["EASY", "THIN", "HARD", "QUIET", "FAKE", "FROZ", "SPRD", "SOL"];
      expect(cut.filter((t) => symbols.includes(t)), `${width}px: symbols cut short`).toEqual([]);
      if (width >= 390) expect(cut, `${width}px: text cut short`).toEqual([]);
    }
  });

  test("from 420 px up the verdict of each row is a chip on the right", async ({ page }) => {
    for (const width of [430, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.layout);
      for (const [symbol, verdict] of [["FAKE", "No market"], ["HARD", "Hard to sell"], ["THIN", "Thin market"], ["EASY", "Easy to sell"], ["FROZ", "Can't sell"]] as const) {
        await expect(rowChip(row(page, symbol)), `${symbol} at ${width}px`).toBeVisible();
        await expect(rowChip(row(page, symbol))).toHaveText(verdict);
        // Said once, not twice: the line under the name is for narrow screens only.
        await expect(rowToggle(row(page, symbol)).getByText(verdict, { exact: true }).filter({ visible: true })).toHaveCount(1);
      }
    }
  });

  // Round 1: below 420 px the verdict was only a coloured dot.
  for (const width of [320, 360, 390]) {
    test(`${width}px: the verdict of each row is written out under its name`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.layout);
      for (const [symbol, verdict] of [["FAKE", "No market"], ["HARD", "Hard to sell"], ["THIN", "Thin market"], ["EASY", "Easy to sell"], ["FROZ", "Can't sell"]] as const) {
        const label = rowToggle(row(page, symbol)).getByText(verdict, { exact: true }).filter({ visible: true });
        await expect(label, `${symbol} at ${width}px`).toHaveCount(1);
        const box = await label.boundingBox();
        expect(box!.width).toBeGreaterThan(40);
        expect(box!.height).toBeGreaterThanOrEqual(14);
      }
    });
  }

  // Round 1: the amounts column was ragged by 3 to 8 px because the chips differed in width.
  test("1280px: the chips are one width, so the amounts line up in a column", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await scan(page, W.layout);
    const rows = await allRows(page).filter({ visible: true }).all();
    const chipWidths = new Set<number>();
    const amountEdges = new Set<number>();
    for (const r of rows) {
      const chip = await rowChip(r).boundingBox();
      const amounts = await rowAmounts(r).boundingBox();
      chipWidths.add(Math.round(chip!.width));
      amountEdges.add(Math.round(amounts!.x + amounts!.width));
    }
    expect([...chipWidths]).toHaveLength(1);
    expect([...amountEdges]).toHaveLength(1);
  });

  test("below 360 px the two headline numbers are stacked; from 360 px up they sit on one line", async ({ page }) => {
    for (const width of [320, 359, 360, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.layout);
      const paper = await headlineNumber(page, "Paper value").boundingBox();
      const sellable = await headlineNumber(page, "Sellable now (est.)").boundingBox();
      if (width < 360) expect(sellable!.y, `${width}px: stacked`).toBeGreaterThanOrEqual(paper!.y + paper!.height);
      else {
        expect(Math.round(sellable!.y), `${width}px: one line`).toBe(Math.round(paper!.y));
        expect(sellable!.x).toBeGreaterThanOrEqual(paper!.x + paper!.width);
      }
    }
  });

  // W.slowRpc: 2 SOL ($300; Jupiter pays 148 each = $296) + 5 RPCT at $1 (Jupiter pays 0.97 each = $4.85).
  // (Not W.largest: largest-check.spec.ts counts the quotes asked for its tokens.)
  test("320px: the result of the wallet-wide live check fits", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await scan(page, W.slowRpc);
    await summaryCard(page).getByRole("button", { name: "Check the 2 largest holdings with live quotes" }).click();
    await expect(summaryCard(page).getByRole("button", { name: "Checking…" })).toBeVisible();
    await expectSoundLayout(page, "live check running");
    await expect(summaryCard(page).getByText("Live quotes for the 2 largest holdings add up to")).toHaveText(
      "Live quotes for the 2 largest holdings add up to $301, against a paper value of $305. The estimate for the same holdings is $305.",
      { timeout: 15_000 },
    );
    await expectSoundLayout(page, "live check done");
  });
});

// Round 1, QA S4: on a touch screen everything a thumb has to hit is at least 40 px tall. Links and buttons that are
// part of a sentence keep the height of a line of text (at least 24 px).
const CREDIT = "Data by Coingecko API";
for (const width of [320, 360, 390, 430, 768]) {
  test.describe(`touch screen, ${width} px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });

    test("every button, field and toggle is at least 40 px tall, on the idle page, the results and an open row", async ({ page }) => {
      await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
      await page.goto("/");
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), "the test browser reports a touch screen").toBe(true);
      const idle = await pressTargets(page);
      test.info().annotations.push({ type: "idle (px)", description: JSON.stringify(idle) });
      // The data credit, which stands on a line of its own here, has a test of its own below.
      expect(below(idle.standalone.filter((e) => !e.startsWith(CREDIT)), 40), "idle").toEqual([]);
      expect(below(idle.inSentence, 24), "idle, in sentences").toEqual([]);
      // Address field, Check wallet, Connect, three examples.
      expect(idle.standalone.filter((e) => !e.startsWith(CREDIT))).toHaveLength(6);

      await check(page, W.layout);
      await expect(summaryCard(page)).toBeVisible();
      const thin = await openRow(page, "THIN");
      await quoteButton(thin).tap();
      await expect(quoteLine(thin)).toHaveText(liveQuote("$2,640"));
      await noPriceGroup(page).locator("summary").tap();
      await methodNote(page).locator("summary").tap();
      const open = await pressTargets(page);
      test.info().annotations.push({ type: "results with a row open (px)", description: JSON.stringify(open) });
      expect(below(open.standalone, 40), "results").toEqual([]);
      expect(below(open.inSentence, 24), "results, in sentences").toEqual([]);
      // In sentences: "Show that token", the two data credits and the open row's "open this token on Jupiter".
      expect(open.inSentence).toHaveLength(4);
      // Form (6), the recent check and "Forget these", Copy link, the live-check button, 10 rows, the no-price toggle,
      // the method note, 25% / 50% / All, the quote button.
      expect(open.standalone).toHaveLength(26);
      expect(await hasHorizontalScroll(page)).toBe(false);
    });
  });
}

test.describe("touch screen, 390 px: the two targets that are still small", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  // NOTE, src/components/Scanner.tsx:377-381 and 391: before a check the data credit is a link on a line of its own,
  // 24 px tall (`inline-block py-0.5`), not part of a sentence. It is the link the hackathon rules ask for.
  // Fix: give the idle credit `className="inline-block py-0.5 pointer-coarse:py-2.5"` (44 px on touch screens).
  test("the data credit on the idle page, a link on a line of its own, is at least 40 px tall", async ({ page }) => {
    await page.goto("/");
    expect(await height(page.getByRole("link", { name: CREDIT }))).toBeGreaterThanOrEqual(40);
  });

  // NOTE, src/components/Scanner.tsx:321-326: the read-only field shown when the clipboard is blocked is 34 px tall
  // (`py-2 text-xs`), and on a phone the only way to use it is a long press on it.
  // Fix: add `pointer-coarse:min-h-10` to that input.
  test("the field offered when the clipboard is blocked is at least 40 px tall", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) }, configurable: true });
    });
    await scan(page, W.solOnly);
    await page.getByRole("button", { name: "Copy link to this check" }).tap();
    const field = summaryCard(page).getByLabel("Copy this link:");
    await expect(field).toBeVisible();
    expect(await height(field)).toBeGreaterThanOrEqual(40);
  });
});

// What a phone browser shows of the page while its own bars are on screen: 390 x 664 on an iPhone 14 or 15.
test.describe("a phone with the browser's bars showing (390 x 664)", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  // BUG (SHOULD-FIX), src/components/Scanner.tsx:115-119: the result is drawn under the form and the page stays where
  // it was. Measured after tapping an example: the card starts 703 px down the page and the two numbers end at 828 px,
  // with 664 px on screen (553 on an iPhone SE: card at 681; 785 on a Pixel 7: the numbers are cut by 5 px). All the
  // visitor sees change is the address appearing in the field. The same goes for a share link opened on a phone.
  // Fix: give the result section a ref and, once the result is set, bring it into view if it is not:
  //   requestAnimationFrame(() => { const el = resultRef.current; if (el && el.getBoundingClientRect().top > window.innerHeight * 0.5)
  //     el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  // with `scroll-mt-4` on the section. (The loading blocks sit in the same place: do the same when the check starts.)
  test("after an example is tapped, the two headline numbers are on screen", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: EXAMPLES[1].label, exact: true }).tap();
    await expect(summaryCard(page)).toBeVisible();
    await expect(headlineNumber(page, "Paper value")).toHaveText("$31,503"); // 0.01 SOL + the fake-priced token
    await expect(headlineNumber(page, "Sellable now (est.)")).toBeInViewport({ ratio: 1, timeout: 3000 });
  });
});
