import Scanner from "@/components/Scanner";

export default async function Home({ searchParams }: { searchParams: Promise<{ a?: string | string[] }> }) {
  // A shared link carries the wallet address as ?a=...
  const { a } = await searchParams;
  const initialAddress = typeof a === "string" ? a.trim() : "";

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
      <footer className="mt-auto pt-12 text-xs text-white/40">
        Read-only. Sellable never asks for a signature and never holds funds. Early build for the Long Tail hackathon.
      </footer>
    </main>
  );
}
