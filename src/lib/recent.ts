// The checks a visitor ran before. They are kept in that visitor's own browser and nowhere else.
// Pure reading and writing of the list here, so it can be unit-tested; the browser part is in useRecent.ts.

export interface RecentCheck {
  address: string;
  paperUsd: number;
  sellableUsd: number;
  /** When the check was made: a clock time in milliseconds. */
  at: number;
}

export const RECENT_KEY = "recent-checks:v1";
export const RECENT_MAX = 5;
/** A repeat within this time is the same look at the wallet, not a "last time". */
const SAME_VISIT_MS = 10 * 60_000;

const KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const amount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Reads what the browser kept. Anything that is not the expected shape is dropped, never trusted. */
export function parseRecent(raw: string | null): RecentCheck[] {
  if (!raw) return [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(json)) return [];
  const out: RecentCheck[] = [];
  for (const item of json) {
    if (typeof item !== "object" || item === null) continue;
    const r = item as Record<string, unknown>;
    if (typeof r.address !== "string" || !KEY.test(r.address)) continue;
    if (!amount(r.paperUsd) || !amount(r.sellableUsd) || !amount(r.at)) continue;
    if (out.some((o) => o.address === r.address)) continue;
    out.push({ address: r.address, paperUsd: r.paperUsd, sellableUsd: r.sellableUsd, at: r.at });
    if (out.length === RECENT_MAX) break;
  }
  return out;
}

/** The newest check goes first; one entry per wallet; no more than RECENT_MAX. */
export function addRecent(list: RecentCheck[], entry: RecentCheck): RecentCheck[] {
  return [entry, ...list.filter((r) => r.address !== entry.address)].slice(0, RECENT_MAX);
}

/** "a moment ago", "5 minutes ago", "3 hours ago", "yesterday", "12 days ago", "3 months ago". */
export function agoWords(then: number, now: number): string {
  const minutes = Math.floor(Math.max(now - then, 0) / 60_000);
  if (minutes < 1) return "a moment ago";
  if (minutes < 60) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  return `${Math.floor(days / 30.44)} months ago`;
}

/**
 * One sentence comparing this check with the last one of the same wallet on this device.
 * Null when there is no earlier check, or when it was only minutes ago.
 */
export function sinceWords(previous: RecentCheck | undefined, now: number, money: (n: number) => string): string | null {
  if (!previous || now - previous.at < SAME_VISIT_MS) return null;
  return `When you last checked this wallet on this device, ${agoWords(previous.at, now)}, it showed ${money(previous.sellableUsd)} sellable of ${money(previous.paperUsd)} on paper.`;
}
