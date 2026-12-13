import { test } from "node:test";
import assert from "node:assert/strict";
import { jupiterSellLink } from "./links.ts";

test("Jupiter sell link names the token to sell and USDC to receive", () => {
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
