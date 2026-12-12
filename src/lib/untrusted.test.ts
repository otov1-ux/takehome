import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanText, safeImageUrl } from "./untrusted.ts";

test("safeImageUrl keeps absolute https URLs only", () => {
  assert.equal(safeImageUrl("https://coin-images.coingecko.com/coins/images/1/large/a.png?1"), "https://coin-images.coingecko.com/coins/images/1/large/a.png?1");
  assert.equal(safeImageUrl("https://assets.geckoterminal.com/o6djbxjg7ne8k1swjpybmdvtu11s"), "https://assets.geckoterminal.com/o6djbxjg7ne8k1swjpybmdvtu11s");
  assert.equal(safeImageUrl("HTTPS://Example.COM/a.png"), "https://example.com/a.png");
  for (const bad of [
    "missing.png",
    null,
    undefined,
    42,
    "http://example.com/a.png", // plain http
    "httpx://example.com/a.png", // starts with "http" but is not a web URL
    "http:example.com/a.png",
    "https:api/quote?mint=x&amount=1", // would resolve against our own origin in the browser
    "//example.com/a.png",
    "javascript:alert(1)",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "https://user:pass@example.com/a.png",
    "https://localhost/a.png",
    "https://192.168.0.1/a.png",
    "https://0x7f000001/a.png", // 127.0.0.1 written in hex
    "https://[::1]/a.png",
    "https://example.com/" + "a".repeat(600),
  ]) {
    assert.equal(safeImageUrl(bad), null, String(bad).slice(0, 40));
  }
});

test("cleanText strips control and direction characters and caps length", () => {
  assert.equal(cleanText("USDC\u202Egnp.exe", 24), "USDCgnp.exe");
  assert.equal(cleanText("USD Coin\u200B\u200B", 60), "USD Coin");
  assert.equal(cleanText("line1\nline2\t", 60), "line1line2");
  assert.equal(cleanText("W".repeat(400), 24).length, 24);
  assert.equal(cleanText("<img src=x onerror=alert(1)>", 60), "<img src=x onerror=alert(1)>"); // left as text: React escapes it
  assert.equal(cleanText(undefined, 10), "");
  assert.equal(cleanText({ toString: () => "x" }, 10), "");
});
