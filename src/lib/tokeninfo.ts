// Pure reading of Coingecko's onchain "token info" answer: who holds a token and
// whether it is flagged as a honeypot. No network here, so it can be unit-tested.

export interface TokenInfo {
  /** Number of wallets holding the token, when Coingecko knows it. */
  holders: number | null;
  /** Share of supply held by the ten largest holders, 0 to 100. */
  top10Pct: number | null;
  /** True or false only when Coingecko says so; null when it says "unknown" or nothing. */
  honeypot: boolean | null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** `json` is the whole response body of /onchain/networks/solana/tokens/{address}/info. */
export function parseTokenInfo(json: unknown): TokenInfo {
  const data = isObj(json) && isObj(json.data) ? json.data : {};
  const a = isObj(data.attributes) ? data.attributes : {};
  const holders = isObj(a.holders) ? a.holders : {};
  const dist = isObj(holders.distribution_percentage) ? holders.distribution_percentage : {};
  const count = holders.count;
  const rawTop = typeof dist.top_10 === "string" && dist.top_10.trim() !== "" ? Number(dist.top_10) : dist.top_10;
  return {
    holders: typeof count === "number" && Number.isFinite(count) && count >= 0 ? Math.round(count) : null,
    top10Pct: typeof rawTop === "number" && Number.isFinite(rawTop) && rawTop >= 0 && rawTop <= 100 ? rawTop : null,
    honeypot: a.is_honeypot === true ? true : a.is_honeypot === false ? false : null,
  };
}

/** Plain sentences for the token row. Empty when there is nothing worth saying. */
export function describeTokenInfo(info: TokenInfo): { warning: string | null; lines: string[] } {
  const lines: string[] = [];
  if (info.top10Pct !== null) {
    const pct = info.top10Pct >= 99.5 ? "more than 99" : String(Math.round(info.top10Pct));
    lines.push(
      info.top10Pct >= 50
        ? `Its 10 biggest holders own ${pct}% of it. If they sell first, there is less left for everyone else.`
        : `Its 10 biggest holders own ${pct}% of it.`,
    );
  }
  if (info.holders !== null) {
    lines.push(info.holders === 1 ? "Only 1 wallet holds it." : `${info.holders.toLocaleString("en-US")} wallets hold it.`);
  }
  return {
    warning: info.honeypot === true ? "Coingecko flags this token as a honeypot: people can buy it but can't sell it." : null,
    lines,
  };
}
