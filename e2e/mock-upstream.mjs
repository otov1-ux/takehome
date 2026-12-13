#!/usr/bin/env node
// One local server standing in for the three upstreams the app talks to, so the end-to-end
// suite never touches the internet. No dependencies: Node's built-ins only.
//
//   POST /rpc                                           Solana JSON-RPC (getBalance, getTokenAccountsByOwner,
//                                                       getMultipleAccounts, getTokenSupply)
//   GET  /cg/networks/solana/tokens/multi/{mints}       Coingecko onchain "tokens multi" (prices, reserves, volume;
//                                                        with ?include=top_pools also each token's largest market)
//   GET  /cg/networks/solana/tokens/{mint}/info         Coingecko onchain "token info" (holders, honeypot flag)
//   GET  /jup/swap/v2/order?inputMint=&outputMint=&amount=   Jupiter Swap v2 order (quote only)
//
// What it answers is decided by the wallet address and the mints in the request: see e2e/scenarios.mjs.
// A Coingecko key of "refused-key" is always answered 401, like a mistyped or expired key.
// Every upstream request is recorded; the specs read the record through:
//
//   GET  /__log?kind=rpc|cg|cg-info|jup&wallet=&mint=&method=&since=   recorded requests, oldest first
//   GET  /__seq                                                        id of the newest record
//   POST /__reset                                                      forget the record and the "once" counters
//   GET  /__health
//
// Run on its own:  node e2e/mock-upstream.mjs [--port 3209]

import http from "node:http";
import { ICON_HOST, TOKEN_2022_PROGRAM, TOKEN_PROGRAM, WALLETS, WSOL, mintDef, walletAccounts } from "./scenarios.mjs";

const argPort = process.argv.indexOf("--port");
const PORT = Number(argPort > -1 ? process.argv[argPort + 1] : (process.env.MOCK_PORT ?? 3209));
const HOST = "127.0.0.1";
const SELF = `http://${HOST}:${PORT}`;
/** Coingecko's public API takes at most 30 addresses per call. The mock enforces it. */
const CG_MAX_ADDRESSES = 30;
const HANG_MS = 30_000;
const SOME_KEY = "SomeAuthority11111111111111111111111111111";

/** @type {Record<string, unknown>[]} */
let log = [];
let seq = 0;
/** @type {Map<string, number>} */
const onceCounters = new Map();

/** @param {Record<string, unknown>} entry */
function record(entry) {
  entry.id = ++seq;
  entry.at = Date.now();
  log.push(entry);
  return entry;
}

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [headers]
 */
function sendJson(res, status, body, headers = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(text);
}

/** Keep the socket open and say nothing, like an upstream that has stopped answering. */
function hang(/** @type {http.ServerResponse} */ res) {
  const timer = setTimeout(() => res.destroy(), HANG_MS);
  res.on("close", () => clearTimeout(timer));
}

/** True the first time it is called for `key`, false afterwards. */
function firstTime(/** @type {string} */ key) {
  const n = (onceCounters.get(key) ?? 0) + 1;
  onceCounters.set(key, n);
  return n === 1;
}

// --- token amounts ---------------------------------------------------------------------------

/**
 * "12.5" with 6 decimals -> "12500000"
 * @param {string} ui
 * @param {number} decimals
 */
function toRaw(ui, decimals) {
  const [whole, frac = ""] = ui.split(".");
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(whole + padded).toString();
}

/**
 * @param {string} ui
 * @param {number} decimals
 */
function tokenAmount(ui, decimals) {
  return { amount: toRaw(ui, decimals), decimals, uiAmount: Number(ui), uiAmountString: ui };
}

// --- Solana JSON-RPC ---------------------------------------------------------------------------

