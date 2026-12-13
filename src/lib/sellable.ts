// Pure logic: turn balances + market data into "paper" vs "sellable" value.
// No network calls here so it can be unit-tested.

export type Verdict = "easy" | "thin" | "hard" | "none" | "blocked";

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
  /** Share of this balance (0 to 1) held in token accounts that are frozen on-chain. */
  frozenShare?: number;
  /** Share of every transfer (0 to 1) the token itself takes as a fee (Token-2022 transfer fee). */
  transferFeeShare?: number;
  /** Token-2022: built so it can never be moved to another wallet. */
  nonTransferable?: boolean;
  /** Token-2022: all transfers are paused right now. */
  paused?: boolean;
  /** Token-2022: transfers can be paused. */
  pausable?: boolean;
  /** Token-2022: someone chosen by the issuer can move or burn this token in any wallet. */
  permanentDelegate?: boolean;
  /** Token-2022: every transfer runs a program chosen by the issuer. */
  transferHook?: boolean;
  /** Coingecko's token info says people can buy this token but can't sell it. */
  honeypot?: boolean;
}

export interface Holding extends HoldingInput {
  paperUsd: number;
  sellableUsd: number;
  keepRatio: number;
  verdict: Verdict;
  reasons: string[];
  /** One plain line on what a holder can do about it, when there is something useful to say. */
  advice: string | null;
  /** The token's largest market in plain sentences, with a link to it, when Coingecko names one (added by the server). */
  market?: { lines: string[]; url: string } | null;
}

export interface Summary {
  paperUsd: number;
  sellableUsd: number;
  keepRatio: number;
  counts: Record<Verdict, number>;
}

const MIN_LIQUIDITY_USD = 1;

/** What Coingecko's honeypot flag means, and what to do about it. Shown wherever the flag is. */
export const HONEYPOT_WARNING = "Coingecko flags this token as a honeypot: people can buy it but can't sell it.";
export const HONEYPOT_ADVICE = 'Count it as $0. Be wary of any site or message that offers to sell or "unlock" it for you: that is a common scam.';

/**
 * How hard a sale pushes the price, relative to the token's pooled reserve.
 * `liquidityUsd` is Coingecko's `total_reserve_in_usd`: the dollar value of this token
 * sitting in all of its pools (the token's own side, not both sides of each pair).
 * Against that figure a single constant-product pool gives exactly K = 1.
 * Live quotes on 8 Dec 2026 implied K of roughly 0.3 to 1.6 (4 tokens at three sizes, up
 * to half the reserve) and 0.13 to 1.97, median 1.16 (13 more tokens at a fifth of it):
 * routes that use concentrated liquidity do better, tokens whose reserve is spread over
 * pools a route can't fully reach do worse.
 * 1.5 sits at the cautious end, so estimates tend to err low. See docs/accuracy-check.md.
 */
export const IMPACT_K = 1.5;

/**
 * Estimated proceeds from selling `paperUsd` worth of a token whose pools hold
 * `liquidityUsd` of it: out = v / (1 + K * v / L).
 * It is an estimate, not a quote: real routes can do better or worse.
 */
export function estimateSellable(paperUsd: number, liquidityUsd: number | null): number {
  if (!Number.isFinite(paperUsd) || paperUsd <= 0) return 0;
  if (liquidityUsd === null || !Number.isFinite(liquidityUsd) || liquidityUsd < MIN_LIQUIDITY_USD) return 0;
  return paperUsd / (1 + (IMPACT_K * paperUsd) / liquidityUsd);
}

/**
 * A "Hard to sell" token whose market is so small next to this holding that selling all of it would get back
 * under 5% of its paper value. The screen calls it "Almost no market" and offers no sell link. Only the words
 * change: the totals already count the estimate.
 */
export function almostNoMarket(h: Pick<Holding, "verdict" | "paperUsd" | "liquidityUsd">): boolean {
  return h.verdict === "hard" && h.paperUsd > 0 && estimateSellable(h.paperUsd, h.liquidityUsd) / h.paperUsd < 0.05;
}

export const ALMOST_NO_MARKET_ADVICE = "Count it as close to $0: selling all of it would get back less than 5% of its paper value.";

export function formatUsd(n: number): string {
  if (n === 0) return "$0";
  const abs = Math.abs(n);
  // From a million up, a short form ("$1.25M", "$3.4B"): a token with a made-up price can put any
  // number here, and the full figure does not fit on a phone.
  if (abs >= 1e15) return "$999T+";
  // (from 999,999.50, which the long form would round up to "$1,000,000")
  if (abs >= 999_999.5) return n.toLocaleString("en-US", { style: "currency", currency: "USD", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  // Whole dollars from $100 up: these are estimates, and cents there would be false precision.
  const digits = abs >= 100 ? 0 : abs >= 0.01 ? 2 : 4;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) });
}

