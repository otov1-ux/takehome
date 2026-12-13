import { estimate, expect, failedRequest, noPriceGroup, openRow, quoteButton, quoteLine, scan, test, liveQuote } from "./fixtures";
import { M, USDC, W, WSOL } from "./scenarios.mjs";

// Every quote-case token in W.quotes: 1,000,000 tokens at $0.001 = $1,000 on paper, $100,000 in its pools.
//   All  1000 / (1 + 1500/100000) = 985.22   lost 14.78
//   50%   500 / (1 +  750/100000) = 496.28   lost  3.72
//   25%   250 / (1 +  375/100000) = 249.07   lost  0.93
// The mock's Jupiter pays 0.00098 USDC per token: $980 for all, $490 for half, $245 for a quarter.
// Dollar amounts from $100 up are written in whole dollars.

/** Only Jupiter's own "no market will take this" answer may be reported like this. */
const NO_BUYER = "No buyer found: Jupiter could not find a market that would take this amount right now.";
/** Every other failure: it says nothing about the token, and the screen must say so. */
const UNAVAILABLE = "Couldn't get a live quote right now. That says nothing about this token. Try again in a moment.";

test.describe("live quote", () => {
  test("the estimate at each size, before any quote", async ({ page }) => {
    await scan(page, W.quotes);
    const r = await openRow(page, "QOK");
    await expect(estimate(r)).toHaveText("Estimate: about $985 for $1,000 on paper. Roughly $14.78 is lost because a sale this size pushes the price down.");
    await r.getByRole("button", { name: "50%" }).click();
    await expect(estimate(r)).toHaveText("Estimate: about $496 for $500 on paper. Roughly $3.72 is lost because a sale this size pushes the price down.");
    await r.getByRole("button", { name: "25%" }).click();
    await expect(estimate(r)).toHaveText("Estimate: about $249 for $250 on paper. Roughly $0.93 is lost because a sale this size pushes the price down.");
    await expect(quoteLine(r)).toHaveCount(0);
    await expect(r.getByText("A live quote asks Jupiter, a service that searches Solana's exchanges, what this amount would sell for right now. Nothing is sold.")).toBeVisible();
  });

  test("success: the quote appears beside the estimate, and Jupiter was asked for exactly this amount", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.quotes);
    const r = await openRow(page, "QFIRST"); // no other test quotes this token
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$980"));
    await expect(quoteButton(r)).toHaveText("Check a live quote");
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");

    const calls = await mock.log({ kind: "jup", mint: M.qFirst, since: String(since) });
    expect(calls).toHaveLength(1);
    // 1,000,000 tokens with 6 decimals, sold for USDC, no key sent.
    expect(calls[0]).toMatchObject({ amount: "1000000000000", outputMint: USDC, apiKey: null, status: 200 });
    // Its decimals came with the wallet check (the mint accounts are read there), so the quote costs no extra Solana call.
    expect(await mock.log({ kind: "rpc", method: "getTokenSupply", mint: M.qFirst, since: String(since) })).toHaveLength(0);
  });

  test("switching size after a quote: the old quote goes, a new one can be asked for", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.quotes);
    const r = await openRow(page, "QSWI");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$980"));

    await r.getByRole("button", { name: "25%" }).click();
    await expect(quoteLine(r)).toHaveCount(0); // a quote for another size would mislead
    await expect(quoteButton(r)).toHaveText("Check a live quote");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$245"));

    await r.getByRole("button", { name: "50%" }).click();
    await expect(quoteLine(r)).toHaveCount(0);
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$490"));

    // Back to All: the first quote is not brought back without asking.
    await r.getByRole("button", { name: "All" }).click();
    await expect(quoteLine(r)).toHaveCount(0);

    const amounts = (await mock.log({ kind: "jup", mint: M.qSwitch, since: String(since) })).map((c) => c.amount);
    expect(amounts).toEqual(["1000000000000", "250000000000", "500000000000"]);
  });

  test("the happy-path THIN token: quote next to estimate at all three sizes", async ({ page }) => {
    await scan(page, W.happy);
    const r = await openRow(page, "THIN");
    // The mock pays 0.00132 USDC per THIN: 2,000,000 -> $2,640; 1,000,000 -> $1,320; 500,000 -> $660.
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$2,640"));
    await r.getByRole("button", { name: "50%" }).click();
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$1,320"));
    await r.getByRole("button", { name: "25%" }).click();
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$660"));
  });

  test("SOL is quoted as wrapped SOL without reading its decimals", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.quotes); // 1 SOL
    const r = await openRow(page, "SOL");
    await quoteButton(r).click();
    // The mock pays 148 USDC per SOL.
    await expect(quoteLine(r)).toHaveText(liveQuote("$148"));
    // A quarter of it: 0.25 SOL = 250,000,000 lamports. No other test quotes this amount, so the 30-second quote
    // cache cannot stand in for the call.
    await r.getByRole("button", { name: "25%" }).click();
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$37.00"));
    const calls = (await mock.log({ kind: "jup", mint: WSOL, since: String(since) })).filter((c) => c.amount === "250000000");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ outputMint: USDC, apiKey: null });
    expect(await mock.log({ kind: "rpc", method: "getTokenSupply", mint: WSOL, since: String(since) })).toHaveLength(0);
  });

  test("USDC needs no route: it is worth its own amount and Jupiter is not asked", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.quotes); // 50 USDC
    const r = await openRow(page, "USDC");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText("Live quote: $50.00 (USDC is already dollars)");
    await r.getByRole("button", { name: "25%" }).click();
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText("Live quote: $12.50 (USDC is already dollars)");
    expect(await mock.log({ kind: "jup", mint: USDC, since: String(since) })).toHaveLength(0);
  });

  test("no buyer (Jupiter answers 400 'Failed to get quotes'): says so plainly", async ({ page }) => {
    await scan(page, W.quotes);
    const r = await openRow(page, "QNOR");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(NO_BUYER);
    await expect(quoteButton(r)).toHaveText("Check a live quote");
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");
  });

  test("the fake-priced token finds no buyer", async ({ page }) => {
    await scan(page, W.happy);
    const r = await openRow(page, "FAKE");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(NO_BUYER);
  });

  test("Jupiter is rate-limited (429): asks to try again", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    await scan(page, W.quotes);
    const r = await openRow(page, "Q429");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText("Live quotes are busy. Try again in a few seconds.");
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");
  });

  // When Jupiter itself fails, or answers something that is not a statement about the market, the screen must not
  // say that nobody is buying: that is the one message an app about real and fake value must not get wrong.
  for (const [label, symbol] of [
    ["HTTP 500", "Q500"],
    ["HTTP 401", "Q401"],
    ["a body that is not JSON", "QJSON"],
    ["a 400 that is not about the market", "Q400"],
    ["a 200 with an error and no amount out", "QNR2"],
    ["a 200 with an amount out of zero", "QZERO"],
  ] as const) {
    test(`Jupiter fails (${label}): the message says the quote could not be had, not that there is no buyer`, async ({ page, consoleAllow }) => {
      consoleAllow.push(failedRequest(502));
      await scan(page, W.quotes);
      const r = await openRow(page, symbol);
      await quoteButton(r).click();
      await expect(quoteLine(r)).toHaveText(UNAVAILABLE);
      await expect(quoteButton(r)).toHaveText("Check a live quote");
      await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");
    });
  }

  test("slow quote: the button says Asking… and takes no second request until the answer", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.quotes);
    const r = await openRow(page, "QSLOW"); // the mock answers after 2 s
    await quoteButton(r).click();
    await expect(quoteButton(r)).toHaveText("Asking…");
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "true");
    // Marked busy for assistive technology, but not removed from the tab order: focus stays on it.
    await expect(quoteButton(r)).toHaveJSProperty("disabled", false);
    await expect(quoteButton(r)).toBeFocused();
    await expect(quoteLine(r)).toHaveCount(0);
    // Presses while it is asking are ignored.
    await quoteButton(r).click({ force: true });
    await page.keyboard.press("Enter");
    await expect(quoteLine(r)).toHaveText(liveQuote("$980"));
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");
    await expect(quoteButton(r)).toHaveText("Check a live quote");
    await expect(quoteButton(r)).toBeFocused();
    expect(await mock.log({ kind: "jup", mint: M.qSlow, since: String(since) })).toHaveLength(1);
  });

  test("a double click on the quote button asks once", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.quotes);
    const r = await openRow(page, "QSLOW");
    await r.getByRole("button", { name: "50%" }).click();
    await quoteButton(r).dblclick();
    await expect(quoteLine(r)).toHaveText(liveQuote("$490"));
    expect((await mock.log({ kind: "jup", mint: M.qSlow, since: String(since) })).filter((c) => c.amount === "500000000000")).toHaveLength(1);
  });

  test("Jupiter never answers: gives up after about 9 seconds with a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(504));
    await scan(page, W.quotes);
    const r = await openRow(page, "QHANG");
    const started = Date.now();
    await quoteButton(r).click();
    await expect(quoteButton(r)).toHaveText("Asking…");
    await expect(quoteLine(r)).toHaveText(UNAVAILABLE, { timeout: 15_000 });
    expect(Date.now() - started).toBeGreaterThan(8_500);
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");
  });

  test("the token's decimals cannot be read: a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(502));
    await scan(page, W.quotes);
    const r = await openRow(page, "QDEC");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText("Couldn't read this token from Solana right now. Try again in a moment.");
  });

  test("an amount below the token's smallest unit: says it is too small", async ({ page }) => {
    await scan(page, W.quotes);
    // 0.000002 tokens at $1: worth less than a cent, so the row sits in the collapsed group.
    await noPriceGroup(page).locator("summary").click();
    const r = await openRow(page, "QDUST");
    await r.getByRole("button", { name: "25%" }).click(); // 0.0000005 tokens with 6 decimals: half a unit
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText("That amount is too small to quote.");
  });

  test("our own quote API cannot be reached: a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource: net::ERR_FAILED/);
    await scan(page, W.quotes);
    await page.route("**/api/quote?**", (route) => route.abort("failed"));
    const r = await openRow(page, "QOK");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(UNAVAILABLE);
    await expect(quoteButton(r)).toHaveAttribute("aria-disabled", "false");
  });

  test("a platform error page instead of JSON: a clear message", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(504));
    await scan(page, W.quotes);
    await page.route("**/api/quote?**", (route) => route.fulfill({ status: 504, contentType: "text/html", body: "<html>FUNCTION_INVOCATION_TIMEOUT</html>" }));
    const r = await openRow(page, "QOK");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(UNAVAILABLE);
  });

  // BUG (NOTE), src/components/SellSize.tsx:81: a 200 answer that is JSON but not a quote result (an empty object
  // from a proxy or a cache) reads "No quote.", which sounds like a statement about the token; `{ "ok": true }`
  // without an amount leaves the line empty. Every other failure says "That says nothing about this token".
  // Fix: in check(), `if (typeof result?.ok !== "boolean" || (result.ok && typeof result.outUsd !== "number")) result = { ok: false, reason: UNAVAILABLE }`
  // (the same sentence the catch branch already uses), and drop the "No quote." fallback.
  test("a 200 answer that is not a quote result: a clear message", async ({ page }) => {
    await scan(page, W.quotes);
    await page.route("**/api/quote?**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    const r = await openRow(page, "QOK");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(UNAVAILABLE);
  });

  // Round 1, QA N1: a slow quote for one size used to replace a newer quote for another size.
  test("a slow quote for one size does not wipe a newer quote for another size", async ({ page }) => {
    await scan(page, W.quotes);
    const r = await openRow(page, "QRACE"); // the mock answers "All" after 2.5 s and smaller sizes at once
    const slowAnswer = page.waitForResponse((res) => res.url().includes("/api/quote") && res.url().endsWith("amount=1000000"));
    await quoteButton(r).click();
    await expect(quoteButton(r)).toHaveText("Asking…");

    await r.getByRole("button", { name: "25%" }).click();
    await expect(quoteButton(r)).toHaveText("Check a live quote");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$245"));

    await slowAnswer;
    await page.waitForTimeout(400);
    await expect(quoteLine(r)).toHaveText(liveQuote("$245"));
    // And the late answer is not shown for the size it was asked at either, once a newer question was put.
    await r.getByRole("button", { name: "All" }).click();
    await expect(quoteLine(r)).toHaveCount(0);
    await expect(quoteButton(r)).toHaveText("Check a live quote");
  });

  test("a quote is remembered for 30 seconds: asking again does not call Jupiter twice", async ({ request, mock }) => {
    const since = await mock.seq();
    const url = `/api/quote?mint=${M.qOk}&amount=123456`;
    const first = await (await request.get(url)).json();
    const second = await (await request.get(url)).json();
    // 123,456 tokens at 0.00098 USDC
    expect(first.ok).toBe(true);
    expect(first.outUsd).toBeCloseTo(120.98688, 3);
    expect(first.router).toBe("metis");
    expect(second).toEqual(first);
    const calls = (await mock.log({ kind: "jup", mint: M.qOk, since: String(since) })).filter((c) => c.amount === "123456000000");
    expect(calls).toHaveLength(1);
  });

  test("a failed quote is not remembered: the next request asks Jupiter again", async ({ request, mock }) => {
    const since = await mock.seq();
    const url = `/api/quote?mint=${M.q500}&amount=4321`;
    const first = await request.get(url);
    const second = await request.get(url);
    expect(first.status()).toBe(502);
    expect(second.status()).toBe(502);
    expect(await first.json()).toEqual({ ok: false, reason: UNAVAILABLE });
    const calls = (await mock.log({ kind: "jup", mint: M.q500, since: String(since) })).filter((c) => c.amount === "4321000000");
    expect(calls).toHaveLength(2);
  });

  test("a 'no buyer' answer carries the flag the wallet-wide check counts on, and is remembered", async ({ request, mock }) => {
    const since = await mock.seq();
    const url = `/api/quote?mint=${M.qNoRoute}&amount=777`;
    const first = await request.get(url);
    expect(first.status()).toBe(200);
    expect(await first.json()).toEqual({ ok: false, noBuyer: true, reason: NO_BUYER });
    expect(await (await request.get(url)).json()).toEqual({ ok: false, noBuyer: true, reason: NO_BUYER });
    const calls = (await mock.log({ kind: "jup", mint: M.qNoRoute, since: String(since) })).filter((c) => c.amount === "777000000");
    expect(calls).toHaveLength(1);
  });
});
