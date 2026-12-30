// scripts/fetch-raps-2026.js
//
// Genera public/data/raps-2026.json con SOLO los raps publicados en 2026
// (hora de Colombia). Reutiliza la lógica de Freekdle, pero:
//  - se detiene al llegar a videos de 2025 (la playlist de subidas viene de
//    más nuevo a más viejo), así gasta muy poca cuota de la API;
//  - no infiere franquicias (no hacen falta aquí);
//  - solo usa search.list de respaldo si pasas --backup-search (cuesta 100
//    unidades por canal; pensado para la corrida diaria, no para el sync al entrar).
//
// Uso local:  YOUTUBE_API_KEY=tu_clave node scripts/fetch-raps-2026.js
// Requiere Node 18+.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_KEY = process.env.YOUTUBE_API_KEY;
if (!API_KEY) { console.error('Falta la variable de entorno YOUTUBE_API_KEY.'); process.exit(1); }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://www.googleapis.com/youtube/v3';
const OUTPUT_PATH = path.join(__dirname, '..', 'public', 'data', 'raps-2026.json');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'creators.json'), 'utf-8'));
const BACKUP_SEARCH = process.argv.includes('--backup-search');

// Rango del año en hora de Colombia (UTC-5)
const YEAR_START = '2026-01-01T05:00:00Z';
const YEAR_END = '2027-01-01T05:00:00Z';

// Videos que NO son canciones pero la API no distingue. Agrega IDs aquí.
const MANUAL_EXCLUDE_IDS = new Set([
  'aQyAGomjVfU', // Keyto – "Cuenta la leyenda de un rey y un mago…" (es un Short)
  // 'VIDEO_ID',
]);

const EXCLUDE_TITLE_PATTERNS = [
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function apiGet(endpoint, params) {
  const qs = new URLSearchParams({ ...params, key: API_KEY }).toString();
  const res = await fetch(`${BASE}/${endpoint}?${qs}`);
  const data = await res.json();
  if (data.error) throw new Error(`${endpoint} error: ${JSON.stringify(data.error.errors || data.error)}`);
  return data;
}

async function resolveChannel(ch) {
  const params = ch.type === 'id' ? { id: ch.value }
    : ch.type === 'handle' ? { forHandle: ch.value }
    : { forUsername: ch.value };
  // snippet trae la foto de perfil en la misma llamada (no cuesta cuota extra).
  let data = await apiGet('channels', { part: 'contentDetails,snippet', ...params });
  // Algunos enlaces traen un punto al final del @usuario: si no se encuentra, se prueba sin él.
  if (!data.items?.[0] && ch.type === 'handle' && ch.value.endsWith('.')) {
    data = await apiGet('channels', { part: 'contentDetails,snippet', forHandle: ch.value.replace(/\.+$/, '') });
  }
  const item = data.items?.[0];
  if (!item) throw new Error(`No se encontró el canal de ${ch.name} (${ch.type}=${ch.value})`);
  const t = item.snippet?.thumbnails || {};
  return {
    channelId: item.id,
    uploadsPlaylistId: item.contentDetails.relatedPlaylists.uploads,
    avatar: (t.medium || t.high || t.default || {}).url || null,
  };
}

// Recorre la playlist de subidas (nuevo -> viejo) y para al salir de 2026.
async function getIdsOf2026(playlistId) {
  const ids = [];
  let pageToken = '';
  let reachedOlder = false;
  do {
    const data = await apiGet('playlistItems', {
      part: 'contentDetails', maxResults: '50', playlistId, pageToken,
    });
    for (const it of data.items || []) {
      const published = it.contentDetails.videoPublishedAt;
      if (published && published < YEAR_START) { reachedOlder = true; continue; }
      ids.push(it.contentDetails.videoId);
    }
    pageToken = data.nextPageToken || '';
    await sleep(60);
  } while (pageToken && !reachedOlder);
  return ids;
}

// YouTube tiene listas automáticas por canal: UULF = solo videos largos (sin Shorts ni
// directos) y UUSH = solo Shorts. Se arman con el ID del canal cambiando "UC" por el prefijo.
const longFormPlaylistId = (channelId) => `UULF${channelId.slice(2)}`;
const shortsPlaylistId = (channelId) => `UUSH${channelId.slice(2)}`;

// Devuelve los IDs de 2026 de una lista, o null si la lista no existe / falla.
async function tryIdsOf2026(playlistId) {
  try { return await getIdsOf2026(playlistId); } catch { return null; }
}

async function getRecentViaSearch(channelId) {
  try {
    const data = await apiGet('search', {
      part: 'id', channelId, order: 'date', type: 'video', maxResults: '50', publishedAfter: YEAR_START,
    });
    return (data.items || []).map((it) => it.id?.videoId).filter(Boolean);
  } catch (e) {
    console.error('  (aviso) search.list de respaldo falló:', e.message);
    return [];
  }
}

async function getDetails(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const data = await apiGet('videos', {
      part: 'snippet,statistics,contentDetails,liveStreamingDetails', id: ids.slice(i, i + 50).join(','),
    });
    out.push(...(data.items || []));
    await sleep(60);
  }
  return out;
}

