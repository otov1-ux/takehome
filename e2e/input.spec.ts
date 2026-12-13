import type { Page } from "@playwright/test";
import { EMPTY_ADDRESS, ETHEREUM_ADDRESS, NOT_AN_ADDRESS, SOL_NAME, TRANSACTION_ID, addressInput, check, checkButton, errorAlert, expect, headlineNumber, headlineSentence, results, skeleton, statusLine, summaryCard, test } from "./fixtures";
import { EXAMPLES, W } from "./scenarios.mjs";

/** Calls to /api/scan made by the page. */
function scanRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/scan")) urls.push(r.url());
  });
  return urls;
}

test.describe("address input", () => {
  test("the idle page shows the form, the examples, the credit and no result or error", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How much of your Solana wallet could you actually sell?");
    await expect(addressInput(page)).toBeVisible();
    await expect(addressInput(page)).toHaveValue("");
    await expect(addressInput(page)).toHaveAttribute("placeholder", "Paste a Solana wallet address");
    await expect(checkButton(page)).toBeEnabled();
    await expect(checkButton(page)).toHaveText("Check wallet");
    expect(EXAMPLES).toHaveLength(3);
    for (const ex of EXAMPLES) await expect(page.getByRole("button", { name: ex.label, exact: true })).toBeEnabled();
    await expect(page.getByText("New here? Tap an example. To check your own, paste your wallet's address (the wallet's, not a token's): in a wallet app it is under Receive. Nothing to connect, nothing to sign. The examples are real public wallets, chosen because they show the gap clearly. A wallet of SOL, USDC and other large tokens will read close to 100%: the gap is in small tokens.")).toBeVisible();
    const credit = page.getByRole("link", { name: "Data by Coingecko API" });
    await expect(credit).toBeVisible();
    await expect(credit).toHaveAttribute("href", /^https:\/\/www\.coingecko\.com\/en\/api/);
    await expect(credit).toHaveAttribute("target", "_blank");
    await expect(credit).toHaveAttribute("rel", /noopener/);
    await expect(errorAlert(page)).toHaveCount(0);
    await expect(results(page)).toHaveCount(0);
    await expect(skeleton(page)).toHaveCount(0);
    await expect(statusLine(page)).toHaveText("");
  });

  test("empty input: a clear message and no request", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await checkButton(page).click();
    await expect(errorAlert(page)).toHaveText(EMPTY_ADDRESS);
    await expect(checkButton(page)).toBeEnabled();
    await expect(results(page)).toHaveCount(0);
    expect(scans).toEqual([]);
  });

  for (const [label, value, message] of [
    ["plain words", "hello world", NOT_AN_ADDRESS],
    ["digits only", "1234567890", NOT_AN_ADDRESS],
    ["an HTML tag", "<script>alert(1)</script>", NOT_AN_ADDRESS],
    ["31 characters", "A".repeat(31), NOT_AN_ADDRESS],
    ["45 characters", `${W.happy}AA`, NOT_AN_ADDRESS],
    ["a base58 look-alike with a zero in it", `${W.happy.slice(0, 42)}0`, NOT_AN_ADDRESS],
    ["right characters, but 33 bytes long (44 characters starting with z)", "z".repeat(44), NOT_AN_ADDRESS],
    ["right characters, but 31 bytes long", `1${"A".repeat(40)}`, NOT_AN_ADDRESS],
    ["a .sol name", "toly.sol", SOL_NAME],
    ["a transaction signature (88 characters)", "5".repeat(88), TRANSACTION_ID],
    ["a link to a transaction", `https://solscan.io/tx/${"5".repeat(88)}`, TRANSACTION_ID],
    ["two different addresses", `${W.happy} ${W.solOnly}`, "That text holds more than one Solana address. Paste only the wallet's own address."],
  ] as const) {
    test(`garbage (${label}): a clear message and no request`, async ({ page }) => {
      const scans = scanRequests(page);
      await page.goto("/");
      await check(page, value);
      await expect(errorAlert(page)).toHaveText(message);
      await expect(checkButton(page)).toBeEnabled();
      await expect(results(page)).toHaveCount(0);
      expect(scans).toEqual([]);
    });
  }

  test("an Ethereum address: a clear message and no request", async ({ page }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await check(page, "0x52908400098527886E0F7030069857D2E4169EE7");
    await expect(errorAlert(page)).toHaveText(ETHEREUM_ADDRESS);
    await expect(results(page)).toHaveCount(0);
    expect(scans).toEqual([]);
  });

  test("a valid address with spaces around it is trimmed and checked", async ({ page, baseURL }) => {
    const scans = scanRequests(page);
    await page.goto("/");
    await check(page, `   ${W.solOnly} \t `);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await expect(errorAlert(page)).toHaveCount(0);
    expect(scans).toEqual([`${baseURL}/api/scan?address=${W.solOnly}`]);
  });

  test("pressing Enter in the field submits", async ({ page }) => {
    await page.goto("/");
    await addressInput(page).fill(W.solOnly);
    await addressInput(page).press("Enter");
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
  });

  test("an error clears as soon as a good address is checked, and a later bad one hides the old result", async ({ page }) => {
    await page.goto("/");
    await check(page, "nope");
    await expect(errorAlert(page)).toHaveText(NOT_AN_ADDRESS);

    await check(page, W.solOnly);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await expect(errorAlert(page)).toHaveCount(0);

    await check(page, "nope again");
    await expect(errorAlert(page)).toHaveText(NOT_AN_ADDRESS);
    await expect(results(page)).toHaveCount(0);
  });

  test("the fake-price example fills the field and runs the check", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: EXAMPLES[1].label, exact: true }).click();
    await expect(addressInput(page)).toHaveValue(EXAMPLES[1].address);
    // 0.01 SOL ($1.50) + 33,872,980 FAKE at $0.00093 ($31,501.87) with $0.47 in its pools.
    await expect(summaryCard(page)).toContainText(`Wallet ${EXAMPLES[1].address.slice(0, 4)}…${EXAMPLES[1].address.slice(-4)}`);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$31,503");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$1.50");
    await expect(headlineSentence(page)).toHaveText(
      "Less than 1% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $31,502. 1 token has no price, or no market behind its price.",
    );
  });

  test("the frozen-token example fills the field and runs the check", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: EXAMPLES[2].label, exact: true }).click();
    await expect(addressInput(page)).toHaveValue(EXAMPLES[2].address);
    // 0.02 SOL ($3.00) + 1,000 FROZ at $1, all of it frozen in the wallet.
    await expect(headlineNumber(page, "Paper value")).toHaveText("$1,003");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$3.00");
    await expect(headlineSentence(page)).toHaveText(
      "Less than 1% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1,000. 1 token can't be sold at all: frozen in this wallet. Show that token",
    );
  });

  for (const [label, wrap] of [
    ["a Solscan link", (a: string) => `https://solscan.io/account/${a}`],
    ["a Solana Explorer link", (a: string) => `https://explorer.solana.com/address/${a}?cluster=mainnet-beta`],
    ["a payment link", (a: string) => `solana:${a}?amount=1`],
    ["quotes and a full stop", (a: string) => `"${a}".`],
  ] as const) {
    test(`the address is picked out of ${label}`, async ({ page, baseURL }) => {
      const scans = scanRequests(page);
      await page.goto("/");
      await check(page, wrap(W.solOnly));
      await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
      await expect(addressInput(page)).toHaveValue(W.solOnly);
      await expect(errorAlert(page)).toHaveCount(0);
      expect(scans).toEqual([`${baseURL}/api/scan?address=${W.solOnly}`]);
    });
  }

  test("after a check the address bar is a link to that result, and a reload shows it again", async ({ page, baseURL }) => {
    await page.goto("/");
    await check(page, W.solOnly);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    expect(page.url()).toBe(`${baseURL}/?a=${W.solOnly}`);
    await page.reload();
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await expect(addressInput(page)).toHaveValue(W.solOnly);
  });

  test("the error is tied to the field, and the field is marked invalid only while the error shows", async ({ page }) => {
    await page.goto("/");
    await expect(addressInput(page)).not.toHaveAttribute("aria-invalid", "true");
    await check(page, "nope");
    await expect(addressInput(page)).toHaveAttribute("aria-invalid", "true");
    await expect(addressInput(page)).toHaveAttribute("aria-describedby", "addr-error");
    await expect(page.locator("#addr-error")).toHaveText(NOT_AN_ADDRESS);
    await check(page, W.solOnly);
    await expect(summaryCard(page)).toBeVisible();
    await expect(addressInput(page)).not.toHaveAttribute("aria-invalid", "true");
  });

  test("starting a check from the keyboard keeps focus on the button", async ({ page }) => {
    await page.goto("/");
    await addressInput(page).fill(W.solOnly);
    await checkButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(summaryCard(page)).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Check wallet");
  });

  test("the thin-market example fills the field and runs the check", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: EXAMPLES[0].label, exact: true }).click(); // the mock answers this one after 2.5 s
    await expect(addressInput(page)).toHaveValue(EXAMPLES[0].address);
    // 3 SOL ($450) + THIN ($2,800) + EASY ($2,000) = $5,250 on paper; 449.99 + 2601.35 + 1999.40 = $5,051 sellable.
    await expect(headlineNumber(page, "Paper value")).toHaveText("$5,250");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$5,051");
    await expect(headlineSentence(page)).toHaveText(
      "About 96% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $199. 1 token is in a market too small to take it at its price.",
    );
  });

  test("the field does not autocorrect, autocapitalise or spell-check an address", async ({ page }) => {
    await page.goto("/");
    const input = addressInput(page);
    await expect(input).toHaveAttribute("autocomplete", "off");
    await expect(input).toHaveAttribute("autocapitalize", "off");
    await expect(input).toHaveAttribute("spellcheck", "false");
  });
});
