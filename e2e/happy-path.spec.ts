import {
  advice,
  allRows,
  detail,
  estimate,
  expect,
  footnote,
  headlineNumber,
  headlineSentence,
  methodNote,
  noPriceGroup,
  openRow,
  reasons,
  results,
  row,
  rowAmounts,
  rowChip,
  rowToggle,
  scan,
  statusLine,
  summaryCard,
  test,
} from "./fixtures";
import { EXAMPLES, M, W, WSOL } from "./scenarios.mjs";

// Expected numbers, worked out by hand from the mock data in e2e/scenarios.mjs and the formula in
// src/lib/sellable.ts:  sellable = paper / (1 + 1.5 * paper / reserve),  0 when the reserve is under $1.
// ("reserve" is Coingecko's total_reserve_in_usd, shown on screen as "In trading pools".)
//
//   token   balance      price      paper        reserve      sellable     kept    verdict
//   FAKE    33,872,980   0.00093    31,501.8714  0.47         0            0       No market (has a price)
//   HARD     9,000,000   0.0005      4,500       6,000        2,117.647    47.1%   Hard to sell
//   THIN     2,000,000   0.0014      2,800       55,000       2,601.351    92.9%   Thin market
//   EASY         1,000   2           2,000       10,000,000   1,999.400    99.97%  Easy to sell   (600 + 400 in two accounts)
//   T22            250   4           1,000       2,000,000      999.251    99.93%  Easy to sell   (Token-2022)
//   QUIET          100   5             500       1,000,000      499.625    99.93%  Thin market    (24h volume $120 < $500 held)
//   SOL              2   150           300       1,500,000,000  299.99991  100%    Easy to sell   (1.5 SOL + 0.5 wrapped SOL)
//   NOPE         1,000   none            0                                         No market (no price)
//   Unknown      5,000   none            0                                         No market (not listed)
//   ----------------------------------------------------------------------------------------------
//   total                           42,601.8714               8,517.274   = 19.99%, gap 34,084.60
//
// Ignored: one NFT-like account (decimals 0, amount 1) and two empty accounts.
// Dollar amounts print whole from $100 up, with cents below.

const EXPECTED_ROWS = [
  { symbol: "FAKE", name: "Fake Priced Bank", sellable: "$0", paper: "$31,502", verdict: "No market" },
  { symbol: "HARD", name: "Hard Token", sellable: "$2,118", paper: "$4,500", verdict: "Hard to sell" },
  { symbol: "THIN", name: "Thin Token", sellable: "$2,601", paper: "$2,800", verdict: "Thin market" },
  { symbol: "EASY", name: "Easy Coin", sellable: "$1,999", paper: "$2,000", verdict: "Easy to sell" },
  { symbol: "T22", name: "Token Twenty Two", sellable: "$999", paper: "$1,000", verdict: "Easy to sell" },
  { symbol: "QUIET", name: "Quiet Coin", sellable: "$500", paper: "$500", verdict: "Thin market" },
  { symbol: "SOL", name: "Solana", sellable: "$300", paper: "$300", verdict: "Easy to sell" },
];

