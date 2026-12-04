import { describe, expect, it, vi } from 'vitest';
import { BybitSource, bybitMarket, parseBybitInstruments } from '../src/data/bybit';
import { bybitTickerFeed } from '../src/data/tickers';
import { fakeSockets } from './helpers';

describe('Bybit perpetuals', () => {
  it('maps .P symbols to the linear market', () => {
    expect(bybitMarket('BTCUSDT.P')).toEqual({ category: 'linear', api: 'BTCUSDT' });
    expect(bybitMarket('btcusdt')).toEqual({ category: 'spot', api: 'BTCUSDT' });
  });

  it('lists perpetuals with the .P suffix and skips dated futures', () => {
    const json = {
      result: {
        list: [
          { symbol: 'BTCUSDT', contractType: 'LinearPerpetual', status: 'Trading', baseCoin: 'BTC', quoteCoin: 'USDT', priceFilter: { tickSize: '0.10' }, lotSizeFilter: { qtyStep: '0.001' } },
          { symbol: 'BTC-26DEC26', contractType: 'LinearFutures', status: 'Trading', baseCoin: 'BTC', quoteCoin: 'USDT' },
        ],
      },
    };
    const metas = parseBybitInstruments(json, 'linear');
    expect(metas.map((m) => m.symbol)).toEqual(['BTCUSDT.P']);
    expect(metas[0]).toMatchObject({ pricePrecision: 1, volumePrecision: 3, name: 'BTCUSDT 무기한 선물' });
  });

  it('asks the linear kline endpoint for .P symbols', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ retCode: 0, result: { list: [['1000', '1', '2', '0.5', '1.5', '10', '0']] } })));
    const src = new BybitSource({ fetch });
    const bars = await src.fetchCandles('BTCUSDT.P', '1D', { limit: 1 });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('category=linear&symbol=BTCUSDT&');
    expect(bars[0]).toMatchObject({ time: 1000, close: 1.5 });
  });

  it('streams perpetual tickers from the linear market and fills in fields a delta push leaves out', () => {
    const ws = fakeSockets();
    const got: Array<[string, number, number]> = [];
    const stop = bybitTickerFeed({ webSocketFactory: ws.factory }).watch(['BTCUSDT.P'], (t) => got.push([t.symbol, t.price, t.reference]));
    expect(ws.last().url).toBe('wss://stream.bybit.com/v5/public/linear');
    ws.last().open();
    expect(ws.last().messages()).toEqual([{ op: 'subscribe', args: ['tickers.BTCUSDT'] }]);
    ws.last().receive(JSON.stringify({ topic: 'tickers.BTCUSDT', type: 'snapshot', ts: 1, data: { symbol: 'BTCUSDT', lastPrice: '100', prevPrice24h: '90' } }));
    ws.last().receive(JSON.stringify({ topic: 'tickers.BTCUSDT', type: 'delta', ts: 2, data: { symbol: 'BTCUSDT', lastPrice: '101' } }));
    expect(got).toEqual([
      ['BTCUSDT.P', 100, 90],
      ['BTCUSDT.P', 101, 90],
    ]);
    stop();
  });
});
