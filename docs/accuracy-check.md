# Estimate vs live quote — first check

Run 8 Dec 2026, about 04:07 Sofia time, on the live app. For every priced token over $1 in the "active trader" example wallet (Hw7y…tkhr), the app's estimate for selling the whole holding was compared with a live Jupiter quote for the same amount into USDC. Dollar figures are rounded; the ratio uses unrounded values.

| Token | Verdict | Paper | Estimate | Live quote | Pool liquidity | 24h volume | Estimate ÷ quote |
|---|---|---|---|---|---|---|---|
| QI | thin | $2,896 | $2,629 | $2,779 | $56,879 | $316,263 | 0.95 |
| FLOAT | thin | $2,202 | $2,112 | $2,120 | $103,618 | $278,528 | 1.00 |
| Pois | thin | $1,996 | $1,906 | $1,931 | $84,303 | $1,241,001 | 0.99 |
| Blip | thin | $1,767 | $1,590 | $1,640 | $31,709 | $1,205,939 | 0.97 |
| Jesus | thin | $166 | $162 | $191 | $15,518 | $239,135 | 0.85 |
| Fortnite | thin | $146 | $139 | $139 | $5,559 | $6,550 | 0.99 |
| SPCXx | easy | $33 | $33 | $33 | $2,042,656 | $2,228,509 | 1.01 |
| SOL | easy | $23 | $23 | $23 | $16.0bn | $2.2bn | 1.00 |
| PUMP | easy | $11 | $11 | $11 | $13,847,368 | $18,782,243 | 1.00 |
| ZEC | easy | $4 | $4 | $3 | $6,477,259 | $29,003,952 | 1.00 |
| AAPLx | easy | $3 | $3 | $3 | $426,173 | $381,426 | 1.00 |

## Second check: sales that are large against the pool

Run 8 Dec 2026, about 04:38. Hypothetical sales sized at 5%, 20% and 50% of each token's reported pool liquidity, quoted live. "Kept" is proceeds as a share of paper value.

| Token | Pool liquidity | Size | Old model kept (K = 2) | Live quote kept | New model kept (K = 1.5) |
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

The first model (a single constant-product pool, K = 2) was too pessimistic at large sizes: it said half the value would be lost at 50% of the pool, where live routes kept 61% to 86%. Real routes draw on several pools and on concentrated liquidity. The model was changed the same hour to `out = v / (1 + K·v / L)` with K = 1.5, which sits at the cautious end of what the quotes implied (roughly 0.3 to 1.6). With K = 1.5 the estimate is at or below the live quote in 11 of these 12 cases and within 1% in the other.

The first table above was produced with K = 2; with K = 1.5 those estimates move a little closer to the quotes.

## What it shows
- 10 of 11 estimates were within 5% of the live quote, and none was more than about 1% above it.
- The outlier (Jesus, 0.85): the live quote was higher than the paper value itself, so the token's price moved between the price snapshot and the quote. That is price staleness, not the liquidity model.
- Separately, the token with a displayed price and $0.47 of liquidity in the other example wallet returned "no route found", matching its $0 estimate.

## What it doesn't show
- Small samples: eleven real holdings and four tokens at three sizes, all from one wallet's tokens in one hour. K = 1.5 is fitted to that sample and could be wrong for other tokens, especially ones with a single thin pool, where the old K = 2 may be closer.
- A quote is not a fill. Real sales can do worse than the quote.

Next: repeat on 30–50 tokens from other wallets, including tokens with a single pool, and adjust K if it drifts.
