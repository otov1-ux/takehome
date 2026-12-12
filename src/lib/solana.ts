import "server-only";
import { UpstreamError } from "./coingecko";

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

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  let lastStatus = 502;
  const started = Date.now();
  // Public endpoints refuse requests in bursts. Failures like that come back fast,
  // so one more pass after a short pause usually works; slow failures are not retried.
  for (let pass = 0; pass < 2; pass++) {
    for (const url of RPCS) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          cache: "no-store",
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) {
          lastStatus = res.status;
          continue;
        }
        const json = (await res.json()) as { result?: T; error?: { message?: string } };
        if (json.error || json.result === undefined) continue;
        return json.result;
      } catch {
        // try the next endpoint
      }
    }
    if (Date.now() - started > 6000) break;
    await pause(500);
  }
  throw new UpstreamError("solana", lastStatus, "Could not read this wallet from Solana right now.");
}

export interface WalletTokens {
  sol: number;
  /** mint -> ui amount, fungible tokens with a balance only */
  balances: Map<string, number>;
  emptyAccounts: number;
  nftLike: number;
}

interface ParsedTokenAccounts {
  value: {
    account: { data: { parsed?: { info?: { mint?: string; tokenAmount?: { uiAmount?: number | null; decimals?: number; amount?: string } } } } };
  }[];
}

export async function getWalletTokens(owner: string): Promise<WalletTokens> {
  const [bal, a, b] = await Promise.all([
    rpc<{ value: number }>("getBalance", [owner]),
    rpc<ParsedTokenAccounts>("getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed" }]),
    rpc<ParsedTokenAccounts>("getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed" }]),
  ]);
  const balances = new Map<string, number>();
  let emptyAccounts = 0;
  let nftLike = 0;
  for (const acc of [...a.value, ...b.value]) {
    const info = acc.account.data.parsed?.info;
    const mint = info?.mint;
    const amt = info?.tokenAmount;
    if (!mint || !amt) continue;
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
  }
  return { sol: bal.value / 1e9, balances, emptyAccounts, nftLike };
}

export interface MintFlags {
  freezable: boolean;
  mintable: boolean;
}

interface ParsedMints {
  value: ({ data: { parsed?: { info?: { mintAuthority?: string | null; freezeAuthority?: string | null } } } } | null)[];
}

/** Who can still freeze or mint each token, read straight from the mint accounts. */
export async function getMintFlags(mints: string[]): Promise<Map<string, MintFlags>> {
  const out = new Map<string, MintFlags>();
  for (let i = 0; i < mints.length; i += 100) {
    const chunk = mints.slice(i, i + 100);
    const res = await rpc<ParsedMints>("getMultipleAccounts", [chunk, { encoding: "jsonParsed" }]);
    res.value.forEach((acc, j) => {
      const info = acc?.data.parsed?.info;
      out.set(chunk[j], { freezable: Boolean(info?.freezeAuthority), mintable: Boolean(info?.mintAuthority) });
    });
  }
  return out;
}

const decimalsCache = new Map<string, number>();

/** Decimals of a token mint, or null when Solana can't be read right now. */
export async function getTokenDecimals(mint: string): Promise<number | null> {
  if (mint === WSOL) return 9;
  const hit = decimalsCache.get(mint);
  if (hit !== undefined) return hit;
  try {
    const res = await rpc<{ value?: { decimals?: number } }>("getTokenSupply", [mint]);
    const d = res.value?.decimals;
    if (typeof d !== "number") return null;
    decimalsCache.set(mint, d);
    return d;
  } catch {
    return null;
  }
}
