import "server-only";
import { resolveCoinGecko, type CgMode } from "./cgconfig";

// CoinGecko onchain data, server-side only. The key never reaches the browser.
// Which tier is used (paid key, free Demo key, or keyless) is decided in cgconfig.ts.

const CONFIG = resolveCoinGecko(process.env);
export const COINGECKO_MODE: CgMode = CONFIG.mode;
export const MAX_TOKENS = CONFIG.maxTokens;
const CHUNK = 30;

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

  const headers: Record<string, string> = { accept: "application/json", ...CONFIG.headers };

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(CONFIG.base + path, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
    } catch {
      if (hit) return hit.data as T; // serve stale rather than fail
      throw new UpstreamError("coingecko", 504, "CoinGecko did not answer in time.");
    }
    if (res.ok) {
      let data: T;
      try {
        data = (await res.json()) as T;
      } catch {
        if (hit) return hit.data as T;
        throw new UpstreamError("coingecko", 502, "CoinGecko sent an answer we couldn't read.");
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
    if (hit) return hit.data as T;
    throw new UpstreamError("coingecko", res.status, res.status === 429 ? "Price data is rate-limited right now." : "CoinGecko returned an error.");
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
 * Price, total pool liquidity and 24h volume for up to MAX_TOKENS Solana mints.
 * The first call must succeed. If a later one fails (usually the rate limit), we
 * keep what we have and report the rest as not covered, rather than failing the whole check.
 */
export async function getTokenMarkets(mints: string[]): Promise<MarketsResult> {
  const markets = new Map<string, TokenMarket>();
  const covered = new Set<string>();
  const list = mints.slice(0, MAX_TOKENS);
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
  const width = CONFIG.parallel;
  for (let i = 0; i < rest.length; i += width) {
    const settled = await Promise.allSettled(rest.slice(i, i + width).map((c) => load(c, 0)));
    if (settled.some((r) => r.status === "rejected")) break;
  }
  return { markets, covered };
}
