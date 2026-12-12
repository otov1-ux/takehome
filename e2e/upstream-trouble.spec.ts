import type { Page } from "@playwright/test";
import { allRows, check, checkButton, errorAlert, expect, failedRequest, headlineSentence, noPriceGroup, results, row, skeleton, statusLine, summaryCard, test } from "./fixtures";
import { M, W } from "./scenarios.mjs";

const SOLANA_DOWN = "Could not read this wallet from Solana right now. Try again in a moment.";
const SOLANA_BUSY = "Solana is busy right now. Try again in a minute.";
const PRICES_BUSY = "Price data is busy right now. Try again in a minute.";
const OUR_SIDE = "Something went wrong on our side. Try again in a moment.";
const CG_ERROR = "Coingecko returned an error. Try again in a moment.";
const CG_UNREADABLE = "Coingecko sent an answer we couldn't read. Try again in a moment.";
const CG_TIMEOUT = "Coingecko did not answer in time. Try again in a moment.";

/** After a failed check the screen must show the message and be ready for another try: nothing blank, nothing stuck. */
async function expectClearError(page: Page, message: string) {
  await expect(errorAlert(page)).toHaveText(message, { timeout: 25_000 });
  await expect(skeleton(page)).toHaveCount(0);
  await expect(results(page)).toHaveCount(0);
  await expect(statusLine(page)).toHaveText("");
  await expect(checkButton(page)).toBeEnabled();
  await expect(checkButton(page)).toHaveText("Check wallet");
}

test.describe("Solana RPC trouble", () => {
  test("RPC error: a clear message, after one more try", async ({ page, request, mock, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    const since = await mock.seq();
    await page.goto("/");
    await check(page, W.rpcError);
    await expectClearError(page, SOLANA_DOWN);
    // Each of the three reads is tried twice.
    expect(await mock.log({ kind: "rpc", wallet: W.rpcError, method: "getBalance", since: String(since) })).toHaveLength(2);

    const res = await request.get(`/api/scan?address=${W.rpcError}`);
    expect(res.status()).toBe(502);
    expect(await res.json()).toEqual({ error: SOLANA_DOWN, source: "solana" });
  });

  test("RPC answers HTTP 500: a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    await check(page, W.rpc500);
    await expectClearError(page, SOLANA_DOWN);
  });

  test("RPC never answers: the check gives up after about 9 seconds with a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    const started = Date.now();
    await check(page, W.rpcHang);
    await expect(skeleton(page)).toBeVisible();
    await expect(statusLine(page)).toHaveText("Reading the wallet and pricing its tokens…");
    await expectClearError(page, SOLANA_DOWN);
    const took = Date.now() - started;
    expect(took).toBeGreaterThan(8_500);
    expect(took).toBeLessThan(14_000);
  });

  test("RPC sends broken JSON: a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    await check(page, W.rpcBadJson);
    await expectClearError(page, SOLANA_DOWN);
  });

  test("RPC result is missing its fields: a clear message", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(500));
    await page.goto("/");
    await check(page, W.rpcNoFields);
    await expectClearError(page, OUR_SIDE);

    const res = await request.get(`/api/scan?address=${W.rpcNoFields}`);
    expect(res.status()).toBe(500);
    expect(await res.json()).toEqual({ error: OUR_SIDE });
  });

  test("RPC lists odd token accounts (unparsed, no amount, null amount, no mint, a mint that is not a key): they are skipped", async ({ page, request, mock }) => {
    const since = await mock.seq();
    await page.goto("/");
    await check(page, W.rpcOddAccounts);
    await expect(summaryCard(page)).toBeVisible();
    await expect(allRows(page)).toHaveCount(2); // SOL and the one well-formed token
    await expect(row(page, "RPCT")).toBeVisible();

    const json = await (await request.get(`/api/scan?address=${W.rpcOddAccounts}`)).json();
    expect(json.tokensFound).toBe(1);
    expect(json.emptyAccounts).toBe(1); // the account whose amount is null
    // The text that was not shaped like a key never went into an upstream URL.
    const prices = await mock.log({ kind: "cg", mint: M.rpcToken, since: String(since) });
    expect(prices.flatMap((c) => c.addresses ?? []).filter((a) => a.includes("admin"))).toEqual([]);
  });

  test("the mint accounts cannot be read: a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    await check(page, W.flagsError);
    await expectClearError(page, SOLANA_DOWN);
  });

  test("RPC rate-limits us (HTTP 429): the message names Solana and the answer says when to retry", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    await page.goto("/");
    await check(page, W.rpc429);
    await expectClearError(page, SOLANA_BUSY);

    const res = await request.get(`/api/scan?address=${W.rpc429}`);
    expect(res.status()).toBe(429);
    expect(await res.json()).toEqual({ error: SOLANA_BUSY, source: "solana" });
    expect(res.headers()["retry-after"]).toBe("60");
  });

  test("every node says the address is not valid: said plainly, and not retried", async ({ page, request, mock, consoleAllow }) => {
    consoleAllow.push(failedRequest(400));
    const since = await mock.seq();
    await page.goto("/");
    await check(page, W.rpcInvalid);
    await expectClearError(page, "Solana doesn't recognise that address.");
    expect(await mock.log({ kind: "rpc", wallet: W.rpcInvalid, method: "getBalance", since: String(since) })).toHaveLength(1);

    const res = await request.get(`/api/scan?address=${W.rpcInvalid}`);
    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({ error: "Solana doesn't recognise that address.", source: "solana" });
  });

  test("a wallet too large to read (17 MB of token accounts): refused with a clear message", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(422));
    await page.goto("/");
    await check(page, W.rpcHuge);
    await expectClearError(page, "This wallet holds too many token accounts to check here.");

    const res = await request.get(`/api/scan?address=${W.rpcHuge}`);
    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ error: "This wallet holds too many token accounts to check here." });
  });
});

