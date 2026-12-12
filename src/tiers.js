// Filas de la tier list. Empiezan 6 (S, A, B, C, D, F) y se pueden agregar hasta 12.
// Las filas siempre son las primeras N de ROW_IDS; los colores van por posición.
export const ROW_IDS = ['s', 'a', 'b', 'c', 'd', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
export const MAX_ROWS = ROW_IDS.length;
export const DEFAULT_ROWS = 6;

export const ROW_COLORS = [
  'var(--tier-s)', 'var(--tier-a)', 'var(--tier-b)', 'var(--tier-c)', 'var(--tier-d)', 'var(--tier-f)',
  '#22D3EE', '#60A5FA', '#F472B6', '#FB923C', '#94A3B8', '#E879F9',
];

export const DEFAULT_NAMES = Object.fromEntries(ROW_IDS.map((id) => [id, id.toUpperCase()]));
export const DEFAULT_TIERS = ROW_IDS.map((id, i) => ({ id, name: DEFAULT_NAMES[id], color: ROW_COLORS[i] }));

// Cuántas filas tiene una tier list guardada: la posición más alta presente en `rows`
// (así, aunque falte alguna fila intermedia, no se pierden raps de las siguientes).
export function rowCountOf(rows) {
  if (!rows) return DEFAULT_ROWS;
  let n = 0;
  ROW_IDS.forEach((id, i) => { if (id in rows) n = i + 1; });
  return n || DEFAULT_ROWS;
}
