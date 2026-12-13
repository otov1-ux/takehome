// Pure reading of the "top pool" Coingecko's onchain token data can include for each token: the
// token's most liquid market. No network and no imports here, so it can be unit-tested.

export interface TopPool {
  /** Pool address, for a link to the market's own page. */
  address: string;
  /** As Coingecko names it, for example "BULLISH / SOL". Written by strangers: clean it before showing it. */
  name: string;
  /** Exchange id as Coingecko gives it, for example "pumpswap". */
  dex: string | null;
  /** When the pool was created (ISO time), when known. */
  createdAt: string | null;
  /** True when the token is the pool's base token, so the trade counts and price change below are about it. */
  isBase: boolean;
  /** Wallets that bought and sold the token in this pool in the last 24 hours. */
  buyers24h: number | null;
  sellers24h: number | null;
  /** Price change of the token in this pool over 24 hours, in percent. */
  priceChange24hPct: number | null;
}

/** What the screen shows about a token's largest market. */
export interface MarketFacts {
  lines: string[];
  /** The market's page on GeckoTerminal. */
  url: string;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DEX_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;

const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
const percent = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/**
 * `json` is the whole body of /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools.
 * Returns the top pool of each token that has one, keyed by token address.
 */
export function parseTopPools(json: unknown): Map<string, TopPool> {
  const out = new Map<string, TopPool>();
  if (!isObj(json) || !Array.isArray(json.data) || !Array.isArray(json.included)) return out;
  const pools = new Map<string, Obj>();
  for (const item of json.included) {
    if (isObj(item) && item.type === "pool" && typeof item.id === "string") pools.set(item.id, item);
  }
  for (const row of json.data) {
    if (!isObj(row) || !isObj(row.attributes) || !isObj(row.relationships)) continue;
    const token = row.attributes.address;
    const top = row.relationships.top_pools;
    const first = isObj(top) && Array.isArray(top.data) ? top.data[0] : null;
    if (typeof token !== "string" || !isObj(first) || typeof first.id !== "string") continue;
    const pool = pools.get(first.id);
    const a = pool && isObj(pool.attributes) ? pool.attributes : null;
    if (!a || typeof a.address !== "string" || !KEY.test(a.address) || typeof a.name !== "string") continue;
    const rel = isObj(pool?.relationships) ? pool.relationships : {};
    const dexData = isObj(rel.dex) && isObj(rel.dex.data) ? rel.dex.data.id : null;
    const baseData = isObj(rel.base_token) && isObj(rel.base_token.data) ? rel.base_token.data.id : null;
    const isBase = baseData === `solana_${token}`;
    const day = isObj(a.transactions) && isObj(a.transactions.h24) ? a.transactions.h24 : {};
    const change = isObj(a.price_change_percentage) ? a.price_change_percentage.h24 : null;
    const created = typeof a.pool_created_at === "string" && Number.isFinite(Date.parse(a.pool_created_at)) ? a.pool_created_at : null;
    out.set(token, {
      address: a.address,
      name: a.name,
      dex: typeof dexData === "string" && DEX_ID.test(dexData) ? dexData : null,
      createdAt: created,
      isBase,
      // Trade counts and the price change are about the pool's base token: only kept when that is this token.
      buyers24h: isBase ? count(day.buyers) : null,
      sellers24h: isBase ? count(day.sellers) : null,
      priceChange24hPct: isBase ? percent(change) : null,
    });
  }
  return out;
}

const DEX_NAMES: Record<string, string> = { pumpswap: "PumpSwap", pump: "Pump.fun", raydium: "Raydium", orca: "Orca", meteora: "Meteora" };

/** "raydium-clmm" -> "Raydium", "pumpswap" -> "PumpSwap", "some-new-dex" -> "Some". */
export function dexName(id: string): string {
  const first = id.split(/[-_]/)[0] ?? id;
  return DEX_NAMES[first] ?? first.charAt(0).toUpperCase() + first.slice(1);
}

/** "today", "yesterday", "12 days ago", "3 months ago", "2 years ago". */
export function ageInWords(createdAt: string, now: number): string | null {
  const then = Date.parse(createdAt);
  if (!Number.isFinite(then) || then > now) return null;
  const days = Math.floor((now - then) / 86_400_000);
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  if (days < 730) return `${Math.floor(days / 30.44)} months ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}

const wallets = (n: number) => (n === 1 ? "1 wallet" : `${n.toLocaleString("en-US")} wallets`);

/**
 * Plain sentences about a token's largest market, and a link to it. `name` must already be cleaned.
 * `now` is a clock time in milliseconds.
 */
export function describeTopPool(pool: TopPool, name: string, now: number): MarketFacts {
  const lines: string[] = [];
  const where = pool.dex ? ` on ${dexName(pool.dex)}` : "";
  const age = pool.createdAt ? ageInWords(pool.createdAt, now) : null;
  lines.push(`Its largest market is ${name || "unnamed"}${where}${age ? `, opened ${age}` : ""}.`);
  if (pool.buyers24h !== null && pool.sellers24h !== null) {
    lines.push(
      pool.buyers24h === 0 && pool.sellers24h === 0
        ? "Nobody traded it there in the last 24 hours."
        : `There, ${wallets(pool.sellers24h)} sold it and ${pool.buyers24h.toLocaleString("en-US")} bought it in the last 24 hours.`,
    );
  }
  if (pool.priceChange24hPct !== null && Math.abs(pool.priceChange24hPct) >= 1) {
    const size = Math.abs(pool.priceChange24hPct);
    const shown = size >= 10 ? Math.round(size).toLocaleString("en-US") : String(Number(size.toFixed(1)));
    lines.push(`Its price there ${pool.priceChange24hPct > 0 ? "rose" : "fell"} ${shown}% in the last 24 hours.`);
  }
  return { lines, url: `https://www.geckoterminal.com/solana/pools/${pool.address}` };
}
