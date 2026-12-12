# Example wallets

The two example buttons point at real public mainnet wallets that belong to strangers. They were found, not made up, and their balances change. Re-check them before recording the demo or quoting a figure.

| Label | Address | When picked | What it showed then |
|---|---|---|---|
| A trading wallet | `FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT` | 12 Dec 2026 | $14,238 on paper, $2,686 sellable; one token worth $11,553 on paper and about $2 sellable, the rest close to fully sellable |
| A price with no market behind it | `31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX` | 8 Dec 2026 | $31,530 on paper, about $5 sellable; about $32,500 / $7 on 12 Dec |

The first pick for the top button (`Hw7y…tkhr`, 8 Dec) had sold almost everything four days later, which is why it was replaced.

Both wallets were chosen because the gap is large; the app says so under the buttons. Still wanted: a wallet where the loss comes from selling a big position into a small market, not from a token with no market.

## How to find new ones

In the running app's browser console: fetch GeckoTerminal's trending Solana pools, keep pools with $20k–$300k of liquidity, read each pool's recent trades (`/networks/solana/pools/{pool}/trades`), take the biggest buyers' addresses (`tx_from_address`), and check each one with `/api/scan?address=…`. Keep wallets where the gap between paper and sellable is large and the token names are fit to show.
