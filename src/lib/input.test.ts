import { test } from "node:test";
import assert from "node:assert/strict";
import { NOT_AN_ADDRESS, readAddressInput } from "./input.ts";
import { isSolanaAddress } from "./sellable.ts";

const WALLET = "6hd3EZGma9PL89gjRavdgE47U4m8aqooiQMdM25DTAgw";
const OTHER = "31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX";
// A real-shaped transaction ID: 88 base58 characters.
const TX = "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW";

const read = (text: string) => readAddressInput(text, isSolanaAddress);

test("a plain address passes through, with or without spaces around it", () => {
  assert.deepEqual(read(WALLET), { ok: true, address: WALLET });
  assert.deepEqual(read(`  ${WALLET}\n`), { ok: true, address: WALLET });
});

test("the address is picked out of explorer links, payment links and quoted text", () => {
  for (const text of [
    `https://solscan.io/account/${WALLET}`,
    `https://explorer.solana.com/address/${WALLET}?cluster=mainnet-beta`,
    `https://solana.fm/address/${WALLET}/tokens`,
    `solana:${WALLET}?amount=1`,
    `"${WALLET}"`,
    `my wallet: ${WALLET}.`,
    `${WALLET} ${WALLET}`, // the same address twice is still one address
  ]) {
    assert.deepEqual(read(text), { ok: true, address: WALLET }, text);
  }
});

test("two different addresses are not guessed between", () => {
  const r = read(`${WALLET} and ${OTHER}`);
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.message, /more than one Solana address/);
});

test("an address is never cut out of a longer run of letters and numbers", () => {
  const r = read(`${WALLET}${OTHER}`);
  assert.equal(r.ok, false);
  const tx = read(TX);
  assert.equal(tx.ok, false);
  assert.match(tx.ok ? "" : tx.message, /transaction ID/);
  const link = read(`https://solscan.io/tx/${TX}`);
  assert.match(link.ok ? "" : link.message, /transaction ID/);
});

test("other kinds of input get a plain reason", () => {
  const eth = read("0x742d35Cc6634C0532925a3b844Bc454e4438f44e");
  assert.match(eth.ok ? "" : eth.message, /Ethereum address/);
  const name = read("toly.sol");
  assert.match(name.ok ? "" : name.message, /\.sol name/);
  const empty = read("   ");
  assert.match(empty.ok ? "" : empty.message, /Paste a Solana wallet address first/);
  // A Bitcoin address has the right letters and length, and is still not a Solana address.
  assert.deepEqual(read("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"), { ok: false, message: NOT_AN_ADDRESS });
  assert.deepEqual(read("hello world"), { ok: false, message: NOT_AN_ADDRESS });
  assert.deepEqual(read("<script>alert(1)</script>"), { ok: false, message: NOT_AN_ADDRESS });
});

test("a mistyped or hidden character never shortens the address to another wallet", () => {
  // 0, O, I and l are never part of an address. The 43 characters in front of one are a different, valid wallet.
  assert.equal(isSolanaAddress(WALLET.slice(0, 43)), true);
  for (const bad of ["0", "O", "I", "l"]) {
    assert.deepEqual(read(WALLET.slice(0, 43) + bad), { ok: false, message: NOT_AN_ADDRESS }, bad);
    assert.deepEqual(read(`https://solscan.io/account/${WALLET.slice(0, 43)}${bad}`), { ok: false, message: NOT_AN_ADDRESS }, bad);
  }
  // A character that takes no space on screen is dropped, and the address is whole again.
  assert.deepEqual(read(`${WALLET.slice(0, 43)}\u200b${WALLET.slice(43)}`), { ok: true, address: WALLET });
  assert.deepEqual(read(`${WALLET.slice(0, 20)}\u00ad${WALLET.slice(20)}`), { ok: true, address: WALLET });
});
