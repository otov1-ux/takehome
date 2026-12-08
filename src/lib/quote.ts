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

export interface QuoteResult {
  ok: boolean;
  /** Dollars a live route would pay right now for this amount. */
  outUsd?: number;
  router?: string;
  /** Plain-language reason when ok is false. */
  reason?: string;
}
