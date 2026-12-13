// Test data for the end-to-end suite: the wallets and tokens the mock upstream knows about.
// One source of truth, imported by e2e/mock-upstream.mjs (to serve it) and by the specs (to pick a case).
// Pure data and helpers: no network, no dependencies.

import fs from "node:fs";
import path from "node:path";

export const WSOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/** Token icons are served to the browser from this made-up https host; the specs answer for it (see fixtures.ts). */
export const ICON_HOST = "https://icons.test";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const B58_DIGITS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/**
 * Number of bytes a base58 string decodes to. The app accepts an address only when this is 32.
 * @param {string} s
 */
export function base58Bytes(s) {
  let n = BigInt(0);
  for (const ch of s) n = n * BigInt(58) + BigInt(B58_DIGITS.indexOf(ch));
  let bytes = 0;
  for (const ch of s) {
    if (ch !== "1") break;
    bytes += 1;
  }
  while (n > BigInt(0)) {
    n >>= BigInt(8);
    bytes += 1;
  }
  return bytes;
}

/**
 * A readable Solana address: `head`, then 1s, then `tail`, 43 characters, decoding to exactly 32 bytes.
 * The app shortens addresses to "first 4…last 4", so head and tail show up on screen.
 * @param {string} head
 * @param {string} [tail]
 * @returns {string}
 */
export function addr(head, tail = "") {
  const s = head + "1".repeat(43 - head.length - tail.length) + tail;
  if (!BASE58.test(s) || base58Bytes(s) !== 32) throw new Error(`scenarios: "${head}…${tail}" is not a usable 32-byte base58 address`);
  return s;
}

/**
 * The i-th mint of a generated "bulk" set (used by the token-cap tests).
 * @param {string} tag one base58 character naming the set
 * @param {number} i
 * @returns {string}
 */
export function bulkMint(tag, i) {
  const tail = B58_DIGITS[Math.floor(i / 58 / 58) % 58] + B58_DIGITS[Math.floor(i / 58) % 58] + B58_DIGITS[i % 58];
  return addr(`Bu1k${tag}`, tail);
}

/** @param {string} mint */
export function isBulkMint(mint) {
  return /^Bu1k[1-9A-HJ-NP-Za-km-z]1{35}[1-9A-HJ-NP-Za-km-z]{3}$/.test(mint);
}

/**
 * The app's example buttons, read from its own source so the suite follows when they change.
 * @returns {{ label: string, address: string }[]}
 */
function readExamples() {
  try {
    const source = fs.readFileSync(path.resolve(process.cwd(), "src", "lib", "examples.ts"), "utf8");
    const found = [...source.matchAll(/label:\s*"([^"]+)",\s*address:\s*"([^"]+)"/g)].map((x) => ({ label: x[1], address: x[2] }));
    if (found.length >= 3) return found;
  } catch {
    // fall through to the list below
  }
  return [
    { label: "Example: a lot of one small token", address: "6hd3EZGma9PL89gjRavdgE47U4m8aqooiQMdM25DTAgw" },
    { label: "Example: a big price with no real market", address: "31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX" },
    { label: "Example: a token frozen in its wallet", address: "FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT" },
  ];
}
/** The three example buttons: [0] a thin market (the mock answers it slowly), [1] a fake price, [2] a frozen token. */
export const EXAMPLES = readExamples();

// ---------------------------------------------------------------------------------------------
// Wallets
// ---------------------------------------------------------------------------------------------
export const W = {
  happy: addr("Happy", "Path"),
  empty: addr("Empty", "None"),
  solOnly: addr("So1on1y", "So1o"),
  unpriced: addr("Unpriced", "Dead"),
  oneDead: addr("oneDead", "one1"),
  blocked: addr("B1ocked", "B1ok"),
  powers: addr("Powers", "Powr"),
  facts: addr("Facts", "Fact"),
  trap: addr("Trap", "Trap"),
  trapDemo: addr("TrapDemo", "TrpD"),
  market: addr("Market", "Mrkt"),
  frozenLast: addr("FrozenLast", "FrLa"),
  largest: addr("Largest", "Larg"),
  cap45: addr("Cap45", "45xx"),
  cap120: addr("Cap12o", "12ox"),
  cap65: addr("Cap65", "65xx"),
  cap320: addr("Cap32o", "32ox"),
  cap160: addr("Cap16o", "16ox"),
  capRefused: addr("CapRefused", "Refu"),
  refusedFirst: addr("RefusedFirst", "Rfst"),
  partial: addr("Partia1", "Part"),
  rpcError: addr("RpcError", "Rerr"),
  rpc500: addr("Rpc5xx", "R5xx"),
  rpc429: addr("Rpc429", "R429"),
  rpcHang: addr("RpcHang", "Hang"),
  rpcBadJson: addr("RpcBadJson", "Rbad"),
  rpcNoFields: addr("RpcNoFie1ds", "Rnof"),
  rpcOddAccounts: addr("RpcoddAccts", "Rodd"),
  rpcInvalid: addr("RpcBadKey", "Rkey"),
  rpcHuge: addr("RpcHuge", "Huge"),
  flagsError: addr("F1agsError", "F1ag"),
  cg429Once: addr("Cg429once", "once"),
  cg429Always: addr("Cg429a1ways", "busy"),
  cg500: addr("Cg5xx", "C5xx"),
  cg500Once: addr("Cg5xxonce", "C5o1"),
  cgBadJson: addr("CgBadJson", "Cbad"),
  cgHtml: addr("CgHtm1", "Chtm"),
  cgNoFields: addr("CgNoFie1ds", "Cnof"),
  cgEmptyObject: addr("CgEmptyobj", "Cemp"),
  cgDataObject: addr("CgDataobj", "Cobj"),
  cgNullRow: addr("CgNu11Row", "Cnu1"),
  cgHang: addr("CgHang", "Chng"),
  slowRpc: addr("S1owRpc", "S1ow"),
  slowCg: addr("S1owCg", "S1cg"),
  slowFail: addr("S1owFai1", "Fai1"),
  slowOk: addr("S1owDone", "Done"),
  quotes: addr("Quotes", "Quot"),
  hostileText: addr("Hosti1eText", "Text"),
  hostileNum: addr("Hosti1eNum", "Nums"),
  bigFake: addr("BigFake", "Bfak"),
  whale: addr("Wha1e", "Wha1"),
  badTypes: addr("BadTypes", "Type"),
  rate: addr("RateLimit", "Rate"),
  walletA: addr("Wa11etA", "AAAA"),
  walletB: addr("Wa11etB", "BBBB"),
  a11y: addr("A11y", "A11y"),
  layout: addr("Layout", "Lay1"),
  neverUsed: addr("NeverUsed", "Nevr"),
};

