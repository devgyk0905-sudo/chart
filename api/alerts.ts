/**
 * Server-side price alerts for s.candle, sent to Telegram, so alerts arrive with every tab closed.
 *
 * The app's alerts reach the cloud through sync (key kandle:alerts in the Upstash hash). A
 * scheduler (Upstash QStash, free plan) calls GET /api/alerts?fn=check every few minutes; this
 * function reads the alerts, fetches recent one-minute bars from Binance or Bybit, and sends a
 * Telegram message for each alert whose level was crossed since the previous check.
 *
 * Environment variables: SCANDLE_PASSCODE, the Upstash ones (as for /api/sync),
 * TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHAT_ID (your chat with the bot).
 *
 * GET /api/alerts?fn=check   (header x-scandle-passcode, or ?key=)  check alerts now
 * GET /api/alerts?fn=test    send a test message
 * GET /api/alerts?fn=schedule  create (or replace) the QStash schedule that calls fn=check every
 *                              5 minutes, with QSTASH_TOKEN that the Vercel QStash integration adds
 *
 * Price and horizontal/trend-line alerts on Binance and Bybit symbols are checked; other sources
 * and indicator alerts stay browser-only.
 */

export const maxDuration = 30;

const HASH = 'scandle:state';
const SERVER_STATE = 'scandle:alerts:server';
const ALERTS_KEY = 'kandle:alerts';

interface GeometryPoint {
  timestamp: number;
  value: number;
}
interface Alert {
  id: string;
  source: string;
  symbol: string;
  kind: 'price' | 'drawing' | 'indicator';
  condition: 'crosses' | 'crosses_up' | 'crosses_down' | 'touches';
  frequency: 'once' | 'every';
  level?: number;
  drawing?: { name: string; points: GeometryPoint[] };
  message?: string;
  active: boolean;
}
interface Seen {
  /** Last price seen and when. */
  p: number;
  t: number;
  /** A once-alert that already fired from here. */
  done?: boolean;
  /** Last time this alert fired (every-alerts wait a while before firing again). */
  firedAt?: number;
}
interface Bars {
  high: number;
  low: number;
  last: number;
}

const COND: Record<Alert['condition'], string> = {
  crosses: '교차',
  crosses_up: '상향 돌파',
  crosses_down: '하향 돌파',
  touches: '닿음',
};
const HORIZONTAL = new Set(['horizontalStraightLine', 'horizontalRayLine', 'horizontalSegment', 'priceLine']);
const REPEAT_GAP = 15 * 60_000;

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function redis(commands: unknown[][]): Promise<unknown[]> {
  const cfg = redisConfig()!;
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(commands),
  });
  const json = (await res.json().catch(() => null)) as Array<{ result?: unknown; error?: string }> | null;
  if (!res.ok || !Array.isArray(json)) throw new Error(`저장소 응답 오류 (${res.status})`);
  return json.map((r) => r.result);
}

