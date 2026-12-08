import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/sellable";
import { USDC, toRawAmount, usdcToUsd, type QuoteResult } from "@/lib/quote";
import { allow, clientIp } from "@/lib/ratelimit";

// Live cross-check for the estimate: asks Jupiter what selling this amount for
// USDC would pay right now. Quote only: no wallet, no transaction is built.

export const maxDuration = 20;

const JUP_KEY = process.env.JUPITER_API_KEY;
const RPCS = [process.env.SOLANA_RPC_URL, "https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"].filter(
  (u): u is string => Boolean(u),
);
const WSOL = "So11111111111111111111111111111111111111112";

const decimalsCache = new Map<string, number>();
const quoteCache = new Map<string, { at: number; body: QuoteResult }>();

async function getDecimals(mint: string): Promise<number | null> {
  if (mint === WSOL) return 9;
  const hit = decimalsCache.get(mint);
  if (hit !== undefined) return hit;
  for (const url of RPCS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [mint] }),
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { result?: { value?: { decimals?: number } } };
      const d = json.result?.value?.decimals;
      if (typeof d === "number") {
        decimalsCache.set(mint, d);
        return d;
      }
    } catch {
      // try the next endpoint
    }
  }
  return null;
}

const reply = (body: QuoteResult, status = 200) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  if (!allow(`quote:${clientIp(request)}`, 30, 60_000)) {
    return reply({ ok: false, reason: "Too many quote checks from this connection. Try again in a minute." }, 429);
  }
  const params = new URL(request.url).searchParams;
  const mint = params.get("mint")?.trim() ?? "";
  const amount = Number(params.get("amount"));
  if (!isSolanaAddress(mint) || !Number.isFinite(amount) || amount <= 0) {
    return reply({ ok: false, reason: "Bad request." }, 400);
  }
  if (mint === USDC) return reply({ ok: true, outUsd: amount, router: "none needed" });

  const key = `${mint}:${amount}`;
  const cached = quoteCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return reply(cached.body);

  const decimals = await getDecimals(mint);
  if (decimals === null) return reply({ ok: false, reason: "Couldn't read this token from Solana right now." }, 502);
  const raw = toRawAmount(amount, decimals);
  if (raw === null) return reply({ ok: false, reason: "That amount is too small to quote." });

  const headers: Record<string, string> = { accept: "application/json" };
  if (JUP_KEY) headers["x-api-key"] = JUP_KEY;

  let res: Response;
  try {
    res = await fetch(`https://api.jup.ag/swap/v2/order?inputMint=${mint}&outputMint=${USDC}&amount=${raw}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    return reply({ ok: false, reason: "The quote service didn't answer in time." }, 504);
  }
  if (res.status === 429) return reply({ ok: false, reason: "Live quotes are busy. Try again in a few seconds." }, 429);

  let json: { outAmount?: string; router?: string; errorMessage?: string; error?: string } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    // fall through to "no route"
  }
  const outUsd = usdcToUsd(json.outAmount);
  const body: QuoteResult =
    res.ok && outUsd !== null && outUsd > 0
      ? { ok: true, outUsd, router: json.router }
      : { ok: false, reason: "No route found: nobody is offering to buy this amount right now." };
  quoteCache.set(key, { at: Date.now(), body });
  return reply(body);
}
