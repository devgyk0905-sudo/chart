/**
 * Korea Investment & Securities (한국투자증권) Open API relay for s.candle.
 *
 * Runs as a Vercel serverless function. The browser cannot call KIS directly (no CORS), and the
 * app key and secret must never reach the browser, so this function holds them (Vercel environment
 * variables) and only exposes read-only quotes. It never calls an order or account endpoint.
 *
 * Environment variables (Vercel > Project > Settings > Environment Variables):
 *   KIS_APP_KEY, KIS_APP_SECRET   the KIS Developers app key and secret
 *   SCANDLE_PASSCODE              a password the app sends, so no one else can use this relay
 *
 * GET /api/kis?fn=candles&code=005930&tf=1D&before=<ms>&limit=300[&type=index]
 * GET /api/kis?fn=search&q=삼성
 * GET /api/kis?fn=symbol&code=005930
 * GET /api/kis?fn=ping
 */
import { inflateRawSync } from 'node:zlib';

/** Vercel: calls are spaced out for KIS's per-second limit, so long histories need more than the default time. */
export const maxDuration = 60;

const BASE = 'https://openapi.koreainvestment.com:9443';
const KST = 9 * 3600_000;
const DAY = 86_400_000;

interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ---------------------------------------------------------------- access token (cached while the instance is warm)

let token: { value: string; expires: number } | null = null;
let tokenPromise: Promise<string> | null = null;

async function getToken(): Promise<string> {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    const res = await fetch(`${BASE}/oauth2/tokenP`, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ grant_type: 'client_credentials', appkey: process.env.KIS_APP_KEY, appsecret: process.env.KIS_APP_SECRET }),
    });
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string; msg1?: string };
    if (!res.ok || !json.access_token) throw new Error(`한투 토큰 발급 실패: ${json.error_description ?? json.msg1 ?? res.status}`);
    token = { value: json.access_token, expires: Date.now() + (json.expires_in ?? 86_400) * 1000 };
    return token.value;
  })();
  try {
    return await tokenPromise;
  } finally {
    tokenPromise = null;
  }
}

let lastCall = 0;
async function kis(path: string, trId: string, params: Record<string, string>): Promise<any> {
  // KIS limits calls per second per app (new apps get a lower limit), and several relay instances can
  // run at once. Space calls out here and retry the "too many per second" answer a few times.
  for (let attempt = 0; ; attempt++) {
    try {
      return await kisOnce(path, trId, params);
    } catch (e) {
      const busy = e instanceof Error && /초당|EGW00201/.test(e.message);
      if (!busy || attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, 300 + attempt * 300 + Math.random() * 200));
    }
  }
}

async function kisOnce(path: string, trId: string, params: Record<string, string>): Promise<any> {
  const wait = lastCall + 260 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const t = await getToken();
  const res = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      authorization: `Bearer ${t}`,
      appkey: process.env.KIS_APP_KEY ?? '',
      appsecret: process.env.KIS_APP_SECRET ?? '',
      tr_id: trId,
      custtype: 'P',
    },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || (json.rt_cd !== undefined && json.rt_cd !== '0')) {
    if (json?.msg_cd === 'EGW00123' || json?.msg_cd === 'EGW00121') token = null; // expired or invalid token: issue a new one next time
    throw new Error(`한투 응답 오류: ${json?.msg1 ?? res.status}`);
  }
  return json;
}

// ---------------------------------------------------------------- helpers

const ymd = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10).replace(/-/g, '');
/** "20261204" + "093000" (KST) to UTC ms. */
const kstTime = (date: string, hms = '000000') =>
  Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8), +hms.slice(0, 2), +hms.slice(2, 4), +hms.slice(4, 6)) - KST;
const num = (v: unknown) => Number(v ?? 0);

/** Groups bars into buckets keyed by `keyOf` (start time of the bucket). */
function group(bars: Bar[], keyOf: (t: number) => number): Bar[] {
  const out: Bar[] = [];
  for (const b of bars) {
    const k = keyOf(b.time);
    const last = out[out.length - 1];
    if (last && last.time === k) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else out.push({ ...b, time: k });
  }
  return out;
}

// ---------------------------------------------------------------- daily and longer

const PERIOD: Record<string, string> = { '1D': 'D', '1W': 'W', '1M': 'M', '6M': 'M', '1Y': 'Y' };