async function telegram(text: string): Promise<void> {
  // Forgiving about how the token was pasted: spaces, quotes, a leading "bot", or the whole URL.
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^https?:\/\/api\.telegram\.org\//, '')
    .replace(/^bot/, '')
    .replace(/\/.*$/, '')
    .trim();
  const chat = (process.env.TELEGRAM_CHAT_ID ?? '').trim().replace(/^["']|["']$/g, '');
  if (!token || !chat) throw new Error('Vercel 환경 변수 TELEGRAM_BOT_TOKEN과 TELEGRAM_CHAT_ID를 넣어 주세요.');
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { description?: string } | null;
    // What the server holds, without the secret part: the bot number before the colon, the length,
    // and which Vercel environment this is, so it can be compared with getMe in the browser.
    const botNo = token.includes(':') ? token.slice(0, token.indexOf(':')) : '(콜론 없음)';
    const seen = ` [서버 토큰: 봇 번호 ${botNo}, 길이 ${token.length}자, 환경 ${process.env.VERCEL_ENV ?? '?'}]`;
    const hint =
      res.status === 404 || res.status === 401
        ? ` — 봇 토큰이 맞지 않습니다.${seen} 브라우저 getMe 결과의 "id"(봇 번호)와 같은지, 길이가 BotFather 토큰과 같은지 확인해 주세요.`
        : res.status === 400 || res.status === 403
          ? ' — 채팅 ID가 맞지 않거나, 봇에게 먼저 메시지를 보내지 않았습니다.'
          : '';
    throw new Error(`텔레그램 오류: ${body?.description ?? res.status}${hint}`);
  }
}

/** Price of a drawn line at `time` (horizontal, trend, ray, extended), or null off its span. */
function lineValueAt(g: { name: string; points: GeometryPoint[] }, time: number): number | null {
  const [a, b] = g.points;
  if (!a) return null;
  if (HORIZONTAL.has(g.name)) return a.value;
  if (!b || a.timestamp === b.timestamp) return null;
  const value = a.value + ((b.value - a.value) / (b.timestamp - a.timestamp)) * (time - a.timestamp);
  const lo = Math.min(a.timestamp, b.timestamp);
  const hi = Math.max(a.timestamp, b.timestamp);
  if (g.name === 'segment') return time >= lo && time <= hi ? value : null;
  if (g.name === 'rayLine') return b.timestamp >= a.timestamp ? (time >= a.timestamp ? value : null) : time <= a.timestamp ? value : null;
  if (g.name === 'straightLine') return value;
  return null;
}

/** High, low and last price of the one-minute bars since `since`. */
async function recentBars(source: string, symbol: string, since: number): Promise<Bars | null> {
  const minutes = Math.min(200, Math.max(2, Math.ceil((Date.now() - since) / 60_000) + 1));
  let rows: Array<[number, number, number, number]> = []; // time, high, low, close
  if (source === 'binance') {
    const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1m&limit=${minutes}`);
    if (!res.ok) throw new Error(`Binance ${res.status}`);
    const json = (await res.json()) as unknown[][];
    rows = json.map((k): [number, number, number, number] => [Number(k[0]), Number(k[2]), Number(k[3]), Number(k[4])]);
  } else if (source === 'bybit') {
    const perp = symbol.endsWith('.P');
    const sym = perp ? symbol.slice(0, -2) : symbol;
    const res = await fetch(`https://api.bybit.com/v5/market/kline?category=${perp ? 'linear' : 'spot'}&symbol=${encodeURIComponent(sym)}&interval=1&limit=${minutes}`);
    if (!res.ok) throw new Error(`Bybit ${res.status}`);
    const json = (await res.json()) as { result?: { list?: string[][] } };
    rows = (json.result?.list ?? []).map((k): [number, number, number, number] => [Number(k[0]), Number(k[2]), Number(k[3]), Number(k[4])]).reverse();
  } else {
    return null;
  }
  const fresh = rows.filter((r) => r[0] + 60_000 > since);
  if (rows.length === 0) return null;
  const use = fresh.length ? fresh : rows.slice(-1);
  return { high: Math.max(...use.map((r) => r[1])), low: Math.min(...use.map((r) => r[2])), last: rows[rows.length - 1][3] };
}

const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(Number(v.toPrecision(6))));

