import { DEMO_URL, KEYED_URL, REFUSED_URL, allRows, expect, headlineNumber, headlineSentence, scan, summaryCard, test, type Recorded } from "./fixtures";
import { W, WSOL, bulkMint } from "./scenarios.mjs";

// How many tokens a check prices depends on the Coingecko tier: 90 addresses without a key, 150 with a free
// Demo key, 300 with a paid key, always 30 addresses per call. SOL takes one address.
// Every "bulk" token: 10 tokens at $1 with $1,000,000 in its pools = $10.00 on paper, $9.99985 sellable.
// Each wallet also holds 1 SOL = $150.

/** Price calls that named any mint of one bulk set, in the order the mock received them. */
const callsFor = (log: Recorded[], tag: string) => log.filter((e) => e.addresses?.some((a) => a.startsWith(`Bu1k${tag}`)));
const capNotice = (page: import("@playwright/test").Page) => summaryCard(page).locator("p.text-amber-200");
const set = (tag: string, n: number) => Array.from({ length: n }, (_, i) => bulkMint(tag, i));

test.describe("without a key: 90 addresses per check", () => {
  test("45 tokens: all priced in two calls, no key sent, nothing left out", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.cap45);
    // SOL + 45 tokens. Paper: 150 + 45 * 10 = 600. Sellable: 149.99998 + 45 * 9.99985 = 599.99
    await expect(allRows(page)).toHaveCount(46);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$600");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$600");
    await expect(headlineSentence(page)).toHaveText("Nearly all of this wallet's paper value could be sold at today's prices.");
    await expect(capNotice(page)).toHaveCount(0);

    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "A");
    expect(calls.map((c) => c.count)).toEqual([30, 16]);
    expect(calls.flatMap((c) => c.addresses ?? [])).toEqual([WSOL, ...set("A", 45)]);
    expect(calls.every((c) => c.apiKey === null && c.status === 200)).toBe(true);
  });

  test("120 tokens: 89 are priced and the card says both totals may be too low", async ({ page, request, mock }) => {
    const since = await mock.seq();
    await scan(page, W.cap120);
    await expect(capNotice(page)).toHaveText(
      "This wallet holds 120 tokens and 89 could be checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can't be sold.",
    );
    // SOL + 89 tokens. Paper: 150 + 890 = 1,040.
    await expect(allRows(page)).toHaveCount(90);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$1,040");

    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "D");
    expect(calls.map((c) => c.count)).toEqual([30, 30, 30]);
    // The first 89 token accounts, in account order.
    expect(calls.flatMap((c) => c.addresses ?? [])).toEqual([WSOL, ...set("D", 89)]);
    expect(calls.every((c) => c.apiKey === null)).toBe(true);

    const json = await (await request.get(`/api/scan?address=${W.cap120}`)).json();
    expect(json).toMatchObject({ tokensFound: 120, tokensShown: 89, dataMode: "keyless" });
    expect(json.holdings).toHaveLength(90);
  });

  test("when a later price call is refused, the tokens already priced are shown and the rest are counted as left out", async ({ page, request, mock }) => {
    const since = await mock.seq();
    await scan(page, W.partial); // 40 tokens; the second call (11 addresses) always gets a 429
    await expect(capNotice(page)).toHaveText(
      "This wallet holds 40 tokens and 29 could be checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can't be sold.",
    );
    // SOL + the 29 tokens of the first call. Paper: 150 + 290 = 440.
    await expect(allRows(page)).toHaveCount(30);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$440");

    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "G");
    expect(calls.map((c) => [c.count, c.status])).toEqual([
      [30, 200],
      [11, 429], // tried once, not retried
    ]);
    const json = await (await request.get(`/api/scan?address=${W.partial}`)).json();
    expect(json).toMatchObject({ tokensFound: 40, tokensShown: 29 });
  });
});

