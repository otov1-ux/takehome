import type { Page } from "@playwright/test";
import { addressInput, check, checkButton, errorAlert, expect, failedRequest, headlineNumber, headlineSentence, results, skeleton, statusLine, summaryCard, test } from "./fixtures";
import { EXAMPLES, W } from "./scenarios.mjs";
import { injectWallets } from "./wallets";

function scanRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/scan")) urls.push(r.url());
  });
  return urls;
}

const [THIN_EXAMPLE, FAKE_EXAMPLE] = EXAMPLES; // the mock answers the first one after 2.5 s, the second at once
const exampleButton = (page: Page, ex: { label: string }) => page.getByRole("button", { name: ex.label, exact: true });

test.describe("loading state", () => {
  test("a slow Solana RPC: placeholder blocks, a line for screen readers and a busy button until the result arrives", async ({ page }) => {
    await page.goto("/");
    await check(page, W.slowRpc); // the mock holds each RPC answer for 1.5 s

    await expect(checkButton(page)).toHaveText("Checking…");
    await expect(checkButton(page)).toHaveAttribute("aria-disabled", "true");
    // Busy, but still a button that can hold focus (round 1, QA N5).
    await expect(checkButton(page)).toHaveJSProperty("disabled", false);
    await expect(checkButton(page)).toBeFocused();
    await expect(statusLine(page)).toHaveText("Reading the wallet and pricing its tokens…");
    const blocks = skeleton(page);
    await expect(blocks).toBeVisible();
    await expect(blocks).toHaveAttribute("aria-hidden", "true"); // decoration: the status line carries the words
    await expect(blocks.locator("> div")).toHaveCount(3);
    for (const block of await blocks.locator("> div").all()) await expect(block).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    await expect(errorAlert(page)).toHaveCount(0);
    // The examples are marked busy too.
    for (const ex of EXAMPLES) await expect(exampleButton(page, ex)).toHaveAttribute("aria-disabled", "true");

    // 2 SOL at $150 + 5 RPCT at $1, both in deep markets.
    await expect(headlineNumber(page, "Paper value")).toHaveText("$305");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$305");
    await expect(blocks).toHaveCount(0);
    await expect(checkButton(page)).toHaveAttribute("aria-disabled", "false");
    await expect(checkButton(page)).toHaveText("Check wallet");
    await expect(checkButton(page)).toBeFocused();
    await expect(statusLine(page)).toHaveText("Done. Paper value $305. Sellable now, estimated: $305.");
    for (const ex of EXAMPLES) await expect(exampleButton(page, ex)).toHaveAttribute("aria-disabled", "false");
  });

  test("slow price data: the same loading state", async ({ page }) => {
    await page.goto("/");
    await check(page, W.slowCg); // the mock holds the Coingecko answer for 1.5 s
    await expect(skeleton(page)).toBeVisible();
    await expect(checkButton(page)).toHaveAttribute("aria-disabled", "true");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$305"); // 2 SOL + 5 SLOW at $1
    await expect(skeleton(page)).toHaveCount(0);
  });

  test("a new check hides the previous result and error while it runs", async ({ page }) => {
    await page.goto("/");
    await check(page, W.solOnly);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");

    await check(page, W.slowRpc);
    await expect(skeleton(page)).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    await expect(summaryCard(page)).toContainText("Wallet S1ow…S1ow");

    await check(page, "not an address");
    await expect(errorAlert(page)).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    await check(page, W.slowOk);
    await expect(skeleton(page)).toBeVisible();
    await expect(errorAlert(page)).toHaveCount(0);
    await expect(summaryCard(page)).toContainText("Wallet S1ow…Done");
  });

  test("a share link shows the loading state from the first paint of the check", async ({ page }) => {
    await page.goto(`/?a=${W.slowOk}`);
    await expect(skeleton(page)).toBeVisible();
    await expect(checkButton(page)).toHaveText("Checking…");
    await expect(addressInput(page)).toHaveValue(W.slowOk);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$1,200"); // 8 SOL at $150
  });
});

