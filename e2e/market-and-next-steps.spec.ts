import type { Page } from "@playwright/test";
import {
  DEMO_URL,
  HONEYPOT_FLAG,
  addressInput,
  expect,
  headlineNumber,
  headlineSentence,
  market,
  openRow,
  quoteButton,
  reasons,
  results,
  row,
  rowAmounts,
  rowChip,
  scan,
  summaryCard,
  test,
} from "./fixtures";
import { M, USDC, W } from "./scenarios.mjs";

// Round 2 (13 Dec): each token's largest market, the honeypot check a Demo key makes during the wallet check,
// tokens frozen in the wallet past the token limit, the link to sell on Jupiter, and the list of recent checks.

const JUPITER = "https://jup.ag/swap";
const POOL_PAGE = "https://www.geckoterminal.com/solana/pools/";

test.describe("each token's largest market (Coingecko's top pool)", () => {
  // W.market: five tokens of 1,000 at $1, each with a different top pool in the stand-in.
  test("the price call asks for the top pools", async ({ request, mock }) => {
    const since = await mock.seq();
    await request.get(`/api/scan?address=${W.market}`);
    const calls = (await mock.log({ kind: "cg", since: String(since) })).filter((e) => e.addresses?.includes(M.mktBusy));
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((e) => e.include === "top_pools")).toBe(true);
  });

  test("a busy market: where it trades, how old the market is, who traded it, the price move and a link", async ({ page }) => {
    await scan(page, W.market);
    const r = await openRow(page, "MKTA");
    const m = market(r);
    await expect(m.locator("li")).toHaveText([
      /^Its largest market is MKTA \/ SOL on PumpSwap, opened \d+ months ago\.$/,
      "There, 157 wallets sold it and 123 bought it in the last 24 hours.",
      "Its price there rose 31% in the last 24 hours.",
    ]);
    const link = m.getByRole("link", { name: "See this market on GeckoTerminal" });
    await expect(link).toHaveAttribute("href", `${POOL_PAGE}${addrOfPool("Poo1Busy", "Pbsy")}`);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("a quiet market says nobody traded it, and a fall is said as a fall", async ({ page }) => {
    await scan(page, W.market);
    const r = await openRow(page, "MKTB");
    await expect(market(r).locator("li")).toHaveText([
      "Its largest market is MKTB / SOL on Raydium.",
      "Nobody traded it there in the last 24 hours.",
      "Its price there fell 4.5% in the last 24 hours.",
    ]);
  });

  test("a market where the token is the second token says nothing about it, so nothing is shown", async ({ page }) => {
    await scan(page, W.market);
    const r = await openRow(page, "MKTC");
    await expect(reasons(r).first()).toBeVisible();
    await expect(market(r)).toHaveCount(0);
  });

  test("a token with no market behind its price shows no market facts, even when it has a pool", async ({ page }) => {
    await scan(page, W.market);
    const r = await openRow(page, "MKTF");
    await expect(reasons(r).first()).toContainText("its trading pools hold almost nothing");
    await expect(market(r)).toHaveCount(0);
    await expect(r.getByRole("link", { name: "See this market on GeckoTerminal" })).toHaveCount(0);
  });

  test("a holding far bigger than its market is called Almost no market: count it as close to $0, no sell link, no market facts", async ({ page }) => {
    await scan(page, W.market);
    const r = await openRow(page, "DUST");
    await expect(rowChip(r)).toHaveText("Almost no market");
    await expect(r).toContainText("Count it as close to $0: selling all of it would get back less than 5% of its paper value.");
    await expect(r).not.toContainText("Smaller sales lose less");
    await expect(market(r)).toHaveCount(0);
    await expect(r.getByRole("link", { name: "open this token on Jupiter" })).toHaveCount(0);
  });

  test("a hostile pool name is shown as plain text; odd figures and a bad pool address are left out", async ({ page }) => {
    await scan(page, W.market);
    const r = await openRow(page, "MKTD");
    // The direction-flipping and bell characters are dropped, and the markup is text, not markup.
    await expect(market(r).locator("li")).toHaveText(["Its largest market is <b>EVIL</b> / SOL."]);
    await expect(market(r).locator("b")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    const bad = await openRow(page, "MKTE");
    await expect(market(bad)).toHaveCount(0);
    await expect(page.locator(`a[href^="https://evil.example"]`)).toHaveCount(0);
  });

  test("the API carries the market as sentences and a GeckoTerminal link, and nothing for SOL", async ({ request }) => {
    const json = await (await request.get(`/api/scan?address=${W.market}`)).json();
    const bySymbol = Object.fromEntries(json.holdings.map((h: { symbol: string }) => [h.symbol, h]));
    expect(bySymbol.MKTA.market.url).toBe(`${POOL_PAGE}${addrOfPool("Poo1Busy", "Pbsy")}`);
    expect(bySymbol.MKTA.market.lines).toHaveLength(3);
    expect(bySymbol.MKTC.market).toBeNull();
    expect(bySymbol.MKTE.market).toBeNull();
    expect(bySymbol.SOL.market).toBeNull();
  });
});

test.describe("honeypot check during the wallet check, with a free Demo key", () => {
  test.use({ baseURL: DEMO_URL });

  // W.trapDemo: 1 SOL ($150) + 31,502 DFAK at a made-up $1 with $0.47 in its pools (est. $0) + 1,000 DTRP ($1,000,
  // flagged) + 500 DPLN ($500). The two holdings that would sell for the most are asked about: DTRP and DPLN. DFAK has
  // the largest paper value but would sell for nothing, so no lookup is spent on it.
  test("the two holdings that would sell for the most are asked about, and a flagged one counts as $0 at once", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.trapDemo);
    const r = row(page, "DTRP");
    await expect(rowChip(r)).toHaveText("Can't sell");
    await expect(rowAmounts(r)).toHaveText("est. $0of $1,000");
    await expect(headlineSentence(page)).toContainText("1 token can't be sold at all: flagged as a trap.");
    const asked = (await mock.log({ kind: "cg-info", since: String(since) })).filter((e) => e.apiKey === "demo-key");
    expect(asked.map((e) => e.mint).sort()).toEqual([M.demoPlain, M.demoTrap].sort());
    expect(asked.every((e) => e.keyKind === "demo")).toBe(true);
    // Opening the flagged row shows the reason once, in the reasons, with no quote to ask for.
    await openRow(page, "DTRP");
    await expect(reasons(r)).toHaveText(["Coingecko flags this token as a honeypot: people can buy it but can't sell it."]);
    await expect(quoteButton(r)).toHaveCount(0);
    await expect(rowChip(row(page, "DPLN"))).toHaveText("Easy to sell");
  });
});

