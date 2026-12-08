import { test } from "node:test";
import assert from "node:assert/strict";
import { allow, clientIp, resetLimiter } from "./ratelimit.ts";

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

test("clientIp takes the first forwarded address", () => {
  const r = new Request("https://x.test/", { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
  assert.equal(clientIp(r), "203.0.113.7");
  assert.equal(clientIp(new Request("https://x.test/")), "unknown");
});
