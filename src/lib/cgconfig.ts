// Which Coingecko tier the server talks to. Pure, so it can be unit-tested.
// Keys are read on the server only and never reach the browser.

export type CgMode = "keyed" | "demo" | "keyless";

export interface CgConfig {
  mode: CgMode;
  /** Base URL for onchain endpoints. */
  base: string;
  headers: Record<string, string>;
  /** Tokens priced per check (30 per upstream call). */
  maxTokens: number;
  /** Upstream calls made side by side after the first one. */
  parallel: number;
}

type Env = Record<string, string | undefined>;

/**
 * - COINGECKO_API_KEY (paid plans, including the hackathon's Analyst key): Pro API, 500 calls a minute.
 * - COINGECKO_DEMO_API_KEY (free Demo plan): public API with a key, about 30 calls a minute.
 * - neither: keyless public endpoints, about 5 calls a minute per IP.
 * COINGECKO_BASE_URL points the app at a local mock for the test suite. It is ignored on Vercel
 * so a key can never be sent to another host from a deployment. (COINGECKO_KEYLESS_BASE_URL does the
 * same for the keyless fallback that is used when a key is refused; also test-only.)
 */
const KEY_HOSTS = new Set(["pro-api.coingecko.com", "api.coingecko.com", "127.0.0.1", "localhost"]);

/** A key is only ever attached for Coingecko's own hosts, or a mock on this machine. */
export function mayCarryKey(base: string): boolean {
  try {
    return KEY_HOSTS.has(new URL(base).hostname);
  } catch {
    return false;
  }
}

export function resolveCoinGecko(env: Env): CgConfig {
  const pro = env.COINGECKO_API_KEY?.trim();
  const demo = env.COINGECKO_DEMO_API_KEY?.trim();
  const override = env.VERCEL ? undefined : env.COINGECKO_BASE_URL?.trim() || undefined;
  if (pro) {
    const base = override ?? "https://pro-api.coingecko.com/api/v3/onchain";
    return {
      mode: "keyed",
      base,
      headers: mayCarryKey(base) ? { "x-cg-pro-api-key": pro } : {},
      maxTokens: 300,
      parallel: 4,
    };
  }
  if (demo) {
    const base = override ?? "https://api.coingecko.com/api/v3/onchain";
    return {
      mode: "demo",
      base,
      headers: mayCarryKey(base) ? { "x-cg-demo-api-key": demo } : {},
      maxTokens: 150,
      parallel: 1,
    };
  }
  return { mode: "keyless", base: override ?? "https://api.geckoterminal.com/api/v2", headers: {}, maxTokens: 90, parallel: 1 };
}