// ---------------------------------------------------------------------------------------------
// Mints
// ---------------------------------------------------------------------------------------------
const m = (/** @type {string} */ head, /** @type {string} */ tail) => addr(`Mint${head}`, tail);

export const M = {
  // happy path
  easy: m("Easy", "Easy"),
  thin: m("Thin", "Thin"),
  hard: m("Hard", "Hard"),
  quiet: m("Quiet", "Quie"),
  fake: m("Fake", "Fake"),
  t22: m("T22", "T222"),
  noPrice: m("NoPrice", "NoPr"),
  unlisted: m("Un1isted", "Un1s"),
  nft: m("Nft", "Nftx"),
  emptyA: m("EmptyA", "EmpA"),
  emptyB: m("EmptyB", "EmpB"),
  // unpriced-only wallets
  dead1: m("Dead1", "Dea1"),
  dead2: m("Dead2", "Dea2"),
  dead3: m("Dead3", "Dea3"),
  dead4: m("Dead4", "Dea4"),
  // things the chain itself decides
  frozen: m("Frozen", "Frzn"),
  frozenNoPrice: m("FrozenNoPrice", "FrNp"),
  halfFrozen: m("Ha1fFrozen", "Ha1f"),
  feeFive: m("FeeFive", "Fee5"),
  feeCapped: m("FeeCapped", "FeeC"),
  feeQuarter: m("FeeQuarter", "Fe25"),
  soulbound: m("Sou1bound", "Sou1"),
  paused: m("Paused", "Paus"),
  pausable: m("Pausab1e", "Pab1"),
  delegate: m("De1egate", "De1g"),
  hook: m("Hook", "Hook"),
  manyPowers: m("ManyPowers", "Many"),
  // who holds it
  honeypot: m("Honeypot", "Hpot"),
  concentrated: m("Concentrated", "Conc"),
  spread: m("Spread", "Sprd"),
  oneHolder: m("oneHo1der", "oneH"),
  factsBusy: m("FactsBusy", "Fbsy"),
  factsDown: m("FactsDown", "Fdwn"),
  factsSlow: m("FactsS1ow", "Fs1o"),
  // the honeypot check a Demo key makes during the wallet check (its own tokens, so call counts elsewhere stay exact)
  demoTrap: m("DemoTrap", "Dtrp"),
  demoPlain: m("DemoP1ain", "Dp1n"),
  demoFake: m("DemoFake", "Dfak"),
  // each token's largest market (Coingecko's "top pool")
  mktBusy: m("MktBusy", "Mbsy"),
  mktQuiet: m("MktQuiet", "Mqui"),
  mktQuoteSide: m("MktQuoteSide", "Mqsd"),
  mktHostile: m("MktHosti1e", "Mhos"),
  mktBadAddress: m("MktBadAddress", "Mbad"),
  mktEmpty: m("MktEmpty", "Memp"),
  dust: m("Dust", "Dust"),
  // the wallet-wide live check
  bigA: m("BigA", "BigA"),
  bigB: m("BigB", "BigB"),
  bigC: m("BigC", "BigC"),
  // upstream trouble (each is the only holder of its trigger, so Coingecko request paths never collide)
  flagsError: m("F1agsErr", "F1gE"),
  cg429Once: m("Cg429once", "C4o1"),
  cg429Always: m("Cg429a1w", "C4aw"),
  cg429Later: m("Cg429Later", "C4La"),
  cg500: m("Cg5xx", "C5xx"),
  cg500Once: m("Cg5xxonce", "C5o1"),
  cgBadJson: m("CgBadJson", "CbJs"),
  cgHtml: m("CgHtm1", "Chtm"),
  cgNoFields: m("CgNoFie1ds", "CnoF"),
  cgNoFields2: m("CgNoFie1ds2", "CnF2"),
  cgEmptyObject: m("CgEmptyobj", "Cemp"),
  cgDataObject: m("CgDataobj", "Cobj"),
  cgNullRow: m("CgNu11Row", "Cnu1"),
  cgHang: m("CgHang", "Chng"),
  slowCg: m("S1owCg", "S1cg"),
  rpcToken: m("RpcToken", "Rtok"),
  // live quotes
  qOk: m("QuoteDone", "Qok1"),
  qFirst: m("QuoteFirst", "Qfir"),
  qSwitch: m("QuoteSwitch", "Qswi"),
  qNoRoute: m("QuoteNoRoute", "Qnor"),
  qNoRoute200: m("QuoteNoRoute2", "Qnr2"),
  q429: m("Quote429", "Q429"),
  q500: m("Quote5xx", "Q5xx"),
  q401: m("Quote4o1", "Q4o1"),
  q400Other: m("Quote4ooBad", "Q4oo"),
  qSlow: m("QuoteS1ow", "Qs1o"),
  qHang: m("QuoteHang", "Qhng"),
  qBadJson: m("QuoteBadJson", "Qbad"),
  qRace: m("QuoteRace", "Qrac"),
  qNoDecimals: m("QuoteNoDec", "Qdec"),
  qDust: m("QuoteDust", "Qdus"),
  qZero: m("QuoteZero", "Qzer"),
  // hostile text
  hHtml: m("HHtm1", "Hhtm"),
  hLong: m("HLong", "H1ng"),
  hLongWords: m("HLongWords", "Hwrd"),
  hEmoji: m("HEmoji", "Hemo"),
  hArabic: m("HArabic", "Harb"),
  hHebrew: m("HHebrew", "Hheb"),
  hRlo: m("HR1o", "Hr1o"),
  hImgJs: m("HimgJs", "HiJs"),
  hImgData: m("HimgData", "HiDa"),
  hImg404: m("Himg4o4", "Hi44"),
  hImgHttp: m("HimgHttp", "HiHp"),
  hImgHttpx: m("HimgHttpx", "HiHx"),
  hImgRelative: m("HimgRe1", "HiRe"),
  hImgLocal: m("HimgLoca1", "HiLo"),
  hEmptyText: m("HEmptyText", "Hemp"),
  hWhitespace: m("HWhitespace", "Hwsp"),
  hNulls: m("HNu11s", "Hnu1"),
  hNotNumbers: m("HNotNumbers", "Hnan"),
  hNegative: m("HNegative", "Hneg"),
  // hostile numbers
  nBig: m("NBig", "Nbig"),
  nTinyPrice: m("NTinyPrice", "Ntpr"),
  nDust: m("NDust", "Ndus"),
  nHugePrice: m("NHugePrice", "Nhpr"),
  nBigBoth: m("NBigBoth", "Nbb1"),
  nSciPrice: m("NSciPrice", "Nsci"),
  // realistic large values
  spam: m("Spam", "Spam"),
  blue: m("B1ue", "B1ue"),
  // wrong JSON types
  tNumberSymbol: m("TNumSymbo1", "Tnum"),
  // never held by any wallet and never sent upstream by any test
  nowhere: m("Nowhere", "Nowh"),
};

