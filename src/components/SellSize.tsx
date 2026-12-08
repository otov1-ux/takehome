"use client";

import { useState } from "react";
import { estimateSellable, formatUsd, type Holding } from "@/lib/sellable";
import type { QuoteResult } from "@/lib/quote";

const STEPS = [0.25, 0.5, 1];

/** "What if I sold only part of it?" plus an on-demand live quote to check the estimate against. */
export default function SellSize({ h }: { h: Holding }) {
  const [share, setShare] = useState(1);
  const [quote, setQuote] = useState<{ share: number; state: "loading" | "done"; result?: QuoteResult } | null>(null);
  if (h.paperUsd <= 0) return null;

  const paper = h.paperUsd * share;
  const out = estimateSellable(paper, h.liquidityUsd);
  const lost = Math.max(paper - out, 0);
  const current = quote && quote.share === share ? quote : null;

  async function check() {
    setQuote({ share, state: "loading" });
    let result: QuoteResult;
    try {
      const res = await fetch(`/api/quote?mint=${h.mint}&amount=${h.amount * share}`);
      result = (await res.json()) as QuoteResult;
    } catch {
      result = { ok: false, reason: "Couldn't reach the quote service." };
    }
    setQuote({ share, state: "done", result });
  }

  return (
    <div className="mt-3 rounded-lg bg-white/5 p-3">
      <p className="text-xs text-white/60">If you sold this much of it at once:</p>
      <div className="mt-2 flex gap-2" role="group" aria-label="Share of this holding to sell">
        {STEPS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={share === f}
            onClick={() => setShare(f)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${share === f ? "bg-white text-black" : "border border-white/15 text-white hover:border-white/40"}`}
          >
            {f === 1 ? "All" : `${f * 100}%`}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-white/85">
        Estimate: about <span className="font-semibold tabular-nums">{formatUsd(out)}</span> for {formatUsd(paper)} on paper
        {lost >= 0.01 ? `, roughly ${formatUsd(lost)} lost to price impact.` : ", almost nothing lost."}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
        <button
          type="button"
          onClick={() => void check()}
          disabled={current?.state === "loading"}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:border-white/40 disabled:opacity-60"
        >
          {current?.state === "loading" ? "Asking…" : "Check a live quote"}
        </button>
        {current?.state === "done" && current.result?.ok && current.result.outUsd !== undefined && (
          <span className="text-white/85">
            Live quote: <span className="font-semibold tabular-nums">{formatUsd(current.result.outUsd)}</span>{" "}
            <span className="text-xs text-white/50">via Jupiter, right now</span>
          </span>
        )}
        {current?.state === "done" && !current.result?.ok && <span className="text-white/70">{current.result?.reason ?? "No quote."}</span>}
      </div>
    </div>
  );
}
