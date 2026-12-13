import {
  HONEYPOT_ADVICE,
  HONEYPOT_FLAG,
  KEYED_URL,
  advice,
  allRows,
  detail,
  estimate,
  expect,
  facts,
  failedRequest,
  headlineNumber,
  headlineSentence,
  honeypotAdvice,
  honeypotFlag,
  openRow,
  quoteButton,
  reasons,
  row,
  rowAmounts,
  rowChip,
  rowToggle,
  scan,
  test,
} from "./fixtures";
import { EXAMPLES, M, W, WSOL } from "./scenarios.mjs";

// What the chain itself says about a token: frozen accounts, Token-2022 settings, and who holds it.
// In W.blocked, W.powers and W.facts every token balance is 1,000 tokens at $1 with $1,000,000 in its pools:
//   plain sale    1000 / (1 + 1500/1,000,000)          = 998.50
//   40% frozen     600 / (1 +  900/1,000,000)          = 599.46
//   5% fee         950 / (1 + 1425/1,000,000)          = 948.65
//   fee capped at 10 tokens (1% of 1,000): 990 / (1 + 1485/1,000,000) = 988.53
//   25% fee        750 / (1 + 1125/1,000,000)          = 749.16

test.describe("tokens the chain stops from being sold", () => {
  test("headline: frozen and unmovable tokens count as $0 sellable and are named in the sentence", async ({ page }) => {
    await scan(page, W.blocked);
    // Paper: 7 tokens with a price at $1,000 + 1 SOL at $150 = 7,150.
    // Sellable: 599.46 + 948.65 + 988.53 + 749.16 + 150.00 = 3,435.80
    await expect(headlineNumber(page, "Paper value")).toHaveText("$7,150");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$3,436");
    await expect(headlineSentence(page)).toHaveText(
      "About 48% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $3,714. 2 tokens are in markets too small to take them at their price. 4 tokens can't be sold at all: frozen in this wallet, built not to move or paused by the issuer. Show those tokens",
    );
  });

  test("a token frozen in the wallet: Can't sell, $0, with advice, and no sell-size or quote", async ({ page }) => {
    await scan(page, W.blocked);
    const r = row(page, "FROZ");
    await expect(rowChip(r)).toHaveText("Can't sell");
    await expect(rowAmounts(r)).toHaveText("est. $0of $1,000");
    await openRow(page, "FROZ");
    await expect(reasons(r)).toHaveText(["This token is frozen in this wallet. It can't be sent or sold unless its issuer unfreezes it."]);
    await expect(advice(r)).toHaveText("There is nothing to do from your side. Don't pay anyone who offers to unfreeze it.");
    await expect(r.getByText("If you sold this much of it at once:")).toHaveCount(0);
    await expect(quoteButton(r)).toHaveCount(0);
    await expect(detail(r, "Balance")).toHaveText("1,000");
    await expect(detail(r, "Price")).toHaveText("$1.00");
  });

  test("a frozen token with no price stays in the main list, not in the no-price group", async ({ page }) => {
    await scan(page, W.blocked);
    const r = row(page, "FRNP");
    await expect(r).toBeVisible();
    await expect(rowChip(r)).toHaveText("Can't sell");
    await expect(rowAmounts(r)).toHaveText("est. $0of $0");
    await expect(page.getByText("with no price, or worth less than a cent")).toHaveCount(0);
  });

  test("a token built not to move, and a token whose transfers are paused: Can't sell", async ({ page }) => {
    await scan(page, W.blocked);
    const soul = await openRow(page, "SOUL");
    await expect(rowChip(soul)).toHaveText("Can't sell");
    await expect(rowAmounts(soul)).toHaveText("est. $0of $1,000");
    await expect(reasons(soul)).toHaveText(["This token is built so it can't be moved to another wallet, so it can't be sold."]);
    await expect(quoteButton(soul)).toHaveCount(0);

    const paused = await openRow(page, "PAUS");
    await expect(rowChip(paused)).toHaveText("Can't sell");
    await expect(reasons(paused)).toHaveText(["Its issuer has paused all transfers of this token, so it can't be sold right now."]);
    await expect(quoteButton(paused)).toHaveCount(0);
  });

  test("a balance that is 40% frozen: only the free part is counted, sized and quoted", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.blocked);
    const r = await openRow(page, "HALF");
    await expect(rowAmounts(r)).toHaveText("est. $599of $1,000");
    await expect(reasons(r)).toContainText(["40% of this balance is frozen in this wallet and can't be sold."]);
    await expect(estimate(r)).toHaveText("Estimate: about $599 for $600 on paper. Roughly $0.54 is lost because a sale this size pushes the price down.");
    // 25% of the free 600: 150 / (1 + 225/1,000,000) = 149.97
    await r.getByRole("button", { name: "25%" }).click();
    await expect(estimate(r)).toHaveText("Estimate: about $150 for $150 on paper. Roughly $0.03 is lost because a sale this size pushes the price down.");
    await r.getByRole("button", { name: "All" }).click();
    await quoteButton(r).click();
    // The mock pays 0.97 USDC per token: 600 free tokens -> $582.
    await expect(r.getByText("Live quote: $582 via Jupiter, right now")).toBeVisible();
    const calls = await mock.log({ kind: "jup", mint: M.halfFrozen, since: String(since) });
    expect(calls.map((c) => c.amount)).toEqual(["600000000"]); // 600 tokens with 6 decimals, not 1,000
  });

  // Was a bug until 13 Dec: a balance that was 40% frozen read "Easy to sell" and "you could sell all of it".
  // The first sentence now speaks only of the part that isn't frozen, and a fifth or more frozen is never "easy".
  test("a partly frozen balance is not described as one you could sell all of", async ({ page }) => {
    await scan(page, W.blocked);
    const r = await openRow(page, "HALF");
    expect((await reasons(r).allInnerTexts()).join(" ")).not.toContain("sell all of it");
    // Two fifths of it locked is not "easy", however deep the market.
    await expect(rowChip(r)).toHaveText("Hard to sell");
    await expect(reasons(r)).toHaveText([
      "Small next to its market: selling the part that isn't frozen should hardly move the price.",
      "40% of this balance is frozen in this wallet and can't be sold.",
      "The issuer can freeze this token in your wallet, which would stop you moving or selling it.",
    ]);
  });

  test("a 5% transfer fee: said in plain words and taken off the estimate", async ({ page }) => {
    await scan(page, W.blocked);
    const r = await openRow(page, "FEE5");
    await expect(rowChip(r)).toHaveText("Easy to sell");
    await expect(rowAmounts(r)).toHaveText("est. $949of $1,000");
    await expect(reasons(r)).toContainText(["This token takes 5% of every transfer, including your sale."]);
    await expect(estimate(r)).toHaveText("Estimate: about $949 for $1,000 on paper. Roughly $51.35 is lost because a sale this size pushes the price down and the token takes its fee.");
  });

  test("a 25% transfer fee makes the token Hard to sell", async ({ page }) => {
    await scan(page, W.blocked);
    const r = await openRow(page, "FEE25");
    await expect(rowChip(r)).toHaveText("Hard to sell");
    await expect(rowAmounts(r)).toHaveText("est. $749of $1,000");
    await expect(reasons(r)).toHaveText(["Your holding is small next to its market, but the token itself takes 25% of every transfer, including your sale."]);
    await expect(estimate(r)).toHaveText("Estimate: about $749 for $1,000 on paper. Roughly $251 is lost because a sale this size pushes the price down and the token takes its fee.");
  });

  // Was a bug until 13 Dec: a token that takes a quarter of every sale still read "you could sell all of it at
  // close to this price". A fee of a fifth or more now leads the row.
  test("a token with a 25% fee is not described as one you could sell at close to its price", async ({ page }) => {
    await scan(page, W.blocked);
    const r = await openRow(page, "FEE25");
    expect((await reasons(r).allInnerTexts()).join(" ")).not.toContain("at close to this price");
  });

  test("a fee with a cap: the whole balance pays the cap, here 1%", async ({ page }) => {
    await scan(page, W.blocked);
    const r = await openRow(page, "FEEC"); // 5%, but never more than 10 tokens per transfer
    await expect(rowAmounts(r)).toHaveText("est. $989of $1,000");
    await expect(estimate(r)).toHaveText("Estimate: about $989 for $1,000 on paper. Roughly $11.47 is lost because a sale this size pushes the price down and the token takes its fee.");
  });

  // BUG (NOTE): the fee share is worked out once for the whole balance (10 tokens of 1,000 = 1%) and reused for
  // 25% and 50% (SellSize.tsx:18-20, route.ts transferFeeShare(f, amount)). Selling 250 tokens also pays the
  // 10-token cap, which is 4% of that sale, not 1%: 240 / (1 + 360/1,000,000) = $239.91, but the screen says $247.
  // The row's sentence has the same slip: "takes 1% of every transfer" is only true for a transfer of this size.
  // Suggested fix: pass transferFeeBps and transferFeeMaxUi to the client and compute the share per size;
  // word the reason as "takes 5% of every transfer, up to 10 tokens".
  test("a capped fee is worked out for the size being sold", async ({ page }) => {
    test.fail();
    await scan(page, W.blocked);
    const r = await openRow(page, "FEEC");
    await r.getByRole("button", { name: "25%" }).click();
    expect(await estimate(r).innerText()).toContain("about $240 for $250 on paper");
  });

  test("order: priced rows by paper value, then the frozen one without a price", async ({ page }) => {
    await scan(page, W.blocked);
    const symbols = await allRows(page).evaluateAll((lis) => lis.map((li) => li.querySelector("button > span:nth-child(2) > span")?.textContent));
    expect(symbols).toEqual(["FROZ", "HALF", "SOUL", "PAUS", "FEE5", "FEEC", "FEE25", "SOL", "FRNP"]);
  });
});

