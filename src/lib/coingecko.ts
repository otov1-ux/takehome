import "server-only";
import { resolveCoinGecko, type CgConfig, type CgMode } from "./cgconfig";
import { allowGlobal } from "./ratelimit";
import { parseTokenInfo, type TokenInfo } from "./tokeninfo";
import { parseTopPools, type TopPool } from "./toppool";
import { cleanText, safeImageUrl } from "./untrusted";

// Coingecko onchain data, server-side only. The key never reaches the browser.
// Which tier is used (paid key, free Demo key, or keyless) is decided in cgconfig.ts.

const chosen = resolveCoinGecko(process.env);
const keylessConfig = resolveCoinGecko({ VERCEL: process.env.VERCEL, COINGECKO_BASE_URL: process.env.COINGECKO_KEYLESS_BASE_URL });
/** While this clock time is in the future, calls go out without the key (see `pauseKey`). */
let keyPausedUntil = 0;
const active = (): CgConfig => (chosen.mode !== "keyless" && Date.now() < keyPausedUntil ? keylessConfig : chosen);
/** The tier in use right now. It drops to keyless while the key is refused, blocked or out of calls. */
export const coingeckoMode = (): CgMode => active().mode;
export const maxTokens = (): number => active().maxTokens;
const CHUNK = 30;
/** A cached answer may stand in for a failed call for this long, no longer. */
const STALE_MAX_MS = 10 * 60_000;
/**
 * Ceiling on calls made with a key, per minute, from this server instance, whoever is asking.
 * It keeps a burst of visitors (or one script) under the plan's own limit: 500 a minute on Analyst, about 30 on Demo.
 */
const KEYED_CALLS_PER_MIN: Record<CgMode, number> = { keyed: 300, demo: 25, keyless: Number.POSITIVE_INFINITY };
/**
 * Of that ceiling, the most that "optional" lookups may use (the honeypot check during a wallet check).
 * With a paid key and 20 checks a minute per visitor, 10 price calls each, this keeps one visitor under the
 * ceiling. On the Demo plan it leaves most of the small allowance to the price calls every check needs.
 */
const OPTIONAL_CALLS_PER_MIN: Record<CgMode, number> = { keyed: 60, demo: 8, keyless: 0 };
/** True while the configured key is set aside for a while (blocked, out of calls, or at this server's ceiling). */
export const keyPausedForNow = (): boolean => active() !== chosen && Number.isFinite(keyPausedUntil);

/** Carry on without the key for a while, rather than failing every check. The key itself is never logged. */
function pauseKey(ms: number, why: string): void {
  if (chosen.mode === "keyless" || Date.now() < keyPausedUntil) return;
  keyPausedUntil = Date.now() + ms;
  console.warn(`Coingecko ${chosen.mode} key ${why}; using the keyless public API ${Number.isFinite(ms) ? `for ${Math.round(ms / 60_000)} min` : "from now on"}.`);
}

export class UpstreamError extends Error {
  constructor(
    public source: "coingecko" | "solana",
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const cache = new Map<string, { at: number; data: unknown }>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * `deadline` is a clock time (ms): no attempt starts or runs past it.
 * `optional` marks a lookup the answer can do without: it has its own small share of the ceiling,
 * and a refusal (HTTP 429) fails that one lookup instead of setting the key aside for everybody.
 */
async function cg<T>(path: string, ttlMs: number, retries = 2, deadline: number = Date.now() + 20_000, optional = false): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  // A recent answer is better than an error; an old one is not.
  const stale = hit && Date.now() - hit.at < STALE_MAX_MS ? hit : undefined;

  for (let attempt = 0; ; attempt++) {
    const config = active();
    const withKey = Object.keys(config.headers).length > 0;
    const left = deadline - Date.now();
    if (left < 500) {
      if (stale) return stale.data as T;
      throw new UpstreamError("coingecko", 504, "Coingecko did not answer in time. Try again in a moment.");
    }
    if (withKey && optional && !allowGlobal(`coingecko:${config.mode}:optional`, OPTIONAL_CALLS_PER_MIN[config.mode], 60_000)) {
      throw new UpstreamError("coingecko", 429, "Optional lookups have used their share of this minute's calls.");
    }
    if (withKey && !allowGlobal(`coingecko:${config.mode}`, KEYED_CALLS_PER_MIN[config.mode], 60_000)) {
      pauseKey(60_000, "has reached this server's own ceiling");
      continue;
    }
    let res: Response;
    try {
      res = await fetch(config.base + path, {
        headers: { accept: "application/json", ...config.headers },
        cache: "no-store",
        // A redirect would carry the key header to whatever host it names: refuse it.
        redirect: withKey ? "error" : "follow",
        signal: AbortSignal.timeout(Math.min(8000, left)),
      });
    } catch {
      if (stale) return stale.data as T;
      throw new UpstreamError("coingecko", 504, "Coingecko did not answer in time. Try again in a moment.");
    }
    if ((res.status === 401 || res.status === 403) && withKey) {
      // 401: the key was refused (mistyped, or expired: hackathon keys end on 31 Dec 2026).
      // 403 can also be a block page in front of the API, which passes: try the key again later.
      pauseKey(res.status === 401 ? Number.POSITIVE_INFINITY : 10 * 60_000, `was refused (HTTP ${res.status})`);
      continue;
    }
    if (res.ok) {
      const data: unknown = await res.json().catch(() => null);
      if (data === null || typeof data !== "object") {
        // A 200 that is not a JSON object (a block page, a proxy error) is a failure, not "no data".
        if (stale) return stale.data as T;
        throw new UpstreamError("coingecko", 502, "Coingecko sent an answer we couldn't read. Try again in a moment.");
      }
      if (cache.size >= 500) cache.clear(); // keep memory bounded
      cache.set(path, { at: Date.now(), data });
      return data as T;
    }
    if (res.status >= 500 && attempt < Math.min(retries, 1)) {
      await sleep(600); // a brief upstream hiccup: one more try
      continue;
    }
    if (res.status === 429 && attempt < retries) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const wait = Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1200 * 2 ** attempt, 4000);
      if (Date.now() + wait + 500 < deadline) {
        await sleep(wait);
        continue;
      }
    }
    if (res.status === 429 && withKey && !optional) {
      // Still refused after waiting: the plan's minute limit or its monthly calls are used up.
      // Keyless answers are better than none. The key is tried again after the pause.
      pauseKey(2 * 60_000, "is out of calls (HTTP 429)");
      continue;
    }
    if (stale) return stale.data as T;
    throw new UpstreamError(
      "coingecko",
      res.status,
      res.status === 429 ? "Price data is rate-limited right now. Try again in a minute." : "Coingecko returned an error. Try again in a moment.",
    );
  }
}

