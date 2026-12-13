"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWallets } from "@/lib/useWallets";
import { formatUsd, isSolanaAddress, type Holding, type Summary } from "@/lib/sellable";
import { APP_NAME } from "@/lib/brand";
import { phantomBrowseLink } from "@/lib/links";
import { EXAMPLES } from "@/lib/examples";
import { readAddressInput } from "@/lib/input";
import { applyFlags, blockedReasons, isFlagged, summaryWords, type Flags } from "@/lib/summary";
import { sinceWords } from "@/lib/recent";
import { forgetChecks, readRecent, rememberCheck, useRecent } from "@/lib/useRecent";
import Row from "./Row";
import LargestCheck from "./LargestCheck";

interface ScanResult {
  address: string;
  summary: Summary;
  holdings: Holding[];
  tokensFound: number;
  tokensShown: number;
  emptyAccounts: number;
  nftLike: number;
  dataMode: "keyed" | "demo" | "keyless";
  asOf: string;
}

/** The parts of a token row that the screen reads without checking. */
function isHolding(v: unknown): v is Holding {
  if (typeof v !== "object" || v === null) return false;
  const h = v as Partial<Holding>;
  return (
    typeof h.mint === "string" &&
    typeof h.symbol === "string" &&
    typeof h.name === "string" &&
    typeof h.amount === "number" &&
    typeof h.paperUsd === "number" &&
    typeof h.sellableUsd === "number" &&
    typeof h.verdict === "string" &&
    Array.isArray(h.reasons)
  );
}

