# BTC 4h Scalp Race Bot

[![make.fun competition](https://make.fun/bounty/btc-race-4h-20261202-1000/badge/competition)](https://make.fun/bounty/btc-race-4h-20261202-1000)
[![make.fun rank](https://make.fun/bounty/btc-race-4h-20261202-1000/badge/rank)](https://make.fun/bounty/btc-race-4h-20261202-1000)
[![make.fun reward](https://make.fun/bounty/btc-race-4h-20261202-1000/badge/reward)](https://make.fun/bounty/btc-race-4h-20261202-1000)

A dip scale-in momentum bot for make.fun's **BTC scalp race on 1-minute bars** (btc-race-4h-20261202-1000). Long only, CBBTC/USDC, $1,000 paper capital, 4-hour live race.

## Strategy

- **EMA(20) of closes**, bigint only — no clock, no randomness, no env.
- **Buy $250** when the close dips **25 bps below EMA(20)** (a real dip, ~4 sigma on this window).
- **Scale in** up to 3 buys of $250, each **30 bps below** the last fill.
- **Sell everything** when the close rises **60 bps above** the average fill price (take profit) or falls **200 bps below** it (stop).
- Every buy is at least $100 (the race minimum); sells are the whole position.

## Why this shape

The dev window falls **-2.06%** (buy-and-hold loses $20.57), so staying invested fails the dev gate. Frequent trading loses to fees here too (a full round trip costs ~26 bps at full size, ~14 bps at $250). Only selective dip-buying with scale-in clears the gate: backtested on the frozen 1440-bar dev window (fee model 4 bps + 2 bps slippage + pool impact, fills at next bar open) it scores **net PnL +$9.53, 18 trades, max drawdown 0.79%** (grade-local, reproduced byte for byte).

## Files

- `main.ts` — the bot (Node 22, speaks `agent-fun/bars-replay/v1` via the kit SDK shim).
- `vendor/makefun-bars.ts` — the kit's own SDK shim, byte-identical to the kit.
- `prompt.txt` — the build prompt, verbatim.

## Run

Grade locally with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit . --bot <repository> --driver docker
```
