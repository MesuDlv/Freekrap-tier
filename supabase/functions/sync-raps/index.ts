// supabase/functions/sync-raps/index.ts
//
// Se ejecuta cuando alguien entra a la página. Busca en YouTube los raps de 2026 que todavía
// no estén guardados y los deja en la tabla `live_raps`; la página los une con el archivo diario.
//
//  · Como máximo una consulta a YouTube por minuto en total (aunque entre mucha gente).
//  · Descubre videos nuevos por el feed RSS de cada canal (no gasta cuota de la API) y solo
//    pide detalles a la API de los videos que aún no conocía.
//  · Descarta Shorts (lista UUSH del canal), directos y videos que no son canciones.
//
// Secretos necesarios (Edge Functions → Secrets): YOUTUBE_API_KEY.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase automáticamente.

declare const Deno: any;

const YEAR_START = '2026-01-01T05:00:00Z'; // año 2026 en hora de Colombia (UTC-5)
const YEAR_END = '2027-01-01T05:00:00Z';
const THROTTLE_SECONDS = 60;
const MAX_NEW_PER_RUN = 100;

const CHANNELS: { key: string; name: string; type: string; value: string }[] = [
  { key: "keyto", name: "Keyto", type: "handle", value: "KeytoOficial" },
  { key: "nyako", name: "Nyako", type: "id", value: "UCDGGtGObzluBVG0kZIL-XYA" },
  { key: "zero", name: "ZerØ", type: "handle", value: "ZerOFreek" },
  { key: "alice", name: "Alice", type: "handle", value: "LightningRoseDoll" },
  { key: "neithanmc", name: "NeithanMc", type: "handle", value: "NeithanMc" },
  { key: "zander", name: "Zander", type: "handle", value: "ZanDeRMusic." },
  { key: "minai", name: "Minai", type: "handle", value: "minaioficial" },
  { key: "megar", name: "MegaR", type: "handle", value: "MegaRMusic" },
  { key: "kballero", name: "Kballero", type: "id", value: "UCuq7bERpDCTiFjAmgz6nfuw" },
  { key: "carraxx", name: "CarRaxX", type: "id", value: "UCwr5YC2GOUsg4phdEbuR-iQ" },
  { key: "kyba", name: "Kyba", type: "handle", value: "KybaRap" },
  { key: "soul", name: "Soul", type: "handle", value: "SoulRap" },
  { key: "byn", name: "Byn", type: "handle", value: "BynMc." },
  { key: "darckstar", name: "DarckStar", type: "id", value: "UCbneww7xrmljaIyUIClcfhg" },
  { key: "bendercat", name: "BenderCat", type: "handle", value: "BenderCatRap" },
  { key: "lucksterr", name: "Lucksterr", type: "id", value: "UCzbFXTN8AsykaQntss-P29Q" },
  { key: "dexuz", name: "Dexuz", type: "handle", value: "DexuzOfficial" },
  { key: "kenn", name: "Kenn", type: "handle", value: "KennRapp" },
  { key: "ashura", name: "Ashura", type: "handle", value: "AshuraGeek" },
  { key: "j4ckk", name: "J4ckk", type: "handle", value: "J4ckkRap" },
  { key: "xander", name: "Xander", type: "id", value: "UCJCPA7fyEDv4ebD1AfM4LsA" },
  { key: "silence", name: "Silence", type: "id", value: "UCuAfWjJvY6jpLJUu6EdxvJw" },
  { key: "alaxtor", name: "Alaxtor", type: "handle", value: "AlaXtoring" },
  { key: "kapo", name: "Kapo", type: "handle", value: "KapoGeek" },
  { key: "doblecero", name: "Doble Cero", type: "username", value: "ckanzeer" },
  { key: "byaki", name: "Byaki", type: "handle", value: "byakirap" },
  { key: "srmecosst", name: "Sr Mecosst", type: "handle", value: "srmecosst" },
  { key: "diestock", name: "Diestock", type: "handle", value: "diestockoficial" },
  { key: "natzhu", name: "Nat Zhu", type: "handle", value: "natzhu." },
  { key: "moonhani", name: "Moonhani", type: "handle", value: "moonhanis" },
  { key: "jhorzkov", name: "Jhorzkov", type: "handle", value: "Jhorzkov" },
  { key: "azuhh", name: "Azuhh", type: "handle", value: "AzuhhMusic" },
  { key: "skiro", name: "Skiro", type: "handle", value: "Skirorap" }
];

