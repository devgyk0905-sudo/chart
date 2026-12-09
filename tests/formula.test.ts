import { describe, expect, it } from 'vitest';
import { combineSeries, evaluate, formatFormula, formulaPrecision, legsOf, looksLikeFormula, parseFormula } from '../src/data/formula';

const bar = (time: number, o: number, h: number, l: number, c: number) => ({ time, open: o, high: h, low: l, close: c, volume: 1 });

describe('formula charts', () => {
  it('parses, keeps precedence and writes symbols with their source', () => {
    const e = parseFormula('BTCUSDT/ETHUSDT*2', 'binance');
    expect(formatFormula(e)).toBe('binance:BTCUSDT/binance:ETHUSDT*2');
    expect(formatFormula(parseFormula('(binance:BTCUSDT-bybit:BTCUSDT.P)*100'))).toBe('(binance:BTCUSDT-bybit:BTCUSDT.P)*100');
    expect(formatFormula(parseFormula('a:X-(a:Y-a:Z)'))).toBe('a:X-(a:Y-a:Z)');
    expect(legsOf(parseFormula('(005930+000660)/2', 'kis'))).toEqual([
      { source: 'kis', symbol: '005930' },
      { source: 'kis', symbol: '000660' },
    ]);
  });

  it('reads hyphenated Coinbase/OKX pairs as one symbol', () => {
    expect(legsOf(parseFormula('BTC-USD / ETH-USD', 'coinbase')).map((l) => l.symbol)).toEqual(['BTC-USD', 'ETH-USD']);
    expect(legsOf(parseFormula('okx:BTC-USDT-SWAP - okx:BTC-USDT')).map((l) => l.symbol)).toEqual(['BTC-USDT-SWAP', 'BTC-USDT']);
  });

  it('rejects bad input', () => {
    expect(() => parseFormula('BTCUSDT/')).toThrow();
    expect(() => parseFormula('(BTCUSDT', 'binance')).toThrow();
    expect(() => parseFormula('BTCUSDT')).toThrow(/거래소/);
    expect(() => parseFormula('2*3')).toThrow(/종목/);
  });

  it('tells formulas from plain symbols', () => {
    expect(looksLikeFormula('BTCUSDT/ETHUSDT')).toBe(true);
    expect(looksLikeFormula('BTCUSDT * 2')).toBe(true);
    expect(looksLikeFormula('BTC-USD')).toBe(false);
    expect(looksLikeFormula('ETHUSDT.P')).toBe(false);
    expect(looksLikeFormula('BTCUSDT - ETHUSDT')).toBe(true);
  });

  it('combines bars at shared times; high/low hold open and close', () => {
    const e = parseFormula('a:X/a:Y');
    const legs = legsOf(e);
    const out = combineSeries(e, legs, [
      [bar(1, 100, 110, 90, 105), bar(2, 105, 106, 104, 106), bar(3, 1, 1, 1, 1)],
      [bar(1, 10, 11, 9, 10), bar(2, 10, 12, 10, 10)],
    ]);
    expect(out.map((b) => b.time)).toEqual([1, 2]);
    expect(out[0].open).toBe(10);
    expect(out[0].close).toBe(10.5);
    expect(out[0].high).toBe(10.5);
    expect(out[0].low).toBe(10);
    expect(out[1].high).toBeGreaterThanOrEqual(Math.max(out[1].open, out[1].close));
    expect(out[1].low).toBeLessThanOrEqual(Math.min(out[1].open, out[1].close));
  });

  it('gives NaN for division by zero and picks decimals by size', () => {
    expect(evaluate(parseFormula('a:X/a:Y'), new Map([['a:X', 1], ['a:Y', 0]]))).toBeNaN();
    expect(formulaPrecision(30.12)).toBe(3);
    expect(formulaPrecision(0.0312)).toBe(6);
    expect(formulaPrecision(25000)).toBe(0);
  });
});
