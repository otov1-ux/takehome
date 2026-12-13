// Property-style checks: thousands of random holdings across many orders of magnitude.
// The generator is seeded, so a failure can be reproduced exactly.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IMPACT_K, assess, estimateSellable, formatAmount, formatPrice, formatUsd, summarize, type HoldingInput } from "./sellable.ts";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(20261212);
/** Log-uniform between 10^lo and 10^hi. */
const mag = (lo: number, hi: number) => 10 ** (lo + rnd() * (hi - lo));
const maybe = <T>(p: number, v: T, otherwise: () => T) => (rnd() < p ? v : otherwise());

function randomHolding(i: number): HoldingInput {
  return {
    mint: `Mint${i}`,
    symbol: "T",
    name: "Token",
    image: null,
    amount: mag(-9, 12),
    priceUsd: maybe<number | null>(0.1, null, () => maybe(0.03, 0, () => mag(-12, 5))),
    liquidityUsd: maybe<number | null>(0.1, null, () => maybe(0.05, 0, () => mag(-3, 11))),
    volume24hUsd: maybe<number | null>(0.1, null, () => maybe(0.1, 0, () => mag(-2, 10))),
    freezable: rnd() < 0.2,
    mintable: rnd() < 0.2,
    frozenShare: maybe<number | undefined>(0.85, undefined, () => maybe(0.5, 1, () => rnd())),
    transferFeeShare: maybe<number | undefined>(0.85, undefined, () => rnd() * 0.3),
    nonTransferable: rnd() < 0.02,
    paused: rnd() < 0.02,
    pausable: rnd() < 0.05,
    permanentDelegate: rnd() < 0.05,
    transferHook: rnd() < 0.05,
    honeypot: rnd() < 0.02,
  };
}

const N = 5000;
const BAD_TEXT = /NaN|undefined|Infinity|e\+|e-\d|\$-/;

test(`assess: ${N} random holdings keep every invariant`, () => {
  for (let i = 0; i < N; i++) {
    const input = randomHolding(i);
    const h = assess(input);
    const ctx = JSON.stringify(input);
    assert.ok(Number.isFinite(h.paperUsd) && h.paperUsd >= 0, `paper ${ctx}`);
    assert.ok(Number.isFinite(h.sellableUsd) && h.sellableUsd >= 0, `sellable ${ctx}`);
    assert.ok(h.sellableUsd <= h.paperUsd, `never more than paper ${ctx}`);
    assert.ok(h.keepRatio >= 0 && h.keepRatio <= 1, `ratio ${ctx}`);
    assert.equal(h.verdict === "none" || h.verdict === "blocked", h.sellableUsd === 0, `"none" or "blocked" exactly when nothing can be sold ${ctx}`);
    const mustBlock = Boolean(input.nonTransferable) || Boolean(input.paused) || Boolean(input.honeypot) || (input.frozenShare ?? 0) >= 0.999;
    assert.equal(h.verdict === "blocked", mustBlock, `blocked exactly when the chain says so ${ctx}`);
    if (h.advice !== null) assert.doesNotMatch(h.advice, BAD_TEXT, `${h.advice} ${ctx}`);
    // Verdicts describe the market: what is kept of the part that can be offered (not frozen, after the token's fee).
    const fee = Math.min(Math.max(input.transferFeeShare ?? 0, 0), 1);
    const frozen = Math.min(Math.max(input.frozenShare ?? 0, 0), 1);
    const offered = h.paperUsd * (1 - frozen) * (1 - fee);
    const marketKeep = offered > 0 ? h.sellableUsd / offered : 0;
    // A fifth or more lost to the token's fee, or locked by a freeze, is never "easy" or "thin".
    if (h.verdict === "easy") assert.ok(marketKeep >= 0.98 && fee < 0.2 && frozen < 0.2, `easy ${ctx}`);
    if (h.verdict === "thin") assert.ok(marketKeep >= 0.8 && fee < 0.2 && frozen < 0.2, `thin ${ctx}`);
    if (h.verdict === "hard") assert.ok(marketKeep < 0.8 || fee >= 0.2 || frozen >= 0.2, `hard ${ctx}`);
    // The plain "selling all of it should hardly move the price" is only said when nothing is frozen and no fee is taken.
    if (h.reasons[0] === "Small next to its market: selling all of it should hardly move the price.") assert.ok(frozen === 0 && fee === 0, `promise ${ctx}`);
    if (frozen > 0 || fee > 0) assert.doesNotMatch(h.reasons[0], /selling all of it should hardly move the price\.$/, `no full promise ${ctx}`);
    if (h.liquidityUsd !== null && h.liquidityUsd >= 1) assert.ok(h.sellableUsd <= h.liquidityUsd / IMPACT_K + 1e-9, `pool bound ${ctx}`);
    assert.ok(h.reasons.length >= 1, `has a reason ${ctx}`);
    for (const r of h.reasons) assert.doesNotMatch(r, BAD_TEXT, `${r} ${ctx}`);
    for (const text of [formatUsd(h.paperUsd), formatUsd(h.sellableUsd), formatAmount(h.amount), formatPrice(h.priceUsd ?? NaN)]) {
      assert.doesNotMatch(text, BAD_TEXT, `${text} ${ctx}`);
    }
  }
});

