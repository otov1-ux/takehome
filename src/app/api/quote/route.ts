import { NextResponse } from "next/server";
import { looksLikeSolanaKey } from "@/lib/sellable";
import { USDC, isNoRoute, toRawAmount, usdcToUsd, type QuoteResult } from "@/lib/quote";
import { allow, clientIp, isCrossSite } from "@/lib/ratelimit";
import { getTokenDecimals } from "@/lib/solana";

// Live cross-check for the estimate: asks Jupiter what selling this amount for
// USDC would pay right now. Quote only: no wallet, no transaction is built.

export const maxDuration = 30;

const JUP_KEY = process.env.JUPITER_API_KEY;
// JUPITER_BASE_URL points the app at a local mock for the test suite. It is ignored on Vercel.
const JUP_BASE = (process.env.VERCEL ? undefined : process.env.JUPITER_BASE_URL) ?? "https://api.jup.ag";
// The key only ever goes to Jupiter's own host, or to a mock on this machine.
const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname;
  } catch {
    return "";
  }
};
const SEND_JUP_KEY = Boolean(JUP_KEY) && ["api.jup.ag", "127.0.0.1", "localhost"].includes(hostOf(JUP_BASE));

const quoteCache = new Map<string, { at: number; body: QuoteResult }>();
function remember(key: string, body: QuoteResult) {
  if (quoteCache.size >= 2000) quoteCache.clear();
  quoteCache.set(key, { at: Date.now(), body });
}

const UNAVAILABLE = "Couldn't get a live quote right now. That says nothing about this token. Try again in a moment.";

const reply = (body: QuoteResult, status = 200) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  if (isCrossSite(request)) return reply({ ok: false, reason: "Open the app to check a quote." }, 403);
  if (!allow(`quote:${clientIp(request)}`, 30, 60_000)) {
    return NextResponse.json(
      { ok: false, reason: "Too many quote checks from this connection. Try again in a minute." } satisfies QuoteResult,
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  const params = new URL(request.url).searchParams;
  const mint = params.get("mint")?.trim() ?? "";
  const amount = Number(params.get("amount"));
  if (!looksLikeSolanaKey(mint) || !Number.isFinite(amount) || amount <= 0) {
    return reply({ ok: false, reason: "That amount can't be quoted." }, 400);
  }
  if (mint === USDC) return reply({ ok: true, outUsd: amount, router: "none needed" });

  const key = `${mint}:${amount}`;
  const cached = quoteCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return reply(cached.body);

  // Leave room for the quote call itself inside the 30 s the platform allows.
  const decimals = await getTokenDecimals(mint, Date.now() + 15_000);
  if (decimals === null) return reply({ ok: false, reason: "Couldn't read this token from Solana right now. Try again in a moment." }, 502);
  const raw = toRawAmount(amount, decimals);
  if (raw === null) return reply({ ok: false, reason: "That amount is too small to quote." });

  const headers: Record<string, string> = { accept: "application/json" };
  if (SEND_JUP_KEY && JUP_KEY) headers["x-api-key"] = JUP_KEY;

  let res: Response;
  try {
    res = await fetch(`${JUP_BASE}/swap/v2/order?inputMint=${mint}&outputMint=${USDC}&amount=${raw}`, {
      headers,
      cache: "no-store",
      // A redirect would carry the key header to whatever host it names: refuse it.
      redirect: SEND_JUP_KEY ? "error" : "follow",
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    return reply({ ok: false, reason: UNAVAILABLE }, 504);
  }
  if (res.status === 429) return reply({ ok: false, reason: "Live quotes are busy. Try again in a few seconds." }, 429);

  let json: { outAmount?: string; router?: string; error?: unknown } = {};
  try {
    const parsed: unknown = await res.json();
    // Only a JSON object counts as an answer; "null", a number or a list is handled below as "unavailable".
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) json = parsed as typeof json;
  } catch {
    // unreadable answer: handled below as "unavailable"
  }
  const outUsd = usdcToUsd(json.outAmount);
  if (res.ok && outUsd !== null && outUsd > 0) {
    const body: QuoteResult = { ok: true, outUsd, router: typeof json.router === "string" ? json.router.slice(0, 40) : undefined };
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