/** Token price: plain decimals, never exponent notation (0.00000011, not 1.1e-7). */
export function formatPrice(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "none";
  if (n === 0) return "$0";
  if (n >= 1e6) return formatUsd(n);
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

/** Dollar coins whose issuers keep freeze and mint powers as a matter of course. */
const DOLLAR_COINS = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
]);

const share = (n: number | undefined): number => (n !== undefined && Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0);

/** 0.05 -> "5%", 0.0025 -> "0.25%". */
function formatShare(n: number): string {
  const pct = n * 100;
  return `${pct >= 10 ? Math.round(pct) : Number(pct.toFixed(2))}%`;
}

/** Largest single sale (in dollars) the model expects to lose about 5% or less. */
export function pieceForFivePercent(liquidityUsd: number): number {
  return (liquidityUsd * (1 / 0.95 - 1)) / IMPACT_K;
}

export function assess(h: HoldingInput): Holding {
  const hasPrice = h.priceUsd !== null && Number.isFinite(h.priceUsd) && h.priceUsd > 0;
  const hasAmount = Number.isFinite(h.amount) && h.amount > 0;
  const paperUsd = hasPrice && hasAmount ? h.amount * (h.priceUsd as number) : 0;
  const frozen = share(h.frozenShare);
  const fee = share(h.transferFeeShare);
  const allFrozen = frozen >= 0.999;

  let verdict: Verdict;
  let primary: string;
  let advice: string | null = null;
  let sellableUsd = 0;
  const extras: string[] = [];

  if (h.nonTransferable) {
    verdict = "blocked";
    primary = "This token is built so it can't be moved to another wallet, so it can't be sold.";
  } else if (h.paused) {
    verdict = "blocked";
    primary = "Its issuer has paused all transfers of this token, so it can't be sold right now.";
  } else if (allFrozen) {
    verdict = "blocked";
    primary = "This token is frozen in this wallet. It can't be sent or sold unless its issuer unfreezes it.";
    advice = "There is nothing to do from your side. Don't pay anyone who offers to unfreeze it.";
  } else if (h.honeypot) {
    verdict = "blocked";
    primary = HONEYPOT_WARNING;
    advice = HONEYPOT_ADVICE;
  } else if (fee >= 0.999) {
    verdict = "blocked";
    primary = "This token takes the whole of every transfer as its fee, so a sale would pay nothing.";
  } else if (!hasPrice) {
    verdict = "none";
    primary =
      "We couldn't find a price for this token, so it counts as $0 here. It may still be worth something, for example a staking or pool receipt.";
  } else {
    // What can actually be offered for sale: not the frozen part, and less the token's own transfer fee.
    const offered = paperUsd * (1 - frozen) * (1 - fee);
    sellableUsd = estimateSellable(offered, h.liquidityUsd);
    if (sellableUsd === 0) {
      verdict = "none";
      // No reserve figure at all is not the same as a reserve of a few cents: say which it is.
      primary =
        h.liquidityUsd === null
          ? "It shows a price, but we could not find any of it in trading pools, so it counts as $0 here."
          : "It shows a price, but its trading pools hold almost nothing, so you likely can't sell it. Tokens like this sometimes arrive in wallets unasked.";
      advice = 'Count it as $0. Be wary of any site or message that offers to swap or "claim" it: that is a common scam.';
    } else {
      // The verdict describes the market. A transfer fee or a frozen part is already taken off the
      // sellable figure and is spelled out in words; a fifth or more lost to either is never "easy".
      const marketKeep = sellableUsd / offered;
      // "deep" is about this holding, not the market: the holding is small enough next to the reserve
      // (about 1.4% of it or less) that the model expects a sale to move the price by under 2%.
      const deep = marketKeep >= 0.98;
      const heavyFee = fee >= 0.2;
      verdict = deep ? "easy" : marketKeep >= 0.8 ? "thin" : "hard";
      if (heavyFee || frozen >= 0.2) verdict = "hard";
      if (deep) {
        // The first sentence must not promise more than the frozen part and the fee allow.
        primary = heavyFee
          ? `Your holding is small next to its market, but the token itself takes ${formatShare(fee)} of every transfer, including your sale.`
          : `Small next to its market: selling ${frozen > 0 ? "the part that isn't frozen" : "all of it"} should hardly move the price${fee > 0 ? ". The token's own fee still comes off" : ""}.`;
      } else {
        const lossPct = Math.round((1 - marketKeep) * 100);
        primary = `Its trading pools hold only about ${formatUsd(h.liquidityUsd ?? 0)} of it. Selling ${frozen > 0 ? "all that isn't frozen" : "all of yours"} at once would push the price down: you could lose roughly ${lossPct}%${fee > 0 ? ", before the token's own fee" : ""}.`;
        const piece = pieceForFivePercent(h.liquidityUsd ?? 0);
        if (piece >= 1 && piece < offered) {
          advice = `Smaller sales lose less: about ${formatUsd(piece)} at a time would keep the loss near 5%, if buyers come back between sales.`;
        }
      }
      if (frozen > 0) extras.push(`${formatShare(frozen)} of this balance is frozen in this wallet and can't be sold.`);
      if (fee > 0 && !(deep && heavyFee)) extras.push(`This token takes ${formatShare(fee)} of every transfer, including your sale.`);
      if (h.volume24hUsd !== null) {
        if (verdict === "easy" && paperUsd >= 1 && h.volume24hUsd < paperUsd) {
          // The pools look deep enough, but nobody is trading: treat the market as thin.
          verdict = "thin";
          primary = `Hardly anyone is trading it: about ${formatUsd(h.volume24hUsd)} changed hands in the last 24 hours, less than what you hold.`;
        } else if (h.volume24hUsd < 1000) {
          extras.push(`Very little trading: about ${formatUsd(h.volume24hUsd)} changed hands in the last 24 hours.`);
        }
      }
    }
  }

  if (DOLLAR_COINS.has(h.mint)) {
    if (h.freezable || h.mintable || h.permanentDelegate) {
      extras.push("Its issuer keeps special powers over it, such as freezing it or creating more. That is normal for a regulated dollar coin.");
    }
  } else {
    // One power gets its own plain sentence; several are listed in one, so a token doesn't read as four alarms.
    const powers: { phrase: string; alone: string }[] = [];
    if (h.freezable && !allFrozen) {
      powers.push({
        phrase: "freeze it in your wallet",
        alone: "The issuer can freeze this token in your wallet, which would stop you moving or selling it.",
      });
    }
    if (h.mintable) powers.push({ phrase: "create more of it", alone: "The issuer can still create more of this token." });
    if (h.permanentDelegate) {
      powers.push({ phrase: "move or destroy it in any wallet", alone: "Someone chosen by its issuer can move or destroy this token in any wallet, including yours." });
    }
    if (h.pausable && !h.paused) powers.push({ phrase: "pause all transfers of it", alone: "Its issuer can pause all transfers of this token." });
    if (powers.length === 1) extras.push(powers[0].alone);
    if (powers.length > 1) {
      const phrases = powers.map((p) => p.phrase);
      extras.push(`Its issuer keeps control over it: it can ${phrases.slice(0, -1).join(", ")} and ${phrases[phrases.length - 1]}.`);
    }
  }
  if (h.transferHook) extras.push("Every transfer of this token runs extra code chosen by its issuer, which could block a sale.");

  const keepRatio = paperUsd > 0 ? sellableUsd / paperUsd : 0;
  return { ...h, paperUsd, sellableUsd, keepRatio, verdict, reasons: [primary, ...extras], advice };
}

export function summarize(holdings: Holding[]): Summary {
  const counts: Record<Verdict, number> = { easy: 0, thin: 0, hard: 0, none: 0, blocked: 0 };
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
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Right characters and length for a Solana key. Cheap check for values that come back from an RPC node. */
export function looksLikeSolanaKey(s: unknown): s is string {
  return typeof s === "string" && BASE58.test(s);
}

/** True only for base58 text that decodes to exactly 32 bytes, which is what a Solana address is. */
export function isSolanaAddress(s: unknown): s is string {
  if (typeof s !== "string" || !BASE58.test(s)) return false;
  const radix = BigInt(58);
  const zero = BigInt(0);
  const byte = BigInt(8);
  let n = zero;
  for (const ch of s) n = n * radix + BigInt(ALPHABET.indexOf(ch));
  let bytes = 0;
  for (const ch of s) {
    if (ch !== "1") break;
    bytes += 1; // every leading "1" stands for one leading zero byte
  }
  while (n > zero) {
    n >>= byte;
    bytes += 1;
  }
  return bytes === 32;
}
