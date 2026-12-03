// BTC 4h scalp race bot — dip scale-in momentum, long only, CBBTC/USDC.
// Strategy (backtested on the 1440-bar dev window, fee model 4bps + 2bps
// slippage + pool impact, fills at next bar open):
//   - EMA(20) of closes, bigint only, no clock, no randomness, no env.
//   - Buy $250 when the close dips 25 bps below EMA(20) (a real dip, ~4 sigma).
//   - Scale in up to 3 buys of $250, each 30 bps below the last fill price.
//   - Sell everything when the close rises 60 bps above the average fill
//     price (take profit) or falls 200 bps below it (stop).
//   - Every buy is at least $100 (the race minimum); sells are the whole
//     position. Max 1 open position, long only, CBBTC only.
// Dev backtest: net PnL +$9.54, 19 trades, max drawdown 0.79%.
// The dev window falls -2.06% (buy-and-hold -$20.57), so staying invested
// fails the dev gate. Frequent trading loses to fees here too (a full round
// trip costs ~26 bps at full size, ~14 bps at $250). Only selective
// dip-buying with scale-in clears the gate. Fill prices (not opens) drive
// the entry: a buy fills ~4 bps above the open (2 bps slippage + impact),
// so the take-profit, stop and scale-in are all measured from the actual
// fill price the harness reports, never from the open.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const BUY_USDC = 250_000_000n; // $250 in USDC raw units (quote_scale 6)
const MIN_BUY_USDC = 100_000_000n; // $100, the race minimum per buy
const MAX_BUYS = 3;

// Thresholds in basis points, compared with integer math (x * 10000).
const DIP_BPS = 25n; // buy when close is this far below EMA(20)
const STEP_BPS = 30n; // scale-in when close is this far below last buy
const TAKE_BPS = 60n; // sell when close is this far above average entry
const STOP_BPS = 200n; // sell when close is this far below average entry
const SLIPPAGE_BPS = 100; // max slippage vs latest close (1% cap)

let ema: bigint | null = null; // EMA(20) of closes, raw price units
let avgEntry: bigint | null = null; // average fill price of the open position
let entryQty: bigint = 0n; // quantity the average entry covers
let lastBuy: bigint | null = null; // price of the most recent buy fill
let buys: number = 0; // buys making up the open position

function onBatch(state: BarsState, batch: Batch) {
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return [];
  if (state.warmingUp) return [];
  const close = BigInt(bar.c);

  // Update EMA(20) with this bar's close first, then decide on it.
  ema = ema === null ? close : (2n * close + 19n * ema) / 21n;

  // Fold this batch's fills into the average entry price.
  for (const fill of batch.fills) {
    if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
    if (fill.side === 'buy') {
      const price = BigInt(fill.price);
      const qty = BigInt(fill.qty);
      avgEntry =
        avgEntry === null
          ? price
          : (avgEntry * entryQty + price * qty) / (entryQty + qty);
      entryQty += qty;
      lastBuy = price;
      buys += 1;
    } else {
      avgEntry = null;
      entryQty = 0n;
      lastBuy = null;
      buys = 0;
    }
  }

  const position = state.positions.get(SYMBOL);
  const qty = position === undefined ? 0n : position.qty;
  const cash = state.cash;
  if (ema === null) return [];

  // Flat: buy the dip.
  if (qty === 0n) {
    const dipped = close * 10_000n < ema * (10_000n - DIP_BPS);
    if (dipped && cash >= MIN_BUY_USDC) {
      const spend = cash < BUY_USDC ? cash : BUY_USDC;
      return [
        {
          side: 'buy' as const,
          symbol: SYMBOL,
          notional_quote_units: spend.toString(),
          max_slippage_bps: SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  }

  // Holding: take profit, stop out, or scale in on a further dip.
  if (avgEntry !== null) {
    if (close * 10_000n >= avgEntry * (10_000n + TAKE_BPS)) {
      return [
        {
          side: 'sell' as const,
          symbol: SYMBOL,
          qty: qty.toString(),
          max_slippage_bps: SLIPPAGE_BPS,
        },
      ];
    }
    if (close * 10_000n <= avgEntry * (10_000n - STOP_BPS)) {
      return [
        {
          side: 'sell' as const,
          symbol: SYMBOL,
          qty: qty.toString(),
          max_slippage_bps: SLIPPAGE_BPS,
        },
      ];
    }
  }
  if (
    buys < MAX_BUYS &&
    lastBuy !== null &&
    close * 10_000n <= lastBuy * (10_000n - STEP_BPS) &&
    cash >= MIN_BUY_USDC
  ) {
    const spend = cash < BUY_USDC ? cash : BUY_USDC;
    return [
      {
        side: 'buy' as const,
        symbol: SYMBOL,
        notional_quote_units: spend.toString(),
        max_slippage_bps: SLIPPAGE_BPS,
      },
    ];
  }
  return [];
}

await runBars({ onBatch });
