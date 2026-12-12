"use client";

import { useEffect, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";
import { isSolanaAddress } from "@/lib/sellable";

// Wallet Standard: Phantom, Solflare, Backpack and others announce themselves
// to the page. We only ever ask to connect (read the public address).

type Account = { address: string; chains?: readonly string[] };
type ConnectFeature = { connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly Account[] }> };

const isSolana = (w: Wallet) => w.chains.some((c) => c.startsWith("solana:")) && "standard:connect" in w.features;

export function useWallets() {
  const [wallets, setWallets] = useState<readonly Wallet[]>([]);

  useEffect(() => {
    const api = getWallets();
    const refresh = () => setWallets(api.get().filter(isSolana));
    refresh();
    const offRegister = api.on("register", refresh);
    const offUnregister = api.on("unregister", refresh);
    return () => {
      offRegister();
      offUnregister();
    };
  }, []);

  async function connect(wallet: Wallet): Promise<string | null> {
    const feature = wallet.features["standard:connect"] as ConnectFeature;
    const res = await feature.connect();
    // Multi-chain wallets can return accounts for other chains too: take the Solana one.
    const accounts: readonly Account[] = res.accounts.length ? res.accounts : wallet.accounts;
    const pick =
      accounts.find((a) => a.chains?.some((c) => c.startsWith("solana:")) && isSolanaAddress(a.address)) ??
      accounts.find((a) => isSolanaAddress(a.address));
    return pick?.address ?? null;
  }

  return { wallets, connect };
}
