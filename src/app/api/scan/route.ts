import { NextResponse } from "next/server";
import { COINGECKO_MODE, MAX_TOKENS, UpstreamError, getTokenMarkets } from "@/lib/coingecko";
import { WSOL, getMintFlags, getWalletTokens } from "@/lib/solana";
import { assess, isSolanaAddress, summarize, type HoldingInput } from "@/lib/sellable";
import { allow, clientIp } from "@/lib/ratelimit";

export const maxDuration = 30;

export async function GET(request: Request) {
  if (!allow(`scan:${clientIp(request)}`, 20, 60_000)) {
    return NextResponse.json({ error: "Too many checks from this connection. Try again in a minute." }, { status: 429 });
  }
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!isSolanaAddress(address)) {
    return NextResponse.json({ error: "That doesn't look like a Solana wallet address." }, { status: 400 });
  }

  try {
    const wallet = await getWalletTokens(address);
    // Wrapped SOL is the same asset as SOL: fold it into one row.
    const wrappedSol = wallet.balances.get(WSOL) ?? 0;
    wallet.balances.delete(WSOL);
    const solAmount = wallet.sol + wrappedSol;
    const allMints = [...wallet.balances.keys()];
    const mints = allMints.slice(0, MAX_TOKENS - 1);
    const [{ markets, covered }, flags] = await Promise.all([getTokenMarkets([WSOL, ...mints]), getMintFlags(mints)]);
    // Only tokens CoinGecko answered for are shown; the rest are counted, not guessed.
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
      inputs.push({
        mint,
        symbol: m?.symbol ?? "Unknown",
        name: m?.name ?? "Unlisted token",
        image: m?.image ?? null,
        amount: wallet.balances.get(mint) ?? 0,
        priceUsd: m?.priceUsd ?? null,
        liquidityUsd: m?.liquidityUsd ?? null,
        volume24hUsd: m?.volume24hUsd ?? null,
        freezable: f?.freezable ?? false,
        mintable: f?.mintable ?? false,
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
        dataMode: COINGECKO_MODE,
        asOf: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch (e) {
    if (e instanceof UpstreamError) {
      const busy = e.status === 429;
      return NextResponse.json(
        { error: busy ? "Price data is busy right now. Try again in a minute." : e.message, source: e.source },
        { status: busy ? 429 : 502 },
      );
    }
    return NextResponse.json({ error: "Something went wrong on our side." }, { status: 500 });
  }
}
