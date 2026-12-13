import { DEFAULT_NAMES, DEFAULT_TIERS, rowCountOf } from './tiers.js';

// Genera una imagen PNG con SOLO la tier list (como la de un tier maker): las filas con su nombre
// y las miniaturas de los raps elegidos. Sin título, sin pie y sin márgenes. Las miniaturas se descargan como datos (fetch con CORS);
// si alguna no se puede obtener, se dibuja un recuadro con el título del rap.

const LABEL_W = 170;
const TILE_W = 150;
const TILE_H = 84;
const GAP = 8;
const COLS = 8; // miniaturas por línea
const W = LABEL_W + GAP + COLS * (TILE_W + GAP);
const MIN_ROW_H = 100;
const C = { bg: '#0A0912', panel: '#151226', panel2: '#1D1A38', line: '#2A2650', ink: '#F4F2FF', muted: '#8E8AB5', accent: '#FF7A45' };
const TITLE_FONT = "'Bungee', 'Arial Black', Impact, sans-serif";
const BODY_FONT = "'Manrope', 'Segoe UI', Arial, sans-serif";

// "var(--tier-s)" -> "#FF2E63"
function resolveColor(c) {
  if (!c.startsWith('var(')) return c;
  const name = c.slice(4, -1).trim();
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Parte un texto en líneas que quepan en maxW (respeta saltos de línea y corta palabras largas).
function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (ctx.measureText(w).width > maxW && w.length > 1) { // palabra más ancha que la línea
        let cut = w.length - 1;
        while (cut > 1 && ctx.measureText(w.slice(0, cut)).width > maxW) cut -= 1;
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const test = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = w; } else line = test;
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

async function loadThumb(url) {
  const res = await fetch(url, { mode: 'cors', cache: 'reload', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`http_${res.status}`);
  return createImageBitmap(await res.blob());
}

async function pool(items, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const x = items[i]; i += 1; await fn(x); }
  }));
}

function drawCover(ctx, bmp, x, y, w, h) {
  const s = Math.max(w / bmp.width, h / bmp.height);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, x, y, w, h);
}

export async function buildTierImage({ names, rows, rapById }) {
  try { await Promise.all([document.fonts.load(`40px Bungee`), document.fonts.load(`16px Manrope`)]); } catch { /* sin fuentes: se usan las de respaldo */ }

  const count = rowCountOf(rows);
  const tiers = DEFAULT_TIERS.slice(0, count).map((t) => ({
    ...t,
    label: names?.[t.id] ?? DEFAULT_NAMES[t.id],
    color: resolveColor(t.color),
    items: (rows?.[t.id] || []).map((id) => rapById[id]).filter(Boolean),
  }));

  // Miniaturas
  const thumbs = new Map();
  const all = [...new Set(tiers.flatMap((t) => t.items))];
  await pool(all, 8, async (r) => {
    try { thumbs.set(r.id, await loadThumb(r.thumbnail)); } catch { thumbs.set(r.id, null); }
  });

  const measure = document.createElement('canvas').getContext('2d');
  const cols = COLS;

  // Alto de cada fila (según raps y según cuánto ocupe el nombre)
  const labelPad = 12;
  const rowsInfo = tiers.map((t) => {
    const len = t.label.replace(/\s/g, '').length;
    const size = len <= 3 ? 46 : len <= 10 ? 30 : 22;
    measure.font = `400 ${size}px ${TITLE_FONT}`;
    const lines = wrap(measure, t.label, LABEL_W - 2 * labelPad);
    const lh = Math.round(size * 1.18);
    const labelH = lines.length * lh + 2 * labelPad;
    const itemLines = Math.max(1, Math.ceil(t.items.length / cols));
    const itemsH = itemLines * (TILE_H + GAP) + GAP;
    return { size, lines, lh, h: Math.max(MIN_ROW_H, labelH, itemsH) };
  });

  const H = rowsInfo.reduce((n, r) => n + r.h, 0);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.panel; ctx.fillRect(0, 0, W, H);

  let y = 0;
  tiers.forEach((t, i) => {
    const info = rowsInfo[i];
    ctx.fillStyle = C.panel; ctx.fillRect(0, y, W, info.h);
    ctx.fillStyle = t.color; ctx.fillRect(0, y, LABEL_W, info.h);

    // nombre de la fila, centrado
    ctx.fillStyle = C.bg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `400 ${info.size}px ${TITLE_FONT}`;
    const top = y + (info.h - info.lines.length * info.lh) / 2 + info.lh / 2;
    info.lines.forEach((ln, k) => ctx.fillText(ln, LABEL_W / 2, top + k * info.lh));
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

    // miniaturas
    t.items.forEach((r, k) => {
      const cx = LABEL_W + GAP + (k % cols) * (TILE_W + GAP);
      const cy = y + GAP + Math.floor(k / cols) * (TILE_H + GAP);
      const bmp = thumbs.get(r.id);
      ctx.save();
      roundRect(ctx, cx, cy, TILE_W, TILE_H, 6); ctx.clip();
      if (bmp) drawCover(ctx, bmp, cx, cy, TILE_W, TILE_H);
      else {
        ctx.fillStyle = C.panel2; ctx.fillRect(cx, cy, TILE_W, TILE_H);
        ctx.fillStyle = C.muted; ctx.font = `700 12px ${BODY_FONT}`;
        wrap(ctx, r.title, TILE_W - 14).slice(0, 5).forEach((ln, j) => ctx.fillText(ln, cx + 7, cy + 18 + j * 15));
      }
      ctx.restore();
    });

    y += info.h;
    if (i < tiers.length - 1) { ctx.fillStyle = C.line; ctx.fillRect(0, y - 1, W, 1); } // separador entre filas
  });

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png');
  });
  const missing = [...thumbs.values()].filter((v) => v === null).length;
  return { blob, missing, width: W, height: H };
}
