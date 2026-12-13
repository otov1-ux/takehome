# Estimate vs live quote: three checks on 8 Dec 2026 and one on 13 Dec

Prices, the amounts in trading pools and volume in these tables were read through the app, which on both days used Coingecko's keyless onchain API: [Data by Coingecko API](https://www.coingecko.com/en/api/) (on-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)). Live quotes: Jupiter Swap API.

A note on the "In trading pools" columns: the figure is Coingecko's `total_reserve_in_usd`, which counts the token's own side of all its pools, not both sides of each pair. Against that figure a single constant-product pool gives K = 1. When these checks were run the figure was taken to be both sides, which is why the first model used K = 2.

## First check: eleven real holdings

Run 8 Dec 2026, about 04:07 Sofia time, on the live app, with the first version of the model (K = 2). For every priced token over $1 in the wallet that was then the app's first example (Hw7y…tkhr, replaced on 12 Dec), the app's estimate for selling the whole holding was compared with a live Jupiter quote for the same amount into USDC. Dollar figures are rounded; the ratio uses unrounded values.

| Token | Verdict | Paper | Estimate | Live quote | In trading pools | 24h volume | Estimate ÷ quote |
|---|---|---|---|---|---|---|---|
| QI | Thin market | $2,896 | $2,629 | $2,779 | $56,879 | $316,263 | 0.95 |
| FLOAT | Thin market | $2,202 | $2,112 | $2,120 | $103,618 | $278,528 | 1.00 |
| Pois | Thin market | $1,996 | $1,906 | $1,931 | $84,303 | $1,241,001 | 0.99 |
| Blip | Thin market | $1,767 | $1,590 | $1,640 | $31,709 | $1,205,939 | 0.97 |
| Jesus | Thin market | $166 | $162 | $191 | $15,518 | $239,135 | 0.85 |
| Fortnite | Thin market | $146 | $139 | $139 | $5,559 | $6,550 | 0.99 |
| SPCXx | Easy to sell | $33 | $33 | $33 | $2,042,656 | $2,228,509 | 1.01 |
| SOL | Easy to sell | $23 | $23 | $23 | $16.0bn | $2.2bn | 1.00 |
| PUMP | Easy to sell | $11 | $11 | $11 | $13,847,368 | $18,782,243 | 1.00 |
| ZEC | Easy to sell | $4 | $4 | $3 | $6,477,259 | $29,003,952 | 1.00 |
| AAPLx | Easy to sell | $3 | $3 | $3 | $426,173 | $381,426 | 1.00 |

Amounts under $10 are rounded to the dollar in this table, which is why ZEC reads $4 against $3 with a ratio of 1.00.

## Second check: sales that are large against the pool

Run 8 Dec 2026, about 04:38. Hypothetical sales sized at 5%, 20% and 50% of the amount each token had in trading pools, quoted live. "Kept" is proceeds as a share of paper value.

| Token | In trading pools | Size | Old model kept (K = 2) | Live quote kept | New model kept (K = 1.5) |
|---|---|---|---|---|---|
| QI | $57,051 | 5% | 91% | 96% | 93% |
| QI | | 20% | 71% | 88% | 77% |
| QI | | 50% | 50% | 77% | 57% |
| FLOAT | $105,500 | 5% | 91% | 95% | 93% |
| FLOAT | | 20% | 71% | 86% | 77% |
| FLOAT | | 50% | 50% | 73% | 57% |
| Pois | $89,594 | 5% | 91% | 98% | 93% |
| Pois | | 20% | 71% | 93% | 77% |
| Pois | | 50% | 50% | 86% | 57% |
| Blip | $30,790 | 5% | 91% | 93% | 93% |
| Blip | | 20% | 71% | 79% | 77% |
| Blip | | 50% | 50% | 61% | 57% |

The first model (K = 2) was too pessimistic at large sizes: it said half the value would be lost at 50% of the reserve, where live routes kept 61% to 86%. That fits the note at the top: on a token-side figure a plain pool gives K = 1, and routes that use concentrated liquidity do better still. The model was changed the same hour to `out = v / (1 + K·v / L)` with K = 1.5, which sits at the cautious end of what the quotes implied (roughly 0.3 to 1.6). With K = 1.5 the estimate is at or below the live quote in 11 of these 12 cases and within 1% in the other.

The first table above was produced with K = 2; with K = 1.5 those estimates move a little closer to the quotes.

## Third check: thirteen tokens at one size

Run 8 Dec 2026, about 05:09, after the change to K = 1.5. Tokens taken from GeckoTerminal's trending Solana pools (page 2) with $5k to $2.4M in trading pools. Each was quoted for a sale worth 20% of that amount, where the model keeps 77%. FLOAT was also in the first two checks; the other twelve are new.

| Token | In trading pools | Live quote kept | Implied K |
|---|---|---|---|
| STRK | $267,928 | 97% | 0.13 |
| STONK | $2,428,330 | 88% | 0.71 |
| SI | $330,394 | 88% | 0.71 |
| FLOAT | $103,669 | 84% | 0.93 |
| Smug | $4,900 | 82% | 1.12 |
| Squirrel | $16,439 | 81% | 1.14 |
| MINT | $6,199 | 81% | 1.16 |
| ANSEM | $602,590 | 81% | 1.17 |
| PQC | $20,526 | 80% | 1.24 |
| LAURA | $10,595 | 80% | 1.29 |
| CALLOOOR | $13,923 | 79% | 1.31 |
| JIMMY | $23,689 | 78% | 1.44 |
| FIONA | $66,469 | 72% | 1.97 |

