// Pure logic: turn balances + market data into "paper" vs "sellable" value.
// No network calls here so it can be unit-tested.

export type Verdict = "easy" | "thin" | "hard" | "none";

export interface HoldingInput {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  amount: number;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  freezable: boolean;
  mintable: boolean;
}

export interface Holding extends HoldingInput {
  paperUsd: number;
  sellableUsd: number;
  keepRatio: number;
  verdict: Verdict;
  reasons: string[];
}

export interface Summary {
  paperUsd: number;
  sellableUsd: number;
  keepRatio: number;
  counts: Record<Verdict, number>;
}

const MIN_LIQUIDITY_USD = 1;

/**
 * How hard a sale pushes the price, relative to reported pool liquidity.
 * A plain constant-product pool with all liquidity in one place would be 2.
 * Live quotes on 8 Dec 2026 (4 tokens x 3 sizes, up to half the pool) implied
 * roughly 0.3 to 1.6, because routes use several pools and concentrated liquidity.
 * 1.5 sits at the cautious end of that range, so estimates tend to err low.
 */
export const IMPACT_K = 1.5;

/**
 * Estimated proceeds from selling `paperUsd` worth of a token into pools holding
 * `liquidityUsd` in total: out = v / (1 + K * v / L).
 * It is an estimate, not a quote: real routes can do better or worse.
 */
export function estimateSellable(paperUsd: number, liquidityUsd: number | null): number {
  if (!Number.isFinite(paperUsd) || paperUsd <= 0) return 0;
  if (liquidityUsd === null || !Number.isFinite(liquidityUsd) || liquidityUsd < MIN_LIQUIDITY_USD) return 0;
  return paperUsd / (1 + (IMPACT_K * paperUsd) / liquidityUsd);
}

export function formatUsd(n: number): string {
  const abs = Math.abs(n);
  // Whole dollars from $100 up: these are estimates, and cents there would be false precision.
  const digits = abs >= 100 ? 0 : abs >= 0.01 ? 2 : 4;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) });
}

/** Token price: plain decimals, never exponent notation (0.00000011, not 1.1e-7). */
export function formatPrice(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "none";
  if (n === 0) return "$0";
  if (n >= 1) return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  return `$${n.toLocaleString("en-US", { maximumSignificantDigits: 4 })}`;
}

/** Token balance: compact for huge numbers, significant digits for dust, so a small balance never reads as 0. */
export function formatAmount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "none";
  if (n === 0) return "0";
  if (n >= 1e9) return n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return n.toLocaleString("en-US", { maximumSignificantDigits: 4 });
}

export function assess(h: HoldingInput): Holding {
  const hasPrice = h.priceUsd !== null && Number.isFinite(h.priceUsd) && h.priceUsd > 0;
  const hasAmount = Number.isFinite(h.amount) && h.amount > 0;
  const paperUsd = hasPrice && hasAmount ? h.amount * (h.priceUsd as number) : 0;
  const sellableUsd = estimateSellable(paperUsd, h.liquidityUsd);
  const keepRatio = paperUsd > 0 ? sellableUsd / paperUsd : 0;
  const reasons: string[] = [];
  let verdict: Verdict;

  if (!hasPrice) {
    verdict = "none";
    reasons.push("No market price found for this token, so there may be nowhere to sell it.");
  } else if (sellableUsd === 0) {
    verdict = "none";
    reasons.push("It shows a price, but there is no real liquidity behind it, so you likely can't sell it. Tokens like this are often sent to wallets unasked to make them look richer.");
  } else if (keepRatio >= 0.98) {
    verdict = "easy";
    reasons.push("Deep market: selling all of it should barely move the price.");
  } else {
    verdict = keepRatio >= 0.8 ? "thin" : "hard";
    const lossPct = Math.round((1 - keepRatio) * 100);
    reasons.push(
      `Only about ${formatUsd(h.liquidityUsd ?? 0)} of liquidity. Selling all of yours at once could cost roughly ${lossPct}% of its value.`,
    );
  }
  if (hasPrice && h.volume24hUsd !== null && verdict !== "none") {
    if (verdict === "easy" && paperUsd >= 1 && h.volume24hUsd < paperUsd) {
      // Liquidity looks fine on paper, but nobody is trading: treat the market as thin.
      verdict = "thin";
      reasons.length = 0;
      reasons.push(
        `Hardly anyone is trading it: about ${formatUsd(h.volume24hUsd)} changed hands in the last 24 hours, less than what you hold.`,
      );
    } else if (h.volume24hUsd < 1000) {
      reasons.push(`Very little trading: about ${formatUsd(h.volume24hUsd)} changed hands in the last 24 hours.`);
    }
  }
  if (h.freezable) reasons.push("The issuer can freeze this token in your wallet.");
  if (h.mintable) reasons.push("The issuer can still create more of this token.");

  return { ...h, paperUsd, sellableUsd, keepRatio, verdict, reasons };
}

export function summarize(holdings: Holding[]): Summary {
  const counts: Record<Verdict, number> = { easy: 0, thin: 0, hard: 0, none: 0 };
  let paperUsd = 0;
  let sellableUsd = 0;
  for (const h of holdings) {
    counts[h.verdict] += 1;
    paperUsd += h.paperUsd;
    sellableUsd += h.sellableUsd;
  }
  return { paperUsd, sellableUsd, keepRatio: paperUsd > 0 ? sellableUsd / paperUsd : 0, counts };
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function isSolanaAddress(s: string): boolean {
  return BASE58.test(s);
}