// Videos que NO son canciones pero la API no distingue. Agrega IDs aquí.
const MANUAL_EXCLUDE_IDS = new Set<string>([
  'aQyAGomjVfU', // Keyto – "Cuenta la leyenda de un rey y un mago…" (es un Short)
]);

const EXCLUDE_TITLE_PATTERNS: RegExp[] = [
  /gracias a todos/i, /muchas gracias/i, /\ben vivo\b/i, /\blive\b/i, /q *& *a/i,
  /reacciona(ndo)?\b/i, /vlog/i, /an[uú]ncio/i, /bot[oó]n de oro/i,
  /cerraron mi canal/i, /me devolvieron/i, /golden play/i, /\bteaser\b/i,
  /especial \d+ ?k/i, /lo mejor del/i, /\btop \d+\b/i, /ranking/i,
  /opening.*espa[ñn]ol latino/i, /cover.*opening/i, /unboxing/i, /haul\b/i,
  /pregúntame|preguntame/i,
  /reto del espejo/i, /mirror challenge/i, /reto viral/i,
  /probando (filtros|efectos)/i, /detrás de c[aá]maras/i, /making of/i,
];
const MIN_DURATION_SECONDS = 60;
const LIVE_MIN_DURATION_TO_EXCLUDE = 660; // 11 min: un directo/estreno más largo que esto se descarta

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Los errores se guardan en los logs SIN la clave de YouTube, y hacia afuera solo sale un código.
const clean = (e: unknown) => String(e).replace(/key=[^&\s"')]+/gi, 'key=***');
const classify = (e: unknown) => {
  const m = String(e);
  if (m.startsWith('Error: db ') || m.startsWith('db ')) return 'db';
  if (/^(Error: )?(channels|videos|playlistItems):/.test(m)) return 'youtube';
  return 'unknown';
};

const t = (iso: string) => Date.parse(iso);
const inYear = (iso: string) => t(iso) >= t(YEAR_START) && t(iso) < t(YEAR_END);

// ---------- Acceso a la base de datos (API REST de Supabase) ----------
async function db(env: any, path: string, init: any = {}) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.KEY,
      // Las claves nuevas (sb_secret_…) no son JWT: solo van en "apikey". Las clásicas (eyJ…) van en ambos.
      ...(String(env.KEY).startsWith('eyJ') ? { Authorization: `Bearer ${env.KEY}` } : {}),
      'Content-Type': 'application/json', ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`db ${path.split('?')[0]}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const upsert = (env: any, table: string, rows: any[], conflict: string) =>
  rows.length
    ? db(env, `${table}?on_conflict=${conflict}`, {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows),
      })
    : Promise.resolve(null);

// ---------- YouTube ----------
async function yt(env: any, endpoint: string, params: Record<string, string>) {
  const qs = new URLSearchParams({ ...params, key: env.YT_KEY }).toString();
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${qs}`);
  const data = await res.json();
  if (data.error) throw new Error(`${endpoint}: ${JSON.stringify(data.error.errors || data.error)}`);
  return data;
}

// Ejecuta `fn` sobre cada elemento con un máximo de `limit` en paralelo.
async function pool<T>(items: T[], limit: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const x = items[i++]; await fn(x); }
  }));
}

