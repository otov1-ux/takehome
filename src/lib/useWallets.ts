"use client";

import { useEffect, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";

// Wallet Standard: Phantom, Solflare, Backpack and others announce themselves
// to the page. We only ever ask to connect (read the public address).

type ConnectFeature = { connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly { address: string }[] }> };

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
    return res.accounts[0]?.address ?? wallet.accounts[0]?.address ?? null;
  }

  return { wallets, connect };
}