test.describe("tokens frozen in the wallet are always checked", () => {
  // W.frozenLast: 100 ordinary tokens, then one frozen in the wallet, in the order Solana lists them. Without a key
  // 89 tokens are checked; the frozen one is put first so it is never among those left out.
  test("a frozen token after the 89th is still listed and counted as $0", async ({ page }) => {
    await scan(page, W.frozenLast);
    await expect(summaryCard(page).locator("p.text-amber-200")).toHaveText(
      "This wallet holds 101 tokens and 89 could be checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can't be sold.",
    );
    await expect(rowChip(row(page, "FROZ"))).toHaveText("Can't sell");
    await expect(headlineSentence(page)).toContainText("1 token can't be sold at all: frozen in this wallet.");
  });
});

test.describe("selling for real happens on Jupiter, in the visitor's own wallet", () => {
  // W.happy: EASY is an ordinary token, FAKE has a price with no market, USDC is already dollars.
  test("an open row links to Jupiter's swap page with the token to sell and USDC to receive", async ({ page }) => {
    await scan(page, W.happy);
    const r = await openRow(page, "EASY");
    const link = r.getByRole("link", { name: "open this token on Jupiter" });
    await expect(link).toHaveAttribute("href", `${JUPITER}?sell=${M.easy}&buy=${USDC}`);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(r.getByText("You choose the amount and approve the sale there, in your own wallet. Nothing is sold from this page.")).toBeVisible();
  });

  test("no sell link for a token with no market, for USDC, or for a token that can't be sold", async ({ page }) => {
    await scan(page, W.happy);
    const fake = await openRow(page, "FAKE");
    await expect(fake.getByRole("link", { name: "open this token on Jupiter" })).toHaveCount(0);
    await scan(page, W.quotes);
    const usdc = await openRow(page, "USDC");
    await expect(usdc.getByRole("link", { name: "open this token on Jupiter" })).toHaveCount(0);
    await scan(page, W.blocked);
    const frozen = await openRow(page, "FROZ");
    await expect(frozen.getByRole("link", { name: "open this token on Jupiter" })).toHaveCount(0);
  });
});

