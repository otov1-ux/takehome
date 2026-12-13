import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { addressInput, check, errorAlert, estimate, expect, failedRequest, honeypotFlag, methodNote, noPriceGroup, openRow, quoteButton, quoteLine, row, rowToggle, scan, skeleton, statusLine, summaryCard, test, liveQuote } from "./fixtures";
import { EXAMPLES, W } from "./scenarios.mjs";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

// W.a11y, largest first: FAKE ($31,502 on paper, no market), HARD ($4,500), THIN ($2,800), EASY ($2,000),
// FROZ ($1,000, frozen: Can't sell), SOL (1.5 SOL, $225); NOPE has no price and sits in the collapsed group.

/** axe violations as short lines: "rule [impact] selector: what is wrong". Colour contrast is included. */
async function axe(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} [${v.impact}] ${n.target.join(" ")}: ${(n.any[0]?.message ?? n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 160)}`),
  );
}

async function openResults(page: Page) {
  await scan(page, W.a11y);
  const thin = await openRow(page, "THIN");
  await quoteButton(thin).click();
  await expect(quoteLine(thin)).toHaveText(liveQuote("$2,640"));
  await noPriceGroup(page).locator("summary").click();
  await methodNote(page).locator("summary").click();
}

const STATES: [string, (page: Page) => Promise<void>][] = [
  ["idle", async (page) => void (await page.goto("/"))],
  [
    "error",
    async (page) => {
      await page.goto("/");
      await check(page, "not an address");
      await expect(errorAlert(page)).toBeVisible();
    },
  ],
  [
    "loading",
    async (page) => {
      await page.goto("/");
      await check(page, W.slowRpc);
      await expect(skeleton(page)).toBeVisible();
    },
  ],
  ["results with a row open, a live quote, and both notes open", openResults],
  [
    "a frozen token, opened from the summary sentence",
    async (page) => {
      await scan(page, W.a11y);
      await summaryCard(page).getByRole("button", { name: "Show that token" }).click();
      await expect(rowToggle(row(page, "FROZ"))).toHaveAttribute("aria-expanded", "true");
    },
  ],
  [
    "a token flagged as a honeypot, with its row open",
    async (page) => {
      await scan(page, W.facts);
      const r = await openRow(page, "HPOT");
      await expect(honeypotFlag(r)).toBeVisible();
    },
  ],
  [
    "the wallet-wide live check, finished",
    async (page) => {
      await scan(page, W.slowRpc); // 2 SOL + 5 tokens at $1 (not W.largest: largest-check.spec.ts counts the quotes for its tokens)
      await summaryCard(page).getByRole("button", { name: "Check the 2 largest holdings with live quotes" }).click();
      await expect(summaryCard(page).getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 15_000 });
      await expect(summaryCard(page).getByText("Live quotes for the 2 largest holdings add up to")).toBeVisible();
    },
  ],
  ["the not-found page", async (page) => void (await page.goto("/no-such-page"))],
];

test.describe("axe: WCAG 2.0 / 2.1 / 2.2 A and AA plus best practices, colour contrast included", () => {
  for (const [name, arrange] of STATES) {
    test(`${name}: no violations`, async ({ page, consoleAllow }) => {
      consoleAllow.push(failedRequest(404)); // the not-found page itself
      await arrange(page);
      expect(await axe(page)).toEqual([]);
    });
  }

  test.describe("on a 390 px touch screen", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test("results with a row open: no violations", async ({ page }) => {
      await openResults(page);
      expect(await axe(page)).toEqual([]);
    });
  });
});

test.describe("names and roles", () => {
  test("a row's button says what it is, how much, and the verdict (once), at phone and desktop width", async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await scan(page, W.a11y);
      const name = await rowToggle(row(page, "HARD")).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, " ").trim());
      expect(name, `${width}px`).toContain("HARD");
      expect(name, `${width}px`).toContain("Hard Token");
      expect(name, `${width}px`).toContain("est. $2,118");
      expect(name, `${width}px`).toContain("of $4,500");
      expect(name.match(/Hard to sell/g), `${width}px: the verdict, once`).toHaveLength(1);
      await expect(page.getByRole("button", { name: /HARD.*Hard to sell/ }), `${width}px: verdict in the accessible name`).toHaveCount(1);
      await expect(page.getByRole("button", { name: /FROZ.*Can't sell/ }), `${width}px`).toHaveCount(1);
    }
  });

  test("errors are announced (role=alert); loading and the result are announced (role=status)", async ({ page }) => {
    await page.goto("/");
    await check(page, "nope");
    await expect(page.getByRole("alert").filter({ hasText: "That doesn't look like a Solana wallet address." })).toBeVisible();
    await check(page, W.slowRpc);
    await expect(statusLine(page)).toHaveText("Reading the wallet and pricing its tokens…");
    await expect(summaryCard(page)).toBeVisible();
    await expect(statusLine(page)).toHaveText("Done. Paper value $305. Sellable now, estimated: $305."); // 2 SOL + 5 tokens at $1
    // One status line and no alert left over.
    await expect(page.getByRole("status")).toHaveCount(1);
    await expect(errorAlert(page)).toHaveCount(0);
  });

  test("the size buttons expose their state, the group has a name, token icons are decorative", async ({ page }) => {
    await scan(page, W.a11y);
    const thin = await openRow(page, "THIN");
    const group = thin.getByRole("group", { name: "Share of this holding to sell" });
    await expect(group.getByRole("button", { pressed: true })).toHaveText("All");
    await group.getByRole("button", { name: "25%" }).click();
    await expect(group.getByRole("button", { pressed: true })).toHaveText("25%");
    await expect(thin.locator("img")).toHaveAttribute("alt", "");
    await expect(summaryCard(page).locator("[aria-hidden]")).toHaveCount(1); // the bar; the sentence under it says the same in words
  });

  test("the wallet address is shown in its real letter case", async ({ page }) => {
    await scan(page, W.a11y);
    const address = summaryCard(page).locator("span.font-mono").first();
    await expect(address).toHaveText("A11y…A11y");
    expect(await address.evaluate((el) => getComputedStyle(el).textTransform)).toBe("none");
    // What is drawn (innerText follows text-transform), not just what is in the markup.
    expect(await address.evaluate((el) => (el as HTMLElement).innerText)).toBe("A11y…A11y");
  });

  // Round 1, QA N7.
  test("the loading placeholder pulses, except for visitors who ask for reduced motion", async ({ page }) => {
    await page.goto("/");
    await check(page, W.slowRpc);
    await expect(skeleton(page)).toBeVisible();
    expect(await skeleton(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("pulse");
    await expect(summaryCard(page)).toBeVisible();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await check(page, W.slowOk);
    await expect(skeleton(page)).toBeVisible();
    expect(await skeleton(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  });

  test("with reduced motion, 'Show that token' jumps to the row without a smooth scroll", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 600 });
    await scan(page, W.a11y);
    await summaryCard(page).getByRole("button", { name: "Show that token" }).click();
    const frozen = rowToggle(row(page, "FROZ"));
    await expect(frozen).toBeFocused();
    await expect(frozen).toBeInViewport();
    // An instant jump has arrived by the time focus has moved: the page is not still gliding.
    const y1 = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.scrollY)).toBe(y1);
  });
});

test.describe("keyboard only", () => {
  /** What has focus, and whether a focus ring is drawn around it. */
  const focused = (page: Page) =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return { what: "body", ring: false };
      const cs = getComputedStyle(el);
      const ring = el.matches(":focus-visible") && cs.outlineStyle === "solid" && parseFloat(cs.outlineWidth) >= 2 && cs.outlineColor === "rgb(110, 231, 183)";
      return { what: `${el.tagName.toLowerCase()}:${(el.innerText || el.getAttribute("aria-label") || el.id || "").replace(/\s+/g, " ").trim().slice(0, 60)}`, ring };
    });

  /** Press Tab until the focused element's description contains `text`. Every stop on the way must show a focus ring. */
  async function tabTo(page: Page, text: string, key: "Tab" | "Shift+Tab" = "Tab") {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(key);
      const f = await focused(page);
      expect(f.ring, `focus ring on "${f.what}"`).toBe(true);
      if (f.what.includes(text)) return;
    }
    throw new Error(`never reached "${text}" with ${key}`);
  }

  test("the whole main flow without a mouse, with a visible focus ring at every stop", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");

    // 1. The first Tab stop is the address field. Type, press Enter.
    await page.keyboard.press("Tab");
    expect(await focused(page)).toEqual({ what: "input:addr", ring: true });
    await page.keyboard.type(W.a11y);
    await page.keyboard.press("Enter");
    await expect(summaryCard(page)).toContainText("Wallet A11y…A11y");
    expect((await focused(page)).what).toBe("input:addr"); // focus stays put while the results arrive

    // 2. Tab order follows the screen: button, examples, recent checks, the card's controls, then the rows and the two notes.
    const order: string[] = [];
    for (let i = 0; i < 19; i++) {
      await page.keyboard.press("Tab");
      const f = await focused(page);
      expect(f.ring, `focus ring on "${f.what}"`).toBe(true);
      order.push(f.what.split(" ").slice(0, 3).join(" "));
    }
    expect(order).toEqual([
      "button:Check wallet",
      "button:Example: a lot",
      "button:Example: a big",
      "button:Example: a token",
      "button:A11y…A11y $6,943 sellable", // the wallet just checked, in the recent-checks list
      "button:Forget these",
      "button:Copy link to",
      "button:Show that token",
      "a:Data by Coingecko",
      "a:on-chain data provided",
      "button:Check the 5",
      "button:FA FAKE Fake",
      "button:HA HARD Hard",
      "button:THIN Thin Token",
      "button:EASY Easy Coin",
      "button:FR FROZ Frozen",
      "button:SOL Solana est.",
      "summary:1 token with",
      'summary:How is "sellable"',
    ]);

    // 3. Copy the link with the keyboard.
    await tabTo(page, "Copy link to this check", "Shift+Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Link copied" })).toBeFocused();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/?a=${W.a11y}`);

    // 4. From the summary sentence to the token that can't be sold: its row opens and takes focus.
    await tabTo(page, "Show that token");
    await page.keyboard.press("Enter");
    const frozen = row(page, "FROZ");
    await expect(rowToggle(frozen)).toHaveAttribute("aria-expanded", "true");
    await expect(rowToggle(frozen)).toBeFocused();
    await expect(rowToggle(frozen)).toBeInViewport();
    expect((await focused(page)).ring, "focus ring on the row that was jumped to").toBe(true);

    // 5. Open the THIN row with Enter (the frozen one closes: one row open at a time).
    await tabTo(page, "THIN Thin Token", "Shift+Tab");
    await page.keyboard.press("Enter");
    const thin = row(page, "THIN");
    await expect(rowToggle(thin)).toHaveAttribute("aria-expanded", "true");
    await expect(rowToggle(thin)).toBeFocused();
    await expect(rowToggle(frozen)).toHaveAttribute("aria-expanded", "false");

    // 6. Tab into the row: 25%, 50%, All, then the quote button. Choose 25% with Space.
    await page.keyboard.press("Tab");
    expect(await focused(page)).toEqual({ what: "button:25%", ring: true });
    await page.keyboard.press("Space");
    await expect(thin.getByRole("button", { name: "25%" })).toHaveAttribute("aria-pressed", "true");
    // THIN at 25%: 700 / (1 + 1050/55000) = 686.89, 13.11 short.
    await expect(estimate(thin)).toHaveText("Estimate: about $687 for $700 on paper. Roughly $13.11 is lost because a sale this size pushes the price down.");
    await expect(thin.getByRole("button", { name: "25%" })).toBeFocused();

    await tabTo(page, "Check a live quote");
    await page.keyboard.press("Enter");
    await expect(quoteLine(thin)).toHaveText(liveQuote("$660")); // 500,000 x 0.00132
    await expect(quoteButton(thin)).toBeFocused(); // the button was busy, not disabled: focus is still on it

    // 7. Back up to the row and close it with Space.
    await tabTo(page, "THIN Thin Token", "Shift+Tab");
    await page.keyboard.press("Space");
    await expect(rowToggle(thin)).toHaveAttribute("aria-expanded", "false");
    await expect(rowToggle(thin)).toBeFocused();

    // 8. Open the no-price group with Enter and reach the row inside it.
    await tabTo(page, "1 token with no price");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    expect((await focused(page)).what).toContain("NOPE");
    await page.keyboard.press("Enter");
    await expect(rowToggle(row(page, "NOPE"))).toHaveAttribute("aria-expanded", "true");

    // 9. An example wallet, started from the keyboard: focus stays on the button that was pressed.
    await tabTo(page, EXAMPLES[1].label, "Shift+Tab");
    await page.keyboard.press("Enter");
    await expect(summaryCard(page)).toContainText("Wallet 31ww…RVvX");
    expect(await focused(page)).toEqual({ what: `button:${EXAMPLES[1].label}`, ring: true });
  });

  test("the wallet-wide live check from the keyboard: focus stays on its button from start to finish", async ({ page }) => {
    await scan(page, W.slowRpc);
    const start = summaryCard(page).getByRole("button", { name: "Check the 2 largest holdings with live quotes" });
    await start.focus();
    await page.keyboard.press("Enter");
    const running = summaryCard(page).getByRole("button", { name: "Checking…" });
    await expect(running).toBeFocused();
    await expect(running).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Enter"); // ignored while it runs
    const again = summaryCard(page).getByRole("button", { name: "Check again" });
    await expect(again).toBeFocused({ timeout: 15_000 });
    await expect(again).toHaveAttribute("aria-disabled", "false");
  });

  test("an error does not trap or lose focus: the field can be corrected straight away", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await page.keyboard.type("nope");
    await page.keyboard.press("Enter");
    await expect(errorAlert(page)).toBeVisible();
    await expect(addressInput(page)).toBeFocused();
    await expect(addressInput(page)).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Control+A");
    await page.keyboard.type(W.solOnly);
    await page.keyboard.press("Enter");
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await expect(addressInput(page)).toHaveAttribute("aria-invalid", "false");
  });
});