async function check(): Promise<{ checked: number; fired: number; errors: string[] }> {
  const [raw, stateFlat] = await redis([['HGET', HASH, ALERTS_KEY], ['HGETALL', SERVER_STATE]]);
  let alerts: Alert[] = [];
  try {
    const item = JSON.parse(String(raw ?? 'null')) as { v?: string | null } | null;
    alerts = item?.v ? (JSON.parse(item.v) as Alert[]) : [];
  } catch {
    alerts = [];
  }
  const seen = new Map<string, Seen>();
  const flat = Array.isArray(stateFlat) ? stateFlat : [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    try {
      seen.set(String(flat[i]), JSON.parse(String(flat[i + 1])) as Seen);
    } catch {
      /* skip */
    }
  }
  const now = Date.now();
  const watch = alerts.filter((a) => a.active && (a.kind === 'price' || a.kind === 'drawing') && (a.source === 'binance' || a.source === 'bybit'));
  const bySymbol = new Map<string, Alert[]>();
  for (const a of watch) bySymbol.set(`${a.source}:${a.symbol}`, [...(bySymbol.get(`${a.source}:${a.symbol}`) ?? []), a]);
  const writes: string[] = [];
  const errors: string[] = [];
  let fired = 0;
  for (const [key, list] of bySymbol) {
    const [source, symbol] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const since = Math.min(...list.map((a) => seen.get(a.id)?.t ?? now - 120_000));
    let bars: Bars | null;
    try {
      bars = await recentBars(source, symbol, since);
    } catch (e) {
      errors.push(`${symbol}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    if (!bars) continue;
    for (const a of list) {
      const s = seen.get(a.id);
      const level = a.kind === 'price' ? a.level : a.drawing ? lineValueAt(a.drawing, now) : null;
      const next: Seen = { ...s, p: bars.last, t: now };
      if (s && !s.done && typeof level === 'number' && Number.isFinite(level)) {
        const up = s.p < level && bars.high >= level;
        const down = s.p > level && bars.low <= level;
        const hit =
          a.condition === 'crosses_up' ? up : a.condition === 'crosses_down' ? down : a.condition === 'touches' ? up || down || (bars.low <= level && level <= bars.high) : up || down;
        const tooSoon = a.frequency === 'every' && s.firedAt !== undefined && now - s.firedAt < REPEAT_GAP;
        if (hit && !tooSoon) {
          const what = a.kind === 'drawing' ? '선' : '가격';
          await telegram(`🔔 s.candle 알림\n${symbol} (${source === 'bybit' ? 'Bybit' : 'Binance'}) ${what} ${fmt(level)} ${COND[a.condition]}\n현재가 ${fmt(bars.last)}${a.message ? `\n메모: ${a.message}` : ''}`);
          fired++;
          next.firedAt = now;
          if (a.frequency === 'once') next.done = true;
        }
      }
      writes.push(a.id, JSON.stringify(next));
    }
  }
  if (writes.length) await redis([['HSET', SERVER_STATE, ...writes]]);
  return { checked: watch.length, fired, errors };
}

/** Creates the 5-minute QStash schedule for this site, replacing an older one for the same address. */
async function schedule(host: string, passcode: string): Promise<{ scheduleId: string; destination: string }> {
  // The Vercel integration may put a custom prefix in front (STORAGE_QSTASH_TOKEN and so on).
  const env = (suffix: string) => process.env[suffix] ?? Object.entries(process.env).find(([k, v]) => k.endsWith(`_${suffix}`) && v)?.[1];
  const token = env('QSTASH_TOKEN');
  if (!token) throw new Error('QStash 토큰(QSTASH_TOKEN)이 없습니다. Vercel → Storage에서 Upstash QStash를 이 프로젝트에 연결하고 Redeploy해 주세요.');
  const base = (env('QSTASH_URL') ?? 'https://qstash.upstash.io').replace(/\/$/, '');
  const destination = `https://${host}/api/alerts?fn=check`;
  const auth = { authorization: `Bearer ${token}` };
  const list = await fetch(`${base}/v2/schedules`, { headers: auth });
  if (list.ok) {
    const all = (await list.json().catch(() => [])) as Array<{ scheduleId: string; destination: string }>;
    for (const old of all) if (old.destination === destination) await fetch(`${base}/v2/schedules/${old.scheduleId}`, { method: 'DELETE', headers: auth });
  }
  const res = await fetch(`${base}/v2/schedules/${destination}`, {
    method: 'POST',
    headers: { ...auth, 'Upstash-Cron': '*/5 * * * *', 'Upstash-Method': 'GET', 'Upstash-Forward-X-Scandle-Passcode': passcode },
  });
  const json = (await res.json().catch(() => null)) as { scheduleId?: string; error?: string } | null;
  if (!res.ok || !json?.scheduleId) throw new Error(`QStash 예약 오류: ${json?.error ?? res.status}`);
  return { scheduleId: json.scheduleId, destination };
}

export default async function handler(req: any, res: any): Promise<void> {
  res.setHeader('cache-control', 'no-store');
  const pass = process.env.SCANDLE_PASSCODE;
  const url = new URL(req.url ?? '/', 'http://x');
  const given = req.headers['x-scandle-passcode'] ?? req.query?.key ?? url.searchParams.get('key');
  if (!pass || given !== pass) {
    res.status(401).json({ error: '접속 비밀번호가 맞지 않습니다.' });
    return;
  }
  if (!redisConfig()) {
    res.status(500).json({ error: '클라우드 저장소(Upstash Redis)가 연결되지 않았습니다.' });
    return;
  }
  const fn = String(req.query?.fn ?? url.searchParams.get('fn') ?? 'check');
  try {
    if (fn === 'schedule') {
      const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '');
      res.status(200).json(await schedule(host, pass));
      return;
    }
    if (fn === 'test') {
      await telegram('✅ s.candle 텔레그램 알림이 연결되었습니다.');
      res.status(200).json({ ok: true });
      return;
    }
    res.status(200).json(await check());
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : String(e) });
  }
}
