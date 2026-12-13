# Takehome

**How much of your Solana wallet could you actually sell?**

Takehome checks a Solana wallet before you sell. It shows two numbers side by side: the wallet's *paper value* (last traded price × balance) and an estimate of what the market could really pay for it today. Each token gets a verdict, the reason in plain words and, where there is something to do, a next step: sell in smaller pieces, count it as $0, don't pay anyone to "unfreeze" it.

- **Two numbers for the whole wallet.** Paste an address and see paper value next to estimated sellable value. No account, nothing to connect, nothing to sign, and it never holds funds.
- **A verdict for each token.** Easy to sell, Thin market, Hard to sell, No market or Can't sell, with the reason, the numbers behind it and, where Coingecko has them, the token's largest market and who holds it.
- **Checks read from the chain.** A token that is frozen in the wallet, paused by its issuer, or built so it can't be moved counts as $0. A token that takes a fee on every transfer has the fee taken off.
- **An estimate you can check, and a way to act on it.** See what selling 25%, 50% or all of a token would do, ask Jupiter for a live quote for the same amount, or check the largest holdings in one tap. To sell, a link opens the token on Jupiter, where you choose the amount and approve the sale in your own wallet.

**Try it:** https://takehome-app.vercel.app · **Demo video (under 3 minutes):** https://youtu.be/cishNaZz1IU

Built for Long Tail, the Coingecko API hackathon on Solana run with Superteam (Consumer Apps track). First commit 7 Dec 2026, 22:43 UTC (8 Dec in Bulgaria). Nothing here predates the hackathon.

## Screenshots

Taken from the live app on 13 Dec 2026, in a phone-width browser. In all four, prices, market figures and holder figures are Data by Coingecko API (on-chain data provided by GeckoTerminal); the first shows the credit as it appears in the app.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/example-wallet-result.jpg" alt="Example wallet: $11,358 on paper next to about $8,266 sellable, with the summary sentence and the Coingecko credit" /></td>
<td width="50%"><img src="docs/screenshots/one-token-live-quote-and-market.jpg" alt="One token opened: Hard to sell, its pools hold about $45,424 of it, a live Jupiter quote of $4,906 for half of it, its largest market and its holders" /></td>
</tr>
<tr>
<td>Example 1: paper value next to estimated sellable value, and why they differ.</td>
<td>One token opened: why it sells for less, what selling half would pay (estimate and live Jupiter quote), a link to sell it on Jupiter, its largest market and its holders.</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/no-market-no-buyer.jpg" alt="A token priced at $32,676 on paper with No market: its pools hold $0.51 and Jupiter finds no buyer" /></td>
<td width="50%"><img src="docs/screenshots/frozen-token.jpg" alt="A token frozen in the wallet, marked Can't sell and counted as $0" /></td>
</tr>
<tr>
<td>Example 2: a price with no market behind it. Count it as $0; Jupiter finds no buyer either.</td>
<td>Example 3: a token frozen in the wallet, read from Solana and marked Can't sell. This one has no price, so it changes neither total; a frozen token with a price counts as $0.</td>
</tr>
</table>

## What works today

These have run against the real Solana, Coingecko and Jupiter services on the deployed app.

- Paste any Solana wallet address and get paper value next to estimated sellable value, with a verdict and plain reasons for each token. The three example buttons are real public wallets, chosen because they show the gap clearly.
- The address box is forgiving: paste a Solscan or Solana Explorer link and the address is picked out of it. An Ethereum address, a .sol name or a transaction ID gets a plain explanation instead of a generic error.
- A token frozen in the wallet is read from Solana and marked Can't sell (example 3); a frozen token with a price counts as $0. Tokens frozen in the wallet are always among the tokens checked, however many the wallet holds. Issuer powers (freeze, mint, permanent delegate, transfer hook, pause) are listed as warnings.
- Open a token to see, where Coingecko has them, its largest market (exchange, age, how many wallets bought and sold it there in the last 24 hours, with a link to it on GeckoTerminal) and who holds it (number of holders, share held by the ten largest). A Hard to sell token whose sale would keep under 5% of its paper value is called Almost no market and gets no sell link.
- "If you sold this much of it at once": 25%, 50% or All, and a live Jupiter quote on request to check the estimate against.
- One tap checks the largest holdings against live Jupiter quotes and puts their total next to the estimate for the same holdings.
- Shareable links: `/?a=<address>` opens straight to that wallet's result. The wallets you checked are listed on the start screen, kept in your own browser only, with a "Forget these" button.

