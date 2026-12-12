import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCoinGecko } from "./cgconfig.ts";

test("keyless by default", () => {
  const c = resolveCoinGecko({});
  assert.equal(c.mode, "keyless");
  assert.equal(c.base, "https://api.geckoterminal.com/api/v2");
  assert.deepEqual(c.headers, {});
  assert.equal(c.maxTokens, 90);
});

test("paid key uses the Pro API and its header", () => {
  const c = resolveCoinGecko({ COINGECKO_API_KEY: " abc " });
  assert.equal(c.mode, "keyed");
  assert.equal(c.base, "https://pro-api.coingecko.com/api/v3/onchain");
  assert.deepEqual(c.headers, { "x-cg-pro-api-key": "abc" });
  assert.equal(c.maxTokens, 300);
});

test("demo key uses the public API and the demo header; a paid key wins over it", () => {
  const d = resolveCoinGecko({ COINGECKO_DEMO_API_KEY: "demo" });
  assert.equal(d.mode, "demo");
  assert.equal(d.base, "https://api.coingecko.com/api/v3/onchain");
  assert.deepEqual(d.headers, { "x-cg-demo-api-key": "demo" });
  assert.equal(resolveCoinGecko({ COINGECKO_DEMO_API_KEY: "demo", COINGECKO_API_KEY: "pro" }).mode, "keyed");
});

test("blank keys count as missing", () => {
  assert.equal(resolveCoinGecko({ COINGECKO_API_KEY: "  ", COINGECKO_DEMO_API_KEY: "" }).mode, "keyless");
});

test("the base override works locally and is ignored on Vercel", () => {
  const local = resolveCoinGecko({ COINGECKO_API_KEY: "k", COINGECKO_BASE_URL: "http://127.0.0.1:4010/cg" });
  assert.equal(local.base, "http://127.0.0.1:4010/cg");
  const deployed = resolveCoinGecko({ COINGECKO_API_KEY: "k", COINGECKO_BASE_URL: "http://evil.example/cg", VERCEL: "1" });
  assert.equal(deployed.base, "https://pro-api.coingecko.com/api/v3/onchain");
});
