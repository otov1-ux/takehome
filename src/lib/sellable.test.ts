import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IMPACT_K,
  almostNoMarket,
  assess,
  estimateSellable,
  formatAmount,
  formatPrice,
  formatUsd,
  isSolanaAddress,
  pieceForFivePercent,
  summarize,
  type HoldingInput,
} from "./sellable.ts";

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
  assert.match(h.reasons[0], /couldn't find a price/);
  assert.equal(h.advice, null);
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
  assert.deepEqual(s.counts, { easy: 1, thin: 0, hard: 1, none: 1, blocked: 0 });
  assert.equal(summarize([]).keepRatio, 0);
});

test("isSolanaAddress", () => {
  assert.ok(isSolanaAddress("So11111111111111111111111111111111111111112"));
  assert.ok(!isSolanaAddress("0x52908400098527886E0F7030069857D2E4169EE7"));
  assert.ok(!isSolanaAddress("hello"));
  assert.ok(!isSolanaAddress("So1111111111111111111111111111111111111111O")); // O is not base58
  assert.ok(isSolanaAddress("1".repeat(32)));
  assert.ok(isSolanaAddress("2".repeat(44)));
  assert.ok(!isSolanaAddress("1".repeat(31)), "too short");
  assert.ok(!isSolanaAddress("2".repeat(45)), "too long");
  // right characters, wrong size: these do not decode to 32 bytes
  assert.ok(isSolanaAddress("FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT"));
  assert.ok(isSolanaAddress("31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX"));
  assert.ok(isSolanaAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
  assert.ok(!isSolanaAddress("1BoatSLRHtKNngkdXEeobR76b53LETtpyT"), "a Bitcoin address is 25 bytes");
  assert.ok(!isSolanaAddress("z".repeat(44)), "33 bytes");
  assert.ok(!isSolanaAddress("FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng"), "a truncated paste");
  assert.ok(!isSolanaAddress({ toString: () => "So11111111111111111111111111111111111111112" }), "not a string");
  for (const bad of ["0", "I", "l", " ", "/", "?", "%", "é"]) assert.ok(!isSolanaAddress("1".repeat(31) + bad), `rejects ${bad}`);
  assert.ok(!isSolanaAddress(""));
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
  assert.match(h.reasons[0], /trading pools hold almost nothing/);
  assert.match(h.advice ?? "", /Count it as \$0/);
});

test("formatPrice never uses exponent notation", () => {
  assert.equal(formatPrice(59.5653), "$59.57");
  assert.equal(formatPrice(1234.5), "$1,234.50");
  assert.equal(formatPrice(0.0009307), "$0.0009307");
  assert.equal(formatPrice(1.1e-7), "$0.00000011");
  assert.equal(formatPrice(1e-12), "$0.000000000001");
  assert.equal(formatPrice(0), "$0");
  assert.equal(formatPrice(Number.NaN), "none");
  for (const n of [1e-12, 3.3e-9, 1.939e-6, 0.5, 2, 1e6]) assert.ok(!/e/i.test(formatPrice(n)), String(n));
});

test("formatAmount keeps dust visible and big numbers short", () => {
  assert.equal(formatAmount(0.000002), "0.000002");
  assert.equal(formatAmount(12.5), "12.5");
  assert.equal(formatAmount(33_872_980.2457), "33,872,980.2457");
  assert.equal(formatAmount(1_265_281_406_353_716), "1265.28T");
  assert.equal(formatAmount(0), "0");
  assert.equal(formatAmount(Number.POSITIVE_INFINITY), "none");
});

test("formatUsd covers the ranges shown on screen", () => {
  assert.equal(formatUsd(31_525.4), "$31,525");
  assert.equal(formatUsd(5.337), "$5.34");
  assert.equal(formatUsd(878.05), "$878");
  assert.equal(formatUsd(99.5), "$99.50");
  assert.equal(formatUsd(0), "$0");
  assert.equal(formatUsd(2.2e-10), "$0.00");
});

test("issuer flags each add their own warning, and only their own", () => {
  const freeze = "The issuer can freeze this token in your wallet, which would stop you moving or selling it.";
  const mint = "The issuer can still create more of this token.";
  const none = assess({ ...base }).reasons;
  assert.ok(!none.includes(freeze) && !none.includes(mint));
  const f = assess({ ...base, freezable: true }).reasons;
  assert.ok(f.includes(freeze) && !f.includes(mint));
  const m = assess({ ...base, mintable: true }).reasons;
  assert.ok(m.includes(mint) && !m.includes(freeze));
});

test("a regulated dollar coin gets one calm line about its issuer, not three alarms", () => {
  const usdc = { ...base, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", freezable: true, mintable: true };
  const h = assess(usdc);
  assert.equal(h.verdict, "easy");
  assert.equal(h.reasons.length, 2);
  assert.match(h.reasons[1], /normal for a regulated dollar coin/);
  assert.equal(assess({ ...usdc, freezable: false, mintable: false }).reasons.length, 1);
});

test("a token frozen in the wallet can't be sold, whatever its market looks like", () => {
  const h = assess({ ...base, amount: 5000, frozenShare: 1, freezable: true });
  assert.equal(h.verdict, "blocked");
  assert.equal(h.paperUsd, 5000);
  assert.equal(h.sellableUsd, 0);
  assert.equal(h.keepRatio, 0);
  assert.match(h.reasons[0], /frozen in this wallet/);
  assert.equal(h.reasons.length, 1, "no second line saying it could be frozen");
  assert.match(h.advice ?? "", /Don't pay anyone/);
});

test("a partly frozen balance sells only its free part", () => {
  const h = assess({ ...base, frozenShare: 0.5 });
  assert.ok(Math.abs(h.sellableUsd - estimateSellable(50, base.liquidityUsd)) < 1e-9);
  assert.equal(h.verdict, "hard", "half of it locked is not easy, however deep the market");
  assert.equal(h.reasons[0], "Small next to its market: selling the part that isn't frozen should hardly move the price.");
  assert.ok(h.reasons.includes("50% of this balance is frozen in this wallet and can't be sold."));
  // A small frozen part leaves the verdict to the market, and the first sentence still doesn't promise all of it.
  const small = assess({ ...base, frozenShare: 0.1 });
  assert.equal(small.verdict, "easy");
  assert.equal(small.reasons[0], "Small next to its market: selling the part that isn't frozen should hardly move the price.");
  // In a thin market the sentence is about the part that can be sold.
  const thin = assess({ ...base, amount: 1000, liquidityUsd: 2000, frozenShare: 0.5 });
  assert.match(thin.reasons[0], /Selling all that isn't frozen at once would push the price down/);
});

test("non-transferable and paused tokens are blocked", () => {
  const nt = assess({ ...base, nonTransferable: true });
  assert.equal(nt.verdict, "blocked");
  assert.equal(nt.sellableUsd, 0);
  assert.match(nt.reasons[0], /can't be moved/);
  const paused = assess({ ...base, paused: true, pausable: true });
  assert.equal(paused.verdict, "blocked");
  assert.match(paused.reasons[0], /paused all transfers/);
  assert.ok(!paused.reasons.some((r) => r.includes("can pause")), "no 'could pause' line when it is paused");
  // Blocked wins even without a price.
  assert.equal(assess({ ...base, priceUsd: null, nonTransferable: true }).verdict, "blocked");
});

test("a transfer fee comes off the sellable value and is spelled out", () => {
  const h = assess({ ...base, transferFeeShare: 0.05 });
  assert.ok(Math.abs(h.sellableUsd - estimateSellable(95, base.liquidityUsd)) < 1e-9);
  assert.equal(h.verdict, "easy", "a deep market stays easy; the fee is its own line and is off the number");
  assert.match(h.reasons[0], /^Small next to its market/);
  assert.ok(h.reasons.includes("This token takes 5% of every transfer, including your sale."));
  assert.ok(assess({ ...base, transferFeeShare: 0.0025 }).reasons.includes("This token takes 0.25% of every transfer, including your sale."));
  assert.equal(h.reasons[0], "Small next to its market: selling all of it should hardly move the price. The token's own fee still comes off.");
  // A fee of a fifth or more leads the row, and is said once.
  const heavy = assess({ ...base, transferFeeShare: 0.25 });
  assert.equal(heavy.verdict, "hard");
  assert.equal(heavy.reasons[0], "Your holding is small next to its market, but the token itself takes 25% of every transfer, including your sale.");
  assert.equal(heavy.reasons.filter((r) => r.includes("of every transfer")).length, 1);
  assert.equal(assess({ ...base, transferFeeShare: 0.5 }).verdict, "hard");
  // In a thin market the loss figure is the market's; the fee is named as coming on top.
  const thinFee = assess({ ...base, amount: 1000, liquidityUsd: 2000, transferFeeShare: 0.05 });
  assert.match(thinFee.reasons[0], /you could lose roughly \d+%, before the token's own fee\.$/);
  assert.ok(thinFee.reasons.includes("This token takes 5% of every transfer, including your sale."));
  // Junk values are ignored or clamped, never NaN.
  for (const bad of [NaN, -1, Infinity]) assert.ok(Number.isFinite(assess({ ...base, transferFeeShare: bad }).sellableUsd));
  // A fee of everything is a token that can't be sold.
  const all = assess({ ...base, transferFeeShare: 7 });
  assert.equal(all.sellableUsd, 0);
  assert.equal(all.verdict, "blocked");
  assert.match(all.reasons[0], /whole of every transfer/);
});

test("a token Coingecko flags as a honeypot can't be sold", () => {
  const h = assess({ ...base, honeypot: true });
  assert.equal(h.verdict, "blocked");
  assert.equal(h.sellableUsd, 0);
  assert.equal(h.paperUsd, 100, "the paper value is still shown");
  assert.match(h.reasons[0], /Coingecko flags this token as a honeypot/);
  assert.match(h.advice ?? "", /Count it as \$0/);
  assert.equal(assess({ ...base, honeypot: false }).verdict, "easy");
});

test("dollar amounts from a million up are short enough for a phone", () => {
  assert.equal(formatUsd(999_999), "$999,999");
  assert.equal(formatUsd(1_000_000), "$1M");
  assert.equal(formatUsd(1_250_000_002), "$1.25B");
  assert.equal(formatUsd(12_345_678), "$12.35M");
  assert.equal(formatUsd(7_017_572), "$7.02M");
  assert.equal(formatUsd(1e21), "$999T+");
  assert.equal(formatPrice(95_000), "$95,000.00");
  assert.equal(formatPrice(1e18), "$999T+");
  for (const n of [1e6, 9.99e8, 1e9, 1e12, 9.99e14, 1e15, 1e30]) assert.ok(formatUsd(n).length <= 15, formatUsd(n));
});

test("other Token-2022 powers are warnings, not verdicts", () => {
  const h = assess({ ...base, permanentDelegate: true, transferHook: true, pausable: true });
  assert.equal(h.verdict, "easy");
  assert.ok(h.reasons.includes("Its issuer keeps control over it: it can move or destroy it in any wallet and pause all transfers of it."));
  assert.ok(h.reasons.some((r) => r.includes("extra code")));
  assert.equal(h.reasons.length, 3, "market line, one line for the issuer's powers, one for the hook");
  // Four powers still make one sentence (a tokenized stock, as seen on mainnet).
  const stock = assess({ ...base, freezable: true, mintable: true, permanentDelegate: true, pausable: true });
  assert.deepEqual(stock.reasons.slice(1), [
    "Its issuer keeps control over it: it can freeze it in your wallet, create more of it, move or destroy it in any wallet and pause all transfers of it.",
  ]);
  // A single power keeps its own fuller sentence.
  assert.deepEqual(assess({ ...base, pausable: true }).reasons.slice(1), ["Its issuer can pause all transfers of this token."]);
  assert.deepEqual(assess({ ...base, permanentDelegate: true }).reasons.slice(1), ["Someone chosen by its issuer can move or destroy this token in any wallet, including yours."]);
});

test("thin and hard markets say how big a sale stays near a 5% loss", () => {
  const h = assess({ ...base, amount: 4500, liquidityUsd: 6000 });
  assert.equal(h.verdict, "hard");
  const piece = pieceForFivePercent(6000);
  assert.ok(Math.abs(estimateSellable(piece, 6000) / piece - 0.95) < 1e-9, "the piece really loses 5% under the model");
  assert.match(h.advice ?? "", /about \$211 at a time/);
  // No such line when the whole holding is already smaller than that piece, or the holding is small next to its market.
  assert.equal(assess({ ...base, amount: 100, liquidityUsd: 3000 }).advice, null);
  assert.equal(assess(base).advice, null);
});

test("almost no market: a hard-to-sell holding whose sale would keep under 5% of its paper value", () => {
  // DacityCoin in example 3 on 13 Dec: $11,553 on paper, $2.48 in its pools.
  const dust = { verdict: "hard" as const, paperUsd: 11553, liquidityUsd: 2.48 };
  assert.equal(almostNoMarket(dust), true);
  // BULLISH in example 1: $11,344 on paper, $45,424 in its pools, keeps about 73%.
  assert.equal(almostNoMarket({ verdict: "hard", paperUsd: 11344, liquidityUsd: 45424 }), false);
  // Just either side of 5%: pools of about 7.9% of the holding.
  assert.equal(almostNoMarket({ verdict: "hard", paperUsd: 1000, liquidityUsd: 78 }), true);
  assert.equal(almostNoMarket({ verdict: "hard", paperUsd: 1000, liquidityUsd: 80 }), false);
  // Only a "Hard to sell" verdict is renamed; the others already say what they mean.
  for (const verdict of ["easy", "thin", "none", "blocked"] as const) assert.equal(almostNoMarket({ ...dust, verdict }), false, verdict);
  assert.equal(almostNoMarket({ ...dust, paperUsd: 0 }), false);
  assert.equal(almostNoMarket({ ...dust, liquidityUsd: null }), true);
});
