// Pure helpers for the card with the two numbers: the totals once a token has been flagged after the
// check, and the sentence under the numbers. Only type imports here, so it can be unit-tested.
import type { Holding, Summary } from "./sellable";

/** Tokens that Coingecko's token info flagged as honeypots after the check: mint -> the warning shown. */
export type Flags = Record<string, string>;

/** True when a flag changes what the screen says about a holding. Blocked and no-market tokens already count as $0. */
export const isFlagged = (h: Holding, flags: Flags): boolean => Boolean(flags[h.mint]) && h.verdict !== "blocked" && h.verdict !== "none";

/** The totals with every flagged token counted as one that can't be sold. */
export function applyFlags(s: Summary, holdings: Holding[], flags: Flags): Summary {
  const hit = holdings.filter((h) => isFlagged(h, flags));
  if (hit.length === 0) return s;
  const counts = { ...s.counts };
  let sellableUsd = s.sellableUsd;
  for (const h of hit) {
    counts[h.verdict] -= 1;
    counts.blocked += 1;
    sellableUsd -= h.sellableUsd;
  }
  sellableUsd = Math.max(sellableUsd, 0);
  return { paperUsd: s.paperUsd, sellableUsd, keepRatio: s.paperUsd > 0 ? sellableUsd / s.paperUsd : 0, counts };
}

/** Why the tokens that can't be sold can't be sold: only the reasons that apply, in a fixed order. */
export function blockedReasons(holdings: Holding[], flags: Flags): string[] {
  const seen = { frozen: false, built: false, paused: false, trap: false, fee: false };
  for (const h of holdings) {
    if (h.verdict === "blocked") {
      if (h.nonTransferable) seen.built = true;
      else if (h.paused) seen.paused = true;
      else if ((h.frozenShare ?? 0) >= 0.999) seen.frozen = true;
      else if (h.honeypot) seen.trap = true;
      else seen.fee = true;
    } else if (isFlagged(h, flags)) {
      seen.trap = true;
    }
  }
  const out: string[] = [];
  if (seen.frozen) out.push("frozen in this wallet");
  if (seen.built) out.push("built not to move");
  if (seen.paused) out.push("paused by the issuer");
  if (seen.trap) out.push("flagged as a trap");
  if (seen.fee) out.push("taken whole by the token's own fee");
  return out;
}

const list = (parts: string[]): string => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} or ${parts[parts.length - 1]}`);

/**
 * The sentence under the two numbers. It names only what applies to this wallet.
 * `gapText` is the dollar gap between the two numbers, already formatted; `why` comes from blockedReasons.
 */
export function summaryWords(s: Summary, why: string[], gapText: string): string {
  if (s.paperUsd === 0) return "Nothing in this wallet has a market price right now.";
  const pct = Math.round(s.keepRatio * 100);
  const small = s.counts.thin + s.counts.hard;
  const { none, blocked } = s.counts;
  let words =
    pct >= 99
      ? "Nearly all of this wallet's paper value could be sold at today's prices."
      : `${pct < 1 ? "Less than 1%" : `About ${pct}%`} of this wallet's paper value could be sold today. Selling everything at once would lose roughly ${gapText}.`;
  if (small > 0 && pct < 99) {
    words += small === 1 ? " 1 token is in a market too small to take it at its price." : ` ${small} tokens are in markets too small to take them at their price.`;
  }
  if (none > 0) words += ` ${none} token${none === 1 ? " has" : "s have"} no price, or no market behind ${none === 1 ? "its" : "their"} price.`;
  if (blocked > 0) words += ` ${blocked} token${blocked === 1 ? "" : "s"} can't be sold at all${why.length > 0 ? `: ${list(why)}` : ""}.`;
  return words;
}
