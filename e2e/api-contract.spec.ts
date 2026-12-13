import { NOT_AN_ADDRESS, expect, test } from "./fixtures";
import { M, USDC, W, WSOL } from "./scenarios.mjs";

const BAD_ADDRESS = { error: NOT_AN_ADDRESS };
const BAD_QUOTE = { ok: false, reason: "That amount can't be quoted." };
const NO_BUYER = "No buyer found: Jupiter could not find a market that would take this amount right now.";
const UNAVAILABLE = "Couldn't get a live quote right now. That says nothing about this token. Try again in a moment.";
const ETH = "0x52908400098527886E0F7030069857D2E4169EE7";

/** An answer that a CDN or a browser may keep and hand to someone else. */
const cacheable = (headers: Record<string, string>) => /s-maxage|public|max-age=[1-9]/.test(headers["cache-control"] ?? "");

test.describe("GET /api/scan: contract", () => {
  for (const [label, query] of [
    ["no address parameter", ""],
    ["an empty address", "?address="],
    ["only spaces", "?address=%20%20"],
    ["garbage", "?address=hello"],
    ["an Ethereum address", `?address=${ETH}`],
    ["31 characters", `?address=${"1".repeat(31)}`],
    ["45 characters", `?address=${W.happy}AA`],
    ["a character outside base58 (0)", `?address=${W.happy.slice(0, 42)}0`],
    ["a character outside base58 (l)", `?address=${W.happy.slice(0, 42)}l`],
    ["the right characters but 33 bytes", `?address=${"z".repeat(44)}`],
    ["the right characters but 31 bytes", `?address=1${"A".repeat(40)}`],
    ["markup", `?address=${encodeURIComponent("<script>alert(1)</script>")}`],
    ["two addresses in one value", `?address=${W.happy},${W.empty}`],
    ["an explorer link (the page picks the address out; the API takes the address only)", `?address=${encodeURIComponent(`https://solscan.io/account/${W.happy}`)}`],
    ["a path-like value", `?address=${encodeURIComponent("../../etc/passwd")}`],
    ["the wrong parameter name", `?a=${W.happy}`],
  ] as const) {
    test(`${label}: 400 with a JSON error`, async ({ request }) => {
      const res = await request.get(`/api/scan${query}`);
      expect(res.status()).toBe(400);
      expect(res.headers()["content-type"]).toContain("application/json");
      expect(await res.json()).toEqual(BAD_ADDRESS);
      // An error must never be kept by a CDN.
      expect(cacheable(res.headers())).toBe(false);
    });
  }

  test("a bad address never reaches Solana or Coingecko", async ({ request, mock }) => {
    const since = await mock.seq();
    await request.get("/api/scan?address=hello");
    await request.get(`/api/scan?address=${ETH}`);
    await request.get(`/api/scan?address=${"z".repeat(44)}`);
    const after = (await mock.log({ since: String(since) })).filter((e) => e.wallet === "hello" || e.wallet === ETH || e.wallet === "z".repeat(44));
    expect(after).toEqual([]);
  });

  test("spaces around a valid address are trimmed", async ({ request }) => {
    const res = await request.get(`/api/scan?address=%20${W.solOnly}%20`);
    expect(res.status()).toBe(200);
    expect((await res.json()).address).toBe(W.solOnly);
  });

  test("when the parameter is given twice, the first value is used", async ({ request }) => {
    const res = await request.get(`/api/scan?address=${W.solOnly}&address=${W.empty}`);
    expect(res.status()).toBe(200);
    expect((await res.json()).address).toBe(W.solOnly);
  });

  test("success: status, headers and the full JSON shape", async ({ request }) => {
    const res = await request.get(`/api/scan?address=${W.happy}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/json");
    expect(res.headers()["cache-control"]).toBe("public, s-maxage=30, stale-while-revalidate=30");
    const json = await res.json();
    expect(Object.keys(json).sort()).toEqual(["address", "asOf", "dataMode", "emptyAccounts", "holdings", "nftLike", "summary", "tokensFound", "tokensShown"]);
    expect(json.dataMode).toBe("keyless");
    expect(Object.keys(json.summary).sort()).toEqual(["counts", "keepRatio", "paperUsd", "sellableUsd"]);
    expect(Object.keys(json.summary.counts).sort()).toEqual(["blocked", "easy", "hard", "none", "thin"]);
    expect(new Date(json.asOf).toISOString()).toBe(json.asOf);
    expect(Math.abs(Date.now() - new Date(json.asOf).getTime())).toBeLessThan(60_000);
    const always = ["advice", "amount", "freezable", "image", "keepRatio", "liquidityUsd", "market", "mint", "mintable", "name", "paperUsd", "priceUsd", "reasons", "sellableUsd", "symbol", "verdict", "volume24hUsd"];
    const chain = ["frozenShare", "nonTransferable", "pausable", "paused", "permanentDelegate", "transferFeeShare", "transferHook"];
    for (const h of json.holdings) {
      const keys = Object.keys(h).sort();
      // SOL has no mint account to read: it carries the market fields only. Every token carries the on-chain ones too.
      expect(keys, h.symbol).toEqual((h.mint === WSOL ? always : [...always, ...chain]).sort());
      expect(typeof h.mint).toBe("string");
      expect(typeof h.symbol).toBe("string");
      expect(typeof h.name).toBe("string");
      expect(typeof h.amount).toBe("number");
      expect(typeof h.paperUsd).toBe("number");
      expect(typeof h.sellableUsd).toBe("number");
      expect(["easy", "thin", "hard", "none", "blocked"]).toContain(h.verdict);
      expect(Array.isArray(h.reasons) && h.reasons.length > 0).toBe(true);
      expect(h.advice === null || typeof h.advice === "string").toBe(true);
      // The token's largest market: plain sentences and a link to GeckoTerminal, or null.
      if (h.market !== null) {
        expect(Array.isArray(h.market.lines) && h.market.lines.every((l: unknown) => typeof l === "string")).toBe(true);
        expect(h.market.url).toMatch(/^https:\/\/www\.geckoterminal\.com\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}$/);
      }
      expect(h.sellableUsd).toBeLessThanOrEqual(h.paperUsd);
      expect(h.keepRatio).toBeGreaterThanOrEqual(0);
      expect(h.keepRatio).toBeLessThanOrEqual(1);
    }
    // Sorted by paper value, largest first.
    const papers = json.holdings.map((h: { paperUsd: number }) => h.paperUsd);
    expect(papers).toEqual([...papers].sort((a: number, b: number) => b - a));
    // The counts add up to the list.
    const counted = Object.values(json.summary.counts as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(counted).toBe(json.holdings.length);
  });

  test("an empty wallet: 200 with zeros and an empty list", async ({ request }) => {
    const res = await request.get(`/api/scan?address=${W.empty}`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.summary).toEqual({ paperUsd: 0, sellableUsd: 0, keepRatio: 0, counts: { easy: 0, thin: 0, hard: 0, none: 0, blocked: 0 } });
    expect(json.holdings).toEqual([]);
    expect(json.tokensFound).toBe(0);
    expect(json.tokensShown).toBe(0);
  });

  for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
    test(`${method} is refused with 405`, async ({ request }) => {
      const res = await request.fetch(`/api/scan?address=${W.solOnly}`, { method });
      expect(res.status()).toBe(405);
    });
  }

  test("upstream failures keep the JSON shape { error, source } and are not cacheable", async ({ request }) => {
    const res = await request.get(`/api/scan?address=${W.rpcError}`);
    expect(res.status()).toBe(502);
    expect(res.headers()["content-type"]).toContain("application/json");
    const json = await res.json();
    expect(Object.keys(json).sort()).toEqual(["error", "source"]);
    expect(json.source).toBe("solana");
    expect(cacheable(res.headers())).toBe(false);
    // No stack trace, file path or upstream URL leaks into the body.
    expect(JSON.stringify(json)).not.toMatch(/127\.0\.0\.1|node_modules|\.ts|at /);
  });

  test("a request a browser marks as started by another site is refused; the app's own requests are not", async ({ request, mock }) => {
    const since = await mock.seq();
    const refused = await request.get(`/api/scan?address=${W.neverUsed}`, { headers: { "sec-fetch-site": "cross-site" } });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toEqual({ error: "Open the app to run a check." });
    expect(cacheable(refused.headers())).toBe(false);
    expect(await mock.log({ wallet: W.neverUsed, since: String(since) })).toEqual([]); // nothing was spent on it
    for (const site of ["same-origin", "same-site", "none"]) {
      const ok = await request.get(`/api/scan?address=${W.solOnly}`, { headers: { "sec-fetch-site": site } });
      expect(ok.status(), site).toBe(200);
    }
  });
});

test.describe("GET /api/quote: contract", () => {
  for (const [label, query] of [
    ["no parameters", ""],
    ["no amount", `?mint=${M.qOk}`],
    ["no mint", "?amount=5"],
    ["an empty amount", `?mint=${M.qOk}&amount=`],
    ["amount zero", `?mint=${M.qOk}&amount=0`],
    ["a negative amount", `?mint=${M.qOk}&amount=-5`],
    ["an amount that is not a number", `?mint=${M.qOk}&amount=abc`],
    ["amount NaN", `?mint=${M.qOk}&amount=NaN`],
    ["amount Infinity", `?mint=${M.qOk}&amount=Infinity`],
    ["an amount with a unit", `?mint=${M.qOk}&amount=5SOL`],
    ["a mint that is not base58", "?mint=hello&amount=5"],
    ["an Ethereum address as mint", `?mint=${ETH}&amount=5`],
    ["markup as mint", `?mint=${encodeURIComponent("<script>")}&amount=5`],
  ] as const) {
    test(`${label}: 400 with a JSON reason`, async ({ request }) => {
      const res = await request.get(`/api/quote${query}`);
      expect(res.status()).toBe(400);
      expect(res.headers()["content-type"]).toContain("application/json");
      expect(await res.json()).toEqual(BAD_QUOTE);
    });
  }

  test("a bad request never reaches Jupiter or Solana", async ({ request, mock }) => {
    const since = await mock.seq();
    // A mint no other test ever sends upstream.
    await request.get(`/api/quote?mint=${M.nowhere}&amount=-1`);
    await request.get(`/api/quote?mint=${M.nowhere}&amount=abc`);
    expect(await mock.log({ mint: M.nowhere, since: String(since) })).toEqual([]);
  });

  test("success: { ok: true, outUsd, router }", async ({ request }) => {
    // 2,000 tokens at 0.00098 USDC each
    const res = await request.get(`/api/quote?mint=${M.qOk}&amount=2000`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/json");
    const json = await res.json();
    expect(Object.keys(json).sort()).toEqual(["ok", "outUsd", "router"]);
    expect(json.ok).toBe(true);
    expect(json.outUsd).toBeCloseTo(1.96, 5);
    expect(json.router).toBe("metis");
  });

  test("the raw amount sent to Jupiter is rounded down to the token's smallest unit", async ({ request, mock }) => {
    const since = await mock.seq();
    // 1.23456789 tokens with 6 decimals -> 1234567 units
    await request.get(`/api/quote?mint=${M.qOk}&amount=1.23456789`);
    // Other specs quote this token too, with other amounts: look only at amounts starting 12345…
    const amounts = (await mock.log({ kind: "jup", mint: M.qOk, since: String(since) })).map((c) => c.amount ?? "").filter((a) => a.startsWith("12345") && a.length < 10);
    expect(amounts).toEqual(["1234567"]);
  });

  test("an amount in scientific notation is accepted", async ({ request }) => {
    const res = await request.get(`/api/quote?mint=${WSOL}&amount=1e-3`);
    expect(res.status()).toBe(200);
    // 0.001 SOL at the mock's 148 USDC per SOL
    expect((await res.json()).outUsd).toBeCloseTo(0.148, 6);
  });

  test("USDC: answered without a route", async ({ request }) => {
    const res = await request.get(`/api/quote?mint=${USDC}&amount=12.5`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true, outUsd: 12.5, router: "none needed" });
  });

  test("no buyer: 200 with { ok: false, noBuyer: true, reason }", async ({ request }) => {
    const res = await request.get(`/api/quote?mint=${M.qNoRoute}&amount=7`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: false, noBuyer: true, reason: NO_BUYER });
  });

  for (const [label, mint] of [
    ["HTTP 500", M.q500],
    ["HTTP 401", M.q401],
    ["a 400 that is not about the market", M.q400Other],
    ["a body that is not JSON", M.qBadJson],
    ["an amount out of zero", M.qZero],
  ] as const) {
    test(`Jupiter fails (${label}): 502, and the answer does not say there is no buyer`, async ({ request }) => {
      const res = await request.get(`/api/quote?mint=${mint}&amount=7`);
      expect(res.status()).toBe(502);
      expect(await res.json()).toEqual({ ok: false, reason: UNAVAILABLE });
    });
  }

  test("too small to quote: 200 with { ok: false, reason }", async ({ request }) => {
    const res = await request.get(`/api/quote?mint=${M.qOk}&amount=0.0000001`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: false, reason: "That amount is too small to quote." });
  });

  test("a mint Solana does not know: 502 with a reason", async ({ request }) => {
    const res = await request.get("/api/quote?mint=NoSuchMint111111111111111111111111111111111&amount=5");
    expect(res.status()).toBe(502);
    expect(await res.json()).toEqual({ ok: false, reason: "Couldn't read this token from Solana right now. Try again in a moment." });
  });

  test("Jupiter rate-limited: 429 with a reason", async ({ request }) => {
    const res = await request.get(`/api/quote?mint=${M.q429}&amount=5`);
    expect(res.status()).toBe(429);
    expect(await res.json()).toEqual({ ok: false, reason: "Live quotes are busy. Try again in a few seconds." });
  });

  test("Jupiter silent: 504 with a reason, after about 9 seconds", async ({ request }) => {
    const started = Date.now();
    const res = await request.get(`/api/quote?mint=${M.qHang}&amount=5`, { timeout: 20_000 });
    expect(res.status()).toBe(504);
    expect(await res.json()).toEqual({ ok: false, reason: UNAVAILABLE });
    expect(Date.now() - started).toBeGreaterThan(8_500);
    expect(Date.now() - started).toBeLessThan(13_000);
  });

  for (const method of ["POST", "PUT", "DELETE"] as const) {
    test(`${method} is refused with 405`, async ({ request }) => {
      const res = await request.fetch(`/api/quote?mint=${USDC}&amount=5`, { method });
      expect(res.status()).toBe(405);
    });
  }

  test("quotes are never kept by the browser or a CDN", async ({ request }) => {
    for (const url of [`/api/quote?mint=${USDC}&amount=5`, `/api/quote?mint=${M.qOk}&amount=11`, `/api/quote?mint=${M.qNoRoute}&amount=11`]) {
      expect(cacheable((await request.get(url)).headers()), url).toBe(false);
    }
  });

  test("a request a browser marks as started by another site is refused before anything is asked", async ({ request, mock }) => {
    const since = await mock.seq();
    const res = await request.get(`/api/quote?mint=${M.nowhere}&amount=5`, { headers: { "sec-fetch-site": "cross-site" } });
    expect(res.status()).toBe(403);
    expect(await res.json()).toEqual({ ok: false, reason: "Open the app to check a quote." });
    expect(await mock.log({ mint: M.nowhere, since: String(since) })).toEqual([]);
  });
});

test.describe("GET /api/token: contract", () => {
  for (const [label, query] of [
    ["no mint", ""],
    ["an empty mint", "?mint="],
    ["garbage", "?mint=hello"],
    ["an Ethereum address", `?mint=${ETH}`],
    ["markup", `?mint=${encodeURIComponent("<script>")}`],
    ["a path", `?mint=${encodeURIComponent("../info")}`],
  ] as const) {
    test(`${label}: 400, and Coingecko is not asked`, async ({ request, mock }) => {
      const since = await mock.seq();
      const res = await request.get(`/api/token${query}`);
      expect(res.status()).toBe(400);
      expect(await res.json()).toEqual({ ok: false, reason: "bad-request" });
      expect(cacheable(res.headers())).toBe(false);
      expect((await mock.log({ kind: "cg-info", since: String(since) })).filter((e) => !String(e.mint).startsWith("Mint"))).toEqual([]);
    });
  }

  test("success: the sentences worked out from Coingecko's figures, kept for ten minutes", async ({ request }) => {
    // One holder, who owns all of it; not a honeypot. (Not CONC: chain-checks.spec.ts counts that token's first lookup.)
    const res = await request.get(`/api/token?mint=${M.oneHolder}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("public, s-maxage=3600, stale-while-revalidate=86400");
    expect(await res.json()).toEqual({
      ok: true,
      warning: null,
      lines: ["Its 10 biggest holders own more than 99% of it. If they sell first, there is less left for everyone else.", "Only 1 wallet holds it."],
    });
  });

  test("a honeypot flag comes with a warning; 'unknown' does not", async ({ request }) => {
    const flagged = await (await request.get(`/api/token?mint=${M.honeypot}`)).json();
    expect(flagged.warning).toBe("Coingecko flags this token as a honeypot: people can buy it but can't sell it.");
    const unknown = await (await request.get(`/api/token?mint=${M.spread}`)).json();
    expect(unknown).toEqual({ ok: true, warning: null, lines: ["Its 10 biggest holders own 12% of it.", "250,000 wallets hold it."] });
  });

  test("a token Coingecko does not list: 200 with nothing to say", async ({ request }) => {
    const res = await request.get(`/api/token?mint=${M.unlisted}`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true, warning: null, lines: [] });
  });

  test("Coingecko busy: 429; Coingecko down: 502; neither is cacheable", async ({ request }) => {
    const busy = await request.get(`/api/token?mint=${M.factsBusy}`);
    expect(busy.status()).toBe(429);
    expect(await busy.json()).toEqual({ ok: false, reason: "busy" });
    expect(cacheable(busy.headers())).toBe(false);
    const down = await request.get(`/api/token?mint=${M.factsDown}`);
    expect(down.status()).toBe(502);
    expect(await down.json()).toEqual({ ok: false, reason: "unavailable" });
    expect(cacheable(down.headers())).toBe(false);
  });

  test("a request a browser marks as started by another site is refused", async ({ request }) => {
    const res = await request.get(`/api/token?mint=${M.oneHolder}`, { headers: { "sec-fetch-site": "cross-site" } });
    expect(res.status()).toBe(403);
    expect(await res.json()).toEqual({ ok: false, reason: "bad-request" });
  });

  for (const method of ["POST", "DELETE"] as const) {
    test(`${method} is refused with 405`, async ({ request }) => {
      const res = await request.fetch(`/api/token?mint=${M.oneHolder}`, { method });
      expect(res.status()).toBe(405);
    });
  }
});
