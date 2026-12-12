import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/sellable";
import { USDC, isNoRoute, toRawAmount, usdcToUsd, type QuoteResult } from "@/lib/quote";
import { allow, clientIp } from "@/lib/ratelimit";
import { getTokenDecimals } from "@/lib/solana";

// Live cross-check for the estimate: asks Jupiter what selling this amount for
// USDC would pay right now. Quote only: no wallet, no transaction is built.

export const maxDuration = 30;

const JUP_KEY = process.env.JUPITER_API_KEY;
// JUPITER_BASE_URL points the app at a local mock for the test suite. It is ignored on Vercel.
const JUP_BASE = (process.env.VERCEL ? undefined : process.env.JUPITER_BASE_URL) ?? "https://api.jup.ag";

const quoteCache = new Map<string, { at: number; body: QuoteResult }>();
function remember(key: string, body: QuoteResult) {
  if (quoteCache.size >= 2000) quoteCache.clear();
  quoteCache.set(key, { at: Date.now(), body });
}

const UNAVAILABLE = "Couldn't get a live quote right now. That says nothing about this token. Try again in a moment.";

const reply = (body: QuoteResult, status = 200) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  if (!allow(`quote:${clientIp(request)}`, 30, 60_000)) {
    return reply({ ok: false, reason: "Too many quote checks from this connection. Try again in a minute." }, 429);
  }
  const params = new URL(request.url).searchParams;
  const mint = params.get("mint")?.trim() ?? "";
  const amount = Number(params.get("amount"));
  if (!isSolanaAddress(mint) || !Number.isFinite(amount) || amount <= 0) {
    return reply({ ok: false, reason: "That amount can't be quoted." }, 400);
  }
  if (mint === USDC) return reply({ ok: true, outUsd: amount, router: "none needed" });

  const key = `${mint}:${amount}`;
  const cached = quoteCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return reply(cached.body);

  const decimals = await getTokenDecimals(mint);
  if (decimals === null) return reply({ ok: false, reason: "Couldn't read this token from Solana right now. Try again in a moment." }, 502);
  const raw = toRawAmount(amount, decimals);
  if (raw === null) return reply({ ok: false, reason: "That amount is too small to quote." });

  const headers: Record<string, string> = { accept: "application/json" };
  if (JUP_KEY) headers["x-api-key"] = JUP_KEY;

  let res: Response;
  try {
    res = await fetch(`${JUP_BASE}/swap/v2/order?inputMint=${mint}&outputMint=${USDC}&amount=${raw}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    return reply({ ok: false, reason: UNAVAILABLE }, 504);
  }
  if (res.status === 429) return reply({ ok: false, reason: "Live quotes are busy. Try again in a few seconds." }, 429);

  let json: { outAmount?: string; router?: string; error?: unknown } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    // unreadable answer: handled below as "unavailable"
  }
  const outUsd = usdcToUsd(json.outAmount);
  if (res.ok && outUsd !== null && outUsd > 0) {
    const body: QuoteResult = { ok: true, outUsd, router: typeof json.router === "string" ? json.router : undefined };
    remember(key, body);
    return reply(body);
  }
  // Jupiter answers 400 with "Failed to get quotes" when no market will take the amount (checked live, 12 Dec 2026).
  // Only that is reported as "no buyer". A refused key, a server error or an unreadable answer says nothing about the token.
  if (isNoRoute(res.status, json.error)) {
    const body: QuoteResult = {
      ok: false,
      noBuyer: true,
      reason: "No buyer found: Jupiter could not find a market that would take this amount right now.",
    };
    remember(key, body);
    return reply(body);
  }
  return reply({ ok: false, reason: UNAVAILABLE }, 502);
}
