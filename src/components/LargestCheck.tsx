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
  quoted: number;
  quoteUsd: number;
  estimateUsd: number;
  paperUsd: number;
}

const START: Progress = { state: "idle", asked: 0, quoted: 0, quoteUsd: 0, estimateUsd: 0, paperUsd: 0 };

/**
 * One tap to check the estimate for the wallet as a whole: asks Jupiter for a live quote on each of
 * the largest holdings that have a market, and puts the total next to the estimate for the same holdings.
 * `holdings` must be sorted largest first.
 */
export default function LargestCheck({ holdings }: { holdings: Holding[] }) {
  const targets = holdings.filter((h) => (h.verdict === "easy" || h.verdict === "thin" || h.verdict === "hard") && h.paperUsd >= 1).slice(0, MAX);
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
      if (result?.ok && result.outUsd !== undefined) {
        next.quoted += 1;
        next.quoteUsd += result.outUsd;
        next.estimateUsd += h.sellableUsd;
        next.paperUsd += h.paperUsd;
      }
      if (i === targets.length - 1) next.state = "done";
      setP({ ...next });
      if (i < targets.length - 1) await new Promise((r) => setTimeout(r, GAP_MS));
    }
  }

  const missed = p.asked - p.quoted;
  return (
    <div className="mt-3 text-sm" aria-live="polite">
      {p.state !== "running" && (
        <button
          type="button"
          onClick={() => void start()}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:border-white/40"
        >
          {p.state === "done" ? "Check again" : `Check the ${targets.length} largest holdings with live quotes`}
        </button>
      )}
      {p.state === "running" && (
        <p className="text-white/75">
          Asking Jupiter for live quotes: {p.asked} of {targets.length} done…
        </p>
      )}
      {p.state === "done" && p.quoted > 0 && (
        <p className="mt-2 text-white/85">
          Live quotes for {missed > 0 ? `${p.quoted} of the ${p.asked}` : `the ${p.quoted}`} largest holdings add up to{" "}
          <span className="font-semibold tabular-nums">{formatUsd(p.quoteUsd)}</span>. The estimate for the same {missed > 0 ? p.quoted : "holdings"} is{" "}
          <span className="font-semibold tabular-nums">{formatUsd(p.estimateUsd)}</span>, on a paper value of {formatUsd(p.paperUsd)}.
          {missed > 0 && ` ${missed} could not be quoted right now.`}
        </p>
      )}
      {p.state === "done" && p.quoted === 0 && (
        <p className="mt-2 text-white/75">Couldn&apos;t get live quotes right now. That says nothing about these tokens. Try again in a moment.</p>
      )}
    </div>
  );
}
