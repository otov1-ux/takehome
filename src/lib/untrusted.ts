// Pure helpers for text and URLs that come from strangers (token names, symbols, icon URLs).
// No network and no server-only imports here, so they can be unit-tested.

/** Drop control and text-direction characters, trim, cap the length (counted in characters, so an emoji is never cut in half). */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const cleaned = v.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").trim();
  // Cheap first: only a text longer than the cap in UTF-16 units can be longer than it in characters.
  return cleaned.length <= max ? cleaned : Array.from(cleaned).slice(0, max).join("").trim();
}

/** Only absolute https URLs of a sane length are passed to the browser as token icons. */
export function safeImageUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  // A real domain name only: no bare hosts ("api", "localhost") and no IP addresses, so an icon
  // can never point a visitor's browser at our own API or at a machine on their network.
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)) return null;
  return u.href;
}