/**
 * @typedef {object} MintDef
 * @property {string | null} [symbol]
 * @property {string | null} [name]
 * @property {number} [decimals]
 * @property {string | null} [price] Coingecko price_usd (a string, as the API sends it)
 * @property {string | null} [reserve] Coingecko total_reserve_in_usd
 * @property {string | null} [vol] Coingecko volume_usd.h24
 * @property {"ok" | "404" | null} [image] "ok" = an icon that loads, "404" = an icon URL that 404s, null = Coingecko's "missing.png"
 * @property {string | null} [imageRaw] an exact image_url string, overriding `image`
 * @property {boolean} [cgOmit] Coingecko does not know this token and leaves it out of the response
 * @property {Record<string, unknown>} [attrs] raw attribute overrides for the Coingecko row (hostile data)
 * @property {boolean} [freeze] the mint has a freeze authority
 * @property {boolean} [mint] the mint has a mint authority
 * @property {boolean} [token2022]
 * @property {{ feeBps?: number, feeMaxRaw?: string, nonTransferable?: boolean, delegate?: boolean, hook?: boolean, pausable?: boolean, paused?: boolean }} [ext] Token-2022 extensions on the mint
 * @property {{ address: string, name?: string, dex?: string, created?: string, buyers?: number, sellers?: number, change?: string, quoteSide?: boolean, attrs?: Record<string, unknown> }} [pool] the token's largest market, sent when the price request says ?include=top_pools. `quoteSide`: the token is the pool's second token
 * @property {{ holders?: number | null, top10?: string | null, honeypot?: boolean | "unknown" }} [info] Coingecko "token info": who holds it, honeypot flag. Without it the token has no info page (404).
 * @property {{ kind: string, status?: number, ms?: number }} [infoTrouble] how the token-info call misbehaves
 * @property {{ kind: string, status?: number, ms?: number, retryAfter?: string }} [cg] how Coingecko misbehaves for any price request naming this mint
 * @property {{ kind: string, status?: number, ms?: number, usdcPerToken?: number, raw?: string }} [jup] how Jupiter answers for this input mint
 * @property {{ kind: string }} [flags] how getMultipleAccounts misbehaves for any request naming this mint
 * @property {{ kind: string }} [supply] how getTokenSupply misbehaves for this mint
 */

// Every "quote" token: 1,000,000 tokens at $0.001 = $1,000 on paper, $100,000 in its pools.
const quoteToken = (/** @type {string} */ symbol, /** @type {MintDef["jup"]} */ jup, /** @type {Partial<MintDef>} */ extra = {}) => ({
  symbol,
  name: `${symbol} quote case`,
  decimals: 6,
  price: "0.001",
  reserve: "100000",
  vol: "50000",
  image: null,
  jup,
  ...extra,
});

// Every "plain" token: $1, with $1,000,000 in its pools and $100,000 traded in a day. The market itself is deep,
// so whatever the test is about stands out.
const plain = (/** @type {string} */ symbol, /** @type {string} */ name, /** @type {Partial<MintDef>} */ extra = {}) => ({
  symbol,
  name,
  decimals: 6,
  price: "1",
  reserve: "1000000",
  vol: "100000",
  image: null,
  ...extra,
});

const LONG_SYMBOL = "W".repeat(300);
const LONG_NAME = "M".repeat(300);
const LONG_WORDS = "very long token name ".repeat(15).trim().slice(0, 300);