function parseDurationSeconds(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return 0;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}

function getExcludeReason(v) {
  const snip = v.snippet;
  if (snip.liveBroadcastContent && snip.liveBroadcastContent !== 'none') return 'en_vivo_ahora';
  const dur = parseDurationSeconds(v.contentDetails?.duration);
  if (v.liveStreamingDetails && dur > LIVE_MIN_DURATION_TO_EXCLUDE) return 'directo_largo';
  if (dur > 0 && dur < MIN_DURATION_SECONDS) return 'muy_corto';
  const title = snip.title || '';
  const desc = snip.description || '';
  if (/#shorts?\b/i.test(title) || /#shorts?\b/i.test(desc)) return 'hashtag_shorts';
  if (EXCLUDE_TITLE_PATTERNS.some((rx) => rx.test(title))) return 'patron_titulo';
  return null;
}

const bestThumb = (t = {}) => (t.maxres || t.high || t.standard || t.medium || t.default || {}).url || '';

async function main() {
  const raps = [];
  const missing = [];
  const channels = {}; // { channelKey: { avatar } }

  for (const ch of cfg.creators) {
    try {
      const { channelId, uploadsPlaylistId, avatar } = await resolveChannel(ch);
      if (avatar) channels[ch.key] = { avatar };
      // 1) Fuente: la lista de videos largos (sin Shorts). Si no existe o viene vacía, se usan las subidas.
      const longIds = await tryIdsOf2026(longFormPlaylistId(channelId));
      let ids = longIds && longIds.length ? longIds : await getIdsOf2026(uploadsPlaylistId);
      if (BACKUP_SEARCH) ids = [...new Set([...ids, ...(await getRecentViaSearch(channelId))])];
      // 2) Se descartan explícitamente todos los Shorts del canal.
      const shortIds = new Set((await tryIdsOf2026(shortsPlaylistId(channelId))) || []);
      const beforeShorts = ids.length;
      ids = ids.filter((id) => !shortIds.has(id));
      const shortsDropped = beforeShorts - ids.length;
      const videos = await getDetails(ids);
      let count = 0;
      for (const v of videos) {
        if (MANUAL_EXCLUDE_IDS.has(v.id)) continue;
        const published = v.snippet.publishedAt;
        if (published < YEAR_START || published >= YEAR_END) continue;
        if (getExcludeReason(v)) continue;
        raps.push({
          id: v.id,
          title: v.snippet.title,
          thumbnail: bestThumb(v.snippet.thumbnails),
          channelKey: ch.key,
          publishedAt: published,
          views: parseInt(v.statistics?.viewCount || '0', 10),
        });
        count++;
      }
      console.log(`✔ ${ch.name}: ${count} raps de 2026${shortsDropped ? ` (${shortsDropped} Shorts excluidos)` : ''}`);
    } catch (e) {
      console.error(`✘ Error con ${ch.name}:`, e.message);
      missing.push(ch.name);
    }
  }

  // Si un canal falló, conservamos sus raps y su foto del archivo anterior para no perderlos.
  if (fs.existsSync(OUTPUT_PATH)) {
    const prev = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf-8'));
    if (missing.length) {
      const failedKeys = new Set(cfg.creators.filter((c) => missing.includes(c.name)).map((c) => c.key));
      raps.push(...prev.raps.filter((r) => failedKeys.has(r.channelKey)));
    }
    for (const [k, v] of Object.entries(prev.channels || {})) if (!channels[k]) channels[k] = v;
  }

  raps.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), channels, raps }));
  console.log(`\nGuardado en ${OUTPUT_PATH} — ${raps.length} raps de 2026.`);
  if (missing.length) console.log('Canales con error:', missing.join(', '));
}

main().catch((e) => { console.error('Error fatal:', e); process.exit(1); });
