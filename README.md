# Sellable

**How much of a Solana wallet could you actually sell?**

Sellable reads any Solana wallet and shows two numbers side by side: its *paper value* (last traded price × balance) and an estimate of what the market could really pay for it today.

- **Two numbers for the whole wallet.** Paste an address and see paper value next to estimated sellable value. Read-only: it never asks for a signature and never holds funds.
- **A verdict for each token.** Easy to sell, Thin market, Hard to sell, No market or Can't sell, with the reason in plain words, the numbers behind it, and what a holder can do about it.
- **Checks read from the chain.** A token that is frozen in the wallet, paused by its issuer, or built so it can't be moved counts as $0. A token that takes a fee on every transfer has the fee taken off.
- **An estimate you can check.** See what selling 25%, 50% or all of a token would do, then ask for a live Jupiter quote for the same amount and compare.

**Try it:** [live app URL] · **Demo video (under 3 minutes):** [video URL]

Built for the Long Tail hackathon by Coingecko API and Superteam, Consumer Apps track. First commit 7 Dec 2026, 22:43 UTC (8 Dec in Bulgaria). Nothing here predates the hackathon.

## Screenshots

Taken from the deployed app on 12 Dec 2026, running without an API key. The wallets are the three example buttons: real public wallets, so their numbers move.

| A price with no market behind it | A live quote that finds no buyer |
|---|---|
| ![A wallet with $32,572 on paper and about $90 sellable. Live quotes for its five largest holdings add up to $80.50](docs/screenshots/no-market-wallet.jpg) | ![The largest token in that wallet, opened: the reasons, who holds it, and a live Jupiter check that finds no buyer](docs/screenshots/no-buyer-live-quote.jpg) |

