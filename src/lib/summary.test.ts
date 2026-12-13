import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFlags, blockedReasons, isFlagged, summaryWords } from "./summary.ts";
import { assess, formatUsd, summarize, type HoldingInput } from "./sellable.ts";

const token = (mint: string, extra: Partial<HoldingInput> = {}): HoldingInput => ({
  mint,
  symbol: mint,
  name: mint,
  image: null,
  amount: 1000,
  priceUsd: 1,
  liquidityUsd: 1_000_000,
  volume24hUsd: 500_000,
  freezable: false,
  mintable: false,
  ...extra,
});

const WARNING = "Coingecko flags this token as a honeypot: people can buy it but can't sell it.";
const words = (rows: ReturnType<typeof assess>[], flags: Record<string, string> = {}) => {
  const s = applyFlags(summarize(rows), rows, flags);
  return summaryWords(s, blockedReasons(rows, flags), formatUsd(s.paperUsd - s.sellableUsd));
};

test("a flag found after the check takes the token out of the sellable total", () => {
  const rows = [assess(token("A")), assess(token("B"))];
  const before = summarize(rows);
  assert.deepEqual(applyFlags(before, rows, {}), before, "no flags: nothing changes");
  const after = applyFlags(before, rows, { B: WARNING });
  assert.equal(after.paperUsd, before.paperUsd, "the paper value stays");
  assert.ok(Math.abs(after.sellableUsd - rows[0].sellableUsd) < 1e-9);
  assert.deepEqual(after.counts, { easy: 1, thin: 0, hard: 0, none: 0, blocked: 1 });
  assert.ok(Math.abs(after.keepRatio - after.sellableUsd / after.paperUsd) < 1e-12);
  assert.equal(isFlagged(rows[1], { B: WARNING }), true);
  assert.equal(isFlagged(rows[0], { B: WARNING }), false);
});

test("a flag on a token that already counts as $0 changes nothing", () => {
  const rows = [assess(token("A")), assess(token("F", { frozenShare: 1 })), assess(token("N", { liquidityUsd: 0.4 }))];
  const before = summarize(rows);
  assert.deepEqual(applyFlags(before, rows, { F: WARNING, N: WARNING }), before);
  assert.equal(isFlagged(rows[1], { F: WARNING }), false);
  // A flag for a token that is not in the wallet is ignored.
  assert.deepEqual(applyFlags(before, rows, { Z: WARNING }), before);
});

test("the sentence names only what applies", () => {
  // Everything easy.
  assert.equal(words([assess(token("A"))]), "Nearly all of this wallet's paper value could be sold at today's prices.");
  // One position too big for its market: $1,000 into $2,000 of reserve keeps 57%.
  assert.equal(
    words([assess(token("A", { liquidityUsd: 2000 }))]),
    "About 57% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $429. 1 token is in a market too small to take it at its price.",
  );
  // One frozen token is the whole gap: no word about thin markets.
  assert.equal(
    words([assess(token("A")), assess(token("F", { frozenShare: 1 }))]),
    "About 50% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1,001. 1 token can't be sold at all: frozen in this wallet.",
  );
  // A price with no market behind it, and a token with no price.
  assert.equal(
    words([assess(token("A")), assess(token("N", { liquidityUsd: 0.4 })), assess(token("P", { priceUsd: null }))]),
    "About 50% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1,001. 2 tokens have no price, or no market behind their price.",
  );
  // Several kinds of blocked token, in a fixed order.
  assert.equal(
    words([
      assess(token("A")),
      assess(token("S", { nonTransferable: true })),
      assess(token("F", { frozenShare: 1 })),
      assess(token("P", { paused: true })),
      assess(token("H", { honeypot: true })),
    ]),
    "About 20% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $4,001. 4 tokens can't be sold at all: frozen in this wallet, built not to move, paused by the issuer or flagged as a trap.",
  );
  // Nothing priced at all.
  assert.equal(words([assess(token("P", { priceUsd: null }))]), "Nothing in this wallet has a market price right now.");
});

test("a flag found after the check changes the sentence at once", () => {
  const rows = [assess(token("A")), assess(token("B"))];
  assert.equal(words(rows), "Nearly all of this wallet's paper value could be sold at today's prices.");
  assert.equal(
    words(rows, { B: WARNING }),
    "About 50% of this wallet's paper value could be sold today. Selling everything at once would lose roughly $1,001. 1 token can't be sold at all: flagged as a trap.",
  );
  assert.deepEqual(blockedReasons(rows, { B: WARNING }), ["flagged as a trap"]);
  assert.deepEqual(blockedReasons([assess(token("X", { transferFeeShare: 1 }))], {}), ["taken whole by the token's own fee"]);
});
