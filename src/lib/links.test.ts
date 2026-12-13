import { test } from "node:test";
import assert from "node:assert/strict";
import { phantomBrowseLink } from "./links.ts";

test("Phantom browse link follows the documented shape, with both parts URL-encoded", () => {
  assert.equal(
    phantomBrowseLink("https://example-app.vercel.app"),
    "https://phantom.app/ul/browse/https%3A%2F%2Fexample-app.vercel.app%2F?ref=https%3A%2F%2Fexample-app.vercel.app",
  );
  assert.equal(phantomBrowseLink("https://example-app.vercel.app/"), phantomBrowseLink("https://example-app.vercel.app"));
  const link = new URL(phantomBrowseLink("https://a.example"));
  assert.equal(link.origin, "https://phantom.app");
  assert.equal(decodeURIComponent(link.pathname.replace("/ul/browse/", "")), "https://a.example/");
  assert.equal(link.searchParams.get("ref"), "https://a.example");
});

test("Jupiter sell link names the token to sell and USDC to receive", async () => {
  const { jupiterSellLink } = await import("./links.ts");
  const mint = "C2omVhcvt3DDY77S2KZzawFJQeETZofgZ4eNWWkXpump";
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  assert.equal(jupiterSellLink(mint), `https://jup.ag/swap?sell=${mint}&buy=${usdc}`);
  const link = new URL(jupiterSellLink("So11111111111111111111111111111111111111112") as string);
  assert.equal(link.origin, "https://jup.ag");
  assert.equal(link.searchParams.get("buy"), usdc);
  // USDC is already dollars, and nothing that is not a token address ever reaches a link.
  assert.equal(jupiterSellLink(usdc), null);
  for (const bad of ["", "abc", `${mint}&buy=x`, "https://evil.example", `${mint} `]) assert.equal(jupiterSellLink(bad), null, bad);
});