test.describe("powers an issuer keeps", () => {
  test("each power gets a plain sentence; several are listed in one; a dollar coin is not alarming", async ({ page }) => {
    await scan(page, W.powers);
    // 4 tokens at 998.50 + USDC 1,000.00 + SOL 150.00 = 5,144.01 of 5,150
    await expect(headlineNumber(page, "Paper value")).toHaveText("$5,150");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$5,144");
    await expect(headlineSentence(page)).toHaveText("Nearly all of this wallet's paper value could be sold at today's prices.");

    await expect(reasons(await openRow(page, "PABL"))).toHaveText(["Small next to its market: selling all of it should hardly move the price.", "Its issuer can pause all transfers of this token."]);
    await expect(reasons(await openRow(page, "DELG"))).toHaveText([
      "Small next to its market: selling all of it should hardly move the price.",
      "Someone chosen by its issuer can move or destroy this token in any wallet, including yours.",
    ]);
    await expect(reasons(await openRow(page, "HOOK"))).toHaveText([
      "Small next to its market: selling all of it should hardly move the price.",
      "Every transfer of this token runs extra code chosen by its issuer, which could block a sale.",
    ]);
    await expect(reasons(await openRow(page, "MANY"))).toHaveText([
      "Small next to its market: selling all of it should hardly move the price.",
      "Its issuer keeps control over it: it can freeze it in your wallet, create more of it and pause all transfers of it.",
    ]);
    await expect(reasons(await openRow(page, "USDC"))).toHaveText([
      "Small next to its market: selling all of it should hardly move the price.",
      "Its issuer keeps special powers over it, such as freezing it or creating more. That is normal for a regulated dollar coin.",
    ]);
  });

  test("the API carries the on-chain flags", async ({ request }) => {
    const json = await (await request.get(`/api/scan?address=${W.powers}`)).json();
    const byMint = Object.fromEntries(json.holdings.map((h: { mint: string }) => [h.mint, h]));
    expect(byMint[M.pausable]).toMatchObject({ pausable: true, paused: false, freezable: false, mintable: false });
    expect(byMint[M.delegate]).toMatchObject({ permanentDelegate: true });
    expect(byMint[M.hook]).toMatchObject({ transferHook: true });
    expect(byMint[M.manyPowers]).toMatchObject({ freezable: true, mintable: true, pausable: true });

    const blocked = await (await request.get(`/api/scan?address=${W.blocked}`)).json();
    const b = Object.fromEntries(blocked.holdings.map((h: { mint: string }) => [h.mint, h]));
    expect(blocked.summary.counts).toEqual({ easy: 3, thin: 0, hard: 2, none: 0, blocked: 4 });
    expect(b[M.halfFrozen]).toMatchObject({ verdict: "hard" });
    expect(b[M.frozen]).toMatchObject({ verdict: "blocked", frozenShare: 1, sellableUsd: 0, paperUsd: 1000 });
    expect(b[M.halfFrozen].frozenShare).toBeCloseTo(0.4, 10);
    expect(b[M.halfFrozen].sellableUsd).toBeCloseTo(599.4605, 3);
    expect(b[M.feeFive].transferFeeShare).toBeCloseTo(0.05, 10);
    expect(b[M.feeFive].sellableUsd).toBeCloseTo(948.6482, 3);
    expect(b[M.feeCapped].transferFeeShare).toBeCloseTo(0.01, 10);
    expect(b[M.feeQuarter]).toMatchObject({ verdict: "hard" });
    expect(b[M.soulbound]).toMatchObject({ verdict: "blocked", nonTransferable: true });
    expect(b[M.paused]).toMatchObject({ verdict: "blocked", paused: true });
  });
});

