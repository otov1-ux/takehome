import { test } from "node:test";
import assert from "node:assert/strict";
import { describeTokenInfo, parseTokenInfo } from "./tokeninfo.ts";

// Shape copied from a live keyless answer for a small Solana token on 12 Dec 2026.
const LIVE = {
  data: {
    id: "solana_BtSG",
    type: "token",
    attributes: {
      address: "BtSGpq5G84b5MQUGBSDRaVk3d63YuTetJEfNs5xsEBSB",
      gt_score: 47.27272727272727,
      holders: { count: 98, distribution_percentage: { top_10: "99.7352", "11_20": "0.048", "21_40": "0.096", rest: "0.1208" }, last_updated: "2026-12-12T10:43:23Z" },
      mint_authority: null,
      freeze_authority: null,
      is_honeypot: "unknown",
    },
  },
};

test("reads holders and concentration from a live-shaped answer; 'unknown' honeypot stays unknown", () => {
  const info = parseTokenInfo(LIVE);
  assert.deepEqual(info, { holders: 98, top10Pct: 99.7352, honeypot: null });
  const d = describeTokenInfo(info);
  assert.equal(d.warning, null);
  assert.deepEqual(d.lines, ["Its 10 biggest holders own more than 99% of it. If they sell first, there is less left for everyone else.", "98 wallets hold it."]);
});

test("a honeypot flag is only raised on a plain true", () => {
  const withFlag = (v: unknown) => parseTokenInfo({ data: { attributes: { is_honeypot: v } } }).honeypot;
  assert.equal(withFlag(true), true);
  assert.equal(withFlag(false), false);
  for (const v of ["unknown", "true", "yes", 1, null, undefined]) assert.equal(withFlag(v), null, String(v));
  assert.match(describeTokenInfo({ holders: null, top10Pct: null, honeypot: true }).warning ?? "", /honeypot/);
});

test("spread-out holdings get a neutral line, big numbers get separators", () => {
  const d = describeTokenInfo({ holders: 1_234_567, top10Pct: 12.4, honeypot: false });
  assert.deepEqual(d.lines, ["Its 10 biggest holders own 12% of it.", "1,234,567 wallets hold it."]);
  assert.deepEqual(describeTokenInfo({ holders: 1, top10Pct: null, honeypot: null }).lines, ["Only 1 wallet holds it."]);
});

test("junk in, nothing out", () => {
  for (const junk of [null, undefined, 3, "x", [], {}, { data: null }, { data: { attributes: { holders: "many" } } }, { data: { attributes: { holders: { count: -4, distribution_percentage: { top_10: "140" } } } } }]) {
    const info = parseTokenInfo(junk);
    assert.deepEqual(info, { holders: null, top10Pct: null, honeypot: null });
    assert.deepEqual(describeTokenInfo(info), { warning: null, lines: [] });
  }
});