async function ensureChannels(env: any) {
  const rows: any[] = await db(env, 'sync_channels?select=key,channel_id');
  const have = new Map(rows.map((r) => [r.key, r.channel_id]));
  const missing = CHANNELS.filter((c) => !have.has(c.key));
  const added: any[] = [];
  await pool(missing, 5, async (c) => {
    try {
      const p = c.type === 'id' ? { id: c.value } : c.type === 'handle' ? { forHandle: c.value } : { forUsername: c.value };
      let data = await yt(env, 'channels', { part: 'snippet', ...p });
      // Si un @usuario con punto final no se encuentra, se prueba sin el punto.
      if (!data.items?.[0] && c.type === 'handle' && c.value.endsWith('.')) {
        data = await yt(env, 'channels', { part: 'snippet', forHandle: c.value.replace(/\.+$/, '') });
      }
      const item = data.items?.[0];
      if (!item) return;
      const th = item.snippet?.thumbnails || {};
      added.push({ key: c.key, channel_id: item.id, avatar: (th.medium || th.high || th.default || {}).url || null });
    } catch (e) { console.error('canal', c.key, clean(e)); }
  });
  await upsert(env, 'sync_channels', added, 'key');
  added.forEach((a) => have.set(a.key, a.channel_id));
  return CHANNELS.filter((c) => have.has(c.key)).map((c) => ({ key: c.key, channelId: have.get(c.key) as string }));
}

