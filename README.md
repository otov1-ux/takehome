# Sellable

**Your wallet says $1,240. How much of it could you actually sell?**

Sellable reads a Solana wallet and shows two numbers side by side: the *paper value* (price × balance, what wallet apps show) and an estimate of what the market could really pay for it, token by token, in plain language.

Built for the Long Tail hackathon (CoinGecko API × Superteam), Consumer Apps track. Work started 8 Dec 2026; nothing here predates the hackathon.

> Status: early build. This README is updated as features land and only describes what works today.

## Screenshots

Real mainnet wallets, captured from the running app on 8 Dec 2026.

| A token with a price and no market | Estimate next to a live quote | "No route found" |
|---|---|---|
| ![Wallet showing $31,530 on paper and about $5 sellable](docs/screenshots/fake-price-wallet.jpg) | ![A thin-market token with the estimate and a live quote](docs/screenshots/live-quote.jpg) | ![Live quote check returning no route for the fake-priced token](docs/screenshots/no-route.jpg) |

## What works today

- Paste any Solana address (or connect a wallet through Wallet Standard) and get paper value vs estimated sellable value.
- Per-token verdicts: Easy to sell, Thin market, Hard to sell, No market, each with the reason in one sentence and the numbers behind it.
- Flags read from chain: whether the issuer can still freeze or mint the token.
- "What if I sold 25% / 50% / all" per token, and a live quote on demand to check the estimate against.
- Shareable links: `/?a=<address>` opens straight to that wallet's result.
- Read-only. The app never asks for a signature and never holds funds.

## How Coingecko API is used

All calls are made from the server (`src/lib/coingecko.ts`), cached, with backoff on HTTP 429.

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/tokens/multi/{addresses}` | Price, total pool liquidity (`total_reserve_in_usd`) and 24h volume for every token in the wallet |

Without an API key the app falls back to the keyless public endpoints (same data shape, much lower rate limit, 30 tokens per scan). Data is credited on screen as "Data by Coingecko API".

## How Solana is used

Mainnet, read-only, over JSON-RPC from the server (`src/lib/solana.ts`):

- `getBalance` and `getTokenAccountsByOwner` (Token and Token-2022 programs) for the wallet's holdings
- `getMultipleAccounts` on the mint accounts for mint and freeze authority
- Wallet Standard `standard:connect` in the browser to read the connected wallet's public address

## The estimate, stated honestly

"Sellable now" is an estimate, not a quote. For each token it applies a price-impact model to the token's total pool liquidity as reported by CoinGecko: `out = v / (1 + K·v / L)`, where `v` is the paper value, `L` the total reserve in USD and `K = 1.5`. A single constant-product pool would give `K = 2`; live quotes implied roughly 0.3 to 1.6 because real routes use several pools and concentrated liquidity, and 1.5 sits at the cautious end of that range. If a token traded less in 24 hours than the wallet holds, it is marked Thin market regardless of pool size. Tokens with no price count as $0 on both sides.

To keep the estimate honest, each token has a "Check a live quote" button that asks Jupiter's Swap API what selling that amount for USDC would pay right now (quote only: no wallet, no transaction). Checked on 8 Dec 2026 against live quotes: across 11 real holdings the estimate was within about 5% of the quote in 10 cases, and for hypothetical sales of 5%, 20% and 50% of a pool across four tokens it was at or below the live quote in 11 of 12 cases and within 1% in the other. It is a small sample: see `docs/accuracy-check.md`.

## Run it

```bash
npm install
cp .env.example .env.local   # optional: add COINGECKO_API_KEY and SOLANA_RPC_URL
npm run dev
```

Checks: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## Stack and credits

Next.js (App Router), TypeScript, Tailwind CSS, `@wallet-standard/app`. Live quotes from the Jupiter Swap API. Started from `create-next-app`; everything under `src/` is written for this project. Market data by CoinGecko. MIT license.
