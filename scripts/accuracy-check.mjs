#!/usr/bin/env node
// Compares the app's sellable estimate with live Jupiter quotes, so the accuracy
// claims in the README can be re-run by anyone against a running copy of the app.
//
//   node scripts/accuracy-check.mjs <app URL> <wallet address> [--sizes 0.05,0.2,0.5] [--out file.json]
//
// Default mode: every priced holding worth $1 or more that the chain allows to be sold is
// quoted for its whole balance. With --sizes, each such token is instead quoted for sales
// worth the given shares of its pooled reserve (hypothetical sizes, not the wallet's balance).
// It only reads: /api/scan and /api/quote. Quotes are spaced out to respect Jupiter's keyless limit.

import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const sizesArg = flag("--sizes");
const outFile = flag("--out");
const [baseArg, wallet] = args;
if (!baseArg || !wallet) {
  console.error("Usage: node scripts/accuracy-check.mjs <app URL> <wallet address> [--sizes 0.05,0.2,0.5] [--out file.json]");
  process.exit(2);
}
const base = baseArg.replace(/\/+$/, "");
const sizes = sizesArg ? sizesArg.split(",").map(Number).filter((n) => n > 0 && n <= 1) : null;
const K = 1.5; // must match IMPACT_K in src/lib/sellable.ts
const model = (v, reserve) => v / (1 + (K * v) / reserve);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const usd = (n) => (n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);

async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url);
    if (res.status === 429) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  return { status: 429, body: null };
}

const scan = await getJson(`${base}/api/scan?address=${wallet}`);
if (scan.status !== 200 || !scan.body) {
  console.error(`Scan failed (HTTP ${scan.status}): ${scan.body?.error ?? "no answer"}`);
  process.exit(1);
}
const holdings = scan.body.holdings.filter(
  (h) => h.priceUsd > 0 && h.liquidityUsd >= 1 && h.paperUsd >= 1 && ["easy", "thin", "hard"].includes(h.verdict),
);

const rows = [];
for (const h of holdings) {
  const cases = sizes
    ? sizes.map((s) => ({ label: `${Math.round(s * 100)}% of reserve`, paper: s * h.liquidityUsd }))
    : [{ label: "whole holding", paper: h.paperUsd }];
  for (const c of cases) {
    const amount = c.paper / h.priceUsd;
    const q = await getJson(`${base}/api/quote?mint=${h.mint}&amount=${amount}`);
    await sleep(2200);
    const quote = q.body?.ok ? q.body.outUsd : null;
    const estimate = sizes ? model(c.paper, h.liquidityUsd) : h.sellableUsd;
    rows.push({
      symbol: h.symbol,
      mint: h.mint,
      verdict: h.verdict,
      size: c.label,
      paperUsd: c.paper,
      estimateUsd: estimate,
      quoteUsd: quote,
      quoteNote: quote === null ? (q.body?.reason ?? `HTTP ${q.status}`) : null,
      reserveUsd: h.liquidityUsd,
      volume24hUsd: h.volume24hUsd,
      // K that would make the model equal the quote: quote = v / (1 + K v / L)
      impliedK: quote && quote < c.paper ? ((c.paper / quote - 1) * h.liquidityUsd) / c.paper : null,
    });
  }
}

console.log(`Wallet ${wallet} via ${base}, data mode ${scan.body.dataMode}, read at ${scan.body.asOf}\n`);
console.log("| Token | Size | Paper | Estimate | Live quote | Estimate ÷ quote | Estimate kept | Quote kept | Implied K |");
console.log("|---|---|---|---|---|---|---|---|---|");
for (const r of rows) {
  const ratio = r.quoteUsd ? (r.estimateUsd / r.quoteUsd).toFixed(2) : "n/a";
  const kept = (n) => (n === null ? "n/a" : `${Math.round((n / r.paperUsd) * 100)}%`);
  console.log(
    `| ${r.symbol} | ${r.size} | ${usd(r.paperUsd)} | ${usd(r.estimateUsd)} | ${r.quoteUsd === null ? r.quoteNote : usd(r.quoteUsd)} | ${ratio} | ${kept(r.estimateUsd)} | ${kept(r.quoteUsd)} | ${r.impliedK === null ? "n/a" : r.impliedK.toFixed(2)} |`,
  );
}
const quoted = rows.filter((r) => r.quoteUsd);
const within5 = quoted.filter((r) => Math.abs(r.estimateUsd / r.quoteUsd - 1) <= 0.05).length;
const atOrBelow = quoted.filter((r) => r.estimateUsd <= r.quoteUsd * 1.01).length;
console.log(`\n${quoted.length} of ${rows.length} cases got a quote. Estimate within 5% of the quote: ${within5}. Estimate at or below the quote (1% tolerance): ${atOrBelow}.`);
console.log("Prices, pooled reserves and volume: Data by Coingecko API. Quotes: Jupiter Swap API. A quote is not a fill.");
if (outFile) {
  writeFileSync(outFile, JSON.stringify({ wallet, base, dataMode: scan.body.dataMode, asOf: scan.body.asOf, sizes, rows }, null, 2));
  console.log(`Raw results written to ${outFile}`);
}
