"use client";

import { useEffect, useState } from "react";
import { formatAmount, formatPrice, formatUsd, type Holding, type Verdict } from "@/lib/sellable";
import SellSize from "./SellSize";

const VERDICT: Record<Verdict, { label: string; cls: string; text: string }> = {
  easy: { label: "Easy to sell", cls: "bg-emerald-500/15 text-emerald-300", text: "text-emerald-300" },
  thin: { label: "Thin market", cls: "bg-amber-500/15 text-amber-300", text: "text-amber-300" },
  hard: { label: "Hard to sell", cls: "bg-orange-500/15 text-orange-300", text: "text-orange-300" },
  none: { label: "No market", cls: "bg-rose-500/15 text-rose-300", text: "text-rose-300" },
  blocked: { label: "Can't sell", cls: "bg-red-500/25 text-red-200", text: "text-red-300" },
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

const SOL_MINT = "So11111111111111111111111111111111111111112";

/** Who holds the token and whether it is flagged as a honeypot. Asked for once, when the row is opened. */
function TokenFacts({ mint }: { mint: string }) {
  const [facts, setFacts] = useState<{ warning: string | null; lines: string[] } | "loading" | "none">("loading");
  useEffect(() => {
    let current = true;
    fetch(`/api/token?mint=${mint}`)
      .then((r) => r.json())
      .then((j: { ok?: boolean; warning?: string | null; lines?: unknown }) => {
        if (!current) return;
        const lines = Array.isArray(j.lines) ? j.lines.filter((l): l is string => typeof l === "string") : [];
        setFacts(j.ok ? { warning: typeof j.warning === "string" ? j.warning : null, lines } : "none");
      })
      .catch(() => {
        if (current) setFacts("none");
      });
    return () => {
      current = false;
    };
  }, [mint]);

  if (facts === "loading") return <p className="mt-3 text-xs text-white/55">Looking up who holds it…</p>;
  if (facts === "none" || (!facts.warning && facts.lines.length === 0)) return null;
  return (
    <div className="mt-3">
      {facts.warning && <p className="rounded-lg bg-red-500/20 px-3 py-2 font-medium text-red-100">{facts.warning}</p>}
      {facts.lines.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {facts.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Row({ h, open, onToggle }: { h: Holding; open: boolean; onToggle: () => void }) {
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 px-3 py-3 text-left sm:px-4">
        <Icon h={h} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{h.symbol}</span>
          <span className="block truncate text-xs text-white/50">{h.name}</span>
          {/* On narrow phones the verdict is written out here; wider screens get the chip on the right. */}
          <span className={`block text-xs font-medium min-[420px]:hidden ${VERDICT[h.verdict].text}`}>{VERDICT[h.verdict].label}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm tabular-nums">
            <span className="text-xs text-white/50">est. </span>
            {formatUsd(h.sellableUsd)}
          </span>
          <span className="block text-xs tabular-nums text-white/50">of {formatUsd(h.paperUsd)}</span>
        </span>
        <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium min-[420px]:inline ${VERDICT[h.verdict].cls}`}>
          {VERDICT[h.verdict].label}
        </span>
      </button>
      {open && (
        <div className="border-t border-white/10 px-4 py-3 text-sm text-white/75">
          <ul className="list-disc space-y-1 pl-5">
            {h.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {h.advice && <p className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-white/85">{h.advice}</p>}
          {h.mint !== SOL_MINT && <TokenFacts mint={h.mint} />}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-white/55">
            <dt>Balance</dt>
            <dd className="text-right tabular-nums">{formatAmount(h.amount)}</dd>
            <dt>Price</dt>
            <dd className="text-right tabular-nums">{h.priceUsd === null ? "none" : formatPrice(h.priceUsd)}</dd>
            <dt>In trading pools</dt>
            <dd className="text-right tabular-nums">{h.liquidityUsd === null ? "none" : formatUsd(h.liquidityUsd)}</dd>
            <dt>Traded in 24 hours</dt>
            <dd className="text-right tabular-nums">{h.volume24hUsd === null ? "none" : formatUsd(h.volume24hUsd)}</dd>
          </dl>
          <p className="mt-2 text-xs text-white/55">
            &quot;In trading pools&quot; is how much of this token sits in its markets, in dollars. The less there is, the more a sale
            pushes the price down.
          </p>
          <SellSize h={h} />
          <p className="mt-3 break-all text-xs text-white/55">
            Token address: <span className="font-mono">{h.mint}</span>
          </p>
        </div>
      )}
    </li>
  );
}
