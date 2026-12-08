"use client";

import { useEffect, useRef, useState } from "react";
import { useWallets } from "@/lib/useWallets";
import { formatUsd, isSolanaAddress, type Holding, type Summary } from "@/lib/sellable";
import Row from "./Row";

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

// Public mainnet wallets picked on 8 Dec 2026 from recent buyers in small trending pools.
const EXAMPLES = [
  { label: "Example: active trader", address: "Hw7y1cj6MwnkuguZro4QaGX3XGiMw57aufPceP46tkhr" },
  { label: "Example: a token with a fake price", address: "31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX" },
];

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function headline(s: Summary): string {
  if (s.paperUsd === 0) return "Nothing in this wallet has a market price right now.";
  const pct = Math.round(s.keepRatio * 100);
  const gap = s.paperUsd - s.sellableUsd;
  const dead = s.counts.none > 0 ? ` ${s.counts.none} token${s.counts.none === 1 ? " has" : "s have"} no market at all.` : "";
  if (pct >= 99) return `Nearly all of the priced value here could be sold at today's prices.${dead}`;
  return `About ${pct}% of what this wallet shows could be sold today. Roughly ${formatUsd(gap)} of it is not really there: the markets are too thin, or missing.${dead}`;
}

export default function Scanner({ initialAddress = "" }: { initialAddress?: string }) {
  const { wallets, connect } = useWallets();
  const [address, setAddress] = useState(initialAddress);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  // A shared link carries the address as ?a=...; check it once on arrival.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initialAddress && isSolanaAddress(initialAddress)) void scan(initialAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  async function copyLink() {
    if (!result) return;
    const url = `${window.location.origin}/?a=${result.address}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  async function scan(addr: string) {
    const a = addr.trim();
    if (!isSolanaAddress(a)) {
      setState("error");
      setError("That doesn't look like a Solana wallet address.");
      return;
    }
    setState("loading");
    setError("");
    setOpen(null);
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
  // Tokens that show a price but can't be sold stay in the main list: they are the point.
  const isDead = (h: Holding) => h.verdict === "none" && h.paperUsd === 0;
  const live = result?.holdings.filter((h) => !isDead(h)) ?? [];
  const dead = result?.holdings.filter(isDead) ?? [];
  const toggle = (mint: string) => setOpen(open === mint ? null : mint);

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
          autoCapitalize="off"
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
        {wallets.map((w, i) => (
          <button
            key={w.name}
            type="button"
            onClick={() => void onConnect(i)}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-white hover:border-white/40"
          >
            Connect {w.name}
          </button>
        ))}
        {EXAMPLES.map((ex) => (
          <button
            key={ex.address}
            type="button"
            onClick={() => {
              setAddress(ex.address);
              void scan(ex.address);
            }}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-white hover:border-white/40"
          >
            {ex.label}
          </button>
        ))}
        {wallets.length === 0 && <span>No wallet needed: any public address works.</span>}
      </div>

      {state === "error" && (
        <p role="alert" className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      {state === "loading" && (
        <div role="status" className="mt-6 animate-pulse space-y-3">
          <span className="sr-only">Reading the wallet and pricing its tokens…</span>
          <div className="h-32 rounded-2xl bg-white/5" />
          <div className="h-14 rounded-xl bg-white/5" />
          <div className="h-14 rounded-xl bg-white/5" />
        </div>
      )}

      {state === "done" && result && s && (
        <section className="mt-6" aria-live="polite">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs uppercase tracking-wide text-white/50">Wallet {short(result.address)}</p>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-white hover:border-white/40"
              >
                {copied ? "Link copied" : "Copy link to this check"}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-white/60">Paper value</p>
                <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{formatUsd(s.paperUsd)}</p>
              </div>
              <div>
                <p className="text-sm text-white/60">Sellable now (est.)</p>
                <p className="text-2xl font-semibold tabular-nums text-emerald-300 sm:text-3xl">{formatUsd(s.sellableUsd)}</p>
              </div>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 text-sm text-white/75">{headline(s)}</p>
          </div>

          {result.holdings.length === 0 && <p className="mt-4 text-sm text-white/60">This wallet holds no tokens.</p>}

          {live.length > 0 && (
            <ul className="mt-4 space-y-2">
              {live.map((h) => (
                <Row key={h.mint} h={h} open={open === h.mint} onToggle={() => toggle(h.mint)} />
              ))}
            </ul>
          )}

          {dead.length > 0 && (
            <details className="mt-4 rounded-xl border border-white/10">
              <summary className="cursor-pointer px-4 py-3 text-sm text-white/75">
                {dead.length} token{dead.length === 1 ? "" : "s"} with no price and no market, counted as $0
              </summary>
              <ul className="space-y-2 px-2 pb-2">
                {dead.map((h) => (
                  <Row key={h.mint} h={h} open={open === h.mint} onToggle={() => toggle(h.mint)} />
                ))}
              </ul>
            </details>
          )}

          <details className="mt-4 text-xs text-white/60">
            <summary className="cursor-pointer">How is &quot;sellable&quot; worked out?</summary>
            <p className="mt-2">
              For each token we take its total pool liquidity and estimate how far the price would fall if this wallet sold everything at
              once. The model is tuned against live swap quotes to err on the cautious side. A token that traded less in 24 hours than the
              wallet holds is marked thin whatever its pool size. It is an estimate, not a quote: open a token and use &quot;Check a live
              quote&quot; to compare.
            </p>
          </details>

          <p className="mt-3 text-xs text-white/50">
            {result.tokensFound > result.tokensShown && `Priced ${result.tokensShown} of the ${result.tokensFound} tokens in this wallet. `}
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