export interface TokenMarket {
  address: string;
  symbol: string;
  name: string;
  image: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  /** The token's most liquid market, when Coingecko names one. */
  pool: TopPool | null;
}

interface MultiResponse {
  data?: {
    attributes?: {
      address?: string;
      symbol?: string;
      name?: string;
      image_url?: string | null;
      price_usd?: string | null;
      total_reserve_in_usd?: string | null;
      volume_usd?: { h24?: string | null } | null;
    };
  }[];
}

const num = (v: string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  // A negative price, reserve or volume is not a figure: treat it as missing.
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export interface MarketsResult {
  markets: Map<string, TokenMarket>;
  /** Mints we asked about and got an answer for, whether or not they have a price. */
  covered: Set<string>;
}

/**
 * Price, the token's pooled reserve (`total_reserve_in_usd`: its own side of all its pools),
 * 24h volume and the token's most liquid market for up to maxTokens() Solana mints.
 * The first call must succeed. If a later one fails (usually the rate limit), we
 * keep what we have and report the rest as not covered, rather than failing the whole check.
 */
export async function getTokenMarkets(mints: string[], deadline?: number): Promise<MarketsResult> {
  const markets = new Map<string, TokenMarket>();
  const covered = new Set<string>();
  const list = mints.slice(0, maxTokens());
  const chunks: string[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) chunks.push(list.slice(i, i + CHUNK));

  const load = async (chunk: string[], retries: number) => {
    // `include=top_pools` adds each token's most liquid market to the same answer, at no extra call.
    const json = await cg<MultiResponse>(`/networks/solana/tokens/multi/${chunk.join(",")}?include=top_pools`, 60_000, retries, deadline);
    const pools = parseTopPools(json);
    for (const row of json.data ?? []) {
      const a = row.attributes;
      if (!a?.address) continue;
      const pool = pools.get(a.address);
      markets.set(a.address, {
        address: a.address,
        // Names, symbols and icon URLs are written by whoever made the token.
        symbol: cleanText(a.symbol, 24) || "?",
        name: cleanText(a.name, 60) || "Unknown token",
        image: safeImageUrl(a.image_url),
        priceUsd: num(a.price_usd),
        liquidityUsd: num(a.total_reserve_in_usd),
        volume24hUsd: num(a.volume_usd?.h24),
        // A pool's name is built from its tokens' symbols, which strangers write.
        pool: pool ? { ...pool, name: cleanText(pool.name, 60) } : null,
      });
    }
    for (const m of chunk) covered.add(m);
  };

  if (chunks.length === 0) return { markets, covered };
  await load(chunks[0], 2);
  const rest = chunks.slice(1);
  const width = active().parallel;
  for (let i = 0; i < rest.length; i += width) {
    const settled = await Promise.allSettled(rest.slice(i, i + width).map((c) => load(c, 0)));
    if (settled.some((r) => r.status === "rejected")) break;
  }
  return { markets, covered };
}

/**
 * Who holds a token and whether Coingecko flags it as a honeypot. One call per token,
 * so it is only made when someone opens that token. Answers are kept for ten minutes.
 */
export async function getTokenInfo(mint: string, deadline?: number, optional = false): Promise<TokenInfo> {
  return parseTokenInfo(await cg<unknown>(`/networks/solana/tokens/${mint}/info`, 10 * 60_000, optional ? 0 : 1, deadline, optional));
}
