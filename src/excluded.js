// Videos que NO son canciones y no deben aparecer nunca en la página.
// Para sacar uno, agrega su ID: es lo que va después de "v=" en la URL de YouTube
// (youtube.com/watch?v=ESTE_ES_EL_ID). Se aplica a todo: archivo diario y búsqueda al entrar.
export const EXCLUDED_IDS = new Set([
  'LvJGZI5ahWc', // Kapo – "¿ESTE ES EL FIN?"
  'ZD6FZXJ-iGw', // DarckStar – "BLUE LOCK: CROSSOVER (Epílogo)"
  'ot4ttioh2AM', // DarckStar – "Blue Lock: Crossover (Prólogo)"
  'aQyAGomjVfU', // Keyto – "Cuenta la leyenda de un rey y un mago…" (es un Short)
]);
