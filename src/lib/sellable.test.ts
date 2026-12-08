import { test } from "node:test";
import assert from "node:assert/strict";
import { IMPACT_K, assess, estimateSellable, isSolanaAddress, summarize, type HoldingInput } from "./sellable.ts";

const base: HoldingInput = {
  mint: "So11111111111111111111111111111111111111112",
  symbol: "T",
  name: "Token",
  image: null,
  amount: 100,
  priceUsd: 1,
  liquidityUsd: 1_000_000,
  volume24hUsd: 50_000,
  freezable: false,
  mintable: false,
};

test("estimateSellable: deep pool keeps almost everything", () => {
  const out = estimateSellable(100, 10_000_000);
  assert.ok(out > 99.9 && out < 100);
});

test("estimateSellable follows v / (1 + K v / L)", () => {
  assert.equal(estimateSellable(500, 1000), 500 / (1 + IMPACT_K * 0.5));
  // calibration points from live quotes: 5%, 20% and 50% of pool liquidity
  const keep = (f: number) => Math.round((estimateSellable(1000 * f, 1000) / (1000 * f)) * 100);
  assert.deepEqual([keep(0.05), keep(0.2), keep(0.5)], [93, 77, 57]);
});

test("estimateSellable: no or dust liquidity means nothing sellable", () => {
  assert.equal(estimateSellable(100, null), 0);
  assert.equal(estimateSellable(100, 0.5), 0);
  assert.equal(estimateSellable(0, 1000), 0);
  assert.equal(estimateSellable(Number.NaN, 1000), 0);
});

test("estimateSellable never exceeds paper value", () => {
  for (const v of [0.01, 1, 1e3, 1e6]) for (const l of [1, 1e2, 1e5, 1e9]) assert.ok(estimateSellable(v, l) <= v);
});

test("assess: verdict tiers", () => {
  assert.equal(assess(base).verdict, "easy");
  assert.equal(assess({ ...base, liquidityUsd: 2000 }).verdict, "thin"); // 93%
  assert.equal(assess({ ...base, liquidityUsd: 200 }).verdict, "hard"); // 57%
  assert.equal(assess({ ...base, liquidityUsd: null }).verdict, "none");
  assert.equal(assess({ ...base, priceUsd: null }).verdict, "none");
});

test("assess: no price means zero paper value and a plain reason", () => {
  const h = assess({ ...base, priceUsd: null });
  assert.equal(h.paperUsd, 0);
  assert.equal(h.sellableUsd, 0);
  assert.match(h.reasons[0], /No market price/);
});

test("assess: authority flags become reasons, not verdicts", () => {
  const h = assess({ ...base, freezable: true, mintable: true });
  assert.equal(h.verdict, "easy");
  assert.ok(h.reasons.some((r) => r.includes("freeze")));
  assert.ok(h.reasons.some((r) => r.includes("create more")));
});

test("summarize adds up and counts", () => {
  const s = summarize([assess(base), assess({ ...base, liquidityUsd: 200 }), assess({ ...base, priceUsd: null })]);
  assert.equal(s.paperUsd, 200);
  assert.ok(s.sellableUsd > 157 && s.sellableUsd < 157.2);
  assert.deepEqual(s.counts, { easy: 1, thin: 0, hard: 1, none: 1 });
  assert.equal(summarize([]).keepRatio, 0);
});

test("isSolanaAddress", () => {
  assert.ok(isSolanaAddress("So11111111111111111111111111111111111111112"));
  assert.ok(!isSolanaAddress("0x52908400098527886E0F7030069857D2E4169EE7"));
  assert.ok(!isSolanaAddress("hello"));
  assert.ok(!isSolanaAddress("So1111111111111111111111111111111111111111O")); // O is not base58
});

test("assess: deep pool but almost no trading is downgraded to thin", () => {
  const h = assess({ ...base, volume24hUsd: 5 });
  assert.equal(h.verdict, "thin");
  assert.equal(h.reasons.length, 1);
  assert.match(h.reasons[0], /Hardly anyone is trading/);
  // tiny holdings are not downgraded
  assert.equal(assess({ ...base, amount: 0.5, volume24hUsd: 0.1 }).verdict, "easy");
});

test("assess: a priced token with no liquidity keeps its paper value but is unsellable", () => {
  const h = assess({ ...base, amount: 31_525, liquidityUsd: 0 });
  assert.equal(h.verdict, "none");
  assert.equal(h.paperUsd, 31_525);
  assert.equal(h.sellableUsd, 0);
  assert.match(h.reasons[0], /no real liquidity/);
});