test.describe("double submit", () => {
  test("a double click on the button sends one request", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await addressInput(page).fill(W.slowRpc);
    await checkButton(page).dblclick();
    await expect(summaryCard(page)).toBeVisible();
    expect(scans).toHaveLength(1);
  });

  test("pressing Enter twice sends one request", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await addressInput(page).fill(W.slowRpc);
    await addressInput(page).press("Enter");
    await addressInput(page).press("Enter");
    await expect(skeleton(page)).toBeVisible();
    await addressInput(page).press("Enter");
    await expect(summaryCard(page)).toBeVisible();
    expect(scans).toHaveLength(1);
  });

  test("the button takes no second press while a check runs, by mouse or by keyboard", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await check(page, W.slowRpc);
    await expect(checkButton(page)).toHaveAttribute("aria-disabled", "true");
    await checkButton(page).click({ force: true });
    await page.keyboard.press("Enter"); // focus is still on the button
    await page.keyboard.press("Space");
    await expect(summaryCard(page)).toBeVisible();
    expect(scans).toHaveLength(1);
  });

  test("an example pressed twice sends one request", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await exampleButton(page, THIN_EXAMPLE).dblclick();
    await expect(summaryCard(page)).toContainText("Wallet 6hd3…TAgw");
    expect(scans).toHaveLength(1);
  });
});

test.describe("a second check started while the first is still running", () => {
  // The slow example: 3 SOL ($450) + THIN ($2,800) + EASY ($2,000) = $5,250 on paper;
  // 450.00 + 2,601.35 + 1,999.40 = $5,050.75 sellable, 96%, $199.25 short.
  test("a fast check, then a slow one: the second one is shown", async ({ page }) => {
    await page.goto("/");
    await exampleButton(page, FAKE_EXAMPLE).click();
    await exampleButton(page, THIN_EXAMPLE).click(); // waits for the first check to end, then starts
    await expect(summaryCard(page)).toContainText("Wallet 6hd3…TAgw");
    await expect(addressInput(page)).toHaveValue(THIN_EXAMPLE.address);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$5,250");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$5,051");
    await expect(headlineSentence(page)).toHaveText(
      "About 96% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $199. 1 token is in a market too small to take it at its price.",
    );
  });

  test("an example pressed while another check runs is ignored: one request, and the running check's result is shown under its own address", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await exampleButton(page, THIN_EXAMPLE).click(); // answers after 2.5 s
    await expect(skeleton(page)).toBeVisible();
    await expect(exampleButton(page, FAKE_EXAMPLE)).toHaveAttribute("aria-disabled", "true");
    await exampleButton(page, FAKE_EXAMPLE).click({ force: true });

    await expect(summaryCard(page)).toContainText("Wallet 6hd3…TAgw");
    await expect(addressInput(page)).toHaveValue(THIN_EXAMPLE.address);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$5,250");
    expect(scans).toHaveLength(1);
  });

  test("a second check via the form is not started while one runs", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await check(page, W.slowRpc);
    await addressInput(page).fill(W.solOnly);
    await addressInput(page).press("Enter");
    await expect(summaryCard(page)).toContainText("Wallet S1ow…S1ow");
    expect(scans).toHaveLength(1);
  });

  // Round 1: a stale result could replace a newer one. The buttons are now busy while a check runs, but a wallet
  // that answers its connect prompt late still starts a check of its own. The check started last must win.
  test("a wallet that connects while a slow check runs: its result is shown and the slow answer is dropped", async ({ page, baseURL }) => {
    await injectWallets(page, [{ name: "Latecomer", accounts: [{ address: W.walletA }], connectAfterMs: 700 }]);
    await page.goto("/");
    const slowAnswer = page.waitForResponse((r) => r.url().includes(`address=${THIN_EXAMPLE.address}`));
    await page.getByRole("button", { name: "Connect Latecomer" }).click(); // the prompt is "open" for 0.7 s
    await exampleButton(page, THIN_EXAMPLE).click(); // answers after 2.5 s

    // The wallet's own check: 4 SOL at $150.
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$600");
    await expect(addressInput(page)).toHaveValue(W.walletA);

    // Then the example's answer comes in. It is stale and must be dropped.
    await slowAnswer;
    await page.waitForTimeout(400);
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$600");
    await expect(addressInput(page)).toHaveValue(W.walletA);
    await expect(skeleton(page)).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/?a=${W.walletA}`);
  });

  test("a slow failure does not replace a newer, successful check", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await injectWallets(page, [{ name: "Latecomer", accounts: [{ address: W.walletB }], connectAfterMs: 700 }]);
    await page.goto("/");
    const slowAnswer = page.waitForResponse((r) => r.url().includes(`address=${W.slowFail}`));
    await page.getByRole("button", { name: "Connect Latecomer" }).click();
    await check(page, W.slowFail); // fails after 2.5 s
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$900"); // 6 SOL at $150

    await slowAnswer;
    await page.waitForTimeout(400);
    await expect(errorAlert(page)).toHaveCount(0);
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
    await expect(addressInput(page)).toHaveAttribute("aria-invalid", "false");
  });
});