| A big position in a small market | A token frozen in the wallet |
|---|---|
| ![A wallet with $11,252 on paper and an estimate of $8,177. Live quotes for its three largest holdings add up to $8,380](docs/screenshots/big-position-live-check.jpg) | ![A token marked Can't sell because it is frozen in the wallet, with the powers its issuer keeps](docs/screenshots/frozen-token.jpg) |

Prices, pool reserves and 24-hour volume in these screenshots: [Data by Coingecko API](https://www.coingecko.com/en/api/) (keyless onchain API, on-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)). Live quotes: Jupiter.

## What works today

- Paste any Solana address and get paper value next to estimated sellable value, with a verdict and plain reasons for each token.
- The address box is forgiving: paste a Solscan or Solana Explorer link and the address is picked out of it. An Ethereum address, a .sol name or a transaction ID gets a plain explanation instead of a generic error.
- Tokens the chain itself stops from being sold (frozen account, paused or non-transferable Token-2022 token) are marked Can't sell and count as $0. Transfer fees are taken off. Other issuer powers (freeze, mint, permanent delegate, transfer hook, pause) are listed as warnings.
- Open a token to see who holds it (number of holders, share held by the ten largest). If Coingecko flags it as a honeypot, the row is marked Flagged and says to treat its estimate as $0. With a paid Coingecko key the five largest holdings are checked for that flag during the wallet check itself, and a flagged token counts as $0 in the totals. That second path is tested against a stand-in for Coingecko; it has not run with a real paid key.
- "If you sold this much of it at once": 25%, 50% or All, and a live quote on request to check the estimate against.
- One tap checks the largest holdings against live Jupiter quotes and puts their total next to the estimate for the same holdings.
- Shareable links: `/?a=<address>` opens straight to that wallet's result.
- Wallet connect through Wallet Standard is implemented (it reads the public address only). It has not yet been run with a real wallet. On phones, where browsers have no wallet extensions, an "Open in Phantom to connect" link opens the app inside Phantom's own browser (Phantom's documented browse deeplink); that has not been tried on a phone yet either.

## How Coingecko API is used

Coingecko onchain data is behind every number on the results screen except the balances: one call returns price, pooled reserve and 24-hour volume for up to 30 tokens, and every verdict and both headline numbers are computed from those fields. The Jupiter quote is a cross-check on request; it feeds no verdict and no total. Calls are made on the server only (`src/lib/coingecko.ts`) and cached for 60 seconds. No key reaches the browser.

| Endpoint | Field | What the app does with it |
|---|---|---|
| `GET /onchain/networks/solana/tokens/multi/{addresses}`, 30 addresses per call | `price_usd` | Paper value = price × balance |
| | `total_reserve_in_usd` | How much of the token sits in all its pools, in dollars (the token's own side, not both sides of each pair). The input to the sellable estimate and to the verdict |
| | `volume_usd.h24` | Marks a token Thin market when it traded less in 24 hours than the wallet holds |
| | `name`, `symbol`, `image_url` | Token name and icon |
| `GET /onchain/networks/solana/tokens/{address}/info`, when a token is opened | `holders.count`, `holders.distribution_percentage.top_10` | "N wallets hold it" and "Its 10 biggest holders own N% of it" |
| | `is_honeypot` | Only when Coingecko says `true`: the token is marked Flagged when its row is opened. With a paid key it is asked for the five largest holdings during the wallet check, and a flagged token counts as $0 |

Which host answers depends on the key in `.env.local` (`src/lib/cgconfig.ts`):

| Key | Host | Tokens checked per wallet |
|---|---|---|
| `COINGECKO_API_KEY` (paid plan, including the hackathon's Analyst key) | `pro-api.coingecko.com/api/v3/onchain` | SOL + up to 299 |
| `COINGECKO_DEMO_API_KEY` (free Demo plan) | `api.coingecko.com/api/v3/onchain` | SOL + up to 149 |
| none | `api.geckoterminal.com/api/v2`, Coingecko's keyless onchain API: same data shape, about 5 calls a minute | SOL + up to 89 |

The first call is retried with backoff on HTTP 429. If a wallet holds more tokens than the limit, or a later call is refused, the result says how many tokens were checked and that both totals may be too low. If Coingecko refuses the key, the server carries on with the keyless API. The deployed app runs with [the Analyst key / a Demo key].

Attribution: "Data by Coingecko API", linked to coingecko.com/en/api, sits under the wallet totals on the results screen. In keyless mode the same line also names GeckoTerminal, which serves that API.

## How Solana is used

Mainnet, read-only, over JSON-RPC from the server (`src/lib/solana.ts`, `src/lib/mintinfo.ts`):

- `getBalance` and `getTokenAccountsByOwner` (Token and Token-2022 programs) for the wallet's holdings, including each token account's state: a frozen account can't send its tokens, so they count as $0.
- `getMultipleAccounts` on the mint accounts for mint and freeze authority and for the Token-2022 extensions that can stop or tax a sale: non-transferable, pausable, transfer fee, permanent delegate, transfer hook.
- `getTokenSupply` for a token's decimals when a live quote is requested.
- Wallet Standard `standard:connect` in the browser to read the connected wallet's public address. No signature is requested.

## How the estimate works, and where it can be wrong

"Sellable now" is an estimate, not a quote. For each token it applies a price-impact model: `out = v / (1 + K·v / L)`, where `v` is the paper value, `L` is Coingecko's `total_reserve_in_usd` (the dollar value of this token sitting in all its pools) and `K = 1.5`. Against that figure a single constant-product pool gives `K = 1`. A token with a price but less than $1 in its pools counts as $0 sellable. A token with no price counts as $0 on both sides. A token that would otherwise be Easy to sell but traded less in 24 hours than the wallet holds is marked Thin market; its dollar estimate does not change.

So you can check the estimate, each priced token has a "Check a live quote" button that asks Jupiter's Swap API what selling that amount for USDC would pay right now (quote only: no wallet, no transaction).

Checked against live Jupiter quotes on 8 Dec 2026, three ways, and again on 13 Dec on the deployed build. Tables and limits are in `docs/accuracy-check.md`.

- 11 real holdings in one wallet, each under 6% of its token's pooled reserve: the estimate was within about 5% of the quote in 10. This run used the first version of the model (`K = 2`).
- Hypothetical sales of 5%, 20% and 50% of the pooled reserve, four tokens: the quotes implied `K` between about 0.3 and 1.6, so `K` was lowered to 1.5 the same hour. With `K = 1.5` the estimate is at or below the quote in 11 of 12 cases and within 1% in the other.
- Sales worth 20% of the reserve, 13 other tokens: implied `K` ran from 0.13 to 1.97 (median 1.16). The estimate was at or below the quote for 12 tokens and about five percentage points too optimistic for one.
- 13 Dec, the largest holdings of the three example wallets, on the deployed build: for a $10,928 position in a token with $44,506 in its pools, the estimate was 1% to 5% below the quote at a quarter, a half and all of it. For positions of $3 to $50 in small pools it ran up to 11% above the quote, because pool fees and the spread are not in the model. For the two tokens with a price and almost nothing in their pools, Jupiter found no buyer.

To re-run the comparison against a running copy of the app: `node scripts/accuracy-check.mjs <app URL> <wallet address>` (add `--sizes 0.05,0.2,0.5` for sales sized against the reserve, `--out file.json` to keep the raw results).

What that means in practice: for small positions in deep markets the estimate and the quote agree closely. On a few dollars in a very small pool the quote can come in up to about a tenth lower. For large positions (a fifth to a half of the reserve) the estimate usually shows a bigger loss than a live quote does, by up to 29 percentage points in these checks, because `K` is set on the cautious side. It is a small sample from two days, and a quote is not a fill.

## Run it

Requires Node.js 22.6 or newer.

```bash
npm install
cp .env.example .env.local   # optional: COINGECKO_API_KEY or COINGECKO_DEMO_API_KEY, SOLANA_RPC_URL
npm run dev
```

With no keys the app still runs, on Coingecko's keyless public API and the public Solana RPC endpoint. Both are rate-limited, so a check can answer "try again in a minute". A Coingecko key (paid or free Demo) and a private RPC URL make it reliable.

## Tests

`npm test` runs the unit tests (`src/lib/*.test.ts`): the estimate and verdict logic, the on-chain settings parser, the Coingecko tier config, quote parsing, the address box and the rate limiter. They include property checks over 5,000 random holdings. Also: `npm run lint`, `npm run typecheck`, `npm run build`.

`npm run e2e` builds the app and drives it in Chrome against a local stand-in for Solana, Coingecko and Jupiter (`e2e/mock-upstream.mjs`): every verdict, frozen and fee-charging tokens, the honeypot flag, the three key tiers, the live checks, phone widths with very large numbers, and what the screen says when each upstream fails. It needs Chrome on the machine (`E2E_CHROME_PATH`, or `E2E_CHROME_CHANNEL=chrome`) and downloads nothing. Ten more spec files written for an earlier version of the screens are parked in `e2e/pending/` until they are brought up to date.

## Stack and credits

Next.js (App Router), TypeScript, Tailwind CSS, `@wallet-standard/app`. Started from `create-next-app`; everything under `src/` is written for this project. Built with an AI coding agent.

- Prices, pooled reserves, 24-hour volume and holder data: [Data by Coingecko API](https://www.coingecko.com/en/api/) (in keyless mode, on-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)).
- Balances and token settings: Solana mainnet over JSON-RPC. Without `SOLANA_RPC_URL` the public `api.mainnet-beta.solana.com` carries the wallet read; PublicNode is a second endpoint for the calls it accepts without a token.
- Live quotes: Jupiter Swap API.
- Tests: Node's built-in test runner, Playwright and axe-core.

MIT license.
