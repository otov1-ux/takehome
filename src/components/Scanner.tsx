"use client";

import { useState } from "react";
import { useWallets } from "@/lib/useWallets";
import { formatUsd, isSolanaAddress, type Holding, type Summary, type Verdict } from "@/lib/sellable";

interface ScanResult {
  address: string;
  summary: Summary;
  holdings: Holding[];
  tokensFound: number;
  tokensShown: number;
  emptyAccounts: number;
  nftLike: number;
  dataMode: "keyed" | "keyless";
  asOf: string;
}

const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  easy: { label: "Easy to sell", cls: "bg-emerald-500/15 text-emerald-300" },
  thin: { label: "Thin market", cls: "bg-amber-500/15 text-amber-300" },
  hard: { label: "Hard to sell", cls: "bg-orange-500/15 text-orange-300" },
  none: { label: "No market", cls: "bg-rose-500/15 text-rose-300" },
};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export default function Scanner() {
  const { wallets, connect } = useWallets();
  const [address, setAddress] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function scan(addr: string) {
    const a = addr.trim();
    if (!isSolanaAddress(a)) {
      setState("error");
      setError("That doesn't look like a Solana wallet address.");
      return;
    }
    setState("loading");
    setError("");
    try {
      const res = await fetch(`/api/scan?address=${a}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
      setResult(json as ScanResult);
      setState("done");
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  async function onConnect(i: number) {
    try {
      const a = await connect(wallets[i]);
      if (a) {
        setAddress(a);
        await scan(a);
      }
    } catch {
      setState("error");
      setError("The wallet didn't connect. Nothing was changed.");
    }
  }

  const s = result?.summary;
  const pct = s ? Math.round(s.keepRatio * 100) : 0;

  return (
    <div className="w-full">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void scan(address);
        }}
      >
        <label htmlFor="addr" className="sr-only">
          Solana wallet address
        </label>
        <input
          id="addr"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Paste a Solana wallet address"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-mono text-sm outline-none placeholder:text-white/40 focus:border-white/40"
        />
        <button
          type="submit"
          disabled={state === "loading"}
          className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black disabled:opacity-60"
        >
          {state === "loading" ? "Checking…" : "Check wallet"}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/60">
        {wallets.length === 0 ? (
          <span>No wallet detected in this browser. Pasting an address works without one.</span>
        ) : (
          wallets.map((w, i) => (
            <button
              key={w.name}
              type="button"
              onClick={() => void onConnect(i)}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-white hover:border-white/40"
            >
              Connect {w.name}
            </button>
          ))
        )}
      </div>

      {state === "error" && (
        <p role="alert" className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      {state === "loading" && (
        <div aria-live="polite" className="mt-6 animate-pulse space-y-3">
          <div className="h-28 rounded-2xl bg-white/5" />
          <div className="h-14 rounded-xl bg-white/5" />
          <div className="h-14 rounded-xl bg-white/5" />
        </div>
      )}

      {state === "done" && result && s && (
        <section className="mt-6" aria-live="polite">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase tracking-wide text-white/50">Wallet {short(result.address)}</p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-white/60">Paper value</p>
                <p className="text-2xl font-semibold sm:text-3xl">{formatUsd(s.paperUsd)}</p>
              </div>
              <div>
                <p className="text-sm text-white/60">Sellable now (est.)</p>
                <p className="text-2xl font-semibold text-emerald-300 sm:text-3xl">{formatUsd(s.sellableUsd)}</p>
              </div>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 text-sm text-white/70">
              {s.paperUsd === 0
                ? "Nothing with a market price in this wallet."
                : `About ${pct}% of what this wallet shows could be sold at today's prices. The rest would be lost to thin markets or has no market at all.`}
            </p>
          </div>

          {result.holdings.length === 0 ? (
            <p className="mt-4 text-sm text-white/60">This wallet holds no tokens.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {result.holdings.map((h) => (
                <li key={h.mint} className="rounded-xl border border-white/10 bg-white/[0.03]">
                  <button
                    type="button"
                    aria-expanded={open === h.mint}
                    onClick={() => setOpen(open === h.mint ? null : h.mint)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{h.symbol}</span>
                      <span className="block truncate text-xs text-white/50">{h.name}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-sm">{formatUsd(h.sellableUsd)}</span>
                      <span className="block text-xs text-white/50">of {formatUsd(h.paperUsd)}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${VERDICT[h.verdict].cls}`}>
                      {VERDICT[h.verdict].label}
                    </span>
                  </button>
                  {open === h.mint && (
                    <div className="border-t border-white/10 px-4 py-3 text-sm text-white/75">
                      <ul className="list-disc space-y-1 pl-5">
                        {h.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-white/55">
                        <dt>Balance</dt>
                        <dd className="text-right">{h.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })}</dd>
                        <dt>Price</dt>
                        <dd className="text-right">{h.priceUsd === null ? "none" : `$${h.priceUsd.toPrecision(4)}`}</dd>
                        <dt>Pool liquidity</dt>
                        <dd className="text-right">{h.liquidityUsd === null ? "none" : formatUsd(h.liquidityUsd)}</dd>
                        <dt>24h volume</dt>
                        <dd className="text-right">{h.volume24hUsd === null ? "none" : formatUsd(h.volume24hUsd)}</dd>
                      </dl>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <p className="mt-4 text-xs text-white/50">
            {result.tokensFound > result.tokensShown && `Showing ${result.tokensShown} of ${result.tokensFound} tokens. `}
            Sellable value is an estimate from each token&apos;s pool liquidity, not a quote. Balances read from Solana mainnet at{" "}
            {new Date(result.asOf).toLocaleTimeString()}.
          </p>
        </section>
      )}

      <p className="mt-8 text-xs text-white/60">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          Data by Coingecko API
        </a>
      </p>
    </div>
  );
}
