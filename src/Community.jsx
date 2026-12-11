import { useEffect, useState } from 'react';
import TierPreview from './TierPreview.jsx';
import { apiConfigured, errorText, getMyVotes, listTierlists, voteTierlist } from './api.js';
import { openAuthModal, useIdentity } from './identity.js';

function Arrow({ dir }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  );
}

// Muro de la comunidad: las tier lists que otros publicaron en esta categoría,
// con las más votadas primero. Cada una se puede votar con flecha arriba o abajo.
export default function Community({ category, title, rapById, reloadKey }) {
  const identity = useIdentity();
  const [items, setItems] = useState(null); // null = cargando
  const [mine, setMine] = useState({}); // { idTierList: 1 | -1 }
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!apiConfigured) return undefined;
    let alive = true;
    setError('');
    listTierlists(category)
      .then((rows) => { if (alive) setItems(rows); })
      .catch((e) => { if (alive) { setItems([]); setError(errorText(e)); } });
    return () => { alive = false; };
  }, [category, reloadKey]);

  useEffect(() => {
    if (!apiConfigured || !identity) { setMine({}); return undefined; }
    let alive = true;
    getMyVotes(identity, category).then((v) => { if (alive) setMine(v || {}); }).catch(() => {});
    return () => { alive = false; };
  }, [identity?.name, category, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function vote(item, dir) {
    if (!identity) { openAuthModal(); return; }
    const next = (mine[item.id] || 0) === dir ? 0 : dir; // tocar la misma flecha quita el voto
    setBusyId(item.id); setError('');
    try {
      const r = await voteTierlist(identity, item.id, next);
      setItems((list) => list.map((x) => (x.id === item.id ? { ...x, ups: r.ups, downs: r.downs, score: r.score } : x)));
      setMine((m) => ({ ...m, [item.id]: next }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  }

  if (!apiConfigured) return null;

  const me = identity?.name.toLowerCase();

  return (
    <section className="community">
      <h2 className="section-title">Tier lists de la comunidad</h2>
      <p className="muted">
        {items === null ? 'Cargando…' : `${items.length} ${items.length === 1 ? 'tier list' : 'tier lists'} de ${title.replace(/^Tier de /, '')} · las más votadas primero`}
      </p>
      {error && <p className="err">{error}</p>}

      {items && items.length === 0 && !error && (
        <p className="empty">Todavía nadie ha publicado su {title}. ¡Sé el primero!</p>
      )}

      <div className="wall">
        {(items || []).map((it, i) => {
          const own = it.name_key === me;
          const my = mine[it.id] || 0;
          return (
            <article className={`pcard${own ? ' mine' : ''}`} key={it.id}>
              <header className="pcard-head">
                <span className="rank">#{i + 1}</span>
                <b className="who-name">{it.name}</b>
                {own && <span className="badge">Tú</span>}
                <time className="muted" dateTime={it.updated_at}>{new Date(it.updated_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</time>
              </header>
              {it.description && <p className="pdesc">{it.description}</p>}
              <TierPreview names={it.data?.names} rows={it.data?.rows} rapById={rapById} />
              <footer className="votes">
                <button className={`vote up${my === 1 ? ' on' : ''}`} disabled={own || busyId === it.id} onClick={() => vote(it, 1)}
                  title={own ? 'No puedes votar tu propia tier list' : 'Me gusta'} aria-label={`Flecha arriba, ${it.ups} votos`}>
                  <Arrow dir="up" /><span>{it.ups}</span>
                </button>
                <button className={`vote down${my === -1 ? ' on' : ''}`} disabled={own || busyId === it.id} onClick={() => vote(it, -1)}
                  title={own ? 'No puedes votar tu propia tier list' : 'No me gusta'} aria-label={`Flecha abajo, ${it.downs} votos`}>
                  <Arrow dir="down" /><span>{it.downs}</span>
                </button>
                <span className="score muted" title="Flechas arriba menos flechas abajo">{it.score > 0 ? `+${it.score}` : it.score}</span>
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}
