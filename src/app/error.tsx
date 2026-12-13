"use client";

import { APP_NAME } from "@/lib/brand";

// Shown instead of the framework's stock screen if something on the page breaks while it is being drawn.
export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10 sm:py-16">
      <p className="text-sm font-semibold tracking-wide text-emerald-300">{APP_NAME}</p>
      <h1 className="mt-3 text-3xl font-semibold leading-tight sm:text-5xl">Something went wrong on this page.</h1>
      <p className="mt-4 max-w-xl text-base text-white/70">Nothing was changed in any wallet. Try again; if it keeps happening, reload the page.</p>
      <p className="mt-8">
        <button type="button" onClick={() => reset()} className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black">
          Try again
        </button>
      </p>
    </main>
  );
}
