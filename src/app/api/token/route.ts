import { NextResponse } from "next/server";
import { UpstreamError, getTokenInfo } from "@/lib/coingecko";
import { describeTokenInfo } from "@/lib/tokeninfo";
import { looksLikeSolanaKey } from "@/lib/sellable";
import { allow, clientIp, isCrossSite } from "@/lib/ratelimit";

// Extra facts about one token, asked for when its row is opened:
// who holds it, and whether Coingecko flags it as a honeypot.

export const maxDuration = 20;

export async function GET(request: Request) {
  if (isCrossSite(request)) return NextResponse.json({ ok: false, reason: "bad-request" }, { status: 403 });
  if (!allow(`token:${clientIp(request)}`, 30, 60_000)) {
    return NextResponse.json({ ok: false, reason: "busy" }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const mint = new URL(request.url).searchParams.get("mint")?.trim() ?? "";
  if (!looksLikeSolanaKey(mint)) return NextResponse.json({ ok: false, reason: "bad-request" }, { status: 400 });

  try {
    // Stop before the 20 s the platform allows, so the answer is always ours.
    const info = await getTokenInfo(mint, Date.now() + 15_000);
    return NextResponse.json(
      { ok: true, ...describeTokenInfo(info) },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  } catch (e) {
    if (e instanceof UpstreamError) {
      if (e.status === 404) return NextResponse.json({ ok: true, warning: null, lines: [] }); // Coingecko doesn't list this token
      return NextResponse.json({ ok: false, reason: e.status === 429 ? "busy" : "unavailable" }, { status: e.status === 429 ? 429 : 502 });
    }
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
