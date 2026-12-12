import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_FLAGS, parseMintInfo, transferFeeShare } from "./mintinfo.ts";

// Shape copied from a live mainnet read of PYUSD (Token-2022) on 12 Dec 2026, values shortened.
const PYUSD = {
  decimals: 6,
  freezeAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk",
  mintAuthority: "22krrsE7pKKd3bT4xTDZKBpQrE1qZVUeYmTBnrDdAn6c",
  isInitialized: true,
  supply: "1000000000000",
  extensions: [
    { extension: "mintCloseAuthority", state: { closeAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk" } },
    { extension: "permanentDelegate", state: { delegate: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk" } },
    {
      extension: "transferFeeConfig",
      state: {
        newerTransferFee: { epoch: 605, maximumFee: 0, transferFeeBasisPoints: 0 },
        olderTransferFee: { epoch: 605, maximumFee: 0, transferFeeBasisPoints: 0 },
        transferFeeConfigAuthority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk",
        withheldAmount: 0,
      },
    },
    { extension: "confidentialTransferMint", state: { approveNewAccounts: false } },
    { extension: "transferHook", state: { authority: "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk", programId: null } },
    { extension: "metadataPointer", state: {} },
    { extension: "tokenMetadata", state: { name: "PayPal USD" } },
  ],
};

test("a classic mint: only the two authorities matter", () => {
  assert.deepEqual(parseMintInfo({ decimals: 6, freezeAuthority: "abc", mintAuthority: null }), { ...NO_FLAGS, freezable: true, decimals: 6 });
  assert.deepEqual(parseMintInfo({ decimals: 9, freezeAuthority: null, mintAuthority: "abc" }), { ...NO_FLAGS, mintable: true, decimals: 9 });
});

test("PYUSD as read from mainnet: delegate yes; zero fee and an empty hook are not flagged", () => {
  const f = parseMintInfo(PYUSD);
  assert.equal(f.freezable, true);
  assert.equal(f.mintable, true);
  assert.equal(f.permanentDelegate, true);
  assert.equal(f.transferFeeBps, 0);
  assert.equal(f.transferHook, false);
  assert.equal(f.nonTransferable, false);
  assert.equal(f.paused, false);
  assert.equal(transferFeeShare(f, 1000), 0);
});

test("transfer fee: the higher of the two schedules, capped per transfer", () => {
  const info = {
    decimals: 6,
    extensions: [
      {
        extension: "transferFeeConfig",
        state: {
          newerTransferFee: { epoch: 700, maximumFee: "5000000000", transferFeeBasisPoints: 500 },
          olderTransferFee: { epoch: 600, maximumFee: 1000000, transferFeeBasisPoints: 100 },
        },
      },
    ],
  };
  const f = parseMintInfo(info);
  assert.equal(f.transferFeeBps, 500);
  assert.equal(f.transferFeeMaxUi, 5000);
  assert.equal(transferFeeShare(f, 1000), 0.05, "5% of a small transfer");
  assert.equal(transferFeeShare(f, 1_000_000), 0.005, "the cap of 5,000 tokens is 0.5% of a million");
  assert.equal(transferFeeShare(f, 0), 0);
  assert.equal(transferFeeShare(f, NaN), 0);
  assert.equal(transferFeeShare({ ...f, transferFeeMaxUi: null }, 1_000_000), 0.05, "no cap known: the plain rate");
});

test("non-transferable, paused, hook and delegate are each read on their own", () => {
  assert.equal(parseMintInfo({ extensions: [{ extension: "nonTransferable" }] }).nonTransferable, true);
  const paused = parseMintInfo({ extensions: [{ extension: "pausableConfig", state: { authority: "abc", paused: true } }] });
  assert.deepEqual([paused.pausable, paused.paused], [true, true]);
  const pausable = parseMintInfo({ extensions: [{ extension: "pausableConfig", state: { authority: "abc", paused: false } }] });
  assert.deepEqual([pausable.pausable, pausable.paused], [true, false]);
  assert.equal(parseMintInfo({ extensions: [{ extension: "transferHook", state: { programId: "Hook111" } }] }).transferHook, true);
  assert.equal(parseMintInfo({ extensions: [{ extension: "permanentDelegate", state: { delegate: null } }] }).permanentDelegate, false);
});

test("junk in, calm defaults out", () => {
  for (const junk of [null, undefined, 7, "x", [], { extensions: "no" }, { extensions: [null, 3, { extension: 5 }, { extension: "transferFeeConfig", state: null }] }]) {
    assert.deepEqual(parseMintInfo(junk), { ...NO_FLAGS });
  }
  const odd = parseMintInfo({ decimals: -1, extensions: [{ extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 99999, maximumFee: "x" } } }] });
  assert.equal(odd.decimals, null);
  assert.equal(odd.transferFeeBps, 10_000, "never more than 100%");
  assert.equal(odd.transferFeeMaxUi, null);
});