/** A mint account as `jsonParsed` returns it, with the Token-2022 extensions the scenario asks for. */
function mintAccount(/** @type {import("./scenarios.mjs").MintDef} */ d) {
  const decimals = d.decimals ?? 6;
  const ext = d.ext ?? {};
  /** @type {Record<string, unknown>[]} */
  const extensions = [];
  if (ext.feeBps !== undefined) {
    const fee = { epoch: 600, maximumFee: Number(ext.feeMaxRaw ?? "0"), transferFeeBasisPoints: ext.feeBps };
    extensions.push({
      extension: "transferFeeConfig",
      state: { newerTransferFee: fee, olderTransferFee: fee, transferFeeConfigAuthority: SOME_KEY, withdrawWithheldAuthority: SOME_KEY, withheldAmount: 0 },
    });
  }
  if (ext.nonTransferable) extensions.push({ extension: "nonTransferable" });
  if (ext.delegate) extensions.push({ extension: "permanentDelegate", state: { delegate: SOME_KEY } });
  if (ext.hook) extensions.push({ extension: "transferHook", state: { authority: SOME_KEY, programId: SOME_KEY } });
  if (ext.pausable) extensions.push({ extension: "pausableConfig", state: { authority: SOME_KEY, paused: Boolean(ext.paused) } });
  return {
    data: {
      parsed: {
        info: {
          decimals,
          freezeAuthority: d.freeze ? SOME_KEY : null,
          isInitialized: true,
          mintAuthority: d.mint ? SOME_KEY : null,
          supply: "1000000000000000",
          ...(d.token2022 ? { extensions } : {}),
        },
        type: "mint",
      },
      program: d.token2022 ? "spl-token-2022" : "spl-token",
      space: 82,
    },
    executable: false,
    lamports: 1461600,
    owner: d.token2022 ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM,
    rentEpoch: 18446744073709552000,
    space: 82,
  };
}

/**
 * @param {http.ServerResponse} res
 * @param {string} bodyText
 */
