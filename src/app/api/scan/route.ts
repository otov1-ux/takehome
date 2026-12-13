import { NextResponse } from "next/server";
import { UpstreamError, coingeckoMode, getTokenInfo, getTokenMarkets, keyPausedForNow, maxTokens } from "@/lib/coingecko";
import { WSOL, WalletTooLargeError, getMintFlags, getWalletTokens } from "@/lib/solana";
import { transferFeeShare } from "@/lib/mintinfo";
import { assess, estimateSellable, isSolanaAddress, summarize, type HoldingInput } from "@/lib/sellable";
import { allow, clientIp, isCrossSite } from "@/lib/ratelimit";
import { EXAMPLES } from "@/lib/examples";
import { describeTopPool, type MarketFacts } from "@/lib/toppool";

export const maxDuration = 30;
// All upstream work stops here, so a proper JSON error goes out before the platform cuts the function off.
const WORK_BUDGET_MS = 24_000;
// With a key, this many of the largest holdings are also checked for Coingecko's honeypot flag during the
// wallet check: five on a paid plan, two on the free Demo plan (about 30 calls a minute), none without a key
// (about five calls a minute), where the flag is looked up when a row is opened instead.
const HONEYPOT_CHECKS = { keyed: 5, demo: 2, keyless: 0 } as const;
// How long the platform's cache may hand out one answer. A repeat check of a wallet within half a minute gets
// the same answer, and at most a minute old. The example wallets, which many visitors open at once, are kept
// for longer so they do not use up the price data allowance; the screen shows when the balances were read.
const CACHE_WALLET = "public, s-maxage=30, stale-while-revalidate=30";
const CACHE_EXAMPLE = "public, s-maxage=3600, stale-while-revalidate=86400";
// An answer with tokens missing because a price call failed part-way is never kept: the next request should
// get the chance to do better. One made while the key is set aside for a moment is kept only briefly.
const CACHE_NEVER = "no-store";

