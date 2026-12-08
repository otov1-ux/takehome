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

function Icon({ h }: { h: Holding }) {
  const [broken, setBroken] = useState(false);
  if (!h.image || broken) {
    return (
      <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white/70">
        {h.symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?"}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- token icons come from many third-party hosts
    <img
      src={h.image}
      alt=""
      width={36}
      height={36}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="h-9 w-9 shrink-0 rounded-full bg-white/10 object-cover"
    />
  );
}

function Row({ h, open, onToggle }: { h: Holding; open: boolean; onToggle: () => void }) {
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 px-3 py-3 text-left sm:px-4">
        <Icon h={h} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{h.symbol}</span>
          <span className="block truncate text-xs text-white/50">{h.name}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm tabular-nums">{formatUsd(h.sellableUsd)}</span>
          <span className="block text-xs tabular-nums text-white/50">of {formatUsd(h.paperUsd)}</span>
        </span>
        <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium min-[420px]:inline ${VERDICT[h.verdict].cls}`}>
          {VERDICT[h.verdict].label}
        </span>
      </button>
      {open && (
        <div className="border-t border-white/10 px-4 py-3 text-sm text-white/75">
          <p className={`mb-2 inline-block rounded-full px-2.5 py-1 text-xs font-medium min-[420px]:hidden ${VERDICT[h.verdict].cls}`}>
            {VERDICT[h.verdict].label}
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {h.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-white/55">
            <dt>Balance</dt>
            <dd className="text-right tabular-nums">{h.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })}</dd>
            <dt>Price</dt>
            <dd className="text-right tabular-nums">{h.priceUsd === null ? "none" : `$${h.priceUsd.toPrecision(4)}`}</dd>
            <dt>Pool liquidity</dt>
            <dd className="text-right tabular-nums">{h.liquidityUsd === null ? "none" : formatUsd(h.liquidityUsd)}</dd>
            <dt>24h volume</dt>
            <dd className="text-right tabular-nums">{h.volume24hUsd === null ? "none" : formatUsd(h.volume24hUsd)}</dd>
          </dl>
          <p className="mt-3 break-all font-mono text-[11px] text-white/35">{h.mint}</p>
        </div>
      )}
    </li>
  );
}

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
            <p className="text-xs uppercase tracking-wide text-white/50">Wallet {short(result.address)}</p>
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
              once (a constant-product model). A token that traded less in 24 hours than the wallet holds is marked thin whatever its pool
              size. It is an estimate, not a quote: real routes can do better or worse.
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
