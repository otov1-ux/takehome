import { test } from "node:test";
import assert from "node:assert/strict";
import { allow, allowGlobal, clientIp, isCrossSite, resetLimiter } from "./ratelimit.ts";

test("allows up to the limit inside a window, then blocks", () => {
  resetLimiter();
  for (let i = 0; i < 3; i++) assert.equal(allow("a", 3, 1000, 0), true);
  assert.equal(allow("a", 3, 1000, 500), false);
  assert.equal(allow("b", 3, 1000, 500), true); // other clients are unaffected
});

test("a new window resets the count", () => {
  resetLimiter();
  for (let i = 0; i < 4; i++) allow("a", 3, 1000, 0);
  assert.equal(allow("a", 3, 1000, 999), false);
  assert.equal(allow("a", 3, 1000, 1000), true);
});

test("clientIp ignores hops the client could have written itself", () => {
  // Off Vercel, a proxy appends the address it saw: only the last entry is trustworthy.
  const r = new Request("https://x.test/", { headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.7" } });
  assert.equal(clientIp(r), "203.0.113.7");
  assert.equal(clientIp(new Request("https://x.test/", { headers: { "x-forwarded-for": "203.0.113.7" } })), "203.0.113.7");
  assert.equal(clientIp(new Request("https://x.test/", { headers: { "x-real-ip": "6.6.6.6" } })), "unknown");
  assert.equal(clientIp(new Request("https://x.test/")), "unknown");
});

test("a full table drops old windows, not everyone's counters", () => {
  resetLimiter();
  for (let i = 0; i < 4999; i++) allow(`k${i}`, 3, 1000, 0);
  for (let i = 0; i < 4; i++) allow("late", 3, 1000, 1); // the 5000th key, now over its limit
  assert.equal(allow("late", 3, 1000, 2), false);
  assert.equal(allow("one-more", 3, 1000, 3), true); // the table is full: eviction runs
  assert.equal(allow("late", 3, 1000, 4), false); // still blocked
});

test("allowGlobal is one shared ceiling", () => {
  resetLimiter();
  for (let i = 0; i < 5; i++) assert.equal(allowGlobal("up", 5, 1000, 0), true);
  assert.equal(allowGlobal("up", 5, 1000, 10), false);
  assert.equal(allowGlobal("up", 5, 1000, 1000), true);
});

test("only a browser's own cross-site marker counts as cross-site", () => {
  const req = (v?: string) => new Request("https://x.test/api/scan", v ? { headers: { "sec-fetch-site": v } } : undefined);
  assert.equal(isCrossSite(req("cross-site")), true);
  for (const v of ["same-origin", "same-site", "none", undefined]) assert.equal(isCrossSite(req(v)), false, String(v));
});