test.describe("with a paid key: 300 addresses per check", () => {
  test.use({ baseURL: KEYED_URL });

  test("65 tokens: all priced, in calls of at most 30 addresses, each carrying the key", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.cap65);
    // SOL + 65 tokens. Paper: 150 + 650 = 800. Sellable: 149.99998 + 65 * 9.99985 = 799.99
    await expect(allRows(page)).toHaveCount(66);
    await expect(headlineNumber(page, "Paper value")).toHaveText("$800");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$800");
    await expect(capNotice(page)).toHaveCount(0);

    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "B");
    expect(calls.map((c) => c.count).sort((a, b) => (b ?? 0) - (a ?? 0))).toEqual([30, 30, 6]);
    for (const c of calls) {
      expect(c.count).toBeLessThanOrEqual(30);
      expect(c.apiKey).toBe("test-key");
      expect(c.keyKind).toBe("pro");
      expect(c.status).toBe(200);
    }
    // Every address exactly once. (After the first call the rest go out side by side, so their order can vary.)
    expect(calls.flatMap((c) => c.addresses ?? []).sort()).toEqual([WSOL, ...set("B", 65)].sort());
    expect(calls[0].addresses?.[0]).toBe(WSOL);
  });

  test("320 tokens: 299 are priced in ten calls of 30, mint accounts are read 100 at a time, and the card says what was left out", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.cap320);
    await expect(capNotice(page)).toHaveText(
      "This wallet holds 320 tokens and 299 could be checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can't be sold.",
    );
    await expect(allRows(page)).toHaveCount(300);
    // Paper: 150 + 299 * 10 = 3,140.
    await expect(headlineNumber(page, "Paper value")).toHaveText("$3,140");

    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "C");
    expect(calls.map((c) => c.count)).toEqual(Array(10).fill(30));
    expect(calls.every((c) => c.apiKey === "test-key")).toBe(true);
    expect(calls.flatMap((c) => c.addresses ?? []).sort()).toEqual([WSOL, ...set("C", 299)].sort());

    const flags = (await mock.log({ kind: "rpc", method: "getMultipleAccounts", since: String(since) })).filter((e) => e.mints?.some((mt) => mt.startsWith("Bu1kC")));
    expect(flags.map((f) => f.count)).toEqual([100, 100, 99]);
  });

  test("the API says it is in keyed mode, and the screen credits Coingecko alone", async ({ page, request }) => {
    const json = await (await request.get(`/api/scan?address=${W.solOnly}`)).json();
    expect(json.dataMode).toBe("keyed");
    await scan(page, W.solOnly);
    await expect(summaryCard(page).getByRole("link", { name: "Data by Coingecko API" })).toBeVisible();
    await expect(summaryCard(page).getByText("GeckoTerminal")).toHaveCount(0);
  });

  test("holder facts are asked for with the key too", async ({ request, mock }) => {
    const since = await mock.seq();
    const res = await request.get("/api/token?mint=" + bulkMint("B", 0));
    expect(res.status()).toBe(200);
    const calls = await mock.log({ kind: "cg-info", mint: bulkMint("B", 0), since: String(since) });
    expect(calls.map((c) => c.apiKey)).toEqual(["test-key"]);
  });
});

test.describe("with a free Demo key: 150 addresses per check", () => {
  test.use({ baseURL: DEMO_URL });

  test("160 tokens: 149 are priced in five calls of 30, each carrying the Demo key in its own header", async ({ page, request, mock }) => {
    const since = await mock.seq();
    await scan(page, W.cap160);
    await expect(capNotice(page)).toHaveText(
      "This wallet holds 160 tokens and 149 could be checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can't be sold.",
    );
    await expect(allRows(page)).toHaveCount(150);
    // Paper: 150 + 149 * 10 = 1,640.
    await expect(headlineNumber(page, "Paper value")).toHaveText("$1,640");

    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "E");
    expect(calls.map((c) => c.count)).toEqual([30, 30, 30, 30, 30]);
    expect(calls.every((c) => c.apiKey === "demo-key" && c.keyKind === "demo")).toBe(true);
    expect(calls.flatMap((c) => c.addresses ?? [])).toEqual([WSOL, ...set("E", 149)]);

    const json = await (await request.get(`/api/scan?address=${W.solOnly}`)).json();
    expect(json.dataMode).toBe("demo");
  });
});

test.describe("with a key Coingecko refuses", () => {
  test.use({ baseURL: REFUSED_URL });

  test("the first check tries the key once, then carries on without it instead of failing", async ({ request, mock }) => {
    const since = await mock.seq();
    const res = await request.get(`/api/scan?address=${W.refusedFirst}`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.dataMode).toBe("keyless");
    expect(json.summary.paperUsd).toBeCloseTo(610, 6); // 4 SOL at $150 + one $10 token
    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "H");
    expect(calls.map((c) => [c.apiKey, c.status])).toEqual([
      ["refused-key", 401],
      [null, 200],
    ]);
  });

  test("later checks never send the refused key again and price at the keyless size", async ({ page, mock }) => {
    const since = await mock.seq();
    await scan(page, W.capRefused); // 100 tokens
    await expect(capNotice(page)).toHaveText(
      "This wallet holds 100 tokens and 89 could be checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can't be sold.",
    );
    await expect(summaryCard(page).getByRole("link", { name: "on-chain data provided by GeckoTerminal" })).toBeVisible();
    const calls = callsFor(await mock.log({ kind: "cg", since: String(since) }), "F");
    expect(calls.map((c) => c.count)).toEqual([30, 30, 30]);
    expect(calls.every((c) => c.apiKey === null && c.status === 200)).toBe(true);
  });
});
