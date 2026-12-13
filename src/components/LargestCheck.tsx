"use client";

import { useRef, useState } from "react";
import { formatUsd, type Holding } from "@/lib/sellable";
import type { QuoteResult } from "@/lib/quote";

const MAX = 5;
/** Jupiter's keyless tier allows about one quote every two seconds, so the checks are spaced out. */
const GAP_MS = 2200;

interface Progress {
  state: "idle" | "running" | "done";
  asked: number;
  /** Holdings Jupiter answered for: a quote, or a plain "no buyer". */
  answered: number;
  /** Of those, how many found no buyer. They count as $0. */
  noBuyer: number;
  quoteUsd: number;
  estimateUsd: number;
  paperUsd: number;
}

const START: Progress = { state: "idle", asked: 0, answered: 0, noBuyer: 0, quoteUsd: 0, estimateUsd: 0, paperUsd: 0 };

/**
 * One tap to check the estimate for the wallet as a whole: asks Jupiter for a live quote on each of
 * the largest holdings and puts the total next to their paper value and the estimate for the same holdings.
 * `holdings` must be sorted largest first.
 */
export default function LargestCheck({ holdings }: { holdings: Holding[] }) {
  // Everything with a paper value is fair game, including tokens the estimate puts at $0: a live "no buyer"
  // is the point there. Tokens the chain itself blocks are left out, because a quote can't see that.
  const targets = holdings.filter((h) => h.paperUsd >= 1 && h.verdict !== "blocked").slice(0, MAX);
  const [p, setP] = useState<Progress>(START);
  const runId = useRef(0);
  if (targets.length < 2) return null; // with one holding, the button on its own row does the same job

  async function start() {
    const id = ++runId.current;
    const next: Progress = { ...START, state: "running" };
    setP(next);
    for (let i = 0; i < targets.length; i++) {
      const h = targets[i];
      let result: QuoteResult | null = null;
      try {
        const res = await fetch(`/api/quote?mint=${h.mint}&amount=${h.amount * (1 - (h.frozenShare ?? 0))}`);
        result = (await res.json()) as QuoteResult;
      } catch {
        result = null;
      }
      if (id !== runId.current) return;
      next.asked = i + 1;
      const quoted = result?.ok && result.outUsd !== undefined;
      if (quoted || result?.noBuyer) {
        next.answered += 1;
        if (!quoted) next.noBuyer += 1;
        next.quoteUsd += quoted ? (result?.outUsd ?? 0) : 0;
        next.estimateUsd += h.sellableUsd;
        next.paperUsd += h.paperUsd;
      }
      if (i === targets.length - 1) next.state = "done";
      setP({ ...next });
      if (i < targets.length - 1) await new Promise((r) => setTimeout(r, GAP_MS));
    }
  }

  const missed = p.asked - p.answered;
  return (
    <div className="mt-3 text-sm" aria-live="polite">
      {/* The button stays in place while the check runs, so keyboard focus is not lost. */}
      <button
        type="button"
        onClick={() => {
          if (p.state !== "running") void start();
        }}
        aria-disabled={p.state === "running"}
        className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:border-white/40 aria-disabled:opacity-60 pointer-coarse:min-h-10"
      >
        {p.state === "running" ? "Checking…" : p.state === "done" ? "Check again" : `Check the ${targets.length} largest holdings with live quotes`}
      </button>
      {p.state === "running" && (
        <p className="mt-2 text-white/75">
          Asking Jupiter for live quotes: {p.asked} of {targets.length} done…
        </p>
      )}
      {p.state === "done" && p.answered > 0 && (
        <p className="mt-2 text-white/85">
          Live quotes for {missed > 0 ? `${p.answered} of the ${p.asked}` : `the ${p.answered}`} largest holdings add up to{" "}
          <span className="font-semibold tabular-nums">{formatUsd(p.quoteUsd)}</span>, against a paper value of {formatUsd(p.paperUsd)}. The
          estimate for the same {missed > 0 ? `${p.answered} holding${p.answered === 1 ? "" : "s"}` : "holdings"} is{" "}
          <span className="font-semibold tabular-nums">{formatUsd(p.estimateUsd)}</span>.
          {p.noBuyer > 0 && ` Jupiter found no buyer for ${p.noBuyer} of them, counted as $0.`}
          {missed > 0 && ` ${missed} could not be quoted right now.`}
        </p>
      )}
      {p.state === "done" && p.answered === 0 && (
        <p className="mt-2 text-white/75">Couldn&apos;t get live quotes right now. That says nothing about these tokens. Try again in a moment.</p>
      )}
      {p.state !== "idle" && (
        <p className="mt-2 text-xs text-white/55">
          A live quote asks Jupiter, a service that searches Solana&apos;s exchanges, what an amount would sell for right now. Nothing is
          sold.
        </p>
      )}
    </div>
  );
}
