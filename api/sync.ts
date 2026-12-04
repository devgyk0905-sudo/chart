/**
 * Cloud sync for s.candle: one person's drawings, folders, watchlist and settings kept in an
 * Upstash Redis database (Vercel Marketplace), so every browser and phone shows the same charts.
 *
 * Environment variables: the Upstash integration adds KV_REST_API_URL and KV_REST_API_TOKEN
 * (or UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). SCANDLE_PASSCODE guards it, as for /api/kis.
 *
 * Every saved item is { t, v }: the time it last changed in a browser, and its text (null when it
 * was removed). The newer time wins, item by item.
 *
 * GET  /api/sync            -> { items: { key: { t, v } } }
 * POST /api/sync  { items } -> { accepted }
 */

const HASH = 'scandle:state';
/** Earlier versions of each key (newest first), so the whole state can be put back to a past moment. */
const HIST = (k: string) => `scandle:hist:${k}`;
const HIST_KEYS = 'scandle:histkeys';
const HIST_LEN = 40;
const HIST_TTL = 60 * 60 * 24 * 30;
/** Imported price data is large and replaceable; it gets no history. */
const noHistory = (k: string) => k.includes(':csv:data');

interface Item {
  t: number;
  v: string | null;
}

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
  const failed = json.find((r) => r.error);
  if (failed) throw new Error(`저장소 오류: ${failed.error}`);
  return json.map((r) => r.result);
}

const parseItem = (raw: unknown): Item | null => {
  if (typeof raw !== 'string') return null;
  try {
    const it = JSON.parse(raw) as Item;
    return typeof it.t === 'number' && (typeof it.v === 'string' || it.v === null) ? it : null;
  } catch {
    return null;
  }
};

async function readBody(req: any): Promise<unknown> {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function remember(k: string, old: Item): unknown[][] {
  return [
    ['LPUSH', HIST(k), JSON.stringify(old)],
    ['LTRIM', HIST(k), 0, HIST_LEN - 1],
    ['EXPIRE', HIST(k), HIST_TTL],
    ['SADD', HIST_KEYS, k],
  ];
}

/** Every key's current item and its kept earlier versions. */
async function everything(): Promise<Map<string, { current: Item | null; past: Item[] }>> {
  const [flat, keys] = await redis([['HGETALL', HASH], ['SMEMBERS', HIST_KEYS]]);
  const out = new Map<string, { current: Item | null; past: Item[] }>();
  const list = Array.isArray(flat) ? flat : [];
  for (let i = 0; i + 1 < list.length; i += 2) out.set(String(list[i]), { current: parseItem(list[i + 1]), past: [] });
  const histKeys = (Array.isArray(keys) ? keys : []).map(String);
  for (let i = 0; i < histKeys.length; i += 200) {
    const part = histKeys.slice(i, i + 200);
    const lists = await redis(part.map((k) => ['LRANGE', HIST(k), 0, -1]));
    part.forEach((k, j) => {
      const past = (Array.isArray(lists[j]) ? (lists[j] as unknown[]) : []).map(parseItem).filter((x): x is Item => !!x);
      const entry = out.get(k) ?? { current: null, past: [] };
      entry.past = past;
      out.set(k, entry);
    });
  }
  return out;
}

export default async function handler(req: any, res: any): Promise<void> {
  res.setHeader('cache-control', 'no-store');
  const pass = process.env.SCANDLE_PASSCODE;
  if (!pass) {
    res.status(500).json({ error: 'Vercel 환경 변수 SCANDLE_PASSCODE를 먼저 넣어 주세요.' });
    return;
  }
  if (req.headers['x-scandle-passcode'] !== pass) {
    res.status(401).json({ error: '접속 비밀번호가 맞지 않습니다.' });
    return;
  }
  if (!redisConfig()) {
    res.status(500).json({ error: '클라우드 저장소(Upstash Redis)가 이 프로젝트에 연결되지 않았습니다. 연결 후 Redeploy해 주세요.' });
    return;
  }
  try {
    const fn = String(req.query?.fn ?? new URL(req.url ?? '/', 'http://x').searchParams.get('fn') ?? '');
    if (req.method === 'GET' && fn === 'points') {
      // Moments that can be returned to: each time something changed, to the minute.
      const all = await everything();
      const times = new Set<number>();
      for (const { current, past } of all.values()) {
        if (current) times.add(Math.floor(current.t / 60000) * 60000);
        for (const p of past) times.add(Math.floor(p.t / 60000) * 60000);
      }
      res.status(200).json({ points: [...times].sort((a, b) => b - a).slice(0, 200) });
      return;
    }
    if (req.method === 'POST' && fn === 'restore') {
      // Puts every key back as it was at the end of the chosen minute; the result is saved as a new change.
      const body = (await readBody(req)) as { at?: number };
      const at = Number(body.at);
      if (!Number.isFinite(at)) {
        res.status(400).json({ error: 'at' });
        return;
      }
      const until = Math.floor(at / 60000) * 60000 + 59999;
      const stamp = Date.now();
      const writes: string[] = [];
      const hist: unknown[][] = [];
      for (const [k, { current, past }] of await everything()) {
        if (!current || current.t <= until) continue;
        const then = past.find((p) => p.t <= until);
        const v = then ? then.v : null;
        if (v === current.v) continue;
        writes.push(k, JSON.stringify({ t: stamp, v }));
        if (!noHistory(k)) hist.push(...remember(k, current));
      }
      if (writes.length) await redis([['HSET', HASH, ...writes], ...hist]);
      res.status(200).json({ restored: writes.length / 2 });
      return;
    }
    if (req.method === 'GET') {
      const [flat] = await redis([['HGETALL', HASH]]);
      const items: Record<string, Item> = {};
      const list = Array.isArray(flat) ? flat : [];
      for (let i = 0; i + 1 < list.length; i += 2) {
        const it = parseItem(list[i + 1]);
        if (it) items[String(list[i])] = it;
      }
      res.status(200).json({ items });
      return;
    }
    if (req.method === 'POST') {
      const body = (await readBody(req)) as { items?: Record<string, Item> };
      const incoming = Object.entries(body.items ?? {}).filter(
        ([k, it]) => typeof k === 'string' && k.length <= 300 && it && typeof it.t === 'number' && (typeof it.v === 'string' || it.v === null),
      );
      if (incoming.length === 0) {
        res.status(200).json({ accepted: 0 });
        return;
      }
      const [current] = await redis([['HMGET', HASH, ...incoming.map(([k]) => k)]]);
      const now = Array.isArray(current) ? current : [];
      const writes: string[] = [];
      const hist: unknown[][] = [];
      incoming.forEach(([k, it], i) => {
        const old = parseItem(now[i]);
        if (!old || it.t > old.t) {
          writes.push(k, JSON.stringify({ t: it.t, v: it.v }));
          if (old && old.v !== it.v && !noHistory(k)) hist.push(...remember(k, old));
        }
      });
      if (writes.length) await redis([['HSET', HASH, ...writes], ...hist]);
      res.status(200).json({ accepted: writes.length / 2 });
      return;
    }
    res.status(405).json({ error: 'GET or POST' });
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : String(e) });
  }
}
