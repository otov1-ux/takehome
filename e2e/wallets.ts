import type { Page } from "@playwright/test";

// A fake Wallet Standard wallet, injected before the page's own scripts run.
//
// How the app finds wallets (src/lib/useWallets.ts -> @wallet-standard/app getWallets()):
//   - on first use the app dispatches "wallet-standard:app-ready" with { register } as detail;
//     a wallet that is already on the page answers by calling register(wallet);
//   - a wallet that arrives later dispatches "wallet-standard:register-wallet" whose detail is a
//     callback, and the app calls it with { register }.
// The fake does both, exactly like a wallet extension's content script.

export interface FakeWallet {
  /** Shown on the button as "Connect <name>". */
  name: string;
  /** Key under which the test can reach this wallet on window.__fakeWallets. Defaults to the name. */
  id?: string;
  /** Wallet Standard chains. Default: ["solana:mainnet"]. */
  chains?: string[];
  /** Accounts handed back by connect(). */
  accounts?: { address: string; chains?: string[] }[];
  /** connect() resolves with the accounts ("ok"), rejects like a user pressing Cancel ("reject"), or never settles ("hang"). */
  mode?: "ok" | "reject" | "hang";
  /** connect() takes this long to answer, like a person reading the wallet's prompt before pressing Approve. */
  connectAfterMs?: number;
  /** Register this many milliseconds after the page's load event instead of at once. */
  registerAfterLoadMs?: number;
  /** Leave out the standard:connect feature. */
  withoutConnect?: boolean;
}

export interface FakeWalletHandle {
  /** Names of the wallet features the page called, in order ("standard:connect", "solana:signTransaction", …). */
  calls: string[];
  /** Arguments of each connect() call. */
  connectInputs: unknown[];
  unregister?: () => void;
}

type FakeWindow = Window & { __fakeWallets: Record<string, FakeWalletHandle> };

/** Call before page.goto(). */
export async function injectWallets(page: Page, wallets: FakeWallet[]): Promise<void> {
  await page.addInitScript((defs: FakeWallet[]) => {
    const registry: Record<string, FakeWalletHandle> = {};
    (window as unknown as FakeWindow).__fakeWallets = registry;
    for (const def of defs) {
      const handle: FakeWalletHandle = { calls: [], connectInputs: [] };
      registry[def.id ?? def.name] = handle;
      const accounts = (def.accounts ?? []).map((a) => ({
        address: a.address,
        publicKey: new Uint8Array(32),
        chains: a.chains ?? ["solana:mainnet"],
        features: [],
      }));
      const mustNotBeCalled = (feature: string) => async () => {
        handle.calls.push(feature);
        throw new Error(`${feature} must never be called by a read-only app`);
      };
      const features: Record<string, unknown> = {
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "standard:disconnect": { version: "1.0.0", disconnect: mustNotBeCalled("standard:disconnect") },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signTransaction: mustNotBeCalled("solana:signTransaction") },
        "solana:signAndSendTransaction": {
          version: "1.0.0",
          supportedTransactionVersions: ["legacy", 0],
          signAndSendTransaction: mustNotBeCalled("solana:signAndSendTransaction"),
        },
        "solana:signMessage": { version: "1.0.0", signMessage: mustNotBeCalled("solana:signMessage") },
        "solana:signIn": { version: "1.0.0", signIn: mustNotBeCalled("solana:signIn") },
      };
      if (!def.withoutConnect) {
        features["standard:connect"] = {
          version: "1.0.0",
          connect: async (input?: unknown) => {
            handle.calls.push("standard:connect");
            handle.connectInputs.push(input ?? null);
            if (def.mode === "reject") throw new Error("User rejected the request.");
            if (def.mode === "hang") return new Promise(() => {});
            if (def.connectAfterMs) await new Promise((r) => setTimeout(r, def.connectAfterMs));
            return { accounts };
          },
        };
      }
      const wallet = {
        version: "1.0.0",
        name: def.name,
        icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
        chains: def.chains ?? ["solana:mainnet"],
        features,
        accounts: [],
      };
      const announce = () => {
        const callback = (api: { register: (w: unknown) => () => void }) => {
          handle.unregister = api.register(wallet);
        };
        window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: callback }));
        window.addEventListener("wallet-standard:app-ready", (event) => callback((event as CustomEvent).detail));
      };
      if (def.registerAfterLoadMs === undefined) announce();
      else window.addEventListener("load", () => setTimeout(announce, def.registerAfterLoadMs));
    }
  }, wallets);
}

export const walletHandle = (page: Page, id: string) =>
  page.evaluate((key) => {
    const h = (window as unknown as FakeWindow).__fakeWallets[key];
    return { calls: h.calls, connectInputs: h.connectInputs };
  }, id);
export const unregisterWallet = (page: Page, id: string) => page.evaluate((key) => (window as unknown as FakeWindow).__fakeWallets[key].unregister?.(), id);
