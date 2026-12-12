import { NextResponse } from "next/server";
import { UpstreamError, coingeckoMode, getTokenMarkets, maxTokens } from "@/lib/coingecko";
import { WSOL, WalletTooLargeError, getMintFlags, getWalletTokens } from "@/lib/solana";
import { transferFeeShare } from "@/lib/mintinfo";
import { assess, isSolanaAddress, summarize, type HoldingInput } from "@/lib/sellable";
import { allow, clientIp, isCrossSite } from "@/lib/ratelimit";

export const maxDuration = 30;
// All upstream work stops here, so a proper JSON error goes out before the platform cuts the function off.
const WORK_BUDGET_MS = 24_000;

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
    const allMints = [...wallet.balances.keys()];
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

    const holdings = inputs.map(assess).sort((x, y) => y.paperUsd - x.paperUsd);
    return NextResponse.json(
      {
        address,
        summary: summarize(holdings),
        holdings,
        tokensFound: allMints.length,
        tokensShown: shown.length,
        emptyAccounts: wallet.emptyAccounts,
        nftLike: wallet.nftLike,
        dataMode: coingeckoMode(),
        asOf: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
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