test("estimate: selling more never returns less, and deeper pools never return less", () => {
  for (let i = 0; i < N; i++) {
    const v = mag(-6, 10);
    const more = v * (1 + rnd() * 9);
    const pool = mag(0, 11);
    const deeper = pool * (1 + rnd() * 9);
    assert.ok(estimateSellable(more, pool) >= estimateSellable(v, pool), `size ${v} ${more} ${pool}`);
    assert.ok(estimateSellable(v, deeper) >= estimateSellable(v, pool), `depth ${v} ${pool} ${deeper}`);
    // Splitting a sale in two at the same pool state can't be worse than selling it in one go.
    assert.ok(2 * estimateSellable(v / 2, pool) >= estimateSellable(v, pool) - 1e-9, `split ${v} ${pool}`);
  }
});

test("estimate: junk inputs give zero, never NaN", () => {
  for (const v of [NaN, Infinity, -Infinity, -5, 0]) for (const l of [NaN, Infinity, -1, 0, 0.5, null, 1e6]) {
    const out = estimateSellable(v, l);
    assert.equal(out, 0, `${v} ${l}`);
  }
  for (const l of [NaN, Infinity, -Infinity, -1, 0, 0.99, null]) assert.equal(estimateSellable(100, l), 0, `${l}`);
});

test("assess: a broken balance can't poison the totals", () => {
  const base = { mint: "M", symbol: "T", name: "T", image: null, priceUsd: 2, liquidityUsd: 1e6, volume24hUsd: 1e6, freezable: false, mintable: false };
  for (const amount of [NaN, Infinity, -3, 0]) {
    const h = assess({ ...base, amount });
    assert.equal(h.paperUsd, 0, `${amount}`);
    assert.equal(h.sellableUsd, 0, `${amount}`);
  }
  const s = summarize([assess({ ...base, amount: NaN }), assess({ ...base, amount: 10 })]);
  assert.ok(Math.abs(s.paperUsd - 20) < 1e-9);
  assert.ok(Number.isFinite(s.keepRatio));
});

test("summarize: totals match the rows for random wallets", () => {
  for (let w = 0; w < 200; w++) {
    const rows = Array.from({ length: Math.floor(rnd() * 40) }, (_, i) => assess(randomHolding(i)));
    const s = summarize(rows);
    const paper = rows.reduce((t, r) => t + r.paperUsd, 0);
    const sell = rows.reduce((t, r) => t + r.sellableUsd, 0);
    assert.ok(Math.abs(s.paperUsd - paper) <= 1e-6 * Math.max(1, paper));
    assert.ok(Math.abs(s.sellableUsd - sell) <= 1e-6 * Math.max(1, sell));
    assert.ok(s.sellableUsd <= s.paperUsd * (1 + 1e-12));
    assert.ok(s.keepRatio >= 0 && s.keepRatio <= 1);
    assert.equal(s.counts.easy + s.counts.thin + s.counts.hard + s.counts.none + s.counts.blocked, rows.length);
  }
});