async function periodBars(code: string, tf: string, before: number, limit: number, index: boolean): Promise<Bar[]> {
  const period = PERIOD[tf];
  const want = tf === '6M' ? limit * 6 : limit;
  let end = ymd(before - 1);
  const all: Bar[] = [];
  for (let i = 0; i < 12 && all.length < want; i++) {
    const start = '19800101';
    const json = index
      ? await kis('/uapi/domestic-stock/v1/quotations/inquire-daily-indexchartprice', 'FHKUP03500100', {
          FID_COND_MRKT_DIV_CODE: 'U',
          FID_INPUT_ISCD: code,
          FID_INPUT_DATE_1: start,
          FID_INPUT_DATE_2: end,
          FID_PERIOD_DIV_CODE: period,
        })
      : await kis('/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice', 'FHKST03010100', {
          FID_COND_MRKT_DIV_CODE: 'J',
          FID_INPUT_ISCD: code,
          FID_INPUT_DATE_1: start,
          FID_INPUT_DATE_2: end,
          FID_PERIOD_DIV_CODE: period,
          FID_ORG_ADJ_PRC: '0',
        });
    const rows: any[] = (json.output2 ?? []).filter((r: any) => r && r.stck_bsop_date);
    if (rows.length === 0) break;
    for (const r of rows) {
      const open = num(r.stck_oprc ?? r.bstp_nmix_oprc);
      const close = num(r.stck_clpr ?? r.bstp_nmix_prpr);
      if (!close) continue;
      // Daily and longer bars are stamped at 00:00 UTC of their date, like the crypto sources, so the app's
      // calendar bucketing (days, weeks from Monday, months) lines up.
      all.push({
        time: Date.UTC(+r.stck_bsop_date.slice(0, 4), +r.stck_bsop_date.slice(4, 6) - 1, +r.stck_bsop_date.slice(6, 8)),
        open: open || close,
        high: num(r.stck_hgpr ?? r.bstp_nmix_hgpr) || close,
        low: num(r.stck_lwpr ?? r.bstp_nmix_lwpr) || close,
        close,
        volume: num(r.acml_vol),
      });
    }
    const oldest = rows[rows.length - 1].stck_bsop_date as string;
    end = ymd(kstTime(oldest) - 1);
    if (rows.length < 50) break;
  }
  let bars = all.sort((a, b) => a.time - b.time).filter((b, i, arr) => i === 0 || b.time !== arr[i - 1].time);
  // KIS dates weekly bars by their first trading day and monthly bars by the first or last; snap them
  // to Monday and to the 1st so they match the app's buckets.
  if (tf === '1W') bars = group(bars, (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY);
  if (tf === '1M' || tf === '6M') bars = group(bars, (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); });
  if (tf === '6M') {
    // Half-years starting January and July, like TradingView.
    bars = group(bars, (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() < 6 ? 0 : 6, 1); });
  }
  return bars.filter((b) => b.time < before).slice(-limit);
}

// ---------------------------------------------------------------- minutes (up to a year back, 120 per call)

const MINUTES: Record<string, number> = { '1m': 1, '5m': 5, '15m': 15, '1h': 60, '4h': 240 };

async function minuteBars(code: string, tf: string, before: number, limit: number): Promise<Bar[]> {
  const span = MINUTES[tf];
  const want = limit * span;
  const ones: Bar[] = [];
  // Walk back from `before`: each call returns up to 120 one-minute bars ending at the given date and time.
  let cursor = Math.min(before - 1, Date.now());
  for (let i = 0; i < 25 && ones.length < want; i++) {
    const d = new Date(cursor + KST);
    const date = d.toISOString().slice(0, 10).replace(/-/g, '');
    const hms = d.toISOString().slice(11, 19).replace(/:/g, '');
    const time = hms > '153000' ? '153000' : hms < '090000' ? null : hms;
    if (!time) {
      cursor = kstTime(date) - 1 - 8 * 3600_000; // previous day, 15:59 KST
      continue;
    }
    const json = await kis('/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice', 'FHKST03010230', {
      FID_COND_MRKT_DIV_CODE: 'J',
      FID_INPUT_ISCD: code,
      FID_INPUT_HOUR_1: time,
      FID_INPUT_DATE_1: date,
      FID_PW_DATA_INCU_YN: 'Y',
      FID_FAKE_TICK_INCU_YN: '',
    });
    const rows: any[] = (json.output2 ?? []).filter((r: any) => r && r.stck_bsop_date && r.stck_cntg_hour);
    if (rows.length === 0) {
      cursor = kstTime(date) - 1 - 8 * 3600_000;
      continue;
    }
    for (const r of rows) {
      ones.push({
        time: kstTime(r.stck_bsop_date, r.stck_cntg_hour),
        open: num(r.stck_oprc),
        high: num(r.stck_hgpr),
        low: num(r.stck_lwpr),
        close: num(r.stck_prpr),
        volume: num(r.cntg_vol),
      });
    }
    const oldest = rows[rows.length - 1];
    cursor = kstTime(oldest.stck_bsop_date, oldest.stck_cntg_hour) - 60_000;
  }
  const sorted = ones.sort((a, b) => a.time - b.time).filter((b, i, arr) => b.time < before && (i === 0 || b.time !== arr[i - 1].time));
  if (span === 1) return sorted.slice(-limit);
  // Buckets counted from the 09:00 KST open, so 1h bars start at 9, 10, ... and 4h bars at 9:00 and 13:00.
  const bars = group(sorted, (t) => {
    const k = t + KST;
    const dayStart = k - (k % DAY);
    const open = dayStart + 9 * 3600_000;
    return open + Math.floor((k - open) / (span * 60_000)) * span * 60_000 - KST;
  });
  return bars.slice(-limit);
}

