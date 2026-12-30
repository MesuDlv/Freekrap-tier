// Filas de la tier list. Empiezan 6 (S, A, B, C, D, F) y se pueden agregar hasta 12.
// Cada fila tiene un ID fijo (s, a, b, ...) y su color va con la fila: si la mueves, el color la acompaña.
// El ORDEN de las filas se guarda aparte (`order`), así se pueden reordenar y borrar las que quieras.
export const ROW_IDS = ['s', 'a', 'b', 'c', 'd', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
export const MAX_ROWS = ROW_IDS.length;
export const DEFAULT_ORDER = ['s', 'a', 'b', 'c', 'd', 'f'];

export const ROW_COLORS = [
  'var(--tier-s)', 'var(--tier-a)', 'var(--tier-b)', 'var(--tier-c)', 'var(--tier-d)', 'var(--tier-f)',
  '#22D3EE', '#60A5FA', '#F472B6', '#FB923C', '#94A3B8', '#E879F9',
];

export const DEFAULT_NAMES = Object.fromEntries(ROW_IDS.map((id) => [id, id.toUpperCase()]));
export const colorOf = (id) => ROW_COLORS[ROW_IDS.indexOf(id)] ?? ROW_COLORS[0];

// Orden de las filas de una tier list guardada. Las nuevas traen `order`; las antiguas no
// (se ordenan como S, A, B, ...). Solo cuenta lo que realmente exista en `rows`.
export function orderOf(rows, order) {
  const ok = (id) => ROW_IDS.includes(id) && rows && id in rows;
  if (Array.isArray(order)) {
    const o = order.filter((id, i) => ok(id) && order.indexOf(id) === i);
    if (o.length) return o;
  }
  const legacy = ROW_IDS.filter(ok);
  return legacy.length ? legacy : DEFAULT_ORDER;
}
