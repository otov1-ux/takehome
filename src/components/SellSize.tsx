"use client";

import { useState } from "react";
import { estimateSellable, formatUsd, type Holding } from "@/lib/sellable";

const STEPS = [0.25, 0.5, 1];

/** "What if I sold only part of it?" Smaller sales move the price less. */
export default function SellSize({ h }: { h: Holding }) {
  const [share, setShare] = useState(1);
  if (h.paperUsd <= 0 || h.verdict === "none") return null;

  const paper = h.paperUsd * share;
  const out = estimateSellable(paper, h.liquidityUsd);
  const lost = Math.max(paper - out, 0);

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
        About <span className="font-semibold tabular-nums">{formatUsd(out)}</span> for {formatUsd(paper)} on paper
        {lost >= 0.01 ? `, roughly ${formatUsd(lost)} lost to price impact.` : ", almost nothing lost."}
      </p>
    </div>
  );
}
