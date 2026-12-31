// Videos que NO son canciones y no deben aparecer nunca en la página.
// Se aplica a todo: al archivo diario y a la búsqueda al entrar.
//
// Hay dos formas de sacar un video:
//  1) Por ID (lo más preciso): lo que va después de "v=" en la URL de YouTube
//     (youtube.com/watch?v=ESTE_ES_EL_ID).
//  2) Por título (útil si no tienes el enlace): se saca todo video del artista cuyo título
//     contenga ese texto, sin importar mayúsculas. `channel` es la clave del artista
//     (por ejemplo 'darckstar', 'kapo', 'zero'); si lo quitas, aplica a cualquier artista.

export const EXCLUDED_IDS = new Set([
  'LvJGZI5ahWc', // Kapo – "¿ESTE ES EL FIN?"
  'ZD6FZXJ-iGw', // DarckStar – "BLUE LOCK: CROSSOVER (Epílogo)"
  'ot4ttioh2AM', // DarckStar – "Blue Lock: Crossover (Prólogo)"
  'aQyAGomjVfU', // Keyto – "Cuenta la leyenda de un rey y un mago…" (es un Short)
]);

export const EXCLUDED_TITLES = [
  { channel: 'dexuz', contains: 'protagonistas (animes) trailer' }, // Dexuz – tráiler de "Legado", no es un rap
  // Solo el video del concierto: el título debe ser EXACTAMENTE este (otros raps que lo mencionen sí entran).
  { channel: 'srmecosst', exact: 'FREEK CHILE | SrMecossT' },
  { channel: 'darckstar', contains: 'ebenezer' }, // DarckStar – "EBENEZER - DarckStar (Animated Video)"
];

// Para comparar títulos sin que importen mayúsculas ni espacios de más.
const tidy = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function isExcluded(rap) {
  if (EXCLUDED_IDS.has(rap.id)) return true;
  const title = tidy(rap.title);
  return EXCLUDED_TITLES.some((x) => (!x.channel || x.channel === rap.channelKey)
    && (x.exact ? title === tidy(x.exact) : title.includes(tidy(x.contains))));
}
