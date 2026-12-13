"use client";

import { useRef, useState } from "react";
import { almostNoMarket, estimateSellable, formatUsd, type Holding } from "@/lib/sellable";
import type { QuoteResult } from "@/lib/quote";
import { jupiterSellLink } from "@/lib/links";

const STEPS = [0.25, 0.5, 1];
const UNAVAILABLE = "Couldn't get a live quote right now. That says nothing about this token. Try again in a moment.";

/** How a live quote compares with the estimate for the same amount, in a few words. */
function against(quoteUsd: number, estimateUsd: number): string {
  const gap = quoteUsd - estimateUsd;
  if (Math.abs(gap) < 0.005 || Math.abs(gap) < estimateUsd * 0.005) return "About the same as the estimate.";
  return `That is ${formatUsd(Math.abs(gap))} ${gap > 0 ? "more" : "less"} than the estimate.`;
}

/** "What if I sold only part of it?" plus an on-demand live quote to check the estimate against. */
export default function SellSize({ h }: { h: Holding }) {
  const [share, setShare] = useState(1);
  const [quote, setQuote] = useState<{ share: number; state: "loading" | "done"; result?: QuoteResult } | null>(null);
  const asked = useRef(0);
  // Nothing to size up when there is no price, or when the chain itself stops a sale.
  if (h.paperUsd <= 0 || h.verdict === "blocked") return null;

  // Only the part of the balance that isn't frozen can be sold, and the token's own transfer fee comes off it.
  const free = 1 - (h.frozenShare ?? 0);
  const afterFee = 1 - (h.transferFeeShare ?? 0);
  const paper = h.paperUsd * free * share;
  const out = estimateSellable(paper * afterFee, h.liquidityUsd);
  const lost = Math.max(paper - out, 0);
  const current = quote && quote.share === share ? quote : null;
  // Where a sale could actually be made. Not offered when the estimate says there is nobody, or almost nobody, to sell to.
  const sellLink = h.verdict === "none" || almostNoMarket(h) ? null : jupiterSellLink(h.mint);

  async function check() {
    if (current?.state === "loading") return;
    const id = ++asked.current; // a later request makes this answer irrelevant, however late it arrives
    setQuote({ share, state: "loading" });
    let result: QuoteResult;
    try {
      const res = await fetch(`/api/quote?mint=${h.mint}&amount=${h.amount * free * share}`);
      result = (await res.json()) as QuoteResult;
    } catch {
      result = { ok: false, reason: UNAVAILABLE };
    }
    // An answer that is not a quote result (no yes or no, or a yes without an amount) says nothing about the token.
    if (typeof result?.ok !== "boolean" || (result.ok && typeof result.outUsd !== "number")) result = { ok: false, reason: UNAVAILABLE };
    if (id !== asked.current) return;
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
            className={`rounded-lg px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-10 ${share === f ? "bg-white text-black" : "border border-white/15 text-white hover:border-white/40"}`}
          >
            {f === 1 ? "All" : `${f * 100}%`}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-white/85">
        Estimate: about <span className="font-semibold tabular-nums">{formatUsd(out)}</span> for {formatUsd(paper)} on paper
        {out === 0
          ? ". Its trading pools hold almost nothing, so there is no one to sell this to."
          : lost >= 0.01
            ? `. Roughly ${formatUsd(lost)} is lost because a sale this size pushes the price down${afterFee < 1 ? " and the token takes its fee" : ""}.`
            : ", almost nothing lost."}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
        <button
          type="button"
          onClick={() => void check()}
          aria-disabled={current?.state === "loading"}
          className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-300 aria-disabled:opacity-60 pointer-coarse:min-h-10"
        >
          {current?.state === "loading" ? "Asking…" : "Check a live quote"}
        </button>
        {current?.state === "done" && current.result?.ok && current.result.outUsd !== undefined && (
          <span className="text-white/85">
            Live quote: <span className="font-semibold tabular-nums">{formatUsd(current.result.outUsd)}</span>{" "}
            <span className="text-xs text-white/50">
              {current.result.router === "none needed" ? "(USDC is already dollars)" : "via Jupiter, right now."}
            </span>
            {current.result.router !== "none needed" && <> {against(current.result.outUsd, out)}</>}
          </span>
        )}
        {current?.state === "done" && !current.result?.ok && <span className="text-white/70">{current.result?.reason ?? UNAVAILABLE}</span>}
      </div>
      <p className="mt-2 text-xs text-white/55">
        A live quote asks Jupiter, a service that searches Solana&apos;s exchanges, what this amount would sell for right now. Nothing is
        sold.
      </p>
      {sellLink && (
        <p className="mt-2 text-xs text-white/55">
          To sell it:{" "}
          <a href={sellLink} target="_blank" rel="noopener noreferrer" className="inline-block py-1 text-white underline underline-offset-2">
            open this token on Jupiter
          </a>
          . You choose the amount and approve the sale there, in your own wallet. Nothing is sold from this page.
        </p>
      )}
    </div>
  );
}