async function handleRpc(res, bodyText) {
  /** @type {{ id?: unknown, method?: string, params?: unknown[] }} */
  let msg;
  try {
    msg = JSON.parse(bodyText);
  } catch {
    record({ kind: "rpc", method: null, status: 400 });
    return sendJson(res, 400, { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null });
  }
  const { id = 1, method = "", params = [] } = msg;
  const context = { apiVersion: "2.3.6", slot: 301234567 };
  const entry = record({ kind: "rpc", method, status: 200 });
  const ok = (/** @type {unknown} */ result) => sendJson(res, 200, { jsonrpc: "2.0", result, id });
  const rpcError = (/** @type {number} */ code, /** @type {string} */ message) => {
    entry.status = "rpc-error";
    return sendJson(res, 200, { jsonrpc: "2.0", error: { code, message }, id });
  };

  /**
   * Apply a misbehaviour. Returns true when the request has been answered (or left hanging).
   * @param {{ kind: string, status?: number, ms?: number } | undefined} b
   */
  const misbehave = async (b) => {
    if (!b) return false;
    entry.behaviour = b.kind;
    switch (b.kind) {
      case "error":
        rpcError(-32005, "Node is behind by 4242 slots");
        return true;
      case "invalid-params":
        rpcError(-32602, "Invalid param: WrongSize");
        return true;
      case "status":
        entry.status = b.status;
        sendJson(res, b.status ?? 500, { error: "upstream trouble" });
        return true;
      case "hang":
        entry.status = "hang";
        hang(res);
        return true;
      case "malformed":
        entry.status = "malformed";
        sendJson(res, 200, '{"jsonrpc":"2.0","result":{"context":{"slot":1},"value":[{"acc');
        return true;
      case "delay":
        await sleep(b.ms ?? 1000);
        return false;
      case "slow-error":
        await sleep(b.ms ?? 1000);
        rpcError(-32005, "Node is behind by 4242 slots");
        return true;
      default:
        return false;
    }
  };

  if (method === "getBalance" || method === "getTokenAccountsByOwner") {
    const owner = String(params[0]);
    entry.wallet = owner;
    const w = WALLETS[owner];
    if (await misbehave(w?.rpc)) return;

    if (method === "getBalance") {
      if (w?.rpc?.kind === "missing-fields") return ok({ context });
      return ok({ context, value: Number(w?.lamports ?? "0") });
    }

    const programId = /** @type {{ programId?: string }} */ (params[1])?.programId;
    entry.programId = programId;
    if (w?.rpc?.kind === "missing-fields") return ok({ context });
    const wanted2022 = programId === TOKEN_2022_PROGRAM;
    if (programId !== TOKEN_PROGRAM && !wanted2022) return rpcError(-32602, "Invalid param: unrecognized Token program id");
    if (w?.rpc?.kind === "huge" && !wanted2022) {
      // A wallet with tens of thousands of token accounts: 17 MB of JSON.
      entry.status = "huge";
      res.writeHead(200, { "content-type": "application/json" });
      res.write(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":{"context":{"slot":1},"value":[`);
      const filler = `{"pubkey":"x","account":{"data":{"parsed":{"info":{"padding":"${"x".repeat(1000)}"}}}}}`;
      for (let i = 0; i < 17_000; i++) res.write((i ? "," : "") + filler);
      return res.end("]}}");
    }
    const value = walletAccounts(owner)
      .filter(([mint]) => Boolean(mintDef(mint)?.token2022) === wanted2022)
      .map(([mint, ui, state], i) => {
        const decimals = mintDef(mint)?.decimals ?? 6;
        return {
          pubkey: `Acct${owner.slice(0, 35)}${String(i + 1111)}`,
          account: {
            data: {
              parsed: { info: { isNative: false, mint, owner, state: state ?? "initialized", tokenAmount: tokenAmount(ui, decimals) }, type: "account" },
              program: wanted2022 ? "spl-token-2022" : "spl-token",
              space: 165,
            },
            executable: false,
            lamports: 2039280,
            owner: programId,
            rentEpoch: 18446744073709552000,
            space: 165,
          },
        };
      });
    if (w?.rpc?.kind === "odd-accounts" && !wanted2022) {
      // Shapes a real node can produce or a proxy can mangle: unparsed data, no token amount, null amount,
      // no mint, an empty object, and a "mint" that is not shaped like a key.
      /** @type {unknown[]} */ (value).push(
        { pubkey: "odd1", account: { data: ["AAAA", "base64"], executable: false, lamports: 1, owner: programId } },
        { pubkey: "odd2", account: { data: { parsed: { info: { mint: "MintWithoutAmount11111111111111111111111111" } }, program: "spl-token" } } },
        {
          pubkey: "odd3",
          account: {
            data: {
              parsed: { info: { mint: "MintNu11Amount1111111111111111111111111111", tokenAmount: { amount: "5", decimals: 6, uiAmount: null, uiAmountString: "0.000005" } } },
            },
          },
        },
        { pubkey: "odd4", account: { data: { parsed: { info: { tokenAmount: tokenAmount("9", 6) } } } } },
        { pubkey: "odd5", account: { data: { parsed: {} } } },
        { pubkey: "odd6", account: { data: { parsed: { info: { mint: "../../../admin?x=1", tokenAmount: tokenAmount("9", 6) } } } } },
      );
    }
    entry.accounts = value.length;
    return ok({ context, value });
  }

  if (method === "getMultipleAccounts") {
    const mints = /** @type {string[]} */ (params[0] ?? []);
    entry.mints = mints;
    entry.count = mints.length;
    if (mints.length > 100) return rpcError(-32602, "Too many inputs provided; max 100");
    const trouble = mints.map((mt) => mintDef(mt)?.flags).find((f) => f && f.kind !== "unparsed");
    if (await misbehave(trouble)) return;
    return ok({
      context,
      value: mints.map((mt) => {
        const d = mintDef(mt);
        if (!d) return null;
        // "unparsed": the node hands the account back as raw bytes instead of parsed fields.
        if (d.flags?.kind === "unparsed") return { data: ["AAAA", "base64"], executable: false, lamports: 1461600, owner: TOKEN_PROGRAM, space: 82 };
        return mintAccount(d);
      }),
    });
  }

  if (method === "getTokenSupply") {
    const mint = String(params[0]);
    entry.mint = mint;
    const d = mintDef(mint);
    if (await misbehave(d?.supply)) return;
    if (!d) return rpcError(-32602, "Invalid param: could not find account");
    return ok({ context, value: tokenAmount("1000000000", d.decimals ?? 6) });
  }

  entry.status = "rpc-error";
  return rpcError(-32601, "Method not found");
}

// --- Coingecko ---------------------------------------------------------------------------------

/** The API key a Coingecko request carries, and which kind. */
function cgKey(/** @type {http.IncomingMessage} */ req) {
  const pro = req.headers["x-cg-pro-api-key"];
  const demo = req.headers["x-cg-demo-api-key"];
  return { apiKey: pro ?? demo ?? null, keyKind: pro ? "pro" : demo ? "demo" : null };
}

/** @param {string} address */
function cgRow(address) {
  const d = mintDef(address);
  if (!d || d.cgOmit) return null;
  let image = "missing.png"; // what Coingecko sends for a token without an icon
  if (d.imageRaw !== undefined) image = /** @type {string} */ (d.imageRaw);
  else if (d.image === "ok") image = `${ICON_HOST}/ok.png`;
  else if (d.image === "404") image = `${ICON_HOST}/does-not-exist.png`;
  return {
    id: `solana_${address}`,
    type: "token",
    attributes: {
      address,
      name: d.name ?? "Unnamed",
      symbol: d.symbol ?? "UNNAMED",
      decimals: d.decimals ?? 6,
      image_url: image,
      coingecko_coin_id: null,
      total_supply: "1000000000000000.0",
      normalized_total_supply: "1000000000.0",
      price_usd: d.price ?? null,
      fdv_usd: d.price ?? null,
      total_reserve_in_usd: d.reserve ?? null,
      volume_usd: { h24: d.vol ?? null },
      market_cap_usd: null,
      ...(d.attrs ?? {}),
    },
    relationships: { top_pools: { data: d.pool ? [{ id: `solana_${d.pool.address}`, type: "pool" }] : [] } },
  };
}

/**
 * The token's largest market, as Coingecko sends it in `included` when the request says ?include=top_pools.
 * @param {string} address
 */
function cgPool(address) {
  const d = mintDef(address);
  const p = d && !d.cgOmit ? d.pool : undefined;
  if (!p) return null;
  const token = { data: { id: `solana_${address}`, type: "token" } };
  const other = { data: { id: `solana_${WSOL}`, type: "token" } };
  return {
    id: `solana_${p.address}`,
    type: "pool",
    attributes: {
      address: p.address,
      name: p.name ?? `${d.symbol ?? "UNNAMED"} / SOL`,
      pool_created_at: p.created ?? null,
      base_token_price_usd: d.price ?? null,
      reserve_in_usd: d.reserve ?? null,
      price_change_percentage: { m5: "0", h1: "0", h6: "0", h24: p.change ?? "0" },
      transactions: { h24: { buys: (p.buyers ?? 0) * 2, sells: (p.sellers ?? 0) * 2, buyers: p.buyers ?? 0, sellers: p.sellers ?? 0 } },
      volume_usd: { h24: d.vol ?? null },
      ...(p.attrs ?? {}),
    },
    // `quoteSide`: the token is the pool's second token, as SOL or a dollar coin usually is.
    relationships: { base_token: p.quoteSide ? other : token, quote_token: p.quoteSide ? token : other, dex: { data: { id: p.dex ?? "raydium", type: "dex" } } },
  };
}

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {string} list
 * @param {string | null} include the request's ?include= value
 */
async function handleCoinGecko(req, res, list, include) {
  const addresses = decodeURIComponent(list).split(",");
  const entry = record({ kind: "cg", addresses, count: addresses.length, include, ...cgKey(req), accept: req.headers.accept ?? null, status: 200 });
  if (entry.apiKey === "refused-key") {
    entry.status = 401;
    return sendJson(res, 401, { status: { error_code: 10002, error_message: "API Key Missing or Invalid" } });
  }
  if (addresses.length > CG_MAX_ADDRESSES) {
    entry.status = 422;
    return sendJson(res, 422, { errors: [{ status: "422", title: `Exceeded maximum number of addresses (${CG_MAX_ADDRESSES})` }] });
  }
  const triggerMint = addresses.find((a) => mintDef(a)?.cg);
  const b = triggerMint ? mintDef(triggerMint)?.cg : undefined;
  const withPools = include === "top_pools";
  const rows = () => ({ data: addresses.map(cgRow).filter(Boolean), ...(withPools ? { included: addresses.map(cgPool).filter(Boolean) } : {}) });
  if (!b) return sendJson(res, 200, rows());

  entry.behaviour = b.kind;
  const busy = () => {
    entry.status = 429;
    return sendJson(res, 429, { status: { error_code: 429, error_message: "You've exceeded the Rate Limit." } }, b.retryAfter ? { "retry-after": b.retryAfter } : {});
  };
  const serverError = (/** @type {number} */ status) => {
    entry.status = status;
    return sendJson(res, status, { status: { error_code: status, error_message: "Internal Server Error" } });
  };
  switch (b.kind) {
    case "429-once":
      return firstTime(`cg:${triggerMint}`) ? busy() : sendJson(res, 200, rows());
    case "429-always":
      return busy();
    case "500-once":
      return firstTime(`cg:${triggerMint}`) ? serverError(500) : sendJson(res, 200, rows());
    case "status":
      return serverError(b.status ?? 500);
    case "malformed":
      entry.status = "malformed";
      return sendJson(res, 200, '{"data":[{"id":"solana_x","type":"token","attributes":{"address":"');
    case "html":
      entry.status = "html";
      res.writeHead(200, { "content-type": "text/html" });
      return res.end("<!DOCTYPE html><html><body><h1>Just a moment...</h1></body></html>");
    case "empty-object":
      return sendJson(res, 200, {});
    case "data-object":
      return sendJson(res, 200, { data: {} });
    case "null-row":
      return sendJson(res, 200, { data: [null] });
    case "rows-missing-fields":
      // Rows with no attributes, empty attributes, and attributes holding nothing but the address.
      return sendJson(res, 200, {
        data: [{ id: "solana_x", type: "token" }, { attributes: {} }, ...addresses.map((address) => ({ id: `solana_${address}`, attributes: { address } }))],
      });
    case "hang":
      entry.status = "hang";
      return hang(res);
    case "delay":
      await sleep(b.ms ?? 1000);
      return sendJson(res, 200, rows());
    default:
      return sendJson(res, 200, rows());
  }
}

/**
 * Coingecko "token info": holders and the honeypot flag.
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {string} mint
 */
async function handleTokenInfo(req, res, mint) {
  const entry = record({ kind: "cg-info", mint, ...cgKey(req), status: 200 });
  if (entry.apiKey === "refused-key") {
    entry.status = 401;
    return sendJson(res, 401, { status: { error_code: 10002, error_message: "API Key Missing or Invalid" } });
  }
  const d = mintDef(mint);
  const t = d?.infoTrouble;
  if (t) {
    entry.behaviour = t.kind;
    if (t.kind === "status") {
      entry.status = t.status;
      return sendJson(res, t.status ?? 500, { status: { error_code: t.status, error_message: "trouble" } });
    }
    if (t.kind === "hang") {
      entry.status = "hang";
      return hang(res);
    }
    if (t.kind === "delay") await sleep(t.ms ?? 1000);
  }
  if (!d?.info) {
    entry.status = 404;
    return sendJson(res, 404, { errors: [{ status: "404", title: "Not Found" }] });
  }
  return sendJson(res, 200, {
    data: {
      id: `solana_${mint}`,
      type: "token",
      attributes: {
        address: mint,
        name: d.name ?? "Unnamed",
        symbol: d.symbol ?? "UNNAMED",
        decimals: d.decimals ?? 6,
        image_url: "missing.png",
        coingecko_coin_id: null,
        websites: [],
        description: null,
        gt_score: 42.5,
        categories: [],
        holders: {
          count: d.info.holders ?? null,
          distribution_percentage: { top_10: d.info.top10 ?? null, "11_30": "5.0", "31_50": "2.0", rest: "1.0" },
          last_updated: "2026-12-12T20:00:00Z",
        },
        mint_authority: d.mint ? SOME_KEY : null,
        freeze_authority: d.freeze ? SOME_KEY : null,
        is_honeypot: d.info.honeypot ?? "unknown",
      },
    },
  });
}

// --- Jupiter -----------------------------------------------------------------------------------

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {URL} url
 */
async function handleJupiter(req, res, url) {
  const inputMint = url.searchParams.get("inputMint") ?? "";
  const outputMint = url.searchParams.get("outputMint") ?? "";
  const amount = url.searchParams.get("amount") ?? "";
  const entry = record({ kind: "jup", mint: inputMint, outputMint, amount, apiKey: req.headers["x-api-key"] ?? null, status: 200 });
  if (!inputMint || !outputMint || !/^[0-9]+$/.test(amount)) {
    entry.status = 400;
    return sendJson(res, 400, { error: "Invalid request: amount must be an integer in the token's smallest unit" });
  }
  const d = mintDef(inputMint);
  /** @type {{ kind: string, status?: number, ms?: number, usdcPerToken?: number, raw?: string }} */
  const b = d?.jup ?? (d?.price && Number(d.price) > 0 && Number(d.reserve ?? 0) >= 1 ? { kind: "ok", usdcPerToken: Number(d.price) * 0.97 } : { kind: "no-route-400" });
  entry.behaviour = b.kind;

  const order = () => {
    const tokens = Number(amount) / 10 ** (d?.decimals ?? 6);
    const outAmount = String(Math.floor(tokens * (b.usdcPerToken ?? 0) * 1e6));
    return {
      mode: "ultra",
      inputMint,
      outputMint,
      inAmount: amount,
      outAmount,
      otherAmountThreshold: outAmount,
      swapMode: "ExactIn",
      slippageBps: 50,
      priceImpactPct: "-0.01",
      routePlan: [],
      feeBps: 5,
      router: "metis",
      transaction: null,
      requestId: "00000000-0000-4000-8000-000000000000",
    };
  };
  // What Jupiter answers when no market will take the amount (the app's source notes this was checked live on 12 Dec 2026).
  const noRoute = () => {
    entry.status = 400;
    return sendJson(res, 400, { error: "Failed to get quotes" });
  };

  switch (b.kind) {
    case "ok":
      return sendJson(res, 200, order());
    case "delay":
      await sleep(b.ms ?? 1000);
      return sendJson(res, 200, order());
    case "slow-above":
      if (BigInt(amount) > BigInt(b.raw ?? "0")) await sleep(b.ms ?? 1000);
      return sendJson(res, 200, order());
    case "no-route-400":
      return noRoute();
    case "bad-request-400":
      // A 400 that is not about the market.
      entry.status = 400;
      return sendJson(res, 400, { error: "Invalid inputMint" });
    case "no-route-200":
      return sendJson(res, 200, { inputMint, outputMint, inAmount: amount, transaction: "", errorCode: 3, errorMessage: "Quote could not be built" });
    case "zero-out":
      return sendJson(res, 200, { ...order(), outAmount: "0" });
    case "status":
      entry.status = b.status;
      return sendJson(res, b.status ?? 500, { error: b.status === 429 ? "Rate limit exceeded" : b.status === 401 ? "Unauthorized" : "Internal Server Error" });
    case "malformed":
      entry.status = "malformed";
      return sendJson(res, 200, '{"inputMint":"');
    case "hang":
      entry.status = "hang";
      return hang(res);
    default:
      return noRoute();
  }
}

// --- server ------------------------------------------------------------------------------------

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", SELF);
  const path = url.pathname;
  /** @type {Buffer[]} */
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString("utf8");
    Promise.resolve()
      .then(() => {
        if (req.method === "POST" && path === "/rpc") return handleRpc(res, body);
        const multi = path.match(/^\/cg\/networks\/solana\/tokens\/multi\/(.+)$/);
        if (req.method === "GET" && multi) return handleCoinGecko(req, res, multi[1], url.searchParams.get("include"));
        const info = path.match(/^\/cg\/networks\/solana\/tokens\/([^/]+)\/info$/);
        if (req.method === "GET" && info) return handleTokenInfo(req, res, decodeURIComponent(info[1]));
        if (req.method === "GET" && path === "/jup/swap/v2/order") return handleJupiter(req, res, url);

        if (path === "/__health") return sendJson(res, 200, { ok: true, port: PORT });
        if (path === "/__seq") return sendJson(res, 200, { seq });
        if (path === "/__reset" && req.method === "POST") {
          log = [];
          onceCounters.clear();
          return sendJson(res, 200, { ok: true });
        }
        if (path === "/__log") {
          const q = url.searchParams;
          const since = Number(q.get("since") ?? 0);
          const mint = q.get("mint");
          const out = log.filter((e) => {
            if (Number(e.id) <= since) return false;
            if (q.get("kind") && e.kind !== q.get("kind")) return false;
            if (q.get("method") && e.method !== q.get("method")) return false;
            if (q.get("wallet") && e.wallet !== q.get("wallet")) return false;
            if (mint) {
              const lists = [e.addresses, e.mints].filter(Array.isArray);
              if (e.mint !== mint && !lists.some((l) => l.includes(mint))) return false;
            }
            return true;
          });
          return sendJson(res, 200, out);
        }

        record({ kind: "unknown", method: req.method, path, status: 404 });
        return sendJson(res, 404, { error: `mock-upstream: no route for ${req.method} ${path}` });
      })
      .catch((e) => {
        if (!res.headersSent) sendJson(res, 500, { error: `mock-upstream crashed: ${e instanceof Error ? e.message : String(e)}` });
        else res.destroy();
      });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`mock-upstream listening on ${SELF} (${Object.keys(WALLETS).length} wallets)`);
});

const stop = () => {
  server.close(() => process.exit(0));
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 500).unref();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
