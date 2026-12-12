// Small fixed-window limiter, per client IP, held in memory.
// Best effort: each serverless instance keeps its own counts, so this slows
// abuse down rather than stopping it. A platform firewall rule is the real fix.

type Window = { start: number; count: number };

const windows = new Map<string, Window>();
const MAX_KEYS = 5000;

export function allow(key: string, limit: number, windowMs: number, now: number = Date.now()): boolean {
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    if (!w && windows.size >= MAX_KEYS) evict(now, windowMs);
    windows.delete(key); // re-insert, so the map stays ordered oldest window first
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  w.count += 1;
  return w.count <= limit;
}

/** Make room without wiping live counters: drop expired windows first, then the oldest tenth. */
function evict(now: number, windowMs: number): void {
  for (const [k, v] of windows) {
    if (now - v.start >= windowMs) windows.delete(k);
  }
  if (windows.size < MAX_KEYS) return;
  let drop = Math.ceil(MAX_KEYS / 10);
  for (const k of windows.keys()) {
    windows.delete(k);
    drop -= 1;
    if (drop <= 0) break;
  }
}

const shared = new Map<string, Window>();

/** One counter for everybody: a ceiling on calls to an upstream, whoever is asking. Never evicted. */
export function allowGlobal(name: string, limit: number, windowMs: number, now: number = Date.now()): boolean {
  const w = shared.get(name);
  if (!w || now - w.start >= windowMs) {
    shared.set(name, { start: now, count: 1 });
    return true;
  }
  w.count += 1;
  return w.count <= limit;
}

const ON_VERCEL = process.env.VERCEL === "1";

export function clientIp(request: Request): string {
  if (ON_VERCEL) {
    // Vercel overwrites these with the address it saw; a client cannot set them.
    const v = request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-forwarded-for");
    return v?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  }
  // Anywhere else, only the LAST entry was written by the server or proxy in front of us.
  // Earlier entries are whatever the client chose to send.
  const fwd = request.headers.get("x-forwarded-for");
  return fwd?.split(",").pop()?.trim() || "unknown";
}

/**
 * True when a browser says the request was started by a page on another site (an image tag or a
 * script elsewhere spending a visitor's allowance and the upstream budget). Browsers set this header
 * themselves; scripts can leave it out, and those stay subject to the per-IP limits.
 */
export function isCrossSite(request: Request): boolean {
  return request.headers.get("sec-fetch-site") === "cross-site";
}

/** For tests. */
export function resetLimiter(): void {
  windows.clear();
  shared.clear();
}