export async function GET(request: Request) {
  if (isCrossSite(request)) return NextResponse.json({ error: "Open the app to run a check." }, { status: 403 });
  if (!allow(`scan:${clientIp(request)}`, 20, 60_000)) {
    return NextResponse.json(
      { error: "Too many checks from this connection. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!isSolanaAddress(address)) {
    return NextResponse.json(
      { error: "That doesn't look like a Solana wallet address. It is 32 to 44 letters and numbers; in a wallet app, copy it from Receive." },
      { status: 400 },
    );
  }

  const deadline = Date.now() + WORK_BUDGET_MS;
  try {
    const wallet = await getWalletTokens(address, deadline);
    // Wrapped SOL is the same asset as SOL: fold it into one row.
    const wrappedSol = wallet.balances.get(WSOL) ?? 0;
    wallet.balances.delete(WSOL);
    const solAmount = wallet.sol + wrappedSol;
    // Tokens frozen in this wallet go first. That fact comes from Solana alone, so it must not be lost to
    // the token limit or to a refused price call: the first price call is the one that is retried.
    const allMints = [...wallet.balances.keys()].sort((x, y) => Number(wallet.frozen.has(y)) - Number(wallet.frozen.has(x)));
    const modeBefore = coingeckoMode();
    const mints = allMints.slice(0, maxTokens() - 1);
    const [{ markets, covered }, flags] = await Promise.all([getTokenMarkets([WSOL, ...mints], deadline), getMintFlags(mints, deadline)]);
    // Only tokens Coingecko answered for are shown; the rest are counted, not guessed.
    const shown = mints.filter((m) => covered.has(m));

    const inputs: HoldingInput[] = [];
    const sol = markets.get(WSOL);
    if (solAmount > 0) {
      inputs.push({
        mint: WSOL,
        symbol: "SOL",
        name: "Solana",
        image: sol?.image ?? null,
        amount: solAmount,
        priceUsd: sol?.priceUsd ?? null,
        liquidityUsd: sol?.liquidityUsd ?? null,
        volume24hUsd: sol?.volume24hUsd ?? null,
        freezable: false,
        mintable: false,
      });
    }
    for (const mint of shown) {
      const m = markets.get(mint);
      const f = flags.get(mint);
      const amount = wallet.balances.get(mint) ?? 0;
      const frozenAmount = wallet.frozen.get(mint) ?? 0;
      inputs.push({
        mint,
        symbol: m?.symbol ?? "Unknown",
        name: m?.name ?? "Unlisted token",
        image: m?.image ?? null,
        amount,
        priceUsd: m?.priceUsd ?? null,
        liquidityUsd: m?.liquidityUsd ?? null,
        volume24hUsd: m?.volume24hUsd ?? null,
        freezable: f?.freezable ?? false,
        mintable: f?.mintable ?? false,
        // Read from the chain, not guessed: these decide whether a sale can happen at all.
        frozenShare: amount > 0 ? Math.min(frozenAmount / amount, 1) : 0,
        transferFeeShare: f ? transferFeeShare(f, amount) : 0,
        nonTransferable: f?.nonTransferable ?? false,
        paused: f?.paused ?? false,
        pausable: f?.pausable ?? false,
        permanentDelegate: f?.permanentDelegate ?? false,
        transferHook: f?.transferHook ?? false,
      });
    }

    // A key leaves calls to spare: ask Coingecko's token info about the largest holdings, so a token it
    // flags as a honeypot counts as $0 in the totals. Without one, the flag is looked up when a row is opened.
    const checks = HONEYPOT_CHECKS[coingeckoMode()];
    if (checks > 0) {
      // Largest by what the estimate says a sale would pay, not by paper value: a token with a made-up price
      // and an almost empty pool has a huge paper value, and a handful of those would take every place.
      const worth = (h: HoldingInput) => estimateSellable((h.priceUsd ?? 0) * h.amount, h.liquidityUsd);
      const largest = inputs
        .filter((h) => h.mint !== WSOL && worth(h) >= 1)
        .sort((x, y) => worth(y) - worth(x))
        .slice(0, checks);
      // A slow or failed lookup never holds the check up: the row still asks when it is opened.
      const soon = Math.min(deadline, Date.now() + 4000);
      const answers = await Promise.allSettled(largest.map((h) => getTokenInfo(h.mint, soon, true)));
      answers.forEach((answer, i) => {
        if (answer.status === "fulfilled" && answer.value.honeypot === true) largest[i].honeypot = true;
      });
    }

    // The token's most liquid market, in words, when the token is that market's own (base) token. For SOL and
    // dollar coins the "top pool" is some other token's market, which says nothing about them.
    const now = Date.now();
    const marketOf = (mint: string): MarketFacts | null => {
      const pool = mint === WSOL ? null : markets.get(mint)?.pool;
      return pool && pool.isBase ? describeTopPool(pool, pool.name, now) : null;
    };
    const holdings = inputs.map((h) => ({ ...assess(h), market: marketOf(h.mint) })).sort((x, y) => y.paperUsd - x.paperUsd);
    // If the key was set aside part-way, some of the figures came from the keyless host: the credit then names both.
    const modeAfter = coingeckoMode();
    const dataMode = modeBefore === modeAfter ? modeAfter : "keyless";
    const cacheFor =
      shown.length < mints.length ? CACHE_NEVER : EXAMPLES.some((ex) => ex.address === address) && !keyPausedForNow() ? CACHE_EXAMPLE : CACHE_WALLET;
    return NextResponse.json(
      {
        address,
        summary: summarize(holdings),
        holdings,
        tokensFound: allMints.length,
        tokensShown: shown.length,
        emptyAccounts: wallet.emptyAccounts,
        nftLike: wallet.nftLike,
        dataMode,
        asOf: new Date().toISOString(),
      },
      { headers: { "Cache-Control": cacheFor } },
    );
  } catch (e) {
    if (e instanceof WalletTooLargeError) return NextResponse.json({ error: e.message }, { status: 422 });
    if (e instanceof UpstreamError) {
      if (e.status === 400) return NextResponse.json({ error: e.message, source: e.source }, { status: 400 });
      const busy = e.status === 429;
      const who = e.source === "solana" ? "Solana" : "Price data";
      return NextResponse.json(
        { error: busy ? `${who} is busy right now. Try again in a minute.` : e.message, source: e.source },
        { status: busy ? 429 : 502, headers: busy ? { "Retry-After": "60" } : undefined },
      );
    }
    console.error("scan failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500 });
  }
}