/** A 200 answer only counts as a result when it has the parts the screen is built from. */
function isScanResult(v: unknown): v is ScanResult {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Partial<ScanResult>;
  const summary = r.summary as Partial<Summary> | null | undefined;
  return (
    typeof r.address === "string" &&
    typeof summary === "object" &&
    summary !== null &&
    typeof summary.paperUsd === "number" &&
    typeof summary.sellableUsd === "number" &&
    typeof summary.keepRatio === "number" &&
    typeof summary.counts === "object" &&
    summary.counts !== null &&
    Array.isArray(r.holdings) &&
    r.holdings.every(isHolding) &&
    typeof r.asOf === "string"
  );
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
/** U+2060: no line break on either side of it. */
const WORD_JOINER = String.fromCharCode(0x2060);
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export default function Scanner({ initialAddress = "", siteUrl = "" }: { initialAddress?: string; siteUrl?: string }) {
  const { wallets, connect } = useWallets();
  const [address, setAddress] = useState(initialAddress);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");
  // Tokens that Coingecko's token info flagged as honeypots after the check (learnt when a row is opened).
  const [flags, setFlags] = useState<Flags>({});
  // One sentence about the last check of this wallet on this device, when there was one.
  const [since, setSince] = useState("");
  const recent = useRecent();
  const started = useRef(false);
  const runId = useRef(0);
  const connecting = useRef(false);
  const listRef = useRef<HTMLUListElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const onFlag = useCallback((mint: string, warning: string) => setFlags((f) => (f[mint] === warning ? f : { ...f, [mint]: warning })), []);

  // A shared link carries the address as ?a=...; check it once on arrival.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initialAddress && isSolanaAddress(initialAddress)) void scan(initialAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  // On a phone the form and the examples fill the screen, so a check would start and finish out of sight.
  // Bring the loading placeholder, and then the result, to where the eye is.
  useEffect(() => {
    if (state !== "loading" && state !== "done") return;
    const el = resultRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top >= 0 && top <= window.innerHeight * 0.5) return;
    // Straight there, without an animation: the page is not moving while someone starts to read it.
    el.scrollIntoView({ block: "start", behavior: "auto" });
  }, [state]);

  async function copyLink() {
    if (!result) return;
    const url = `${window.location.origin}/?a=${result.address}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setManualLink(url); // clipboard blocked: show the link so it can be copied by hand
    }
  }

  async function scan(addr: string) {
    // People paste explorer links and addresses with spaces or quotes around them: pick the address out.
    const read = readAddressInput(addr, isSolanaAddress);
    if (!read.ok) {
      runId.current += 1; // an answer still on its way belongs to an earlier check
      setState("error");
      setError(read.message);
      // No result is on screen any more, so the address bar must not link to the earlier one.
      window.history.replaceState(null, "", "/");
      return;
    }
    const a = read.address;
    setAddress(a); // show the address that is actually being checked
    const id = ++runId.current; // a newer check makes older answers irrelevant
    setState("loading");
    setError("");
    setOpen(null);
    setManualLink("");
    setFlags({});
    setSince("");
    let message = "";
    let data: ScanResult | null = null;
    try {
      const res = await fetch(`/api/scan?address=${a}`);
      let json: unknown = null;
      try {
        json = await res.json();
      } catch {
        message = "The server sent an answer we couldn't read. Try again in a moment.";
      }
      if (!message) {
        if (res.ok && isScanResult(json)) data = json;
        else if (res.ok) message = "The server sent an answer we couldn't read. Try again in a moment.";
        else message = (json as { error?: string } | null)?.error ?? "Something went wrong. Try again in a moment.";
      }
    } catch {
      message = `Couldn't reach ${APP_NAME}. Check your connection and try again.`;
    }
    if (id !== runId.current) return;
    if (data) {
      setResult(data);
      setState("done");
      // The address bar becomes a link to this result, so a reload or a copied URL shows it again.
      window.history.replaceState(null, "", `/?a=${a}`);
      // Kept in this browser only: the wallet goes on the "recent checks" list, with what it showed.
      const now = Date.now();
      setSince(sinceWords(readRecent().find((r) => r.address === a), now, formatUsd) ?? "");
      rememberCheck({ address: a, paperUsd: data.summary.paperUsd, sellableUsd: data.summary.sellableUsd, at: now });
    } else {
      setState("error");
      setError(message);
      // No result is on screen, so the address bar must not link to an earlier one.
      window.history.replaceState(null, "", "/");
    }
  }

  async function onConnect(i: number) {
    if (connecting.current) return; // one wallet prompt at a time
    connecting.current = true;
    try {
      const a = await connect(wallets[i]);
      if (a) {
        setAddress(a);
        await scan(a);
      } else {
        setState("error");
        setError("That wallet didn't share a Solana address.");
      }
    } catch {
      setState("error");
      setError("The wallet didn't connect. Nothing was changed.");
    } finally {
      connecting.current = false;
    }
  }

  // A token flagged after the check counts as $0 from then on, in the totals as in its row.
  const s = result ? applyFlags(result.summary, result.holdings, flags) : null;
  const words = result && s ? summaryWords(s, blockedReasons(result.holdings, flags), formatUsd(s.paperUsd - s.sellableUsd)) : "";
  const flaggedCount = result ? result.holdings.filter((h) => isFlagged(h, flags)).length : 0;
  const pct = s ? Math.round(s.keepRatio * 100) : 0;
  // Tokens that show a price but can't be sold stay in the main list: they are the point.
  // So do tokens the chain itself blocks, priced or not.
  const isDead = (h: Holding) => h.paperUsd < 0.005 && h.verdict !== "blocked";
  const busy = state === "loading";
  const capped = result ? result.tokensFound - result.tokensShown : 0;
  const live = result?.holdings.filter((h) => !isDead(h)) ?? [];
  const dead = result?.holdings.filter(isDead) ?? [];
  const toggle = (mint: string) => setOpen(open === mint ? null : mint);
  // From the summary sentence to the first token that can't be sold: open its row and bring it into view.
  function showBlocked() {
    const i = live.findIndex((h) => h.verdict === "blocked" || isFlagged(h, flags));
    if (i < 0) return;
    setOpen(live[i].mint);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A moment later, so the row is measured at its opened height.
    setTimeout(() => {
      const row = listRef.current?.children[i];
      row?.querySelector("button")?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    }, 60);
  }
  // Read out by screen readers: this element is always on the page, so changes to it are announced.
  const announcement =
    state === "loading"
      ? "Reading the wallet and pricing its tokens…"
      : state === "done" && s
        ? `Done. Paper value ${formatUsd(s.paperUsd)}. Sellable now, estimated: ${formatUsd(s.sellableUsd)}.`
        : "";

  return (
    <div className="w-full">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void scan(address);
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
          aria-invalid={state === "error"}
          aria-describedby={state === "error" ? "addr-error" : undefined}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-mono text-sm outline-none placeholder:text-white/50 focus:border-white/40"
        />
        <button
          type="submit"
          aria-disabled={busy}
          className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black aria-disabled:opacity-60"
        >
          {busy ? "Checking…" : "Check wallet"}
        </button>
      </form>

      {/* Right under the box it is about, so it is seen without scrolling. */}
      {state === "error" && (
        <p id="addr-error" role="alert" className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      {/* One per line on a phone, where the labels are too long to share a line anyway. */}
      <div className="mt-3 flex flex-col gap-2 text-sm text-white/60 sm:flex-row sm:flex-wrap sm:items-center">
        {wallets.map((w, i) => (
          <button
            key={`${w.name}-${i}`}
            type="button"
            aria-disabled={busy}
            onClick={() => {
              if (!busy) void onConnect(i);
            }}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-white hover:border-white/40 aria-disabled:opacity-60 pointer-coarse:min-h-10"
          >
            Connect {w.name}
          </button>
        ))}
        {EXAMPLES.map((ex) => (
          <button
            key={ex.address}
            type="button"
            aria-disabled={busy}
            onClick={() => {
              if (busy) return;
              setAddress(ex.address);
              void scan(ex.address);
            }}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-white hover:border-white/40 aria-disabled:opacity-60 pointer-coarse:min-h-10"
          >
            {ex.label}
          </button>
        ))}
        {/* Phones only, and after the examples: it leads to another app. */}
        {wallets.length === 0 && siteUrl.startsWith("https://") && (
          <a
            href={phantomBrowseLink(siteUrl)}
            className="hidden items-center justify-center rounded-lg border border-white/15 px-3 py-1.5 text-white hover:border-white/40 pointer-coarse:flex pointer-coarse:min-h-10"
          >
            Have Phantom? Open this page in it
          </a>
        )}
      </div>
      <p className="mt-2 text-xs text-white/60">
        New here? Tap an example. To check your own, paste your wallet&apos;s address (the wallet&apos;s, not a token&apos;s): in a
        wallet app it is under Receive. Nothing to connect, nothing to sign. The examples are real public wallets, chosen because
        they show the gap clearly.
      </p>

      {recent.length > 0 && (
        <div className="mt-4 text-sm text-white/60">
          <p className="text-xs">Your recent checks, kept on this device only:</p>
          <ul className="mt-2 flex flex-wrap items-center gap-2">
            {recent.map((r) => (
              <li key={r.address}>
                <button
                  type="button"
                  aria-disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    setAddress(r.address);
                    void scan(r.address);
                  }}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-left text-white hover:border-white/40 aria-disabled:opacity-60 pointer-coarse:min-h-10"
                >
                  <span className="font-mono">{short(r.address)}</span>{" "}
                  <span className="text-xs text-white/60">
                    {formatUsd(r.sellableUsd)} sellable of {formatUsd(r.paperUsd)}, {day(r.at)}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={forgetChecks} className="min-h-6 px-1 py-1 text-xs text-white underline underline-offset-2 pointer-coarse:min-h-10">
                Forget these
              </button>
            </li>
          </ul>
        </div>
      )}

      <p className="sr-only" role="status">
        {announcement}
      </p>

      <div ref={resultRef} className="scroll-mt-4">
        {state === "loading" && (
          <div aria-hidden="true" className="mt-6 animate-pulse space-y-3 motion-reduce:animate-none">
            <div className="h-32 rounded-2xl bg-white/5" />
            <div className="h-14 rounded-xl bg-white/5" />
            <div className="h-14 rounded-xl bg-white/5" />
          </div>
        )}

        {state === "done" && result && s && (
          <section className="mt-6" aria-label="Result">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-white/50">
                  <span className="uppercase tracking-wide">Wallet</span> <span className="font-mono">{short(result.address)}</span>
                </p>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-white hover:border-white/40 pointer-coarse:min-h-10"
                >
                  {copied ? "Link copied" : "Copy link to this check"}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-4 min-[360px]:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-sm text-white/60">Paper value</p>
                  <p className="break-words text-2xl font-semibold tabular-nums sm:text-3xl">{formatUsd(s.paperUsd)}</p>
                  <p className="text-xs text-white/55">last traded price × balance</p>
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-white/60">Sellable now (est.)</p>
                  <p className="break-words text-2xl font-semibold tabular-nums text-emerald-300 sm:text-3xl">{formatUsd(s.sellableUsd)}</p>
                  <p className="text-xs text-white/55">if sold today, all at once</p>
                </div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
                <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-3 text-sm text-white/75">
                {words}
                {s.counts.blocked > 0 && (
                  <>
                    {" "}
                    <button type="button" onClick={showBlocked} className="inline-block py-0.5 text-white underline underline-offset-2">
                      Show {s.counts.blocked === 1 ? "that token" : "those tokens"}
                    </button>
                  </>
                )}
              </p>
              {since && <p className="mt-2 text-sm text-white/60">{since}</p>}
              <p className="mt-3 text-sm text-white/75">
                Prices, market figures and holder figures: <Credit keyless={result.dataMode === "keyless"} />
              </p>
              {/* A flagged token is left out: a live quote can't see that it is a trap. */}
              <LargestCheck key={`${result.asOf}:${flaggedCount}`} holdings={flaggedCount > 0 ? result.holdings.filter((h) => !isFlagged(h, flags)) : result.holdings} />
              {capped > 0 && (
                <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                  This wallet holds {result.tokensFound.toLocaleString("en-US")} tokens and {result.tokensShown.toLocaleString("en-US")} could be
                  checked this time, so both totals may be too low. The tokens left out may include large ones, and ones that can&apos;t
                  be sold.
                </p>
              )}
              {manualLink && (
                <label className="mt-3 block text-xs text-white/60">
                  Copy this link:
                  <input
                    readOnly
                    value={manualLink}
                    onFocus={(e) => e.currentTarget.select()}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 font-mono text-xs text-white pointer-coarse:min-h-10"
                  />
                </label>
              )}
            </div>

            {result.holdings.length === 0 && (
              <p className="mt-4 text-sm text-white/60">No SOL or tokens found in this wallet. NFTs are not counted.</p>
            )}

            {live.length > 0 && (
              <ul ref={listRef} className="mt-4 space-y-2">
                {live.map((h) => (
                  <Row key={h.mint} h={h} open={open === h.mint} onToggle={() => toggle(h.mint)} flag={flags[h.mint] ?? null} onFlag={onFlag} />
                ))}
              </ul>
            )}

            {dead.length > 0 && (
              <details className="mt-4 rounded-xl border border-white/10">
                <summary className="cursor-pointer px-4 py-3 text-sm text-white/75">
                  {dead.length} token{dead.length === 1 ? "" : "s"} with no price, or worth less than a cent
                </summary>
                <ul className="space-y-2 px-2 pb-2">
                  {dead.map((h) => (
                    <Row key={h.mint} h={h} open={open === h.mint} onToggle={() => toggle(h.mint)} flag={flags[h.mint] ?? null} onFlag={onFlag} />
                  ))}
                </ul>
              </details>
            )}

            <details className="mt-4 text-xs text-white/60">
              <summary className="cursor-pointer py-1 pointer-coarse:py-3">How is &quot;sellable&quot; worked out?</summary>
              <p className="mt-2">
                For each token we look at how much of it sits in its trading pools and estimate how far the price would fall if this wallet
                sold everything at once. The estimate is tuned against live quotes to lean cautious on large holdings. On a few dollars
                in a small market a real sale has paid up to about a tenth less. It can still be wrong. A token that looks easy to sell
                but traded less in the last 24 hours than the wallet holds is marked Thin market. A token that is frozen in the wallet,
                built so it can&apos;t be moved, or flagged by Coingecko as a trap counts as $0. To check the estimate against the
                market, open a token and tap &quot;Check a live quote&quot;.
              </p>
            </details>

            <p className="mt-3 text-xs text-white/55">
              Sellable value is an estimate worked out from the size of each token&apos;s markets. It is not a live quote. Balances read
              from Solana at {new Date(result.asOf).toLocaleTimeString()}.
              {result.emptyAccounts > 0 &&
                ` This wallet also has ${result.emptyAccounts.toLocaleString("en-US")} empty token account${result.emptyAccounts === 1 ? "" : "s"}, left over from tokens it no longer holds; closing ${result.emptyAccounts === 1 ? "it" : "them"} would return about ${(result.emptyAccounts * 0.002).toFixed(3)} SOL that Solana holds as a deposit. Do that only in a wallet app you already trust.`}
              {result.nftLike > 0 &&
                (result.nftLike === 1
                  ? " 1 token that looks like a collectible (NFT) is not counted."
                  : ` ${result.nftLike.toLocaleString("en-US")} tokens that look like collectibles (NFTs) are not counted.`)}
            </p>
          </section>
        )}
      </div>

      {state !== "done" && (
        <p className="mt-8 text-sm text-white/70">
          <Credit keyless={false} roomy />
        </p>
      )}
    </div>
  );
}

/**
 * The data credit. With a key the data comes from Coingecko's API hosts. Without one it comes from
 * Coingecko's keyless onchain API, which is served by GeckoTerminal, so both are named.
 * The link's tag is built from the product name, which may one day hold a space.
 */
function Credit({ keyless, roomy = false }: { keyless: boolean; roomy?: boolean }) {
  // `roomy`: where the link stands on a line of its own, it gets a full-size touch target.
  const link = `inline-block py-0.5 underline underline-offset-2${roomy ? " pointer-coarse:py-2.5" : ""}`;
  return (
    <>
      <a
        href={`https://www.coingecko.com/en/api/?utm_source=${encodeURIComponent(APP_NAME.toLowerCase().replace(/ +/g, "-"))}&utm_medium=referral`}
        target="_blank"
        rel="noopener noreferrer"
        className={link}
      >
        Data by Coingecko API
      </a>
      {keyless && (
        <>
          {" "}
          {/* A word joiner on each side keeps the brackets on the same line as the link's first and last words.
              That only works if the link is an ordinary inline box, which may break inside, not an inline block. */}
          {`(${WORD_JOINER}`}
          <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer" className="py-1 underline underline-offset-2">
            on-chain data provided by GeckoTerminal
          </a>
          {`${WORD_JOINER})`}
        </>
      )}
    </>
  );
}
