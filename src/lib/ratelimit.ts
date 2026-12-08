// Small fixed-window limiter, per client IP, held in memory.
// Best effort: each serverless instance keeps its own counts, so this slows
// abuse down rather than stopping it. A platform firewall rule is the real fix.

const windows = new Map<string, { start: number; count: number }>();
const MAX_KEYS = 5000;

export function allow(key: string, limit: number, windowMs: number, now: number = Date.now()): boolean {
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    if (windows.size >= MAX_KEYS) windows.clear();
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  w.count += 1;
  return w.count <= limit;
}

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

/** For tests. */
export function resetLimiter(): void {
  windows.clear();
}
