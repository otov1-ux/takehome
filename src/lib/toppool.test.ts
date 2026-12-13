import { test } from "node:test";
import assert from "node:assert/strict";
import { ageInWords, describeTopPool, dexName, parseTopPools, type TopPool } from "./toppool.ts";

const BULLISH = "C2omVhcvt3DDY77S2KZzawFJQeETZofgZ4eNWWkXpump";
const WSOL = "So11111111111111111111111111111111111111112";
const POOL = "GC1uTsxrrLAuWby3uWSEMjUXhJMJhhv1SXJ9A1jHvyxp";

// The shape Coingecko's keyless host returned on 13 Dec 2026 (values shortened).
const live = {
  data: [
    {
      id: `solana_${BULLISH}`,
      type: "token",
      attributes: { address: BULLISH, symbol: "BULLISH", price_usd: "0.00046" },
      relationships: { top_pools: { data: [{ id: `solana_${POOL}`, type: "pool" }] } },
    },
    {
      id: `solana_${WSOL}`,
      type: "token",
      attributes: { address: WSOL, symbol: "SOL" },
      relationships: { top_pools: { data: [{ id: `solana_${POOL}`, type: "pool" }] } },
    },
  ],
  included: [
    {
      id: `solana_${POOL}`,
      type: "pool",
      attributes: {
        address: POOL,
        name: "BULLISH / SOL",
        pool_created_at: "2025-10-02T14:13:26Z",
        price_change_percentage: { m5: "0", h1: "-1.419", h24: "31.199" },
        transactions: { h24: { buys: 329, sells: 210, buyers: 123, sellers: 157, unique_traders: 213 } },
        reserve_in_usd: "72200.6761",
      },
      relationships: {
        base_token: { data: { id: `solana_${BULLISH}`, type: "token" } },
        quote_token: { data: { id: `solana_${WSOL}`, type: "token" } },
        dex: { data: { id: "pumpswap", type: "dex" } },
      },
    },
  ],
};

test("parseTopPools reads the live shape", () => {
  const pools = parseTopPools(live);
  assert.deepEqual(pools.get(BULLISH), {
    address: POOL,
    name: "BULLISH / SOL",
    dex: "pumpswap",
    createdAt: "2025-10-02T14:13:26Z",
    isBase: true,
    buyers24h: 123,
    sellers24h: 157,
    priceChange24hPct: 31.199,
  });
});

test("trade counts and price change are dropped when the token is not the pool's base token", () => {
  const sol = parseTopPools(live).get(WSOL);
  assert.equal(sol?.isBase, false);
  assert.equal(sol?.buyers24h, null);
  assert.equal(sol?.sellers24h, null);
  assert.equal(sol?.priceChange24hPct, null);
  assert.equal(sol?.name, "BULLISH / SOL");
});

test("parseTopPools ignores anything that is not the expected shape", () => {
  for (const junk of [null, 1, "x", [], {}, { data: [] }, { data: [{}], included: [] }, { data: "x", included: "y" }]) {
    assert.equal(parseTopPools(junk).size, 0);
  }
  // A token without a top pool, a pool id that is not included, a pool with a bad address or no name.
  const row = (id: string) => ({ attributes: { address: BULLISH }, relationships: { top_pools: { data: [{ id }] } } });
  assert.equal(parseTopPools({ data: [{ attributes: { address: BULLISH }, relationships: { top_pools: { data: [] } } }], included: [] }).size, 0);
  assert.equal(parseTopPools({ data: [row("p")], included: [] }).size, 0);
  assert.equal(parseTopPools({ data: [row("p")], included: [{ id: "p", type: "pool", attributes: { address: "not a key", name: "A / B" } }] }).size, 0);
  assert.equal(parseTopPools({ data: [row("p")], included: [{ id: "p", type: "pool", attributes: { address: POOL } }] }).size, 0);
  // Odd values inside an otherwise good pool become "not known", never NaN or text.
  const odd = parseTopPools({
    data: [row("p")],
    included: [
      {
        id: "p",
        type: "pool",
        attributes: { address: POOL, name: "A / B", pool_created_at: "soon", price_change_percentage: { h24: "abc" }, transactions: { h24: { buyers: -3, sellers: "9" } } },
        relationships: { base_token: { data: { id: `solana_${BULLISH}` } }, dex: { data: { id: "<script>" } } },
      },
    ],
  }).get(BULLISH);
  assert.deepEqual(odd, { address: POOL, name: "A / B", dex: null, createdAt: null, isBase: true, buyers24h: null, sellers24h: null, priceChange24hPct: null });
});

test("dexName gives a readable name", () => {
  assert.equal(dexName("pumpswap"), "PumpSwap");
  assert.equal(dexName("raydium-clmm"), "Raydium");
  assert.equal(dexName("meteora-dlmm"), "Meteora");
  assert.equal(dexName("orca"), "Orca");
  assert.equal(dexName("pump-fun"), "Pump.fun");
  assert.equal(dexName("fluxbeam"), "Fluxbeam");
});

test("ageInWords", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  assert.equal(ageInWords("2026-12-12T20:00:00Z", now), "today");
  assert.equal(ageInWords("2026-12-11T20:00:00Z", now), "yesterday");
  assert.equal(ageInWords("2026-12-01T00:00:00Z", now), "12 days ago");
  assert.equal(ageInWords("2026-09-01T00:00:00Z", now), "3 months ago");
  assert.equal(ageInWords("2025-10-02T14:13:26Z", now), "14 months ago");
  assert.equal(ageInWords("2024-01-01T00:00:00Z", now), "2 years ago");
  assert.equal(ageInWords("2027-01-01T00:00:00Z", now), null, "a date in the future is not an age");
  assert.equal(ageInWords("nonsense", now), null);
});

test("describeTopPool writes plain sentences and a link", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  const pool = parseTopPools(live).get(BULLISH) as TopPool;
  assert.deepEqual(describeTopPool(pool, pool.name, now), {
    lines: [
      "Its largest market is BULLISH / SOL on PumpSwap, opened 14 months ago.",
      "There, 157 wallets sold it and 123 bought it in the last 24 hours.",
      "Its price there rose 31% in the last 24 hours.",
    ],
    url: `https://www.geckoterminal.com/solana/pools/${POOL}`,
  });
  // Small moves are left out; falls are said as falls; one wallet is singular; no trades is said plainly.
  const quiet: TopPool = { ...pool, buyers24h: 0, sellers24h: 0, priceChange24hPct: 0.4, dex: null, createdAt: null };
  assert.deepEqual(describeTopPool(quiet, "A / B", now).lines, ["Its largest market is A / B.", "Nobody traded it there in the last 24 hours."]);
  const falling: TopPool = { ...pool, buyers24h: 1, sellers24h: 1, priceChange24hPct: -4.479 };
  assert.deepEqual(describeTopPool(falling, "A / B", now).lines.slice(1), [
    "There, 1 wallet sold it and 1 bought it in the last 24 hours.",
    "Its price there fell 4.5% in the last 24 hours.",
  ]);
  // When the token is the pool's quote token there are no counts to show.
  const sol = parseTopPools(live).get(WSOL) as TopPool;
  assert.equal(describeTopPool(sol, sol.name, now).lines.length, 1);
});