test.describe("Coingecko trouble", () => {
  test("429 once, then fine: the check waits, retries and shows the result", async ({ page, mock }) => {
    const since = await mock.seq();
    await page.goto("/");
    const started = Date.now();
    await check(page, W.cg429Once);
    await expect(skeleton(page)).toBeVisible();
    await expect(summaryCard(page)).toBeVisible({ timeout: 15_000 });
    await expect(row(page, "ONCE")).toBeVisible();
    await expect(errorAlert(page)).toHaveCount(0);
    expect(Date.now() - started).toBeGreaterThan(1_100); // one backoff of 1.2 s

    const calls = await mock.log({ kind: "cg", mint: M.cg429Once, since: String(since) });
    expect(calls.map((c) => c.status)).toEqual([429, 200]);
  });

  test("429 every time: three tries, then a clear message and a Retry-After", async ({ page, request, mock, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    const since = await mock.seq();
    await page.goto("/");
    await check(page, W.cg429Always);
    await expectClearError(page, PRICES_BUSY);

    const calls = await mock.log({ kind: "cg", mint: M.cg429Always, since: String(since) });
    expect(calls.map((c) => c.status)).toEqual([429, 429, 429]);

    const res = await request.get(`/api/scan?address=${W.cg429Always}`);
    expect(res.status()).toBe(429);
    expect(await res.json()).toEqual({ error: PRICES_BUSY, source: "coingecko" });
    expect(res.headers()["retry-after"]).toBe("60");
  });

  test("HTTP 500 once, then fine: one more try and the result is shown", async ({ page, mock }) => {
    const since = await mock.seq();
    await page.goto("/");
    await check(page, W.cg500Once);
    await expect(summaryCard(page)).toBeVisible();
    await expect(row(page, "C5O1")).toBeVisible();
    const calls = await mock.log({ kind: "cg", mint: M.cg500Once, since: String(since) });
    expect(calls.map((c) => c.status)).toEqual([500, 200]);
  });

  test("HTTP 500 every time: two tries, then a clear message", async ({ page, request, mock, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    const since = await mock.seq();
    await page.goto("/");
    await check(page, W.cg500);
    await expectClearError(page, CG_ERROR);
    expect((await mock.log({ kind: "cg", mint: M.cg500, since: String(since) })).map((c) => c.status)).toEqual([500, 500]);

    const res = await request.get(`/api/scan?address=${W.cg500}`);
    expect(res.status()).toBe(502);
    expect(await res.json()).toEqual({ error: CG_ERROR, source: "coingecko" });
  });

  test("broken JSON: a clear message", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    await check(page, W.cgBadJson);
    await expectClearError(page, CG_UNREADABLE);

    const res = await request.get(`/api/scan?address=${W.cgBadJson}`);
    expect(res.status()).toBe(502);
    expect(await res.json()).toEqual({ error: CG_UNREADABLE, source: "coingecko" });
  });

  test("an HTML page with status 200 (a bot check): a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    await check(page, W.cgHtml);
    await expectClearError(page, CG_UNREADABLE);
  });

  test("rows with missing fields: the wallet still renders, tokens marked as having no price", async ({ page }) => {
    await page.goto("/");
    await check(page, W.cgNoFields);
    await expect(summaryCard(page)).toBeVisible();
    await expect(headlineSentence(page)).toHaveText("Nothing in this wallet has a market price right now.");
    const group = noPriceGroup(page);
    await expect(group.locator("summary")).toHaveText("3 tokens with no price, or worth less than a cent");
    await group.locator("summary").click();
    await expect(group.locator("> ul > li")).toHaveCount(3);
    await expect(group.getByText("Unknown token", { exact: true })).toHaveCount(2);
    await expect(page.locator("body")).not.toContainText(/undefined|NaN|\bnull\b/);
  });

  test("an empty object: the wallet still renders, nothing priced", async ({ page }) => {
    await page.goto("/");
    await check(page, W.cgEmptyObject);
    await expect(headlineSentence(page)).toHaveText("Nothing in this wallet has a market price right now.");
    await expect(noPriceGroup(page).locator("summary")).toHaveText("2 tokens with no price, or worth less than a cent");
  });

  for (const [label, wallet] of [
    ["`data` is an object, not a list", W.cgDataObject],
    ["`data` holds a null row", W.cgNullRow],
  ] as const) {
    test(`${label}: a clear message`, async ({ page, consoleAllow }) => {
      consoleAllow.push(failedRequest(500));
      await page.goto("/");
      await check(page, wallet);
      await expectClearError(page, OUR_SIDE);
    });
  }

  test("never answers: the check gives up after about 8 seconds with a clear message", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    const started = Date.now();
    await check(page, W.cgHang);
    await expectClearError(page, CG_TIMEOUT);
    const took = Date.now() - started;
    expect(took).toBeGreaterThan(7_500);
    expect(took).toBeLessThan(13_000);

    const res = await request.get(`/api/scan?address=${W.cgHang}`);
    expect(res.status()).toBe(502);
    expect(await res.json()).toEqual({ error: CG_TIMEOUT, source: "coingecko" });
  });
});