// Últimos videos de un canal: primero por RSS (gratis); si falla, por la lista de videos largos.
async function latestOf(env: any, ch: { channelId: string }): Promise<{ id: string; publishedAt: string }[]> {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.channelId}`);
    if (!res.ok) throw new Error(`rss ${res.status}`);
    const xml = await res.text();
    const out: { id: string; publishedAt: string }[] = [];
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const id = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(m[1])?.[1];
      const pub = /<published>([^<]+)<\/published>/.exec(m[1])?.[1];
      if (id && pub) out.push({ id, publishedAt: new Date(pub).toISOString() });
    }
    if (!out.length) throw new Error('rss vacío');
    return out;
  } catch {
    const data = await yt(env, 'playlistItems', {
      part: 'contentDetails', maxResults: '15', playlistId: `UULF${ch.channelId.slice(2)}`,
    });
    return (data.items || [])
      .filter((it: any) => it.contentDetails?.videoPublishedAt)
      .map((it: any) => ({ id: it.contentDetails.videoId, publishedAt: it.contentDetails.videoPublishedAt }));
  }
}

async function existing(env: any, table: string, ids: string[]) {
  const out: string[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const rows: any[] = await db(env, `${table}?id=in.(${chunk.join(',')})&select=id`);
    rows.forEach((r) => out.push(r.id));
  }
  return out;
}

const parseDuration = (iso: string) => {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
};

function excludeReason(v: any): string | null {
  const snip = v.snippet;
  if (snip.liveBroadcastContent && snip.liveBroadcastContent !== 'none') return 'en_vivo_ahora';
  const dur = parseDuration(v.contentDetails?.duration);
  if (v.liveStreamingDetails && dur > LIVE_MIN_DURATION_TO_EXCLUDE) return 'directo_largo';
  if (dur > 0 && dur < MIN_DURATION_SECONDS) return 'muy_corto';
  const title = snip.title || '';
  const desc = snip.description || '';
  if (/#shorts?\b/i.test(title) || /#shorts?\b/i.test(desc)) return 'hashtag_shorts';
  if (EXCLUDE_TITLE_PATTERNS.some((rx) => rx.test(title))) return 'patron_titulo';
  return null;
}
const bestThumb = (th: any = {}) => (th.maxres || th.high || th.standard || th.medium || th.default || {}).url || '';

// Busca raps nuevos y los guarda. Devuelve cuántos nuevos se agregaron.
async function discover(env: any): Promise<number> {
  const channels = await ensureChannels(env);

  const cands = new Map<string, { channelKey: string; channelId: string }>();
  await pool(channels, 8, async (ch) => {
    try {
      for (const it of await latestOf(env, ch)) {
        if (inYear(it.publishedAt)) cands.set(it.id, { channelKey: ch.key, channelId: ch.channelId });
      }
    } catch (e) { console.error('feed', ch.key, clean(e)); }
  });
  if (!cands.size) return 0;

  const ids = [...cands.keys()];
  const known = new Set([...(await existing(env, 'live_raps', ids)), ...(await existing(env, 'rejected_videos', ids))]);
  const fresh = ids.filter((id) => !known.has(id)).slice(0, MAX_NEW_PER_RUN);
  if (!fresh.length) return 0;

  // Shorts de los canales que tienen videos nuevos
  const shortIds = new Set<string>();
  await pool([...new Set(fresh.map((id) => cands.get(id)!.channelId))], 6, async (cid) => {
    try {
      const data = await yt(env, 'playlistItems', { part: 'contentDetails', maxResults: '50', playlistId: `UUSH${cid.slice(2)}` });
      (data.items || []).forEach((it: any) => shortIds.add(it.contentDetails.videoId));
    } catch { /* este canal puede no tener lista de Shorts */ }
  });

  const accepted: any[] = [];
  const rejected: any[] = [];
  for (let i = 0; i < fresh.length; i += 50) {
    const data = await yt(env, 'videos', {
      part: 'snippet,statistics,contentDetails,liveStreamingDetails', id: fresh.slice(i, i + 50).join(','),
    });
    for (const v of data.items || []) {
      const reason = MANUAL_EXCLUDE_IDS.has(v.id) ? 'manual' : shortIds.has(v.id) ? 'short' : excludeReason(v);
      if (reason || !inYear(v.snippet.publishedAt)) { rejected.push({ id: v.id, reason: reason || 'fuera_de_2026' }); continue; }
      accepted.push({
        id: v.id, title: v.snippet.title, thumbnail: bestThumb(v.snippet.thumbnails),
        channel_key: cands.get(v.id)!.channelKey, published_at: v.snippet.publishedAt,
        views: parseInt(v.statistics?.viewCount || '0', 10),
      });
    }
  }
  await upsert(env, 'live_raps', accepted, 'id');
  await upsert(env, 'rejected_videos', rejected, 'id');
  return accepted.length;
}

export async function runSync(env: any) {
  const now = Date.now();
  let synced = false;
  let found = 0;
  let error: string | null = null;

  // Solo una consulta por minuto en total: se "reclama" el turno con una actualización condicional.
  const cutoff = new Date(now - THROTTLE_SECONDS * 1000).toISOString();
  const claimed = await db(env, `sync_state?id=eq.1&last_run_at=lt.${encodeURIComponent(cutoff)}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ last_run_at: new Date(now).toISOString() }),
  });

  if (claimed?.length && !env.YT_KEY) {
    error = 'missing_youtube_key'; // falta el secreto YOUTUBE_API_KEY en Edge Functions → Secrets
    await db(env, 'sync_state?id=eq.1', { method: 'PATCH', body: JSON.stringify({ last_run_at: '1970-01-01T00:00:00Z' }) }).catch(() => {});
  } else if (claimed?.length) {
    try {
      found = await discover(env);
      synced = true;
      await db(env, 'sync_state?id=eq.1', { method: 'PATCH', body: JSON.stringify({ last_found: found }) });
    } catch (e) {
      error = classify(e);
      console.error('sync:', clean(e));
      // se libera el turno para que la próxima visita lo reintente
      await db(env, 'sync_state?id=eq.1', { method: 'PATCH', body: JSON.stringify({ last_run_at: '1970-01-01T00:00:00Z' }) }).catch(() => {});
    }
  }

  const rows: any[] = await db(
    env,
    `live_raps?published_at=gte.${encodeURIComponent(YEAR_START)}&published_at=lt.${encodeURIComponent(YEAR_END)}`
      + '&select=id,title,thumbnail,channel_key,published_at,views&order=published_at.desc&limit=1000',
  );
  const raps = rows.map((r) => ({
    id: r.id, title: r.title, thumbnail: r.thumbnail, channelKey: r.channel_key,
    publishedAt: new Date(r.published_at).toISOString().replace('.000Z', 'Z'), views: r.views,
  }));
  return { raps, synced, found, error };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    const env = {
      SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
      KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
      YT_KEY: Deno.env.get('YOUTUBE_API_KEY'),
    };
    return json(await runSync(env));
  } catch (e) {
    console.error('handler:', clean(e));
    // reason: db = falta ejecutar step9.sql o la clave de servicio · youtube = clave/cuota · unknown = otro
    return json({ error: 'sync_failed', reason: classify(e) }, 500);
  }
});
