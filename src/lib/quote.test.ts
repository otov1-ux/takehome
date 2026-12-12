import { test } from "node:test";
import assert from "node:assert/strict";
import { isNoRoute, toRawAmount, usdcToUsd } from "./quote.ts";

test("toRawAmount scales and rounds down", () => {
  assert.equal(toRawAmount(1.5, 9), "1500000000");
  assert.equal(toRawAmount(0.0000019, 6), "1");
  assert.equal(toRawAmount(33_872_980.2457, 6), "33872980245700");
});

test("toRawAmount handles very large balances without exponent notation", () => {
  const raw = toRawAmount(1_265_281_406_353_716, 9);
  assert.ok(raw !== null && /^\d+$/.test(raw) && raw.length === 25);
});

test("toRawAmount rejects unusable input", () => {
  assert.equal(toRawAmount(0, 6), null);
  assert.equal(toRawAmount(-1, 6), null);
  assert.equal(toRawAmount(Number.NaN, 6), null);
  assert.equal(toRawAmount(0.0000001, 6), null); // below one base unit
  assert.equal(toRawAmount(1, 40), null);
  assert.equal(toRawAmount(1, 1.5), null);
});

test("usdcToUsd", () => {
  assert.equal(usdcToUsd("8529000"), 8.529);
  assert.equal(usdcToUsd(0), 0);
  assert.equal(usdcToUsd(undefined), null);
  assert.equal(usdcToUsd("abc"), null);
  assert.equal(usdcToUsd(-5), null);
  assert.equal(usdcToUsd("-1"), null);
  assert.equal(usdcToUsd(null), null);
  assert.equal(usdcToUsd(""), null);
});

test("only Jupiter's own 'no quotes' answer counts as no buyer", () => {
  assert.equal(isNoRoute(400, "Failed to get quotes"), true);
  assert.equal(isNoRoute(400, "No routes found"), true);
  assert.equal(isNoRoute(400, "inputMint or outputMint is not a valid token mint: 1111"), false);
  assert.equal(isNoRoute(400, "amount exceeds max of 18446744073709551615"), false);
  assert.equal(isNoRoute(401, "Failed to get quotes"), false, "a refused key is not a market statement");
  assert.equal(isNoRoute(500, "Failed to get quotes"), false);
  assert.equal(isNoRoute(400, undefined), false);
  assert.equal(isNoRoute(400, { message: "Failed to get quotes" }), false);
});
