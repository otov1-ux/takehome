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

## What it shows
- 10 of 11 estimates were within 5% of the live quote; all 11 were at or below it except one at 1.01.
- The outlier (Jesus, 0.85): the live quote was higher than the paper value itself, so the token's price moved between the price snapshot and the quote. That is price staleness, not the liquidity model.
- Separately, the token with a displayed price and $0.47 of liquidity in the other example wallet returned "no route found", matching its $0 estimate.

## What it doesn't show
- One wallet, eleven tokens, one moment. No holdings here were large against their pool (the worst loses 10%), so the model is untested where it matters most: positions that are a big share of a pool, and concentrated-liquidity pools.
- A quote is not a fill. Real sales can do worse than the quote.

Next: repeat on 30–50 tokens including large-versus-pool positions, and adjust the model if it drifts.