test.describe("who holds a token (asked for when its row is opened)", () => {
  // This test counts the first lookup of CONC's holders on this server (answers are kept for ten minutes), so no other
  // spec file may open a CONC row or ask /api/token about it on the keyless server.
  test("nothing is asked until a row is opened, and SOL is never asked about", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.facts);
    expect((await mock.log({ kind: "cg-info", since: String(since) })).filter((e) => e.mint === M.concentrated)).toEqual([]);
    await openRow(page, "CONC");
    await expect(facts(row(page, "CONC")).locator("li")).toHaveCount(2);
    expect((await mock.log({ kind: "cg-info", mint: M.concentrated, since: String(since) })).length).toBeGreaterThanOrEqual(1);

    const requests: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/token")) requests.push(r.url());
    });
    await openRow(page, "SOL");
    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
  });

  test("concentrated, widely held and single-holder tokens each read correctly", async ({ page }) => {
    await scan(page, W.facts);
    await expect(facts(await openRow(page, "CONC")).locator("li")).toHaveText([
      "Its 10 biggest holders own 87% of it. If they sell first, there is less left for everyone else.",
      "12,345 wallets hold it.",
    ]);
    await expect(facts(await openRow(page, "SPRD")).locator("li")).toHaveText(["Its 10 biggest holders own 12% of it.", "250,000 wallets hold it."]);
    await expect(facts(await openRow(page, "ONE")).locator("li")).toHaveText([
      "Its 10 biggest holders own more than 99% of it. If they sell first, there is less left for everyone else.",
      "Only 1 wallet holds it.",
    ]);
  });

  test("a token Coingecko flags as a honeypot gets a warning when its row is opened", async ({ page }) => {
    await scan(page, W.facts);
    const r = await openRow(page, "HPOT");
    await expect(honeypotFlag(r)).toHaveText(HONEYPOT_FLAG);
    await expect(honeypotAdvice(r)).toHaveText(HONEYPOT_ADVICE);
    await expect(facts(r).locator("li")).toHaveText(["Its 10 biggest holders own 97% of it. If they sell first, there is less left for everyone else.", "4,321 wallets hold it."]);
  });

  // Was a bug until 13 Dec: the flag arrived when the row was opened and nothing else on the row changed.
  // Now the row turns to Can't sell at $0 and the warning leads it. With a key the largest holdings are
  // checked during the wallet check instead (see the last blocks of this file).
  test("a token flagged as a honeypot is not labelled Easy to sell once the flag is known", async ({ page }) => {
    await scan(page, W.facts);
    const r = row(page, "HPOT");
    await expect(rowChip(r)).toHaveText("Easy to sell"); // without a key the flag is only looked up when the row is opened
    await openRow(page, "HPOT");
    await expect(honeypotFlag(r)).toBeVisible();
    await expect(rowChip(r)).toHaveText("Can't sell");
    await expect(rowAmounts(r)).toHaveText("est. $0of $1,000");
    // The market reasons and the sell sizes go: the token is a trap whatever its market looks like.
    await expect(reasons(r)).toHaveCount(0);
    await expect(quoteButton(r)).toHaveCount(0);
    // The flag stays on the row after it is closed.
    await rowToggle(r).click();
    await expect(rowChip(r)).toHaveText("Can't sell");
    await expect(rowAmounts(r)).toHaveText("est. $0of $1,000");
  });

  test("while the lookup runs the row says so; a slow answer still lands", async ({ page }) => {
    await scan(page, W.facts);
    const r = row(page, "FSLO"); // the mock holds this answer for 1.5 s
    await openRow(page, "FSLO");
    await expect(r.getByText("Looking up who holds it…")).toBeVisible();
    await expect(facts(r).locator("li")).toHaveText(["Its 10 biggest holders own 40% of it.", "777 wallets hold it."]);
    await expect(r.getByText("Looking up who holds it…")).toHaveCount(0);
  });

  test("when Coingecko is busy, down, or does not list the token, the row simply shows no holder facts", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(429), failedRequest(502));
    await scan(page, W.facts);
    for (const symbol of ["FBSY", "FDWN"]) {
      const r = await openRow(page, symbol);
      await expect(r.getByText("Looking up who holds it…")).toHaveCount(0);
      await expect(facts(r)).toHaveCount(0);
      await expect(reasons(r)).toHaveText(["Small next to its market: selling all of it should hardly move the price."]);
      await expect(quoteButton(r)).toBeEnabled();
    }
    await page.locator("summary").filter({ hasText: "with no price" }).click();
    const unknown = await openRow(page, "Unknown");
    await expect(unknown.getByText("Looking up who holds it…")).toHaveCount(0);
    await expect(facts(unknown)).toHaveCount(0);
  });

  test("closing a row while its lookup runs does not break the page", async ({ page }) => {
    await scan(page, W.facts);
    await openRow(page, "FSLO");
    await openRow(page, "CONC"); // closes FSLO mid-lookup
    await page.waitForTimeout(1800);
    await expect(facts(row(page, "CONC")).locator("li")).toHaveCount(2);
    await expect(row(page, "FSLO").getByText("777 wallets hold it.")).toHaveCount(0);
  });
});