test.describe("your recent checks, kept in this browser only", () => {
  const recentList = (page: Page) => page.locator("ul").filter({ has: page.getByRole("button", { name: "Forget these" }) });

  test("nothing is listed on a first visit", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Your recent checks, kept on this device only:")).toHaveCount(0);
  });

  test("a check is listed with what it showed; tapping it checks the wallet again; Forget these clears the list", async ({ page }) => {
    await scan(page, W.solOnly);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$375");
    await page.goto("/");
    const item = recentList(page).getByRole("button", { name: /^So1o…So1o/ });
    await expect(item).toContainText("$375 sellable of $375");
    // Kept in this browser's own storage, and nowhere else.
    const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem("recent-checks:v1") ?? "[]"));
    expect(kept).toHaveLength(1);
    expect(kept[0].address).toBe(W.solOnly);
    await item.click();
    await expect(addressInput(page)).toHaveValue(W.solOnly);
    await expect(results(page)).toBeVisible();
    await page.getByRole("button", { name: "Forget these" }).click();
    await expect(page.getByText("Your recent checks, kept on this device only:")).toHaveCount(0);
    expect(await page.evaluate(() => window.localStorage.getItem("recent-checks:v1"))).toBeNull();
  });

  test("a wallet checked before on this device says what it showed then", async ({ page }) => {
    const twoDaysAgo = Date.now() - 2 * 24 * 3_600_000;
    await page.addInitScript(
      ([address, at]) => {
        window.localStorage.setItem("recent-checks:v1", JSON.stringify([{ address, paperUsd: 500, sellableUsd: 400, at }]));
      },
      [W.solOnly, twoDaysAgo] as const,
    );
    await scan(page, W.solOnly);
    await expect(summaryCard(page).getByText("When you last checked this wallet on this device, 2 days ago, it showed $400 sellable of $500 on paper.")).toBeVisible();
  });

  test("anything odd in storage is ignored, never shown", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("recent-checks:v1", JSON.stringify([{ address: "<img src=x onerror=alert(1)>", paperUsd: 1, sellableUsd: 1, at: 1 }, "junk"]));
    });
    await page.goto("/");
    await expect(page.getByText("Your recent checks, kept on this device only:")).toHaveCount(0);
  });
});

test.describe("the result is brought into view on a phone", () => {
  test("after a share link opens on a small screen, the two numbers are on screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(`/?a=${W.solOnly}`);
    await expect(headlineNumber(page, "Paper value")).toBeInViewport();
    await expect(headlineNumber(page, "Sellable now (est.)")).toBeInViewport();
  });

  test("an error is shown right under the box it is about", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto("/");
    await addressInput(page).fill("not an address");
    await page.getByRole("button", { name: "Check wallet" }).click();
    const error = page.locator("#addr-error");
    await expect(error).toBeInViewport();
    const box = await addressInput(page).boundingBox();
    const err = await error.boundingBox();
    expect(err!.y).toBeGreaterThan(box!.y);
    expect(err!.y - (box!.y + box!.height)).toBeLessThan(120); // under the box and its button, above the examples
  });
});

test("the line read to screen readers follows a flag found after the check", async ({ page }) => {
  await scan(page, W.trap);
  await expect(page.getByRole("status")).toHaveText("Done. Paper value $2,150. Sellable now, estimated: $2,147.");
  await openRow(page, "HPOT");
  await expect(page.getByText(HONEYPOT_FLAG)).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Done. Paper value $2,150. Sellable now, estimated: $1,149.");
});

/** The stand-in's pool addresses are built like its wallet addresses. */
function addrOfPool(head: string, tail: string): string {
  return head + "1".repeat(43 - head.length - tail.length) + tail;
}
