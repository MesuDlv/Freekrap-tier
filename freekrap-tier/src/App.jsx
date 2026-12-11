import { useEffect, useMemo, useState } from 'react';
import cfg from './creators.json';

// Pantalla provisional del Paso 3: muestra las categorías (individuales y de
// grupo) y cuántos raps de 2026 tiene cada una. El tier maker llega en el Paso 4.
export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/raps-2026.json`)
      .then((r) => r.json())
      .then(setData)
      .catch((e) => setError(String(e)));
  }, []);

  const counts = useMemo(() => {
    const c = {};
    (data?.raps ?? []).forEach((r) => { c[r.channelKey] = (c[r.channelKey] || 0) + 1; });
    return c;
  }, [data]);

  // Un artista solo tiene categoría propia si llega al mínimo de raps de 2026.
  // Sus raps igual cuentan en la categoría de su grupo.
  const visibleCreators = cfg.creators.filter(
    (c) => (counts[c.key] || 0) >= cfg.minRapsOwnCategory
  );

  const groupCount = (gk) =>
    cfg.creators.filter((c) => c.group === gk).reduce((n, c) => n + (counts[c.key] || 0), 0);

  if (error) return <div className="wrap">Error cargando raps: {error}</div>;
  if (!data) return <div className="wrap muted">Cargando raps de 2026…</div>;

  return (
    <div className="wrap">
      <h1>Freekrap Tier</h1>
      <p className="muted">
        {data.raps.length} raps de 2026 · actualizado {new Date(data.generatedAt).toLocaleString('es-CO')}
      </p>

      <h2 className="section-title">Grupos</h2>
      <div className="grid">
        {cfg.groups.map((g) => (
          <button className="card" key={g.key}>
            <b>{g.name}</b><span>{groupCount(g.key)} raps</span>
          </button>
        ))}
      </div>

      <h2 className="section-title">Artistas</h2>
      <div className="grid">
        {visibleCreators.map((c) => (
          <button className="card" key={c.key}>
            <b>{c.name}</b><span>{counts[c.key] || 0} raps</span>
          </button>
        ))}
      </div>
    </div>
  );
}
