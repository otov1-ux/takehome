"use client";

import { useState } from "react";
import { formatUsd, type Holding, type Verdict } from "@/lib/sellable";
import SellSize from "./SellSize";

const VERDICT: Record<Verdict, { label: string; cls: string; dot: string }> = {
  easy: { label: "Easy to sell", cls: "bg-emerald-500/15 text-emerald-300", dot: "bg-emerald-400" },
  thin: { label: "Thin market", cls: "bg-amber-500/15 text-amber-300", dot: "bg-amber-400" },
  hard: { label: "Hard to sell", cls: "bg-orange-500/15 text-orange-300", dot: "bg-orange-400" },
  none: { label: "No market", cls: "bg-rose-500/15 text-rose-300", dot: "bg-rose-400" },
};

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

export default function Row({ h, open, onToggle }: { h: Holding; open: boolean; onToggle: () => void }) {
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 px-3 py-3 text-left sm:px-4">
        <Icon h={h} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-medium">
            <span className="truncate">{h.symbol}</span>
            <span className={`h-2 w-2 shrink-0 rounded-full min-[420px]:hidden ${VERDICT[h.verdict].dot}`} title={VERDICT[h.verdict].label} />
            <span className="sr-only min-[420px]:hidden">{VERDICT[h.verdict].label}</span>
          </span>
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
          <SellSize h={h} />
          <p className="mt-3 break-all font-mono text-[11px] text-white/35">{h.mint}</p>
        </div>
      )}
    </li>
  );
}
