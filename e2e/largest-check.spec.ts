import { expect, failedRequest, scan, summaryCard, test } from "./fixtures";
import { M, USDC, W } from "./scenarios.mjs";

// "Check the N largest holdings with live quotes": one tap asks Jupiter about each of the largest holdings
// (at most five, about two seconds apart) and puts the total next to the paper value and the estimate.

const startButton = (page: import("@playwright/test").Page) => summaryCard(page).getByRole("button", { name: /largest holdings with live quotes$/ });

test.describe("the wallet-wide live check", () => {
  // W.largest: three holdings of $1,000 on paper (estimate $985.22 each) and $0.15 of SOL.
  //   BIGA  Jupiter pays 0.00098 per token: $980
  //   BIGB  Jupiter finds no buyer: counts as $0
  //   BIGC  Jupiter fails (HTTP 500): not counted at all
  test("three holdings: one quoted, one with no buyer, one that could not be quoted", async ({ page, mock, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    const since = await mock.seq();
    await scan(page, W.largest);
    const card = summaryCard(page);
    await expect(startButton(page)).toHaveText("Check the 3 largest holdings with live quotes");

    await startButton(page).click();
    await expect(card.getByText(/^Asking Jupiter for live quotes: \d of 3 done…$/)).toBeVisible();
    await expect(startButton(page)).toHaveCount(0); // no second run while one is going

    // Quoted: BIGA $980. Answered: BIGA and BIGB, paper 2,000, estimate 2 x 985.22 = 1,970.44.
    await expect(card.getByText("Live quotes for 2 of the 3 largest holdings add up to")).toHaveText(
      "Live quotes for 2 of the 3 largest holdings add up to $980, against a paper value of $2,000. The estimate for the same 2 holdings is $1,970. Jupiter found no buyer for 1 of them, counted as $0. 1 could not be quoted right now.",
      { timeout: 15_000 },
    );
    await expect(card.getByRole("button", { name: "Check again" })).toBeVisible();

    // One request per holding, largest first, each for the whole balance, about two seconds apart.
    const calls = (await mock.log({ kind: "jup", since: String(since) })).filter((c) => [M.bigA, M.bigB, M.bigC].includes(c.mint ?? ""));
    expect(calls.map((c) => c.mint)).toEqual([M.bigA, M.bigB, M.bigC]);
    expect(calls.map((c) => c.amount)).toEqual(["1000000000000", "1000000000000", "1000000000000"]);
    expect(calls.every((c) => c.outputMint === USDC)).toBe(true);
    expect(calls[1].at - calls[0].at).toBeGreaterThan(2000);
    expect(calls[2].at - calls[1].at).toBeGreaterThan(2000);
  });

  // W.happy, the five largest by paper value:
  //   FAKE  31,501.87 on paper, estimate 0,        Jupiter: no buyer
  //   HARD   4,500              estimate 2,117.65, Jupiter pays 0.00025 x 9,000,000 = 2,250
  //   THIN   2,800              estimate 2,601.35, Jupiter pays 0.00132 x 2,000,000 = 2,640
  //   EASY   2,000              estimate 1,999.40, Jupiter pays 1.99 x 1,000        = 1,990
  //   T22    1,000              estimate   999.25, Jupiter pays 3.96 x 250          =   990
  //   paper 41,801.87, estimate 7,717.65, quotes 7,870
  test("five holdings, including a fake-priced one that finds no buyer", async ({ page }) => {
    await scan(page, W.happy);
    const card = summaryCard(page);
    await expect(startButton(page)).toHaveText("Check the 5 largest holdings with live quotes");
    await startButton(page).click();
    await expect(card.getByText(/^Asking Jupiter for live quotes: \d of 5 done…$/)).toBeVisible();
    await expect(card.getByText("Live quotes for the 5 largest holdings add up to")).toHaveText(
      "Live quotes for the 5 largest holdings add up to $7,870, against a paper value of $41,802. The estimate for the same holdings is $7,718. Jupiter found no buyer for 1 of them, counted as $0.",
      { timeout: 20_000 },
    );
  });

  test("not offered when there is nothing to compare: one holding, an empty wallet, or only tokens the chain blocks", async ({ page }) => {
    await scan(page, W.solOnly);
    await expect(startButton(page)).toHaveCount(0);
    await scan(page, W.empty);
    await expect(startButton(page)).toHaveCount(0);
    await scan(page, W.unpriced);
    await expect(startButton(page)).toHaveCount(0);
  });

  test("tokens the chain blocks are left out of the check", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.a11y); // FAKE, HARD, THIN, EASY, FROZ (frozen), SOL, and one token with no price
    await expect(startButton(page)).toHaveText("Check the 5 largest holdings with live quotes");
    await startButton(page).click();
    await expect(summaryCard(page).getByText("Live quotes for the 5 largest holdings add up to")).toBeVisible({ timeout: 20_000 });
    expect(await mock.log({ kind: "jup", mint: M.frozen, since: String(since) })).toEqual([]);
  });

  test("a new wallet check resets the comparison", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await scan(page, W.largest);
    await startButton(page).click();
    await expect(summaryCard(page).getByRole("button", { name: "Check again" })).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Solana wallet address").fill(W.happy);
    await page.getByRole("button", { name: "Check wallet" }).click();
    await expect(summaryCard(page)).toContainText("Wallet Happ…Path");
    await expect(startButton(page)).toHaveText("Check the 5 largest holdings with live quotes");
    await expect(summaryCard(page).getByText("Live quotes for")).toHaveCount(0);
  });

  test("when no quote can be had at all, it says so without blaming the tokens", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource/);
    await scan(page, W.largest);
    await page.route("**/api/quote?**", (route) => route.abort("failed"));
    await startButton(page).click();
    await expect(summaryCard(page).getByText("Couldn't get live quotes right now. That says nothing about these tokens. Try again in a moment.")).toBeVisible({ timeout: 15_000 });
    await expect(summaryCard(page).getByRole("button", { name: "Check again" })).toBeVisible();
  });
});