## Written, not yet run for real

- Wallet connect through Wallet Standard (it reads the public address only). It has not been run with a real wallet extension.
- Paused and non-transferable Token-2022 tokens and tokens Coingecko flags as honeypots are marked Can't sell and count as $0, in the row and in the wallet totals; a token's own transfer fee is taken off its estimate. All of this is tested against stand-ins for Solana and Coingecko; no such token has been met live yet.
- With a Coingecko key, the holdings that would sell for the most are checked for Coingecko's honeypot flag during the wallet check itself (two with a free Demo key, five with a paid key). This is tested against a stand-in for Coingecko; it has not run with a real key.

## How Coingecko API is used

Coingecko onchain data is behind every dollar figure on the results screen except the live quotes: one call returns price, the amount in trading pools, 24-hour volume and each token's largest market for up to 30 tokens, and both headline numbers and the four market verdicts (Easy to sell, Thin market, Hard to sell, No market) are computed from those fields. What the chain itself rules out (a frozen balance, a transfer fee) is taken off, and the fifth verdict, Can't sell, is read from Solana (next section) or from Coingecko's honeypot flag. The Jupiter quote is a cross-check on request; it feeds no verdict and no total. Calls are made on the server only (`src/lib/coingecko.ts`). No key reaches the browser.

| Endpoint | Field | What the app does with it |
|---|---|---|
| `GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools`, 30 addresses per call | `price_usd` | Paper value = price × balance |
| | `total_reserve_in_usd` | How much of the token sits in all its pools, in dollars (the token's own side, not both sides of each pair). The input to the sellable estimate and to the verdict |
| | `volume_usd.h24` | Marks a token Thin market when it traded less in 24 hours than the wallet holds |
| | `name`, `symbol`, `image_url` | Token name and icon |
| | top pool: `name`, `pool_created_at`, `transactions.h24.buyers` / `sellers`, `price_change_percentage.h24`, DEX | "Its largest market is BULLISH / SOL on PumpSwap, opened 14 months ago", how many wallets bought and sold it there in 24 hours, its price change there when it is 1% or more, and a link to the pool on GeckoTerminal. Shown only when the token is that pool's base token |
| `GET /onchain/networks/solana/tokens/{address}/info`, when a token is opened | `holders.count`, `holders.distribution_percentage.top_10` | "N wallets hold it" and "Its 10 biggest holders own N% of it" |
| | `is_honeypot` | Only when Coingecko says `true`: the token is marked Can't sell and counts as $0 |

Price answers are kept for 60 seconds. A wallet's whole answer is reused for 30 seconds, the example wallets' for an hour (and for up to a day while a newer one is fetched), a token's holder details for an hour, and an answer where a price call failed part-way is never reused; the screen shows when the balances were read. The first price call is retried with backoff on HTTP 429. If a wallet holds more tokens than the plan allows, or a later call is refused, the result says how many tokens were checked and that both totals may be too low.

Attribution: "Data by Coingecko API", linked to coingecko.com/en/api, sits under the wallet totals on the results screen and at the foot of the start screen. Without a key, the line under the totals also names GeckoTerminal, which serves Coingecko's keyless onchain API.

## How Solana is used

Mainnet, read-only, over JSON-RPC from the server (`src/lib/solana.ts`, `src/lib/mintinfo.ts`):

- `getBalance` and `getTokenAccountsByOwner` (Token and Token-2022 programs) for the wallet's holdings, including each token account's state: a frozen account can't send its tokens, so they count as $0.
- `getMultipleAccounts` on the mint accounts for mint and freeze authority and for the Token-2022 extensions that can stop or tax a sale: non-transferable, pausable, transfer fee, permanent delegate, transfer hook.
- `getTokenSupply` for a token's decimals when a live quote is requested.
- Wallet Standard `standard:connect` in the browser to read the connected wallet's public address. No signature is requested. Not yet tried with a real wallet (see above).

## How the estimate works, and where it can be wrong

"Sellable now" is an estimate, not a quote. For each token it applies a price-impact model: `out = v / (1 + K·v / L)`, where `v` is the paper value, `L` is Coingecko's `total_reserve_in_usd` (the dollar value of this token sitting in all its pools) and `K = 1.5`. Against that figure a single constant-product pool gives `K = 1`. A token with a price but less than $1 in its pools counts as $0 sellable. A token with no price counts as $0 on both sides. A token that would otherwise be Easy to sell but traded less in 24 hours than the wallet holds is marked Thin market; its dollar estimate does not change.

So you can check the estimate, each priced token that the chain allows to be sold has a "Check a live quote" button that asks Jupiter's Swap API what selling that amount for USDC would pay right now (quote only: no wallet, no transaction).

Checked against live Jupiter quotes on 8 and 13 Dec 2026 (Bulgarian time): tables, method and misses are in [`docs/accuracy-check.md`](docs/accuracy-check.md). To re-run the comparison against a running copy of the app: `node scripts/accuracy-check.mjs <app URL> <wallet address>` (add `--sizes 0.05,0.2,0.5` for sales sized against the reserve, `--out file.json` to keep the raw results).

What that means in practice: for small positions in deep markets the estimate and the quote agree closely. On a few dollars in a very small pool the quote can come in up to about a tenth lower. For large positions (a fifth to a half of the reserve) the estimate usually shows a bigger loss than a live quote does, by up to 29 percentage points in these checks, because `K` is set on the cautious side. It is a small sample from two days, and a quote is not a fill.

## Run it

Requires Node.js 22.6 or newer.

```bash
npm install
cp .env.example .env.local   # optional: a Coingecko key and SOLANA_RPC_URL
npm run dev                  # then open http://localhost:3000
```

`npm install` prints peer-dependency warnings about eslint, and `npm test` prints a module-type warning per file; both are harmless.

With no keys the app still runs, on Coingecko's keyless onchain API and the public Solana RPC endpoint. Both are rate-limited, so a check can answer "try again in a minute". Which Coingecko host answers depends on the key in `.env.local` (`src/lib/cgconfig.ts`):

| Key | Host | Tokens checked per wallet |
|---|---|---|
| `COINGECKO_API_KEY` (paid plan, including the hackathon's Analyst key) | `pro-api.coingecko.com/api/v3/onchain` | SOL + up to 299 |
| `COINGECKO_DEMO_API_KEY` (free Demo plan) | `api.coingecko.com/api/v3/onchain` | SOL + up to 149 |
| none | `api.geckoterminal.com/api/v2`, Coingecko's keyless onchain API: same data shape, about 5 calls a minute | SOL + up to 89 |

If Coingecko refuses the key, the server carries on with the keyless API. The deployed app runs on the keyless onchain API.

## Tests

`npm test` runs the unit tests (`src/lib/*.test.ts`): the estimate and verdict logic, the wallet totals and summary sentence, the on-chain settings parser, the largest-market reader, the Coingecko tier config, quote parsing, the address box, the recent-checks list and the rate limiter. They include property checks over 5,000 random holdings. Also: `npm run lint`, `npm run typecheck`, `npm run build`.

`npm run e2e` builds the app and drives it in Chrome against a local stand-in for Solana, Coingecko and Jupiter (`e2e/mock-upstream.mjs`): every verdict, frozen and fee-charging tokens, the honeypot flag, the three key tiers, the live checks, share links, accessibility (axe-core), phone widths with very large numbers, hostile token names, and what the screen says when each upstream fails. It needs Chrome on the machine and downloads nothing: on a Mac, `E2E_CHROME_CHANNEL=chrome npm run e2e`; elsewhere, `E2E_CHROME_PATH=/path/to/chrome npm run e2e`.

## Stack and credits

Next.js (App Router), TypeScript, Tailwind CSS, `@wallet-standard/app`. Started from `create-next-app`; everything under `src/` is written for this project. Built with an AI coding agent.

- Prices, market figures and holder data: [Data by Coingecko API](https://www.coingecko.com/en/api/) (without a key, on-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)).
- Balances and token settings: Solana mainnet over JSON-RPC. Without `SOLANA_RPC_URL` the public `api.mainnet-beta.solana.com` carries the wallet read; PublicNode is a second endpoint for the calls it accepts without a token.
- Live quotes and the sell link: Jupiter.
- Tests: Node's built-in test runner, Playwright and axe-core.

MIT license.
