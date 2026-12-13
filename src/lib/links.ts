// Links out of the app. Pure, so they can be unit-tested.

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Jupiter's own swap page with this token chosen to sell and USDC to receive. The sale itself happens
 * there, in the visitor's own wallet. Null for USDC, which is already dollars, and for anything that
 * is not a token address. Link shape checked on jup.ag on 13 Dec 2026.
 */
export function jupiterSellLink(mint: string): string | null {
  if (!KEY.test(mint) || mint === USDC) return null;
  return `https://jup.ag/swap?sell=${mint}&buy=${USDC}`;
}