// ---------------------------------------------------------------- symbol list (KIS master files)

interface Listing {
  code: string;
  name: string;
  market: 'KOSPI' | 'KOSDAQ';
  group: string;
}

let listings: Listing[] | null = null;

function unzipFirst(buf: Buffer): Buffer {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const method = buf.readUInt16LE(cdOffset + 10);
  const size = buf.readUInt32LE(cdOffset + 20);
  const local = buf.readUInt32LE(cdOffset + 42);
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const data = buf.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data);
}

async function loadMaster(file: string, market: Listing['market'], tail: number): Promise<Listing[]> {
  const res = await fetch(`https://new.real.download.dws.co.kr/common/master/${file}.mst.zip`);
  if (!res.ok) throw new Error(`종목 목록을 받지 못했습니다 (${res.status})`);
  const text = new TextDecoder('euc-kr').decode(unzipFirst(Buffer.from(await res.arrayBuffer())));
  const out: Listing[] = [];
  for (const row of text.split('\n')) {
    if (row.length <= tail + 21) continue;
    const head = row.slice(0, row.length - tail);
    const code = head.slice(0, 9).trim();
    const name = head.slice(21).trim();
    if (/^[0-9A-Z]{6}$/.test(code) && name) out.push({ code, name, market, group: row.slice(row.length - tail, row.length - tail + 2) });
  }
  return out;
}

async function getListings(): Promise<Listing[]> {
  if (listings) return listings;
  const [kospi, kosdaq] = await Promise.all([loadMaster('kospi_code', 'KOSPI', 228), loadMaster('kosdaq_code', 'KOSDAQ', 222)]);
  listings = [...kospi, ...kosdaq];
  return listings;
}

const INDEXES: Listing[] = [
  { code: '0001', name: '코스피', market: 'KOSPI', group: 'IX' },
  { code: '1001', name: '코스닥', market: 'KOSDAQ', group: 'IX' },
  { code: '2001', name: '코스피200', market: 'KOSPI', group: 'IX' },
];

// ---------------------------------------------------------------- handler

export default async function handler(req: any, res: any): Promise<void> {
  res.setHeader('cache-control', 'no-store');
  const q = req.query ?? {};
  const pass = process.env.SCANDLE_PASSCODE;
  if (!process.env.KIS_APP_KEY || !process.env.KIS_APP_SECRET || !pass) {
    res.status(500).json({ error: 'Vercel 환경 변수 KIS_APP_KEY, KIS_APP_SECRET, SCANDLE_PASSCODE 를 먼저 넣어 주세요.' });
    return;
  }
  if (req.headers['x-scandle-passcode'] !== pass) {
    res.status(401).json({ error: '접속 비밀번호가 맞지 않습니다.' });
    return;
  }
  try {
    switch (q.fn) {
      case 'ping':
        await getToken();
        res.status(200).json({ ok: true });
        return;
      case 'candles': {
        const code = String(q.code ?? '');
        const tf = String(q.tf ?? '1D');
        const index = q.type === 'index';
        if (!/^[0-9A-Z]{4,6}$/.test(code)) throw new Error('종목 코드가 올바르지 않습니다.');
        const before = Number(q.before) || Date.now() + DAY;
        const limit = Math.max(1, Math.min(Number(q.limit) || 300, 1000));
        let bars: Bar[];
        if (PERIOD[tf]) bars = await periodBars(code, tf, before, limit, index);
        else if (MINUTES[tf] && !index) bars = await minuteBars(code, tf, before, limit);
        else throw new Error('지원하지 않는 봉 단위입니다.');
        res.status(200).json({ bars });
        return;
      }
      case 'search': {
        const term = String(q.q ?? '').trim().toUpperCase();
        const all = [...INDEXES, ...(await getListings())];
        const hits = term
          ? all.filter((l) => l.code.startsWith(term) || l.name.toUpperCase().includes(term))
          : INDEXES.concat(all.filter((l) => ['005930', '000660', '373220', '005380', '035420'].includes(l.code)));
        res.status(200).json({ symbols: hits.slice(0, 50) });
        return;
      }
      case 'symbol': {
        const code = String(q.code ?? '');
        const hit = INDEXES.find((l) => l.code === code) ?? (await getListings()).find((l) => l.code === code) ?? null;
        res.status(200).json({ symbol: hit });
        return;
      }
      default:
        res.status(400).json({ error: 'unknown fn' });
    }
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : String(e) });
  }
}
