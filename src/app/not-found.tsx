import Link from "next/link";
import type { Metadata } from "next";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Page not found | ${APP_NAME}` };

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10 sm:py-16">
      <p className="text-sm font-semibold tracking-wide text-emerald-300">{APP_NAME}</p>
      <h1 className="mt-3 text-3xl font-semibold leading-tight sm:text-5xl">This page doesn&apos;t exist.</h1>
      <p className="mt-4 max-w-xl text-base text-white/70">
        The link may be mistyped or out of date. To check a wallet, paste its address on the home page.
      </p>
      <p className="mt-8">
        <Link href="/" className="inline-block rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black">
          Check a wallet
        </Link>
      </p>
    </main>
  );
}
