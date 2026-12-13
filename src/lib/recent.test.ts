import { test } from "node:test";
import assert from "node:assert/strict";
import { RECENT_MAX, addRecent, agoWords, parseRecent, sinceWords, type RecentCheck } from "./recent.ts";

const A = "6hd3EZGma9PL89gjRavdgE47U4m8aqooiQMdM25DTAgw";
const B = "31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX";
const entry = (address: string, at = 1000): RecentCheck => ({ address, paperUsd: 11252, sellableUsd: 8177, at });

test("parseRecent keeps only well-formed entries", () => {
  assert.deepEqual(parseRecent(null), []);
  assert.deepEqual(parseRecent(""), []);
  assert.deepEqual(parseRecent("not json"), []);
  assert.deepEqual(parseRecent('{"address":"x"}'), []);
  assert.deepEqual(parseRecent(JSON.stringify([entry(A), entry(B)])), [entry(A), entry(B)]);
  const messy = [
    null,
    "text",
    { address: "<script>", paperUsd: 1, sellableUsd: 1, at: 1 },
    { address: A, paperUsd: "1", sellableUsd: 1, at: 1 },
    { address: A, paperUsd: -1, sellableUsd: 1, at: 1 },
    { address: A, paperUsd: 1, sellableUsd: null, at: 1 },
    { address: A, paperUsd: 1, sellableUsd: 1 },
    { ...entry(B), extra: "dropped" },
    entry(B, 5), // the same wallet twice: the first one wins
  ];
  assert.deepEqual(parseRecent(JSON.stringify(messy)), [entry(B)]);
});

test("parseRecent never returns more than the cap", () => {
  const many = Array.from({ length: 12 }, (_, i) => entry(`${A.slice(0, 43)}${"123456789ABC"[i]}`));
  assert.equal(parseRecent(JSON.stringify(many)).length, RECENT_MAX);
});

test("addRecent puts the newest first, once per wallet, within the cap", () => {
  assert.deepEqual(addRecent([], entry(A)), [entry(A)]);
  assert.deepEqual(addRecent([entry(A, 1), entry(B, 2)], entry(A, 3)), [entry(A, 3), entry(B, 2)]);
  let list: RecentCheck[] = [];
  for (let i = 0; i < 9; i++) list = addRecent(list, entry(`${A.slice(0, 43)}${"123456789"[i]}`, i));
  assert.equal(list.length, RECENT_MAX);
  assert.equal(list[0].at, 8);
});

test("agoWords", () => {
  const now = 1_000_000_000_000;
  const min = 60_000;
  assert.equal(agoWords(now - 20_000, now), "a moment ago");
  assert.equal(agoWords(now + 5000, now), "a moment ago", "a clock that ran ahead is not a negative time");
  assert.equal(agoWords(now - min, now), "1 minute ago");
  assert.equal(agoWords(now - 59 * min, now), "59 minutes ago");
  assert.equal(agoWords(now - 60 * min, now), "1 hour ago");
  assert.equal(agoWords(now - 23 * 60 * min, now), "23 hours ago");
  assert.equal(agoWords(now - 30 * 60 * min, now), "yesterday");
  assert.equal(agoWords(now - 12 * 24 * 60 * min, now), "12 days ago");
  assert.equal(agoWords(now - 92 * 24 * 60 * min, now), "3 months ago");
});

test("sinceWords compares with the last check, unless it was minutes ago", () => {
  const now = 1_000_000_000_000;
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  assert.equal(sinceWords(undefined, now, money), null);
  assert.equal(sinceWords(entry(A, now - 9 * 60_000), now, money), null);
  assert.equal(
    sinceWords(entry(A, now - 2 * 24 * 3_600_000), now, money),
    "When you last checked this wallet on this device, 2 days ago, it showed $8,177 sellable of $11,252 on paper.",
  );
});
