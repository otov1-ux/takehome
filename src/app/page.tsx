import Scanner from "@/components/Scanner";
import { isSolanaAddress } from "@/lib/sellable";
import { APP_NAME, TAGLINE } from "@/lib/brand";

export default async function Home({ searchParams }: { searchParams: Promise<{ a?: string | string[] }> }) {
  // A shared link carries the wallet address as ?a=...
  const { a } = await searchParams;
  const initialAddress = typeof a === "string" && isSolanaAddress(a.trim()) ? a.trim() : "";
  // The public address of this deployment, for the "open in a wallet app" link on phones.
  const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10 sm:py-16">
      <p className="text-sm font-semibold tracking-wide text-emerald-300">{APP_NAME}</p>
      <h1 className="mt-3 text-3xl font-semibold leading-tight sm:text-5xl">{TAGLINE}</h1>
      <p className="mt-4 max-w-xl text-base text-white/70">
        A token&apos;s value on paper is its last traded price times how many you hold. Nobody has promised to buy yours at that
        price. For small tokens a real sale can pay far less, or nothing. Check any Solana wallet to see both numbers: its value on
        paper, and what it could sell for today.
      </p>
      <div className="mt-8">
        <Scanner initialAddress={initialAddress} siteUrl={siteUrl} />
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
            <p className="mt-1">
              For each token checked, Coingecko API gives its price, how much of it sits in trading pools, how much was traded in the
              last 24 hours, and its largest market.
            </p>
          </li>
          <li>
            <p className="font-medium text-white">3. You see the gap</p>
            <p className="mt-1">
              Paper value next to an estimate of what you could sell for, with a plain reason for each token and, where there is one, a
              next step.
            </p>
          </li>
        </ol>
      </section>
      <footer className="mt-auto pt-12 text-xs text-white/55">
        Read-only. {APP_NAME} never asks you to sign or approve a transaction and never holds funds. Built for the Long Tail hackathon.
      </footer>
    </main>
  );
}
