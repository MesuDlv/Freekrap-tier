// Filas de la tier list. Los nombres (S, A, B...) los puede cambiar la persona.
export const DEFAULT_TIERS = [
  { id: 's', name: 'S', color: 'var(--tier-s)' },
  { id: 'a', name: 'A', color: 'var(--tier-a)' },
  { id: 'b', name: 'B', color: 'var(--tier-b)' },
  { id: 'c', name: 'C', color: 'var(--tier-c)' },
  { id: 'd', name: 'D', color: 'var(--tier-d)' },
  { id: 'f', name: 'F', color: 'var(--tier-f)' },
];
export const DEFAULT_NAMES = Object.fromEntries(DEFAULT_TIERS.map((t) => [t.id, t.name]));
