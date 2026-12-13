import "server-only";
import { UpstreamError } from "./coingecko";
import { NO_FLAGS, parseMintInfo, type MintFlags } from "./mintinfo";
import { looksLikeSolanaKey } from "./sellable";

// Read-only Solana mainnet access over JSON-RPC. No keys in the client: any
// keyed RPC URL lives in SOLANA_RPC_URL on the server.

// SOLANA_RPC_URL may hold one URL or several separated by commas; they are tried first.
// Public endpoints are the fallback unless SOLANA_RPC_PUBLIC_FALLBACK=off (test suite only; ignored on Vercel).
const OWN_RPCS = (process.env.SOLANA_RPC_URL ?? "")
  .split(",")
  .map((u) => u.trim())
  .filter(Boolean);
const PUBLIC_RPCS =
  process.env.SOLANA_RPC_PUBLIC_FALLBACK === "off" && !process.env.VERCEL
    ? []
    : ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const RPCS = [...OWN_RPCS, ...PUBLIC_RPCS];

export const WSOL = "So11111111111111111111111111111111111111112";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// An endpoint that just timed out or refused us goes to the back of the queue for a minute,
// so one stalled node does not add its full timeout to every lookup of a check.
// Not for getTokenAccountsByOwner: how long that call takes depends on the wallet asked about, so one
// visitor with one very large wallet could otherwise move everybody off a healthy endpoint, minute after minute.
// A stalled endpoint still gets benched by the getBalance call that every check makes alongside.
const benchedUntil = new Map<string, number>();
const bench = (url: string, method: string) => {
  if (method !== "getTokenAccountsByOwner") benchedUntil.set(url, Date.now() + 60_000);
};
function endpointsInOrder(): string[] {
  const now = Date.now();
  const benched = (u: string) => Number((benchedUntil.get(u) ?? 0) > now);
  return [...RPCS].sort((a, b) => benched(a) - benched(b)); // stable: the configured order is kept otherwise
}

// A wallet with tens of thousands of token accounts makes the node send back tens of megabytes.
// Reading all of that into memory for every request would let one caller exhaust the server.
const MAX_RPC_BYTES = 16 * 1024 * 1024;

export class WalletTooLargeError extends Error {}

async function readJsonCapped(res: Response): Promise<unknown> {
  const reader = res.body?.getReader();
  if (!reader) return res.json();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RPC_BYTES) {
      await reader.cancel();
      throw new WalletTooLargeError("This wallet holds too many token accounts to check here.");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** `deadline` is a clock time (ms): no endpoint is tried, and no call runs, past it. */
async function rpc<T>(method: string, params: unknown[], deadline: number = Date.now() + 20_000): Promise<T> {
  let lastStatus = 502;
  const started = Date.now();
  // Public endpoints refuse requests in bursts. Failures like that come back fast,
  // so one more pass after a short pause usually works; slow failures are not retried.
  for (let pass = 0; pass < 2; pass++) {
    let invalid = 0;
    for (const url of endpointsInOrder()) {
      const left = deadline - Date.now();
      if (left < 500) break;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          cache: "no-store",
          signal: AbortSignal.timeout(Math.min(9000, left)),
        });
        if (!res.ok) {
          lastStatus = res.status;
          bench(url, method);
          continue;
        }
        const json = (await readJsonCapped(res)) as { result?: T; error?: { code?: number; message?: string } } | null;
        if (json?.error?.code === -32602) invalid += 1; // "invalid params": the node understood us and the input is wrong
        if (!json || json.error || json.result === undefined) continue;
        benchedUntil.delete(url);
        return json.result;
      } catch (e) {
        if (e instanceof WalletTooLargeError) throw e; // the next endpoint would send the same amount
        bench(url, method); // timed out or unreachable: try the next endpoint
      }
    }
    // Every node said the input is wrong: asking again changes nothing.
    if (RPCS.length > 0 && invalid === RPCS.length) throw new UpstreamError("solana", 400, "Solana doesn't recognise that address.");
    if (Date.now() - started > 6000 || deadline - Date.now() < 1500) break;
    await pause(500);
  }
  throw new UpstreamError("solana", lastStatus, "Could not read this wallet from Solana right now. Try again in a moment.");
}

