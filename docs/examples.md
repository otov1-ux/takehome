# Example wallets

The three example buttons point at real public mainnet wallets that belong to strangers. They were found, not made up, and their balances change. Re-check them before recording the demo or quoting a figure.

| Button | Address | When picked | What it showed then |
|---|---|---|---|
| A lot of one small token | `6hd3EZGma9PL89gjRavdgE47U4m8aqooiQMdM25DTAgw` | 12 Dec 2026 | $11,252 on paper, $8,177 sellable. One token (BULLISH) is $11,239 on paper with about $44,756 of it in trading pools: estimate $8,164, live Jupiter quote for the whole holding $8,513 at the same moment |
| A big price with no real market | `31wwERWKKWF1fGBsAdVvAXSe6ksoiao7zfRQX3ZbRVvX` | 8 Dec 2026 | $31,530 on paper, about $5 sellable on 8 Dec; $32,697 / $167 on 12 Dec. One token is about $32,500 on paper with $0.51 in its pools; a live quote finds no buyer |
| A token frozen in its wallet | `FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT` | 12 Dec 2026 | $18,006 on paper, $6,451 sellable. One token sits in a token account that is frozen on-chain (Can't sell); it has no price, so it changes neither total. Another token is $11,553 on paper with $2.48 in its pools. 122 tokens, so the keyless onchain API checks 89 of them; tokens frozen in the wallet are always among those checked |

The first pick for the top button (`Hw7y…tkhr`, 8 Dec) had sold almost everything four days later, which is why it was replaced.

All three were chosen because they show something clearly; the app says so under the buttons. They are strangers' wallets: the figures move, and a wallet can stop being a good example at any time.


For a position that is large against its market, look at buys of $1,500 or more in pools that hold $15k to $250k (`/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=1500`) and keep wallets with one Hard to sell or Thin market row and no large no-market tokens.

Prices and trading pool figures: [Data by Coingecko API](https://www.coingecko.com/en/api/) (on-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)). Live quote: Jupiter.