/** @type {Record<string, MintDef>} */
export const MINTS = {
  [WSOL]: { symbol: "SOL", name: "Wrapped SOL", decimals: 9, price: "150", reserve: "1500000000", vol: "2000000000", image: "ok", jup: { kind: "ok", usdcPerToken: 148 } },
  [USDC]: { symbol: "USDC", name: "USD Coin", decimals: 6, price: "1", reserve: "500000000", vol: "900000000", image: "ok", freeze: true, mint: true },

  // --- happy path -------------------------------------------------------------------------
  [M.easy]: { symbol: "EASY", name: "Easy Coin", decimals: 6, price: "2", reserve: "10000000", vol: "500000", image: "ok", jup: { kind: "ok", usdcPerToken: 1.99 } },
  [M.thin]: { symbol: "THIN", name: "Thin Token", decimals: 6, price: "0.0014", reserve: "55000", vol: "21000", image: "ok", jup: { kind: "ok", usdcPerToken: 0.00132 } },
  [M.hard]: { symbol: "HARD", name: "Hard Token", decimals: 6, price: "0.0005", reserve: "6000", vol: "900", image: null, mint: true, jup: { kind: "ok", usdcPerToken: 0.00025 } },
  [M.quiet]: { symbol: "QUIET", name: "Quiet Coin", decimals: 9, price: "5", reserve: "1000000", vol: "120", image: "ok" },
  [M.fake]: { symbol: "FAKE", name: "Fake Priced Bank", decimals: 6, price: "0.00093", reserve: "0.47", vol: "0", image: null, freeze: true, jup: { kind: "no-route-400" } },
  [M.t22]: { symbol: "T22", name: "Token Twenty Two", decimals: 9, price: "4", reserve: "2000000", vol: "300000", image: "ok", token2022: true, jup: { kind: "ok", usdcPerToken: 3.96 } },
  [M.noPrice]: { symbol: "NOPE", name: "No Price Token", decimals: 6, price: null, reserve: "0", vol: "0", image: null },
  [M.unlisted]: { decimals: 6, cgOmit: true },
  [M.nft]: { decimals: 0, cgOmit: true },
  [M.emptyA]: { decimals: 6, symbol: "GONE", name: "Emptied Token", price: "9", reserve: "1000000", vol: "100000" },
  [M.emptyB]: { decimals: 9, cgOmit: true, token2022: true },

  // --- unpriced-only wallets ------------------------------------------------------------------
  [M.dead1]: { decimals: 6, cgOmit: true },
  [M.dead2]: { decimals: 6, symbol: "DEAD2", name: "Dead Two", price: null, reserve: null, vol: null },
  [M.dead3]: { decimals: 6, symbol: "ZERO", name: "Zero Price", price: "0", reserve: "5000", vol: "10" },
  [M.dead4]: { decimals: 6, cgOmit: true },

  // --- things the chain itself decides --------------------------------------------------------
  [M.frozen]: plain("FROZ", "Frozen Token", { freeze: true }),
  [M.frozenNoPrice]: { symbol: "FRNP", name: "Frozen Without A Price", decimals: 6, price: null, reserve: null, vol: null, freeze: true },
  [M.halfFrozen]: plain("HALF", "Half Frozen", { freeze: true }),
  // Token-2022 transfer fees: 5% with a cap too high to matter; 5% capped at 10 tokens per transfer; 25%.
  [M.feeFive]: plain("FEE5", "Five Percent Fee", { token2022: true, ext: { feeBps: 500, feeMaxRaw: "1000000000000000" } }),
  [M.feeCapped]: plain("FEEC", "Capped Fee", { token2022: true, ext: { feeBps: 500, feeMaxRaw: "10000000" } }),
  [M.feeQuarter]: plain("FEE25", "Quarter Fee", { token2022: true, ext: { feeBps: 2500, feeMaxRaw: "1000000000000000" } }),
  [M.soulbound]: plain("SOUL", "Soulbound Badge", { token2022: true, ext: { nonTransferable: true } }),
  [M.paused]: plain("PAUS", "Paused Token", { token2022: true, ext: { pausable: true, paused: true } }),
  [M.pausable]: plain("PABL", "Pausable Token", { token2022: true, ext: { pausable: true } }),
  [M.delegate]: plain("DELG", "Delegated Token", { token2022: true, ext: { delegate: true } }),
  [M.hook]: plain("HOOK", "Hooked Token", { token2022: true, ext: { hook: true } }),
  [M.manyPowers]: plain("MANY", "Many Powers", { token2022: true, freeze: true, mint: true, ext: { pausable: true } }),

  // --- who holds it ---------------------------------------------------------------------------
  [M.honeypot]: plain("HPOT", "Honeypot Token", { info: { holders: 4321, top10: "97.4", honeypot: true } }),
  [M.concentrated]: plain("CONC", "Concentrated Token", { info: { holders: 12345, top10: "87.2", honeypot: false } }),
  [M.spread]: plain("SPRD", "Widely Held Token", { info: { holders: 250000, top10: "12.4", honeypot: "unknown" } }),
  [M.demoTrap]: plain("DTRP", "Demo Trap", { info: { holders: 50, top10: "99.9", honeypot: true } }),
  [M.demoPlain]: plain("DPLN", "Demo Plain", { info: { holders: 900, top10: "20", honeypot: false } }),
  // A made-up price with almost nothing behind it: the largest paper value in its wallet, and no reason to spend a lookup on.
  [M.demoFake]: plain("DFAK", "Demo Fake Price", { reserve: "0.47", vol: "0", info: { holders: 3, top10: "100", honeypot: true } }),
  [M.mktBusy]: plain("MKTA", "Market Busy", { pool: { address: addr("Poo1Busy", "Pbsy"), dex: "pumpswap", created: "2025-10-02T14:13:26Z", buyers: 123, sellers: 157, change: "31.199" } }),
  [M.mktQuiet]: plain("MKTB", "Market Quiet", { pool: { address: addr("Poo1Quiet", "Pqui"), dex: "raydium-clmm", buyers: 0, sellers: 0, change: "-4.479" } }),
  [M.mktQuoteSide]: plain("MKTC", "Market Quote Side", { pool: { address: addr("Poo1QuoteSide", "Pqsd"), name: "SOL / MKTC", quoteSide: true, buyers: 5, sellers: 5, change: "12" } }),
  [M.mktHostile]: plain("MKTD", "Market Hostile", {
    pool: {
      address: addr("Poo1Hosti1e", "Phos"),
      name: "\u202e<b>EVIL</b>\u0007 / SOL",
      dex: "<script>alert(1)</script>",
      created: "soon",
      attrs: { transactions: { h24: { buyers: -3, sellers: "9" } }, price_change_percentage: { h24: "abc" } },
    },
  }),
  [M.mktBadAddress]: plain("MKTE", "Market Bad Address", { pool: { address: "https://evil.example/pool", buyers: 1, sellers: 1 } }),
  // A price with almost nothing behind it, and still a "largest market" with a few trades in it.
  [M.mktEmpty]: plain("MKTF", "Market Empty", { reserve: "0.51", vol: "4.63", pool: { address: addr("Poo1Empty", "Pemp"), dex: "orca", buyers: 4, sellers: 1, change: "2" } }),
  // $10,000 of it against $50 in its pools: a sale of all of it keeps about 0.3%, and it still has a busy-looking pool.
  [M.dust]: plain("DUST", "Dust Coin", { reserve: "50", vol: "20", pool: { address: addr("Poo1Dust", "Pdst"), dex: "orca", buyers: 2, sellers: 3, change: "1" } }),
  [M.oneHolder]: plain("ONE", "One Holder", { info: { holders: 1, top10: "100", honeypot: false } }),
  [M.factsBusy]: plain("FBSY", "Facts Busy", { infoTrouble: { kind: "status", status: 429 } }),
  [M.factsDown]: plain("FDWN", "Facts Down", { infoTrouble: { kind: "status", status: 500 } }),
  [M.factsSlow]: plain("FSLO", "Facts Slow", { info: { holders: 777, top10: "40", honeypot: false }, infoTrouble: { kind: "delay", ms: 1500 } }),

  // --- the wallet-wide live check: three holdings of $1,000 on paper each ------------------------
  [M.bigA]: quoteToken("BIGA", { kind: "ok", usdcPerToken: 0.00098 }),
  [M.bigB]: quoteToken("BIGB", { kind: "no-route-400" }),
  [M.bigC]: quoteToken("BIGC", { kind: "status", status: 500 }),

  // --- upstream trouble -----------------------------------------------------------------------
  [M.rpcToken]: plain("RPCT", "Rpc Token"),
  [M.flagsError]: plain("FLAG", "Flags Error", { flags: { kind: "error" } }),
  [M.cg429Once]: plain("ONCE", "Busy Once", { cg: { kind: "429-once" } }),
  [M.cg429Always]: plain("BUSY", "Always Busy", { cg: { kind: "429-always" } }),
  [M.cg429Later]: plain("LATE", "Busy In A Later Call", { cg: { kind: "429-always" } }),
  [M.cg500]: plain("C500", "Server Error", { cg: { kind: "status", status: 500 } }),
  [M.cg500Once]: plain("C5O1", "Server Error Once", { cg: { kind: "500-once" } }),
  [M.cgBadJson]: plain("CBAD", "Bad Json", { cg: { kind: "malformed" } }),
  [M.cgHtml]: plain("CHTM", "Html Body", { cg: { kind: "html" } }),
  [M.cgNoFields]: plain("CNOF", "No Fields", { cg: { kind: "rows-missing-fields" } }),
  [M.cgNoFields2]: plain("CNF2", "No Fields Two"),
  [M.cgEmptyObject]: plain("CEMP", "Empty Object", { cg: { kind: "empty-object" } }),
  [M.cgDataObject]: plain("COBJ", "Data Object", { cg: { kind: "data-object" } }),
  [M.cgNullRow]: plain("CNUL", "Null Row", { cg: { kind: "null-row" } }),
  [M.cgHang]: plain("CHNG", "Hangs", { cg: { kind: "hang" } }),
  [M.slowCg]: plain("SLOW", "Slow Prices", { cg: { kind: "delay", ms: 1500 } }),

  // --- live quotes ----------------------------------------------------------------------------
  [M.qOk]: quoteToken("QOK", { kind: "ok", usdcPerToken: 0.00098 }),
  // Quoted by one test only, so that test sees the very first quote for this mint.
  [M.qFirst]: quoteToken("QFIRST", { kind: "ok", usdcPerToken: 0.00098 }),
  [M.qSwitch]: quoteToken("QSWI", { kind: "ok", usdcPerToken: 0.00098 }),
  [M.qNoRoute]: quoteToken("QNOR", { kind: "no-route-400" }),
  [M.qNoRoute200]: quoteToken("QNR2", { kind: "no-route-200" }),
  [M.q429]: quoteToken("Q429", { kind: "status", status: 429 }),
  [M.q500]: quoteToken("Q500", { kind: "status", status: 500 }),
  [M.q401]: quoteToken("Q401", { kind: "status", status: 401 }),
  [M.q400Other]: quoteToken("Q400", { kind: "bad-request-400" }),
  [M.qSlow]: quoteToken("QSLOW", { kind: "delay", ms: 2000, usdcPerToken: 0.00098 }),
  [M.qHang]: quoteToken("QHANG", { kind: "hang" }),
  [M.qBadJson]: quoteToken("QJSON", { kind: "malformed" }),
  // Selling all (1e12 raw units) answers slowly; smaller sizes answer at once.
  [M.qRace]: quoteToken("QRACE", { kind: "slow-above", raw: "900000000000", ms: 2500, usdcPerToken: 0.00098 }),
  // Its decimals cannot be read: the mint account comes back unparsed and getTokenSupply fails.
  [M.qNoDecimals]: quoteToken("QDEC", { kind: "ok", usdcPerToken: 0.00098 }, { supply: { kind: "error" }, flags: { kind: "unparsed" } }),
  [M.qZero]: quoteToken("QZERO", { kind: "zero-out" }),
  [M.qDust]: plain("QDUST", "Dust", { jup: { kind: "ok", usdcPerToken: 1 } }),

  // --- hostile text ---------------------------------------------------------------------------
  [M.hHtml]: plain("<script>alert(1)</script>", '<img src=x onerror="window.__xss=1"><b>bold</b>'),
  [M.hLong]: plain(LONG_SYMBOL, LONG_NAME),
  [M.hLongWords]: plain("LONGWORDS", LONG_WORDS),
  [M.hEmoji]: plain("🚀🌕💎", "🚀🌕 Moon Dog 🐶 to the 💎🙌 moon"),
  [M.hArabic]: plain("قمر", "عملة القمر الرائعة جدا للجميع"),
  [M.hHebrew]: plain("ירח", "מטבע הירח הטוב ביותר"),
  [M.hRlo]: plain("‮DSU", "‮niocegnahcxe‬ verified"),
  [M.hImgJs]: plain("IMGJS", "Javascript image", { imageRaw: "javascript:window.__xss=1" }),
  [M.hImgData]: plain("IMGDATA", "Data image", { imageRaw: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' onload='window.__xss=1'/>" }),
  [M.hImg404]: plain("IMG404", "Missing image", { image: "404" }),
  [M.hImgHttp]: plain("IMGHTTP", "Plain http image", { imageRaw: "http://icons.test/ok.png" }),
  [M.hImgHttpx]: plain("IMGHTTPX", "Not really http", { imageRaw: "httpx://example.invalid/icon.png" }),
  [M.hImgRelative]: plain("IMGREL", "Protocol-relative image", { imageRaw: "//example.invalid/icon.png" }),
  [M.hImgLocal]: plain("IMGLOCAL", "Image on this machine", { imageRaw: "https://127.0.0.1:3210/api/scan?address=x" }),
  [M.hEmptyText]: plain("", ""),
  [M.hWhitespace]: plain("A\nB\tC", "line1\nline2​​zero-width"),
  [M.hNulls]: {
    decimals: 6,
    attrs: { name: null, symbol: null, image_url: null, price_usd: null, total_reserve_in_usd: null, volume_usd: null, decimals: null },
  },
  [M.hNotNumbers]: plain("NOTNUM", "Not numbers", { price: "NaN", reserve: "Infinity", vol: "abc" }),
  [M.hNegative]: plain("NEG", "Negative numbers", { price: "-1", reserve: "-100", vol: "-5" }),

  // --- hostile numbers ------------------------------------------------------------------------
  // 1e15 tokens at $1 into a $1,000,000 pool.
  [M.nBig]: { symbol: "NBIG", name: "Huge balance", decimals: 2, price: "1", reserve: "1000000", vol: "100000", image: null },
  // 1e15 tokens at $0.000000000001 = $1,000 on paper.
  [M.nTinyPrice]: { symbol: "NTINY", name: "Tiny price", decimals: 2, price: "0.000000000001", reserve: "1000000", vol: "100000", image: null },
  // 0.000001 tokens at 1e-12.
  [M.nDust]: { symbol: "NDUST", name: "Dust", decimals: 9, price: "0.000000000001", reserve: "1000000", vol: "100000", image: null },
  // 2 tokens at $95,000 (a wrapped bitcoin).
  [M.nHugePrice]: { symbol: "WBTC", name: "Wrapped Bitcoin", decimals: 8, price: "95000", reserve: "500000000", vol: "90000000", image: null },
  // 1e15 tokens at $1,000,000.
  [M.nBigBoth]: { symbol: "NBOTH", name: "Huge balance and price", decimals: 2, price: "1000000", reserve: "1000000", vol: "100000", image: null },
  // A price the API writes in scientific notation.
  [M.nSciPrice]: { symbol: "NSCI", name: "Scientific price", decimals: 6, price: "1e-7", reserve: "1000000", vol: "100000", image: null },

  // --- realistic large values -----------------------------------------------------------------
  // The app's own hook: a spam token with a fake price. 5,000,000,000 tokens at $0.25, $0.30 in its pools.
  [M.spam]: { symbol: "CLAIM", name: "Visit claim-rewards to redeem", decimals: 6, price: "0.25", reserve: "0.30", vol: "0", image: null, freeze: true },
  // A large, real position: 12,345,678 tokens at $1 into a $900,000,000 pool.
  [M.blue]: { symbol: "BLUE", name: "Blue Chip", decimals: 6, price: "1", reserve: "900000000", vol: "400000000", image: "ok" },

  // --- wrong JSON types -----------------------------------------------------------------------
  [M.tNumberSymbol]: plain("", "", { attrs: { symbol: 12345, name: 678 } }),
};

/**
 * @param {string} mint
 * @returns {MintDef | undefined}
 */
export function mintDef(mint) {
  if (MINTS[mint]) return MINTS[mint];
  if (isBulkMint(mint)) {
    const n = mint.slice(-3);
    return { symbol: `B${mint[4]}${n}`, name: `Bulk token ${mint[4]} ${n}`, decimals: 6, price: "1", reserve: "1000000", vol: "100000", image: null };
  }
  return undefined;
}

/**
 * @typedef {object} WalletDef
 * @property {string} [lamports] SOL balance in lamports, as a decimal string
 * @property {[mint: string, uiAmount: string, state?: "frozen"][]} [accounts] token accounts; the token program comes from the mint
 * @property {{ tag: string, count: number, uiAmount: string }} [bulk] generated accounts, one per bulk mint, listed before `accounts`
 * @property {{ kind: string, status?: number, ms?: number }} [rpc] how the RPC misbehaves for calls naming this owner
 */

/** @type {Record<string, WalletDef>} */
export const WALLETS = {
  // 1.5 SOL + 0.5 wrapped SOL, one token per verdict, a Token-2022 token, an NFT and two empty accounts.
  [W.happy]: {
    lamports: "1500000000",
    accounts: [
      [WSOL, "0.5"],
      [M.emptyA, "0"],
      [M.easy, "600"],
      [M.nft, "1"],
      [M.thin, "2000000"],
      [M.hard, "9000000"],
      [M.easy, "400"], // a second account of the same mint: balances add up
      [M.quiet, "100"],
      [M.fake, "33872980"],
      [M.noPrice, "1000"],
      [M.unlisted, "5000"],
      [M.t22, "250"],
      [M.emptyB, "0"],
    ],
  },
  [W.empty]: { lamports: "0", accounts: [] },
  [W.solOnly]: { lamports: "2500000000", accounts: [] },
  [W.unpriced]: { lamports: "0", accounts: [[M.dead1, "12"], [M.dead2, "3400"], [M.dead3, "56"]] },
  [W.oneDead]: { lamports: "0", accounts: [[M.dead4, "7"]] },

  // Tokens the chain itself stops or taxes. Every balance is 1,000 tokens at $1.
  [W.blocked]: {
    lamports: "1000000000",
    accounts: [
      [M.frozen, "1000", "frozen"],
      [M.frozenNoPrice, "1000", "frozen"],
      [M.halfFrozen, "600"],
      [M.halfFrozen, "400", "frozen"],
      [M.soulbound, "1000"],
      [M.paused, "1000"],
      [M.feeFive, "1000"],
      [M.feeCapped, "1000"],
      [M.feeQuarter, "1000"],
    ],
  },
  [W.powers]: {
    lamports: "1000000000",
    accounts: [[M.pausable, "1000"], [M.delegate, "1000"], [M.hook, "1000"], [M.manyPowers, "1000"], [USDC, "1000"]],
  },
  [W.facts]: {
    lamports: "1000000000",
    accounts: [
      [M.honeypot, "1000"],
      [M.concentrated, "1000"],
      [M.spread, "1000"],
      [M.oneHolder, "1000"],
      [M.factsBusy, "1000"],
      [M.factsDown, "1000"],
      [M.factsSlow, "1000"],
      [M.unlisted, "5"],
    ],
  },
  [W.largest]: { lamports: "1000000", accounts: [[M.bigA, "1000000"], [M.bigB, "1000000"], [M.bigC, "1000000"]] },

  [W.cap45]: { lamports: "1000000000", bulk: { tag: "A", count: 45, uiAmount: "10" } },
  [W.cap120]: { lamports: "1000000000", bulk: { tag: "D", count: 120, uiAmount: "10" } },
  [W.cap65]: { lamports: "1000000000", bulk: { tag: "B", count: 65, uiAmount: "10" } },
  [W.cap320]: { lamports: "1000000000", bulk: { tag: "C", count: 320, uiAmount: "10" } },
  [W.cap160]: { lamports: "1000000000", bulk: { tag: "E", count: 160, uiAmount: "10" } },
  [W.capRefused]: { lamports: "1000000000", bulk: { tag: "F", count: 100, uiAmount: "10" } },
  [W.refusedFirst]: { lamports: "4000000000", bulk: { tag: "H", count: 1, uiAmount: "10" } },
  // 40 tokens. The first price call (SOL + 29) works; the second names a token that always gets a 429.
  [W.partial]: { lamports: "1000000000", bulk: { tag: "G", count: 39, uiAmount: "10" }, accounts: [[M.cg429Later, "5"]] },

  [W.rpcError]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "error" } },
  [W.rpc500]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "status", status: 500 } },
  [W.rpc429]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "status", status: 429 } },
  [W.rpcHang]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "hang" } },
  [W.rpcBadJson]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "malformed" } },
  [W.rpcNoFields]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "missing-fields" } },
  [W.rpcOddAccounts]: { lamports: "1000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "odd-accounts" } },
  [W.rpcInvalid]: { lamports: "1000000000", accounts: [], rpc: { kind: "invalid-params" } },
  [W.rpcHuge]: { lamports: "1000000000", accounts: [], rpc: { kind: "huge" } },
  [W.flagsError]: { lamports: "1000000000", accounts: [[M.flagsError, "5"]] },

  [W.cg429Once]: { lamports: "1000000000", accounts: [[M.cg429Once, "5"]] },
  [W.cg429Always]: { lamports: "1000000000", accounts: [[M.cg429Always, "5"]] },
  [W.cg500]: { lamports: "1000000000", accounts: [[M.cg500, "5"]] },
  [W.cg500Once]: { lamports: "1000000000", accounts: [[M.cg500Once, "5"]] },
  [W.cgBadJson]: { lamports: "1000000000", accounts: [[M.cgBadJson, "5"]] },
  [W.cgHtml]: { lamports: "1000000000", accounts: [[M.cgHtml, "5"]] },
  [W.cgNoFields]: { lamports: "1000000000", accounts: [[M.cgNoFields, "5"], [M.cgNoFields2, "6"]] },
  [W.cgEmptyObject]: { lamports: "1000000000", accounts: [[M.cgEmptyObject, "5"]] },
  [W.cgDataObject]: { lamports: "1000000000", accounts: [[M.cgDataObject, "5"]] },
  [W.cgNullRow]: { lamports: "1000000000", accounts: [[M.cgNullRow, "5"]] },
  [W.cgHang]: { lamports: "1000000000", accounts: [[M.cgHang, "5"]] },

  [W.slowRpc]: { lamports: "2000000000", accounts: [[M.rpcToken, "5"]], rpc: { kind: "delay", ms: 1500 } },
  [W.slowCg]: { lamports: "2000000000", accounts: [[M.slowCg, "5"]] },
  [W.slowFail]: { lamports: "2000000000", accounts: [], rpc: { kind: "slow-error", ms: 2500 } },
  [W.slowOk]: { lamports: "8000000000", accounts: [], rpc: { kind: "delay", ms: 2500 } },

  // The app's three example buttons. The first answers slowly so another check can overtake it.
  [EXAMPLES[0].address]: { lamports: "3000000000", accounts: [[M.thin, "2000000"], [M.easy, "1000"]], rpc: { kind: "delay", ms: 2500 } },
  [EXAMPLES[1].address]: { lamports: "10000000", accounts: [[M.fake, "33872980"]] },
  [EXAMPLES[2].address]: { lamports: "20000000", accounts: [[M.frozen, "1000", "frozen"]] },

  [W.quotes]: {
    lamports: "1000000000",
    accounts: [
      [M.qOk, "1000000"],
      [M.qFirst, "1000000"],
      [M.qSwitch, "1000000"],
      [M.qNoRoute, "1000000"],
      [M.qNoRoute200, "1000000"],
      [M.q429, "1000000"],
      [M.q500, "1000000"],
      [M.q401, "1000000"],
      [M.q400Other, "1000000"],
      [M.qSlow, "1000000"],
      [M.qHang, "1000000"],
      [M.qBadJson, "1000000"],
      [M.qRace, "1000000"],
      [M.qNoDecimals, "1000000"],
      [M.qZero, "1000000"],
      [M.qDust, "0.000002"],
      [USDC, "50"],
    ],
  },

  [W.hostileText]: {
    lamports: "1000000000",
    accounts: [
      [M.hHtml, "1000"],
      [M.hLong, "1000"],
      [M.hLongWords, "1000"],
      [M.hEmoji, "1000"],
      [M.hArabic, "1000"],
      [M.hHebrew, "1000"],
      [M.hRlo, "1000"],
      [M.hImgJs, "1000"],
      [M.hImgData, "1000"],
      [M.hImg404, "1000"],
      [M.hImgHttp, "1000"],
      [M.hImgHttpx, "1000"],
      [M.hImgRelative, "1000"],
      [M.hImgLocal, "1000"],
      [M.hEmptyText, "1000"],
      [M.hWhitespace, "1000"],
      [M.hNulls, "1000"],
      [M.hNotNumbers, "1000"],
      [M.hNegative, "1000"],
    ],
  },
  [W.hostileNum]: {
    lamports: "1000000000",
    accounts: [
      [M.nBig, "1000000000000000"],
      [M.nTinyPrice, "1000000000000000"],
      [M.nDust, "0.000001"],
      [M.nHugePrice, "2"],
      [M.nBigBoth, "1000000000000000"],
      [M.nSciPrice, "1000"],
    ],
  },
  [W.bigFake]: { lamports: "10000000", accounts: [[M.spam, "5000000000"]] },
  [W.trap]: { lamports: "1000000000", accounts: [[M.honeypot, "1000"], [M.concentrated, "1000"]] },
  // $31,502 of a fake-priced token (est. $0), $1,000 of a flagged token and $500 of an ordinary one.
  [W.trapDemo]: { lamports: "1000000000", accounts: [[M.demoFake, "31502"], [M.demoTrap, "1000"], [M.demoPlain, "500"]] },
  [W.market]: {
    lamports: "1000000000",
    accounts: [[M.mktBusy, "1000"], [M.mktQuiet, "1000"], [M.mktQuoteSide, "1000"], [M.mktHostile, "1000"], [M.mktBadAddress, "1000"], [M.mktEmpty, "1000"], [M.dust, "10000"]],
  },
  // 100 ordinary tokens and then one that is frozen in the wallet: past the keyless limit of 89 in the order Solana gives them.
  [W.frozenLast]: { lamports: "1000000000", bulk: { tag: "K", count: 100, uiAmount: "10" }, accounts: [[M.frozen, "1000", "frozen"]] },
  [W.whale]: { lamports: "1000000000", accounts: [[M.blue, "12345678"]] },
  [W.badTypes]: { lamports: "1000000000", accounts: [[M.tNumberSymbol, "1000"]] },

  [W.rate]: { lamports: "1000000000", accounts: [] },
  [W.walletA]: { lamports: "4000000000", accounts: [] },
  [W.walletB]: { lamports: "6000000000", accounts: [] },
  [W.a11y]: {
    lamports: "1500000000",
    accounts: [[M.easy, "1000"], [M.thin, "2000000"], [M.hard, "9000000"], [M.fake, "33872980"], [M.frozen, "1000", "frozen"], [M.noPrice, "1000"]],
  },
  [W.layout]: {
    lamports: "1500000000",
    accounts: [
      [M.easy, "1000"],
      [M.thin, "2000000"],
      [M.hard, "9000000"],
      [M.quiet, "100"],
      [M.fake, "33872980"],
      [M.frozen, "1000", "frozen"],
      [M.spread, "1000"], // holder facts; not CONC, whose first lookup chain-checks.spec.ts counts
      [M.noPrice, "1000"],
      [M.unlisted, "5000"],
    ],
  },
};

/**
 * Token accounts of a wallet as [mint, uiAmount, state] entries, with generated bulk accounts expanded.
 * @param {string} owner
 * @returns {[string, string, ("frozen" | undefined)?][]}
 */
export function walletAccounts(owner) {
  const w = WALLETS[owner];
  if (!w) return [];
  /** @type {[string, string, ("frozen" | undefined)?][]} */
  const out = [];
  if (w.bulk) for (let i = 0; i < w.bulk.count; i++) out.push([bulkMint(w.bulk.tag, i), w.bulk.uiAmount]);
  out.push(...(w.accounts ?? []));
  return out;
}
