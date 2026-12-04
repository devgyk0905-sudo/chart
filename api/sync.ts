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
      incoming.forEach(([k, it], i) => {
        const old = parseItem(now[i]);
        if (!old || it.t > old.t) writes.push(k, JSON.stringify({ t: it.t, v: it.v }));
      });
      if (writes.length) await redis([['HSET', HASH, ...writes]]);
      res.status(200).json({ accepted: writes.length / 2 });
      return;
    }
    res.status(405).json({ error: 'GET or POST' });
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : String(e) });
  }
}
