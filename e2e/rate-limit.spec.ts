import { check, checkButton, errorAlert, expect, facts, failedRequest, openRow, quoteButton, quoteLine, scan, summaryCard, test, liveQuote } from "./fixtures";
import { M, USDC, W } from "./scenarios.mjs";

// The limiter counts per client IP. Off Vercel that is the LAST entry of x-forwarded-for (the one the nearest
// proxy wrote); earlier entries are whatever the client chose to send. Every other spec gets an IP of its own;
// here one IP is used on purpose until it is refused.

const TOO_MANY_CHECKS = "Too many checks from this connection. Try again in a minute.";
const TOO_MANY_QUOTES = "Too many quote checks from this connection. Try again in a minute.";

test.describe("rate limit", () => {
  test("wallet checks: 20 a minute per IP, the 21st gets a clear message on screen, another IP is unaffected", async ({ page, request, ip, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    for (let i = 1; i <= 20; i++) {
      const res = await request.get(`/api/scan?address=${W.rate}`);
      expect(res.status(), `check ${i} of 20`).toBe(200);
    }

    // The 21st, from the page (the page sends the same x-forwarded-for).
    await page.goto("/");
    await check(page, W.rate);
    await expect(errorAlert(page)).toHaveText(TOO_MANY_CHECKS);
    await expect(checkButton(page)).toHaveText("Check wallet");
    await expect(checkButton(page)).toHaveAttribute("aria-disabled", "false");

    // And the 22nd, straight at the API: refused, with a time to come back, and not something a CDN may keep.
    const refused = await request.get(`/api/scan?address=${W.rate}`);
    expect(refused.status()).toBe(429);
    expect(refused.headers()["content-type"]).toContain("application/json");
    expect(refused.headers()["retry-after"]).toBe("60");
    expect(refused.headers()["cache-control"] ?? "").not.toMatch(/s-maxage|public/);
    expect(await refused.json()).toEqual({ error: TOO_MANY_CHECKS });

    // Another client is not affected.
    const otherIp = ip.replace(/^10\./, "11.");
    const other = await request.get(`/api/scan?address=${W.rate}`, { headers: { "x-forwarded-for": otherIp } });
    expect(other.status()).toBe(200);

    // Only the last address in x-forwarded-for counts. A refused client cannot get back in by putting made-up
    // addresses in front of its own; a different client behind a proxy that passes on someone else's list is let in.
    expect((await request.get(`/api/scan?address=${W.rate}`, { headers: { "x-forwarded-for": `203.0.113.8, ${ip}` } })).status()).toBe(429);
    expect((await request.get(`/api/scan?address=${W.rate}`, { headers: { "x-forwarded-for": `1.2.3.4, 5.6.7.8, ${ip}` } })).status()).toBe(429);
    expect((await request.get(`/api/scan?address=${W.rate}`, { headers: { "x-forwarded-for": `${ip}, 203.0.113.7` } })).status()).toBe(200);
  });

  test("requests refused for a bad address count towards the limit too", async ({ request }) => {
    for (let i = 1; i <= 20; i++) expect((await request.get("/api/scan?address=nope")).status(), `request ${i}`).toBe(400);
    const res = await request.get("/api/scan?address=nope");
    expect(res.status()).toBe(429);
    expect(await res.json()).toEqual({ error: TOO_MANY_CHECKS });
  });

  test("live quotes: 30 a minute per IP, the 31st gets a clear message on screen; wallet checks are counted separately", async ({ page, request, ip, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    // Get the results on screen first (one wallet check), then use up the quote allowance.
    await scan(page, W.quotes);
    for (let i = 1; i <= 30; i++) {
      const res = await request.get(`/api/quote?mint=${USDC}&amount=${i}`);
      expect(res.status(), `quote ${i} of 30`).toBe(200);
    }
    const r = await openRow(page, "QOK");
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(TOO_MANY_QUOTES);
    await expect(quoteButton(r)).toHaveText("Check a live quote");

    const refused = await request.get(`/api/quote?mint=${USDC}&amount=5`);
    expect(refused.status()).toBe(429);
    expect(refused.headers()["retry-after"]).toBe("60");
    expect(await refused.json()).toEqual({ ok: false, reason: TOO_MANY_QUOTES });

    // The wallet-check allowance is untouched, and another client can still quote.
    expect((await request.get(`/api/scan?address=${W.rate}`)).status()).toBe(200);
    expect((await request.get(`/api/quote?mint=${USDC}&amount=5`, { headers: { "x-forwarded-for": ip.replace(/^10\./, "11.") } })).status()).toBe(200);
  });

  test("holder facts: 30 a minute per IP; past that a row simply opens without them, and quotes and checks still work", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    await scan(page, W.facts);
    for (let i = 1; i <= 30; i++) {
      const res = await request.get(`/api/token?mint=${M.oneHolder}`);
      expect(res.status(), `lookup ${i} of 30`).toBe(200);
    }
    const refused = await request.get(`/api/token?mint=${M.oneHolder}`);
    expect(refused.status()).toBe(429);
    expect(refused.headers()["retry-after"]).toBe("60");
    expect(refused.headers()["cache-control"] ?? "").not.toMatch(/s-maxage|public/);
    expect(await refused.json()).toEqual({ ok: false, reason: "busy" });

    // On screen: no holder facts, no error, and the rest of the row is all there.
    const r = await openRow(page, "ONE");
    await expect(r.getByText("Looking up who holds it…")).toHaveCount(0);
    await expect(facts(r)).toHaveCount(0);
    await quoteButton(r).click();
    await expect(quoteLine(r)).toHaveText(liveQuote("$970")); // 1,000 tokens at 97% of $1
    expect((await request.get(`/api/scan?address=${W.rate}`)).status()).toBe(200);
  });

  test("a refused check does not wipe the form: the next allowed check works", async ({ page, request, ip, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    for (let i = 1; i <= 20; i++) await request.get("/api/scan?address=nope");
    await page.goto("/");
    await check(page, W.rate);
    await expect(errorAlert(page)).toHaveText(TOO_MANY_CHECKS);
    // The same person from another connection.
    await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip.replace(/^10\./, "12.") });
    await check(page, W.rate);
    await expect(summaryCard(page)).toContainText("Wallet Rate…Rate");
    await expect(errorAlert(page)).toHaveCount(0);
  });

  test("a share link opened by a refused visitor shows the message, not a blank page", async ({ page, request, consoleAllow }) => {
    consoleAllow.push(failedRequest(429));
    for (let i = 1; i <= 20; i++) await request.get("/api/scan?address=nope");
    await page.goto(`/?a=${W.rate}`);
    await expect(errorAlert(page)).toHaveText(TOO_MANY_CHECKS);
    await expect(checkButton(page)).toHaveText("Check wallet");
  });
});