test.describe("from the summary to the tokens that can't be sold", () => {
  test("the button after the sentence opens the first such token and brings it into view", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await scan(page, W.blocked);
    await page.getByRole("button", { name: "Show those tokens" }).click();
    const opened = allRows(page).filter({ has: page.locator("> button[aria-expanded='true']") });
    await expect(opened).toHaveCount(1);
    await expect(rowToggle(opened)).toContainText("Can't sell");
    await expect(opened).toBeInViewport();
    // Keyboard focus goes with it.
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-expanded"))).toBe("true");
  });

  test("a wallet with nothing blocked has no such button", async ({ page }) => {
    await scan(page, W.solOnly);
    await expect(page.getByRole("button", { name: /^Show (that token|those tokens)$/ })).toHaveCount(0);
  });
});

// Without a key there are about five Coingecko calls a minute, so the honeypot flag is only looked up when a row
// is opened (tested above). A paid key leaves calls to spare: the five largest holdings are asked about during
// the wallet check, and a flagged token counts as $0 from the start.
// W.trap: 1 SOL ($150) + 1,000 HPOT ($1,000, flagged) + 1,000 CONC ($1,000, est. $998.50).
test.describe("honeypot flag during the wallet check", () => {
  test.describe("with a paid key", () => {
    test.use({ baseURL: KEYED_URL });

    test("a flagged token is Can't sell and counts as $0 before any row is opened", async ({ page, mock }) => {
      const since = await mock.seq();
      await scan(page, W.trap);
      const r = row(page, "HPOT");
      await expect(rowChip(r)).toHaveText("Can't sell");
      await expect(rowAmounts(r)).toHaveText("est. $0of $1,000");
      await expect(headlineNumber(page, "Paper value")).toHaveText("$2,150");
      await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$1,149");
      await expect(headlineSentence(page)).toHaveText(
        "About 53% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1,001. 1 token can't be sold at all: flagged as a trap. Show that token",
      );
      // Asked once for each of the two priced tokens, with the key. SOL is never asked about.
      // (Only lookups made with the key are counted: other spec files talk to the stand-in at the same time.)
      const asked = (await mock.log({ kind: "cg-info", since: String(since) })).filter((e) => e.apiKey === "test-key");
      expect(asked.map((e) => e.mint).sort()).toEqual([M.concentrated, M.honeypot].sort());
      expect(asked.every((e) => e.apiKey === "test-key" && e.keyKind === "pro")).toBe(true);

      await openRow(page, "HPOT");
      await expect(reasons(r)).toHaveText(["Coingecko flags this token as a honeypot: people can buy it but can't sell it."]);
      await expect(advice(r)).toHaveText('Count it as $0. Be wary of any site or message that offers to sell or "unlock" it for you: that is a common scam.');
      await expect(facts(r).locator("li")).toHaveCount(2);
      await expect(honeypotFlag(r)).toHaveCount(0); // said once, in the reasons
      await expect(quoteButton(r)).toHaveCount(0);
      // The token that is not flagged is untouched.
      await expect(rowChip(row(page, "CONC"))).toHaveText("Easy to sell");
    });

    test("the API marks it and leaves it out of the sellable total", async ({ request }) => {
      const json = await (await request.get(`/api/scan?address=${W.trap}`)).json();
      const byMint = Object.fromEntries(json.holdings.map((h: { mint: string }) => [h.mint, h]));
      expect(json.dataMode).toBe("keyed");
      expect(byMint[M.honeypot]).toMatchObject({ verdict: "blocked", honeypot: true, sellableUsd: 0, paperUsd: 1000 });
      expect(byMint[M.concentrated].honeypot).toBeUndefined();
      expect(json.summary.counts).toEqual({ easy: 2, thin: 0, hard: 0, none: 0, blocked: 1 });
      expect(json.summary.sellableUsd).toBeCloseTo(149.99998 + 998.5022, 2);
    });
  });

  test("without a key nothing is asked during the check, and the token is flagged when its row is opened", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.trap);
    // Nothing about this wallet's tokens (other spec files talk to the stand-in at the same time, about theirs).
    const about = [M.honeypot, M.concentrated, WSOL];
    expect((await mock.log({ kind: "cg-info", since: String(since) })).filter((e) => about.includes(e.mint ?? "") && !e.apiKey)).toEqual([]);
    const r = row(page, "HPOT");
    await expect(rowChip(r)).toHaveText("Easy to sell");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$2,147");
    await openRow(page, "HPOT");
    await expect(rowChip(r)).toHaveText("Can't sell");
  });

  // Was a bug until 13 Dec (round-2 QA S2): without a key the flag lived inside the row only, and the card above kept
  // counting the token. W.trap: 1 SOL ($150.00) + CONC ($998.50) + HPOT ($998.50) = $2,147.00; without HPOT, $1,148.50.
  test("without a key: once a token is flagged, the card stops counting it as sellable", async ({ page }) => {
    await scan(page, W.trap);
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$2,147");
    const r = await openRow(page, "HPOT");
    await expect(honeypotFlag(r)).toBeVisible();
    await expect(headlineNumber(page, "Paper value")).toHaveText("$2,150");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$1,149", { timeout: 3000 });
    await expect(headlineSentence(page)).toHaveText(
      "About 53% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1,001. 1 token can't be sold at all: flagged as a trap. Show that token",
    );
    // The wallet-wide live check leaves it out: a quote can't see that a token is a trap.
    await expect(page.getByRole("button", { name: "Check the 2 largest holdings with live quotes" })).toBeVisible();
  });

  // Was a bug until 13 Dec (same finding): the flagged row still offered an estimate and a live quote.
  test("without a key: a flagged row no longer offers a sell-size estimate or a live quote", async ({ page }) => {
    await scan(page, W.trap);
    const r = await openRow(page, "HPOT");
    await expect(honeypotFlag(r)).toBeVisible();
    await expect(estimate(r)).toHaveCount(0, { timeout: 3000 });
    await expect(quoteButton(r)).toHaveCount(0, { timeout: 3000 });
  });
});

test.describe("the sentence under the two numbers", () => {
  // Was a bug until 13 Dec (round-2 QA note): the sentence always blamed "some markets are too thin, or missing".
  // It now names only what applies to the wallet (src/lib/summary.ts).
  test("when the whole gap is a token that can't be sold, thin or missing markets are not blamed", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: EXAMPLES[2].label, exact: true }).click();
    // 0.02 SOL ($3.00, deep market) + 1,000 FROZ at $1 ($1,000,000 in its pools), frozen in the wallet.
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$3.00");
    await expect(headlineSentence(page)).toContainText("1 token can't be sold at all");
    await expect(headlineSentence(page)).not.toContainText("markets are too thin, or missing", { timeout: 2000 });
  });
});