test.describe("happy path: one wallet with every kind of holding", () => {
  test("headline numbers, bar, sentence and the line read to screen readers", async ({ page }) => {
    await scan(page, W.happy);
    const card = summaryCard(page);
    await expect(card.getByText("Wallet Happ…Path")).toBeVisible();
    await expect(headlineNumber(page, "Paper value")).toHaveText("$42,602");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$8,517");
    await expect(card.getByText("last traded price × balance")).toBeVisible();
    await expect(card.getByText("if sold today, all at once")).toBeVisible();
    await expect(card.locator("[aria-hidden] > div")).toHaveAttribute("style", /width:\s*20%/);
    await expect(headlineSentence(page)).toHaveText(
      "About 20% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $34,085. 3 tokens are in markets too small to take them at their price. 3 tokens have no price, or no market behind their price.",
    );
    await expect(statusLine(page)).toHaveText("Done. Paper value $42,602. Sellable now, estimated: $8,517.");
  });

  test("rows: order, names, both amounts and the verdict of each", async ({ page }) => {
    await scan(page, W.happy);
    const visible = results(page).locator("> ul > li");
    await expect(visible).toHaveCount(EXPECTED_ROWS.length);
    for (const [i, e] of EXPECTED_ROWS.entries()) {
      const r = visible.nth(i);
      await expect(r.getByText(e.symbol, { exact: true }), `row ${i} symbol`).toBeVisible();
      await expect(r.getByText(e.name, { exact: true }), `row ${i} name`).toBeVisible();
      await expect(rowAmounts(r).locator("> span").nth(0), `${e.symbol} sellable`).toHaveText(`est. ${e.sellable}`);
      await expect(rowAmounts(r).locator("> span").nth(1), `${e.symbol} paper`).toHaveText(`of ${e.paper}`);
      await expect(rowChip(r), `${e.symbol} verdict`).toHaveText(e.verdict);
    }
  });

  test("SOL and wrapped SOL merge into one row of 2 SOL", async ({ page }) => {
    await scan(page, W.happy);
    await expect(row(page, "SOL")).toHaveCount(1);
    await expect(page.getByText("Wrapped SOL")).toHaveCount(0);
    const sol = await openRow(page, "SOL");
    await expect(detail(sol, "Balance")).toHaveText("2");
    await expect(detail(sol, "Price")).toHaveText("$150.00");
    await expect(detail(sol, "In trading pools")).toHaveText("$1.5B");
    await expect(detail(sol, "Traded in 24 hours")).toHaveText("$2B");
    await expect(reasons(sol)).toHaveText(["Small next to its market: selling all of it should hardly move the price."]);
    await expect(sol.getByText(`Token address: ${WSOL}`)).toBeVisible();
  });

  test("two accounts of one mint add up; a Token-2022 token is listed", async ({ page }) => {
    await scan(page, W.happy);
    await expect(row(page, "EASY")).toHaveCount(1);
    const easy = await openRow(page, "EASY");
    await expect(detail(easy, "Balance")).toHaveText("1,000");
    await expect(detail(easy, "Price")).toHaveText("$2.00");
    await expect(detail(easy, "In trading pools")).toHaveText("$10M");
    await expect(detail(easy, "Traded in 24 hours")).toHaveText("$500,000");

    const t22 = await openRow(page, "T22");
    await expect(detail(t22, "Balance")).toHaveText("250");
    await expect(detail(t22, "Price")).toHaveText("$4.00");
    await expect(t22.getByText(`Token address: ${M.t22}`)).toBeVisible();
  });

  test("the NFT-like account and the empty accounts are left out of the list and mentioned in the small print", async ({ page, request }) => {
    await scan(page, W.happy);
    // 7 priced rows + 2 unpriced ones in the collapsed group; nothing for the NFT or the two empty accounts.
    await expect(allRows(page)).toHaveCount(9);
    await expect(page.getByText("GONE", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Emptied Token")).toHaveCount(0);
    await expect(footnote(page)).toContainText("This wallet also has 2 empty token accounts, left over from tokens it no longer holds; closing them would return about 0.004 SOL that Solana holds as a deposit. Do that only in a wallet app you already trust.");
    await expect(footnote(page)).toContainText("1 token that looks like a collectible (NFT) is not counted.");

    const json = await (await request.get(`/api/scan?address=${W.happy}`)).json();
    const mints = json.holdings.map((h: { mint: string }) => h.mint);
    expect(mints).not.toContain(M.nft);
    expect(mints).not.toContain(M.emptyA);
    expect(mints).not.toContain(M.emptyB);
    expect(json.nftLike).toBe(1);
    expect(json.emptyAccounts).toBe(2);
    expect(json.tokensFound).toBe(8);
    expect(json.tokensShown).toBe(8);
  });

  test("each verdict explains itself in plain words, with advice where there is something to do", async ({ page }) => {
    await scan(page, W.happy);

    const fake = await openRow(page, "FAKE");
    await expect(reasons(fake)).toHaveText([
      "It shows a price, but its trading pools hold almost nothing, so you likely can't sell it. Tokens like this sometimes arrive in wallets unasked.",
      "The issuer can freeze this token in your wallet, which would stop you moving or selling it.",
    ]);
    await expect(advice(fake)).toHaveText('Count it as $0. Be wary of any site or message that offers to swap or "claim" it: that is a common scam.');

    // 1 - 2117.647 / 4500 = 52.9%.  A sale that loses about 5%: 6000 * (1/0.95 - 1) / 1.5 = $210.53
    const hard = await openRow(page, "HARD");
    await expect(reasons(hard)).toHaveText([
      "Its trading pools hold only about $6,000 of it. Selling all of yours at once would push the price down: you could lose roughly 53%.",
      "Very little trading: about $900 changed hands in the last 24 hours.",
      "The issuer can still create more of this token.",
    ]);
    await expect(advice(hard)).toHaveText("Smaller sales lose less: about $211 at a time would keep the loss near 5%, if buyers come back between sales.");

    // 1 - 2601.351 / 2800 = 7.1%.  55000 * (1/0.95 - 1) / 1.5 = $1,929.82
    const thin = await openRow(page, "THIN");
    await expect(reasons(thin)).toHaveText(["Its trading pools hold only about $55,000 of it. Selling all of yours at once would push the price down: you could lose roughly 7%."]);
    await expect(advice(thin)).toHaveText("Smaller sales lose less: about $1,930 at a time would keep the loss near 5%, if buyers come back between sales.");

    const easy = await openRow(page, "EASY");
    await expect(reasons(easy)).toHaveText(["Small next to its market: selling all of it should hardly move the price."]);
    await expect(advice(easy)).toHaveCount(0);

    const quiet = await openRow(page, "QUIET");
    await expect(reasons(quiet)).toHaveText(["Hardly anyone is trading it: about $120 changed hands in the last 24 hours, less than what you hold."]);
  });

  test("the numbers behind a row: FAKE and HARD", async ({ page }) => {
    await scan(page, W.happy);
    const fake = await openRow(page, "FAKE");
    await expect(detail(fake, "Balance")).toHaveText("33,872,980");
    await expect(detail(fake, "Price")).toHaveText("$0.00093");
    await expect(detail(fake, "In trading pools")).toHaveText("$0.47");
    await expect(detail(fake, "Traded in 24 hours")).toHaveText("$0");
    await expect(fake.getByText(`Token address: ${M.fake}`)).toBeVisible();
    await expect(fake.getByText('"In trading pools" is how much of this token sits in its markets, in dollars.')).toBeVisible();

    const hard = await openRow(page, "HARD");
    await expect(detail(hard, "Balance")).toHaveText("9,000,000");
    await expect(detail(hard, "Price")).toHaveText("$0.0005");
    await expect(detail(hard, "In trading pools")).toHaveText("$6,000");
    await expect(detail(hard, "Traded in 24 hours")).toHaveText("$900");
  });

  test("tokens with no price sit in a collapsed group, counted as $0", async ({ page }) => {
    await scan(page, W.happy);
    const group = noPriceGroup(page);
    const summary = group.locator("summary");
    await expect(summary).toHaveText("2 tokens with no price, or worth less than a cent");
    await expect(group).not.toHaveAttribute("open", /.*/);
    await expect(row(page, "NOPE")).toBeHidden();

    await summary.click();
    await expect(group).toHaveAttribute("open", /.*/);
    const nope = row(page, "NOPE");
    await expect(nope).toBeVisible();
    await expect(nope.getByText("No Price Token", { exact: true })).toBeVisible();
    await expect(rowChip(nope)).toHaveText("No market");
    await expect(rowAmounts(nope)).toHaveText("est. $0of $0");

    // A token Coingecko does not list at all.
    const unknown = row(page, "Unknown");
    await expect(unknown.getByText("Unlisted token", { exact: true })).toBeVisible();

    await rowToggle(nope).click();
    await expect(reasons(nope)).toHaveText([
      "We couldn't find a price for this token, so it counts as $0 here. It may still be worth something, for example a staking or pool receipt.",
    ]);
    await expect(detail(nope, "Balance")).toHaveText("1,000");
    await expect(detail(nope, "Price")).toHaveText("none");
    // No sell-size control for something worth $0.
    await expect(nope.getByText("If you sold this much of it at once:")).toHaveCount(0);
    await expect(nope.getByRole("button", { name: "Check a live quote" })).toHaveCount(0);

    await rowToggle(unknown).click();
    await expect(detail(unknown, "Balance")).toHaveText("5,000");
    await expect(detail(unknown, "Price")).toHaveText("none");
    await expect(detail(unknown, "In trading pools")).toHaveText("none");
    await expect(detail(unknown, "Traded in 24 hours")).toHaveText("none");

    await summary.click();
    await expect(group).not.toHaveAttribute("open", /.*/);
    await expect(row(page, "NOPE")).toBeHidden();
  });

  test("token icons: a loaded image where there is one, initials where there is none", async ({ page }) => {
    await scan(page, W.happy);
    const thinIcon = row(page, "THIN").locator("img");
    await expect(thinIcon).toHaveCount(1);
    await expect(thinIcon).toHaveAttribute("alt", "");
    await expect(thinIcon).toHaveAttribute("src", "https://icons.test/ok.png");
    await expect.poll(() => thinIcon.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(thinIcon).toHaveAttribute("referrerpolicy", "no-referrer");

    const fake = row(page, "FAKE");
    await expect(fake.locator("img")).toHaveCount(0);
    await expect(rowToggle(fake).locator("> span").first()).toHaveText("FA");
  });

  test("small print: the estimate caveat, the time read, the method note and both data credits", async ({ page }) => {
    await scan(page, W.happy);
    await expect(footnote(page)).toHaveText(
      /^Sellable value is an estimate worked out from the size of each token's markets\. It is not a live quote\. Balances read from Solana at \d{1,2}:\d{2}:\d{2}\s?(AM|PM)\. This wallet also has 2 empty token accounts, left over from tokens it no longer holds; closing them would return about 0\.004 SOL that Solana holds as a deposit\. Do that only in a wallet app you already trust\. 1 token that looks like a collectible \(NFT\) is not counted\.$/,
    );

    const method = methodNote(page);
    await expect(method.locator("p")).toBeHidden();
    await method.locator("summary").click();
    await expect(method.locator("p")).toBeVisible();
    await expect(method.locator("p")).toContainText(
      "The estimate is tuned against live quotes to lean cautious on large holdings. On a few dollars in a small market, live quotes have come in up to about a tenth lower. It can still be wrong.",
    );

    // Without a key the data comes from Coingecko's keyless onchain API, served by GeckoTerminal: both are credited.
    const card = summaryCard(page);
    await expect(card.getByText("Prices, market figures and holder figures:")).toBeVisible();
    const credit = card.getByRole("link", { name: "Data by Coingecko API" });
    await expect(credit).toHaveAttribute("href", "https://www.coingecko.com/en/api/?utm_source=takehome&utm_medium=referral");
    await expect(credit).toHaveAttribute("target", "_blank");
    await expect(credit).toHaveAttribute("rel", /noopener/);
    await expect(card.getByRole("link", { name: "on-chain data provided by GeckoTerminal" })).toHaveAttribute("href", "https://www.geckoterminal.com");
    // The credit is on screen exactly once.
    await expect(page.getByRole("link", { name: "Data by Coingecko API" })).toHaveCount(1);
  });

  test("answers may be reused for a short while: half a minute for a wallet, five minutes for the example wallets", async ({ request }) => {
    const wallet = await request.get(`/api/scan?address=${W.happy}`);
    expect(wallet.headers()["cache-control"]).toBe("public, s-maxage=30, stale-while-revalidate=30");
    for (const ex of EXAMPLES) {
      const res = await request.get(`/api/scan?address=${ex.address}`);
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toBe("public, s-maxage=3600, stale-while-revalidate=86400");
    }
    // An error is never kept.
    const bad = await request.get("/api/scan?address=nope");
    expect(bad.headers()["cache-control"] ?? "").not.toContain("s-maxage");
  });

  test("the API returns the same hand-checked totals", async ({ request }) => {
    const res = await request.get(`/api/scan?address=${W.happy}`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.address).toBe(W.happy);
    expect(json.summary.paperUsd).toBeCloseTo(42601.8714, 4);
    expect(json.summary.sellableUsd).toBeCloseTo(8517.2743, 3);
    expect(json.summary.keepRatio).toBeCloseTo(0.19993, 4);
    expect(json.summary.counts).toEqual({ easy: 3, thin: 2, hard: 1, none: 3, blocked: 0 });
    expect(json.dataMode).toBe("keyless");
    const byMint = Object.fromEntries(json.holdings.map((h: { mint: string }) => [h.mint, h]));
    expect(byMint[WSOL].amount).toBe(2);
    expect(byMint[M.easy].amount).toBe(1000);
    expect(byMint[M.fake]).toMatchObject({ verdict: "none", sellableUsd: 0, freezable: true, mintable: false });
    expect(byMint[M.hard]).toMatchObject({ verdict: "hard", freezable: false, mintable: true });
    expect(byMint[M.hard].sellableUsd).toBeCloseTo(2117.647, 3);
    expect(byMint[M.thin].sellableUsd).toBeCloseTo(2601.351, 3);
    expect(byMint[M.quiet].verdict).toBe("thin");
    expect(byMint[M.t22].verdict).toBe("easy");
    expect(byMint[M.noPrice]).toMatchObject({ verdict: "none", paperUsd: 0, priceUsd: null });
    expect(byMint[M.unlisted]).toMatchObject({ verdict: "none", symbol: "Unknown", name: "Unlisted token", priceUsd: null });
  });
});

test.describe("rows: expand and collapse", () => {
  test("a row opens and closes, aria-expanded follows, and only one row is open at a time", async ({ page }) => {
    await scan(page, W.happy);
    const thin = row(page, "THIN");
    const hard = row(page, "HARD");

    await expect(rowToggle(thin)).toHaveAttribute("aria-expanded", "false");
    await expect(thin.getByText("If you sold this much of it at once:")).toHaveCount(0);

    await rowToggle(thin).click();
    await expect(rowToggle(thin)).toHaveAttribute("aria-expanded", "true");
    await expect(thin.getByText("If you sold this much of it at once:")).toBeVisible();
    await expect(thin.getByText(M.thin)).toBeVisible();

    await rowToggle(hard).click();
    await expect(rowToggle(hard)).toHaveAttribute("aria-expanded", "true");
    await expect(rowToggle(thin)).toHaveAttribute("aria-expanded", "false");
    await expect(thin.getByText(M.thin)).toHaveCount(0);

    await rowToggle(hard).click();
    await expect(rowToggle(hard)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("button[aria-expanded='true']")).toHaveCount(0);
  });

  test("a new check closes the open row", async ({ page }) => {
    await scan(page, W.happy);
    await openRow(page, "SOL");
    await page.getByRole("button", { name: "Check wallet" }).click();
    await expect(summaryCard(page)).toBeVisible();
    await expect(rowToggle(row(page, "SOL"))).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("sell-size control", () => {
  // THIN: paper 2,800, reserve 55,000
  //   All  2800 / (1 + 4200/55000) = 2601.35   lost 198.65
  //   50%  1400 / (1 + 2100/55000) = 1348.51   lost  51.49
  //   25%   700 / (1 + 1050/55000) =  686.89   lost  13.11
  test("THIN at 25%, 50% and All", async ({ page }) => {
    await scan(page, W.happy);
    const thin = await openRow(page, "THIN");
    const group = thin.getByRole("group", { name: "Share of this holding to sell" });

    await expect(group.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    await expect(group.getByRole("button", { name: "25%" })).toHaveAttribute("aria-pressed", "false");
    await expect(estimate(thin)).toHaveText("Estimate: about $2,601 for $2,800 on paper. Roughly $199 is lost because a sale this size pushes the price down.");

    await group.getByRole("button", { name: "50%" }).click();
    await expect(group.getByRole("button", { name: "50%" })).toHaveAttribute("aria-pressed", "true");
    await expect(group.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    await expect(estimate(thin)).toHaveText("Estimate: about $1,349 for $1,400 on paper. Roughly $51.49 is lost because a sale this size pushes the price down.");

    await group.getByRole("button", { name: "25%" }).click();
    await expect(group.getByRole("button", { name: "25%" })).toHaveAttribute("aria-pressed", "true");
    await expect(estimate(thin)).toHaveText("Estimate: about $687 for $700 on paper. Roughly $13.11 is lost because a sale this size pushes the price down.");

    await group.getByRole("button", { name: "All" }).click();
    await expect(estimate(thin)).toHaveText("Estimate: about $2,601 for $2,800 on paper. Roughly $199 is lost because a sale this size pushes the price down.");
  });

  // HARD: paper 4,500, reserve 6,000
  //   All  4500 / (1 + 6750/6000)   = 2117.65   lost 2382.35
  //   50%  2250 / (1 + 3375/6000)   = 1440.00   lost  810.00
  //   25%  1125 / (1 + 1687.5/6000) =  878.05   lost  246.95
  test("HARD at 25%, 50% and All", async ({ page }) => {
    await scan(page, W.happy);
    const hard = await openRow(page, "HARD");
    await expect(estimate(hard)).toHaveText("Estimate: about $2,118 for $4,500 on paper. Roughly $2,382 is lost because a sale this size pushes the price down.");
    await hard.getByRole("button", { name: "50%" }).click();
    await expect(estimate(hard)).toHaveText("Estimate: about $1,440 for $2,250 on paper. Roughly $810 is lost because a sale this size pushes the price down.");
    await hard.getByRole("button", { name: "25%" }).click();
    await expect(estimate(hard)).toHaveText("Estimate: about $878 for $1,125 on paper. Roughly $247 is lost because a sale this size pushes the price down.");
  });

  test("a deep market loses almost nothing; a fake price has no one to sell to", async ({ page }) => {
    await scan(page, W.happy);
    const sol = await openRow(page, "SOL");
    await expect(estimate(sol)).toHaveText("Estimate: about $300 for $300 on paper, almost nothing lost.");
    await sol.getByRole("button", { name: "25%" }).click();
    await expect(estimate(sol)).toHaveText("Estimate: about $75.00 for $75.00 on paper, almost nothing lost.");

    const fake = await openRow(page, "FAKE");
    await expect(estimate(fake)).toHaveText("Estimate: about $0 for $31,502 on paper. Its trading pools hold almost nothing, so there is no one to sell this to.");
    // 31,501.8714 / 2 = 15,750.94 and / 4 = 7,875.47
    await fake.getByRole("button", { name: "50%" }).click();
    await expect(estimate(fake)).toHaveText("Estimate: about $0 for $15,751 on paper. Its trading pools hold almost nothing, so there is no one to sell this to.");
    await fake.getByRole("button", { name: "25%" }).click();
    await expect(estimate(fake)).toHaveText("Estimate: about $0 for $7,875 on paper. Its trading pools hold almost nothing, so there is no one to sell this to.");
  });

  test("the chosen size resets when the row is closed and reopened", async ({ page }) => {
    await scan(page, W.happy);
    const thin = await openRow(page, "THIN");
    await thin.getByRole("button", { name: "25%" }).click();
    await rowToggle(thin).click();
    await rowToggle(thin).click();
    await expect(thin.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });
});
