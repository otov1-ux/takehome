import Scanner from "@/components/Scanner";
import { isSolanaAddress } from "@/lib/sellable";

export default async function Home({ searchParams }: { searchParams: Promise<{ a?: string | string[] }> }) {
  // A shared link carries the wallet address as ?a=...
  const { a } = await searchParams;
  const initialAddress = typeof a === "string" && isSolanaAddress(a.trim()) ? a.trim() : "";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10 sm:py-16">
      <p className="text-sm font-semibold tracking-wide text-emerald-300">Sellable</p>
      <h1 className="mt-3 text-3xl font-semibold leading-tight sm:text-5xl">How much of your wallet could you actually sell?</h1>
      <p className="mt-4 max-w-xl text-base text-white/70">
        Wallet apps value every token at its last price. For small tokens that number can be fiction. Paste a Solana address and see
        what it shows on paper next to what the market could really pay.
      </p>
      <div className="mt-8">
        <Scanner initialAddress={initialAddress} />
      </div>
      <section aria-labelledby="how" className="mt-14 border-t border-white/10 pt-8">
        <h2 id="how" className="text-sm font-semibold text-white/80">
          How it works
        </h2>
        <ol className="mt-4 grid gap-5 text-sm text-white/70 sm:grid-cols-3">
          <li>
            <p className="font-medium text-white">1. We read the wallet</p>
            <p className="mt-1">Balances come straight from Solana. Nothing is signed and nothing moves.</p>
          </li>
          <li>
            <p className="font-medium text-white">2. We look at each market</p>
            <p className="mt-1">For every token: its price, how much liquidity sits behind it, and how much it actually trades.</p>
          </li>
          <li>
            <p className="font-medium text-white">3. You see what is real</p>
            <p className="mt-1">Paper value next to what you could sell for, with a plain reason for every token.</p>
          </li>
        </ol>
      </section>
      <footer className="mt-auto pt-12 text-xs text-white/55">
        Read-only. Sellable never asks for a signature and never holds funds. Early build for the Long Tail hackathon.
      </footer>
    </main>
  );
}