Implied K ranged from 0.13 to 1.97 with a median of 1.16. The model's K = 1.5 was at or below the live quote for 12 of 13 tokens; for FIONA it was about five points too optimistic (77% against 72%).

## Fourth check: the three example wallets on the deployed build

Run 13 Dec 2026, about 00:07 Sofia time (12 Dec, 22:07 UTC), on the deployed app with the shipped model (K = 1.5) and no API key. For the largest priced holdings of the three example wallets, the app's estimate for selling a quarter, a half or all of the holding was compared with a live Jupiter quote for the same amount. SOL is left out. Dollar figures are rounded; the ratio uses unrounded values.

| Token | Verdict | Share sold | Paper | Estimate | Live quote | In trading pools | Estimate ÷ quote |
|---|---|---|---|---|---|---|---|
| BULLISH | Hard to sell | 25% | $2,732 | $2,502 | $2,531 | $44,506 | 0.99 |
| BULLISH | | 50% | $5,464 | $4,614 | $4,730 | | 0.98 |
| BULLISH | | All | $10,928 | $7,986 | $8,363 | | 0.95 |
| ZEC | Easy to sell | 25% | $905 | $905 | $904 | $7,017,572 | 1.00 |
| ZEC | | All | $3,620 | $3,618 | $3,616 | | 1.00 |
| USDC | Easy to sell | All | $79.87 | $79.87 | $79.79 | $297,290,529 | 1.00 |
| Blip | Easy to sell | All | $50.44 | $50.09 | $50.00 | $10,735 | 1.00 |
| DOGEMINER | Easy to sell | All | $23.65 | $23.36 | $22.95 | $2,887 | 1.02 |
| XST | Easy to sell | All | $19.41 | $19.40 | $19.10 | $38,467 | 1.02 |
| AUAI | Easy to sell | 25% | $3.85 | $3.84 | $3.45 | $1,653 | 1.11 |
| AUAI | | All | $15.40 | $15.19 | $14.01 | | 1.08 |
| DOGE-1 | Easy to sell | All | $9.57 | $9.57 | $9.38 | $29,796 | 1.02 |
| wXRP | Easy to sell | All | $3.02 | $3.02 | $3.02 | $696,037 | 1.00 |
| Stake | No market | 25% and All | $32,482 | $0 | no buyer found | $0.51 | match |
| DacityCoin | Hard to sell | 25% and All | $11,553 | $1.65 | no buyer found | $2.48 | $1.65 too high |

USDC is not sent to Jupiter: the app counts each USDC as one dollar, so that row is not a quote. The figures of this check were read off the deployed app in a browser; no raw output file was kept.

The same evening the app's own "Check the largest holdings" button gave, for whole wallets: live quotes of $8,527 against an estimate of $8,176 (the wallet holding BULLISH), and $112 against $117, then $80.50 against $89.06 a few minutes later (the wallet holding Stake, whose other holdings are small).

What this check adds:
- For the one large position in a small market, the estimate was 1% to 5% below the live quote at all three sizes: cautious, as intended.
- For positions of a few dollars to about $50 in small pools, the estimate ran up to 11% above the quote. Most likely that is because the model leaves out pool fees and the spread between buyers and sellers, which matter most on small sales; the cause was not measured. AUAI is the miss: the app called it Easy to sell and the quote paid 91% of paper value.
- For the two tokens with a price and almost nothing in their pools, Jupiter found no buyer at all. The app's estimates were $0 and $1.65.

## What the 8 Dec checks show
- 10 of 11 estimates were within about 5% of the live quote (QI was 5.4% under it), and none was more than about 1% above it. Five of the eleven are positions of $33 or less in deep markets, where any model agrees with the quote.
- At a fifth to a half of the reserve, the shipped model (K = 1.5) kept 1 to 29 percentage points less than the live quote did, so it overstates the loss on large positions. One token in the third check went the other way by about five points.
- The outlier (Jesus, 0.85): the live quote was higher than the paper value itself, so the token's price moved between the price snapshot and the quote. That is price staleness, not the liquidity model.
- Separately, the token with a displayed price and $0.47 of liquidity in the other example wallet returned "no route found", matching its $0 estimate. That build reported any failed quote this way, so it proves little; the 13 Dec check repeats the case on the corrected build.

## What it doesn't show
- Small samples: eleven real holdings, four tokens at three sizes and thirteen at one size (twelve of them new), all within two hours on 8 Dec, plus ten holdings and USDC from three wallets on 13 Dec. K = 1.5 is fitted to that sample and could be wrong for other tokens, especially ones whose reserve is spread over pools a route can't fully reach.
- A quote is not a fill. Real sales can do worse than the quote.

Next: repeat on 30–50 tokens from other wallets, including tokens with a single pool, and adjust K if it drifts.