export interface WalletTokens {
  sol: number;
  /** mint -> ui amount, fungible tokens with a balance only */
  balances: Map<string, number>;
  /** mint -> ui amount held in token accounts that are frozen on-chain */
  frozen: Map<string, number>;
  emptyAccounts: number;
  nftLike: number;
}

interface ParsedTokenAccounts {
  value: {
    account: {
      data: { parsed?: { info?: { mint?: string; state?: string; tokenAmount?: { uiAmount?: number | null; decimals?: number; amount?: string } } } };
    };
  }[];
}

export async function getWalletTokens(owner: string, deadline?: number): Promise<WalletTokens> {
  const [bal, a, b] = await Promise.all([
    rpc<{ value: number }>("getBalance", [owner], deadline),
    rpc<ParsedTokenAccounts>("getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed" }], deadline),
    rpc<ParsedTokenAccounts>("getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed" }], deadline),
  ]);
  const balances = new Map<string, number>();
  const frozen = new Map<string, number>();
  let emptyAccounts = 0;
  let nftLike = 0;
  for (const acc of [...a.value, ...b.value]) {
    const info = acc.account.data.parsed?.info;
    const mint = info?.mint;
    const amt = info?.tokenAmount;
    // The mint goes into an upstream URL later: accept only text shaped like a Solana key.
    if (!looksLikeSolanaKey(mint) || !amt) continue;
    const ui = amt.uiAmount ?? 0;
    if (ui <= 0) {
      emptyAccounts += 1;
      continue;
    }
    if (amt.decimals === 0 && ui <= 1) {
      nftLike += 1;
      continue;
    }
    balances.set(mint, (balances.get(mint) ?? 0) + ui);
    // A frozen token account can't send its tokens anywhere, so they can't be sold.
    if (info?.state === "frozen") frozen.set(mint, (frozen.get(mint) ?? 0) + ui);
  }
  return { sol: bal.value / 1e9, balances, frozen, emptyAccounts, nftLike };
}

interface ParsedMints {
  value: ({ data: { parsed?: { info?: unknown } } } | null)[];
}

const decimalsCache = new Map<string, number>();
function rememberDecimals(mint: string, decimals: number) {
  if (decimalsCache.size >= 5000) decimalsCache.clear();
  decimalsCache.set(mint, decimals);
}

/**
 * Each token's on-chain settings, read straight from the mint accounts: who can still
 * freeze or mint it, and the Token-2022 settings that can stop or tax a sale.
 */
export async function getMintFlags(mints: string[], deadline?: number): Promise<Map<string, MintFlags>> {
  const out = new Map<string, MintFlags>();
  for (let i = 0; i < mints.length; i += 100) {
    const chunk = mints.slice(i, i + 100);
    const res = await rpc<ParsedMints>("getMultipleAccounts", [chunk, { encoding: "jsonParsed" }], deadline);
    res.value.forEach((acc, j) => {
      const flags = acc ? parseMintInfo(acc.data.parsed?.info) : { ...NO_FLAGS };
      out.set(chunk[j], flags);
      if (flags.decimals !== null) rememberDecimals(chunk[j], flags.decimals);
    });
  }
  return out;
}

/** Decimals of a token mint, or null when Solana can't be read right now. */
export async function getTokenDecimals(mint: string, deadline?: number): Promise<number | null> {
  if (mint === WSOL) return 9;
  const hit = decimalsCache.get(mint);
  if (hit !== undefined) return hit;
  try {
    const res = await rpc<{ value?: { decimals?: number } }>("getTokenSupply", [mint], deadline);
    const d = res.value?.decimals;
    if (typeof d !== "number") return null;
    rememberDecimals(mint, d);
    return d;
  } catch {
    return null;
  }
}
