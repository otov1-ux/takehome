import "server-only";
import { resolveCoinGecko, type CgMode } from "./cgconfig";
import { parseTokenInfo, type TokenInfo } from "./tokeninfo";

// Coingecko onchain data, server-side only. The key never reaches the browser.
// Which tier is used (paid key, free Demo key, or keyless) is decided in cgconfig.ts.

let config = resolveCoinGecko(process.env);
/** The tier in use right now. It can drop to keyless if Coingecko refuses the key (see below). */
export const coingeckoMode = (): CgMode => config.mode;
export const maxTokens = (): number => config.maxTokens;
const CHUNK = 30;
/** A cached answer may stand in for a failed call for this long, no longer. */
const STALE_MAX_MS = 10 * 60_000;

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

async function cg<T>(path: string, ttlMs: number, retries = 2): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  // A recent answer is better than an error; an old one is not.
  const stale = hit && Date.now() - hit.at < STALE_MAX_MS ? hit : undefined;

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(config.base + path, {
        headers: { accept: "application/json", ...config.headers },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      if (stale) return stale.data as T;
      throw new UpstreamError("coingecko", 504, "Coingecko did not answer in time. Try again in a moment.");
    }
    if ((res.status === 401 || res.status === 403) && config.mode !== "keyless") {
      // The key was refused (mistyped, or expired: hackathon keys end on 31 Dec 2026).
      // Carry on without it rather than failing every check. The key itself is never logged.
      console.warn(`Coingecko refused the ${config.mode} key (HTTP ${res.status}); using the keyless public API from now on.`);
      config = resolveCoinGecko({ VERCEL: process.env.VERCEL, COINGECKO_BASE_URL: process.env.COINGECKO_KEYLESS_BASE_URL });
      continue;
    }
    if (res.ok) {
      let data: T;
      try {
        data = (await res.json()) as T;
      } catch {
        if (stale) return stale.data as T;
        throw new UpstreamError("coingecko", 502, "Coingecko sent an answer we couldn't read. Try again in a moment.");
      }
      if (cache.size >= 500) cache.clear(); // keep memory bounded
      cache.set(path, { at: Date.now(), data });
      return data;
    }
    if (res.status >= 500 && attempt < Math.min(retries, 1)) {
      await sleep(600); // a brief upstream hiccup: one more try
      continue;
    }
    if (res.status === 429 && attempt < retries) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1200 * 2 ** attempt, 4000));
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
  return Number.isFinite(n) ? n : null;
};

export interface MarketsResult {
  markets: Map<string, TokenMarket>;
  /** Mints we asked about and got an answer for, whether or not they have a price. */
  covered: Set<string>;
}

/**
 * Price, the token's pooled reserve (`total_reserve_in_usd`: its own side of all its pools)
 * and 24h volume for up to maxTokens() Solana mints.
 * The first call must succeed. If a later one fails (usually the rate limit), we
 * keep what we have and report the rest as not covered, rather than failing the whole check.
 */
export async function getTokenMarkets(mints: string[]): Promise<MarketsResult> {
  const markets = new Map<string, TokenMarket>();
  const covered = new Set<string>();
  const list = mints.slice(0, maxTokens());
  const chunks: string[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) chunks.push(list.slice(i, i + CHUNK));

  const load = async (chunk: string[], retries: number) => {
    const json = await cg<MultiResponse>(`/networks/solana/tokens/multi/${chunk.join(",")}`, 60_000, retries);
    for (const row of json.data ?? []) {
      const a = row.attributes;
      if (!a?.address) continue;
      const image = a.image_url && a.image_url.startsWith("https://") ? a.image_url : null;
      markets.set(a.address, {
        address: a.address,
        symbol: a.symbol ?? "?",
        name: a.name ?? "Unknown token",
        image,
        priceUsd: num(a.price_usd),
        liquidityUsd: num(a.total_reserve_in_usd),
        volume24hUsd: num(a.volume_usd?.h24),
      });
    }
    for (const m of chunk) covered.add(m);
  };

  if (chunks.length === 0) return { markets, covered };
  await load(chunks[0], 2);
  const rest = chunks.slice(1);
  const width = config.parallel;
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
export async function getTokenInfo(mint: string): Promise<TokenInfo> {
  return parseTokenInfo(await cg<unknown>(`/networks/solana/tokens/${mint}/info`, 10 * 60_000, 1));
}
