import { DEFAULT_TIERS } from './tiers.js';

// { idRap: idFila } de una versión.
const placement = (data) => {
  const m = {};
  for (const t of DEFAULT_TIERS) for (const id of data?.rows?.[t.id] || []) m[id] = t.id;
  return m;
};

// Qué cambió entre una versión anterior (prev) y otra (curr).
export function diffVersions(prev, curr) {
  const a = placement(prev);
  const b = placement(curr);
  const added = []; const moved = []; const removed = [];
  for (const id of Object.keys(b)) {
    if (!(id in a)) added.push({ id, to: b[id] });
    else if (a[id] !== b[id]) moved.push({ id, from: a[id], to: b[id] });
  }
  for (const id of Object.keys(a)) if (!(id in b)) removed.push({ id, from: a[id] });
  return { added, moved, removed };
}
