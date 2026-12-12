import { allRows, detail, errorAlert, expect, footnote, headlineNumber, headlineSentence, noPriceGroup, openRow, reasons, results, row, rowAmounts, rowChip, scan, statusLine, summaryCard, test } from "./fixtures";
import { W } from "./scenarios.mjs";

test.describe("edge wallets", () => {
  test("an empty wallet: zeros and a plain sentence, no rows", async ({ page }) => {
    await scan(page, W.empty);
    await expect(summaryCard(page).getByText("Wallet Empt…None")).toBeVisible();
    await expect(headlineNumber(page, "Paper value")).toHaveText("$0");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$0");
    await expect(summaryCard(page).locator("[aria-hidden] > div")).toHaveAttribute("style", /width:\s*0%/);
    await expect(results(page).getByText("No SOL or tokens found in this wallet. NFTs are not counted.")).toBeVisible();
    await expect(allRows(page)).toHaveCount(0);
    await expect(noPriceGroup(page)).toHaveCount(0);
    await expect(errorAlert(page)).toHaveCount(0);
    await expect(statusLine(page)).toHaveText("Done. Paper value $0. Sellable now, estimated: $0.");
    await expect(footnote(page)).not.toContainText("empty token account");
  });

  test("SOL only: one easy row", async ({ page }) => {
    await scan(page, W.solOnly);
    // 2.5 SOL at $150 = $375; 375 / (1 + 562.5 / 1.5e9) = 374.99986
    await expect(headlineNumber(page, "Paper value")).toHaveText("$375");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$375");
    await expect(summaryCard(page).locator("[aria-hidden] > div")).toHaveAttribute("style", /width:\s*100%/);
    await expect(headlineSentence(page)).toHaveText("Nearly all of this wallet's paper value could be sold at today's prices.");
    await expect(allRows(page)).toHaveCount(1);
    const sol = row(page, "SOL");
    await expect(rowAmounts(sol)).toHaveText("est. $375of $375");
    await expect(rowChip(sol)).toHaveText("Easy to sell");
    await openRow(page, "SOL");
    await expect(detail(sol, "Balance")).toHaveText("2.5");
    await expect(results(page).getByText("No SOL or tokens found in this wallet.")).toHaveCount(0);
  });

  test("only unpriced tokens: zeros, and the tokens listed in the collapsed group", async ({ page }) => {
    await scan(page, W.unpriced);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$0");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$0");
    await expect(headlineSentence(page)).toHaveText("Nothing in this wallet has a market price right now.");
    await expect(results(page).locator("> ul > li")).toHaveCount(0);
    await expect(results(page).getByText("No SOL or tokens found in this wallet.")).toHaveCount(0);

    const group = noPriceGroup(page);
    await expect(group.locator("summary")).toHaveText("3 tokens with no price, or worth less than a cent");
    await group.locator("summary").click();
    await expect(group.locator("> ul > li")).toHaveCount(3);
    await expect(row(page, "Unknown").getByText("Unlisted token", { exact: true })).toBeVisible();
    await expect(row(page, "DEAD2").getByText("Dead Two", { exact: true })).toBeVisible();
    // A price of exactly 0 is no price.
    const zero = await openRow(page, "ZERO");
    await expect(reasons(zero)).toHaveText([
      "We couldn't find a price for this token, so it counts as $0 here. It may still be worth something, for example a staking or pool receipt.",
    ]);
    await expect(detail(zero, "Balance")).toHaveText("56");
    await expect(detail(zero, "Price")).toHaveText("$0");
  });

  test("a single unpriced token reads in the singular", async ({ page }) => {
    await scan(page, W.oneDead);
    await expect(noPriceGroup(page).locator("summary")).toHaveText("1 token with no price, or worth less than a cent");
  });

  test("an address nobody has used reads as an empty wallet", async ({ page }) => {
    await scan(page, W.neverUsed);
    await expect(headlineSentence(page)).toHaveText("Nothing in this wallet has a market price right now.");
    await expect(results(page).getByText("No SOL or tokens found in this wallet. NFTs are not counted.")).toBeVisible();
  });

  test("a holding worth less than a cent goes with the no-price group, and its tiny balance is not shown as 0", async ({ page }) => {
    await scan(page, W.quotes); // holds 0.000002 QDUST at $1
    await noPriceGroup(page).locator("summary").click();
    const dust = await openRow(page, "QDUST");
    await expect(rowAmounts(dust)).toHaveText("est. $0.00of $0.00");
    await expect(detail(dust, "Balance")).toHaveText("0.000002");
    await expect(detail(dust, "Price")).toHaveText("$1.00");
  });
});