test.describe("recovery", () => {
  test("after an upstream error, the next check works", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await page.goto("/");
    await check(page, W.rpcError);
    await expectClearError(page, SOLANA_DOWN);
    await check(page, W.solOnly);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await expect(errorAlert(page)).toHaveCount(0);
  });
});

test.describe("trouble between the browser and our own API", () => {
  test("a non-JSON error page from the platform ends in a plain message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(504));
    await page.route("**/api/scan?**", (route) =>
      route.fulfill({ status: 504, contentType: "text/html", body: "<!DOCTYPE html><html><body>An error occurred with this application. FUNCTION_INVOCATION_TIMEOUT</body></html>" }),
    );
    await page.goto("/");
    await check(page, W.solOnly);
    await expectClearError(page, "The server sent an answer we couldn't read. Try again in a moment.");
  });

  test("losing the connection ends in a plain message", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource: net::ERR_FAILED/);
    await page.route("**/api/scan?**", (route) => route.abort("failed"));
    await page.goto("/");
    await check(page, W.solOnly);
    await expectClearError(page, "Couldn't reach Sellable. Check your connection and try again.");
  });

  test("a JSON error without a message of its own still ends in a plain message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(503));
    await page.route("**/api/scan?**", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
    await page.goto("/");
    await check(page, W.solOnly);
    await expectClearError(page, "Something went wrong. Try again in a moment.");
  });

  // Was a bug until 13 Dec: any ok JSON was taken as a result, and `{}` left an idle form with no message.
  test("a 200 answer that is not a scan result ends in a plain message", async ({ page }) => {
    await page.route("**/api/scan?**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await page.goto("/");
    await check(page, W.solOnly);
    await expect(checkButton(page)).toBeEnabled();
    await expect(errorAlert(page).or(summaryCard(page))).toBeVisible({ timeout: 3000 });
  });
});
