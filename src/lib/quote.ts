// Pure helpers for the live-quote check. No network here.

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;

/** UI amount -> smallest units as a decimal string, rounded down. Null if it isn't a usable amount. */
export function toRawAmount(uiAmount: number, decimals: number): string | null {
  if (!Number.isFinite(uiAmount) || uiAmount <= 0) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  const raw = Math.floor(uiAmount * 10 ** decimals);
  if (!Number.isFinite(raw) || raw < 1) return null;
  return BigInt(raw).toString();
}

/** Smallest units of USDC -> dollars. */
export function usdcToUsd(rawOut: string | number | undefined | null): number | null {
  if (rawOut === undefined || rawOut === null || rawOut === "") return null;
  const n = Number(rawOut);
  if (!Number.isFinite(n) || n < 0) return null;
  return n / 10 ** USDC_DECIMALS;
}

/**
 * Did Jupiter say "no market will take this"? It answers HTTP 400 with
 * {"error": "Failed to get quotes"} in that case. Other 400s (bad mint, amount too large)
 * and every other failure are not statements about the market.
 */
export function isNoRoute(status: number, error: unknown): boolean {
  return status === 400 && typeof error === "string" && /failed to get quotes|no routes? found|could not find any route/i.test(error);
}

export interface QuoteResult {
  ok: boolean;
  /** Dollars a live route would pay right now for this amount. */
  outUsd?: number;
  router?: string;
  /** Plain-language reason when ok is false. */
  reason?: string;
  /** True only when Jupiter itself said no market would take the amount: a statement about the token, not a failure. */
  noBuyer?: boolean;
}
