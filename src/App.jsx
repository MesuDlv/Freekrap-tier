import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cfg from './creators.json';
import TierMaker from './TierMaker.jsx';
import { AccountButton, AuthModal } from './AuthModal.jsx';
import { apiConfigured, syncRaps } from './api.js';
import { EXCLUDED_IDS } from './excluded.js';

// Foto de perfil del canal; si no hay (o no carga), muestra la inicial.
function Avatar({ src, name }) {
  const [bad, setBad] = useState(false);
  if (src && !bad) {
    return <img className="avatar" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  }
  return <div className="avatar fallback" aria-hidden="true">{name.charAt(0)}</div>;
}

// Aviso flotante del estado de la búsqueda de raps nuevos.
function SyncToast({ sync }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (sync.status === 'syncing') { setVisible(true); return undefined; }
    if (sync.status === 'done') {
      setVisible(true);
      const id = setTimeout(() => setVisible(false), sync.added > 0 ? 7000 : 2500);
      return () => clearTimeout(id);
    }
    setVisible(false);
    return undefined;
  }, [sync]);
  if (!visible) return null;
  const found = sync.status === 'done' && sync.added > 0;
  return (
    <div className={`toast${found ? ' found' : ''}`} role="status">
      {sync.status === 'syncing' && 'Buscando raps nuevos…'}
      {sync.status === 'done' && (found ? `✔ ${sync.added} ${sync.added === 1 ? 'rap nuevo encontrado' : 'raps nuevos encontrados'}` : '✔ Raps al día')}
    </div>
  );
}

function parseHash() {
  const m = window.location.hash.match(/^#\/(a|g)\/([\w-]+)/);
  return m ? { type: m[1], key: m[2] } : null;
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    const onHash = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/raps-2026.json`)
      .then((r) => r.json())
      .then((d) => setData({ ...d, raps: d.raps.filter((r) => !EXCLUDED_IDS.has(r.id)) }))
      .catch((e) => setError(String(e)));
  }, []);

  // Al entrar (y al volver a la pestaña después de un rato), se buscan raps nuevos en YouTube.
  const [sync, setSync] = useState({ status: 'idle', added: 0 });
  const rapsRef = useRef([]);
  rapsRef.current = data?.raps ?? [];
  const lastSync = useRef(0);
  const syncing = useRef(false);

  const runSync = useCallback(async () => {
    if (!apiConfigured || syncing.current) return;
    syncing.current = true;
    lastSync.current = Date.now();
    setSync({ status: 'syncing', added: 0 });
    try {
      const res = await syncRaps();
      const known = new Set(rapsRef.current.map((r) => r.id));
      const extra = (res.raps || []).filter((r) => !known.has(r.id) && !EXCLUDED_IDS.has(r.id));
      if (extra.length) {
        setData((d) => ({
          ...d,
          raps: [...d.raps, ...extra.filter((r) => !d.raps.some((x) => x.id === r.id))]
            .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
        }));
      }
      setSync({ status: 'done', added: extra.length });
    } catch {
      setSync({ status: 'error', added: 0 }); // sin conexión con la función: se sigue con el archivo diario
    } finally {
      syncing.current = false;
    }
  }, []);

  const loaded = Boolean(data);
  useEffect(() => { if (loaded) runSync(); }, [loaded, runSync]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync.current > 5 * 60 * 1000) runSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [runSync]);

  const counts = useMemo(() => {
    const c = {};
    (data?.raps ?? []).forEach((r) => { c[r.channelKey] = (c[r.channelKey] || 0) + 1; });
    return c;
  }, [data]);

  if (error) return <div className="wrap">Error cargando raps: {error}</div>;
  if (!data) return <div className="wrap muted">Cargando raps de 2026…</div>;

  const avatarOf = (key) => data.channels?.[key]?.avatar;

  const groupCount = (gk) =>
    cfg.creators.filter((c) => c.group === gk).reduce((n, c) => n + (counts[c.key] || 0), 0);

  // Un artista solo tiene categoría propia si llega al mínimo de raps de 2026.
  // Sus raps igual cuentan en la categoría de su grupo.
  const visibleCreators = cfg.creators.filter((c) => (counts[c.key] || 0) >= cfg.minRapsOwnCategory);

  // ¿Qué categoría pide la URL?
  let category = null;
  if (route?.type === 'a') {
    const c = visibleCreators.find((x) => x.key === route.key);
    if (c) category = { title: `Tier de ${c.name}`, keys: [c.key], storage: `a:${c.key}` };
  } else if (route?.type === 'g') {
    const g = cfg.groups.find((x) => x.key === route.key);
    if (g) {
      const members = cfg.creators.filter((c) => c.group === g.key);
      category = { title: `Tier de ${g.name}`, keys: members.map((m) => m.key), storage: `g:${g.key}`, group: true };
    }
  }

  if (category) {
    const keySet = new Set(category.keys);
    const raps = data.raps.filter((r) => keySet.has(r.channelKey)); // ya vienen de más nuevo a más viejo
    const artistNames = category.group
      ? Object.fromEntries(cfg.creators.map((c) => [c.key, c.name]))
      : null;
    return (
      <div className="wrap">
        <AccountButton /><AuthModal /><SyncToast sync={sync} />
        <TierMaker
          key={category.storage}
          title={category.title}
          raps={raps}
          artistNames={artistNames}
          category={category.storage}
          storageKey={`freekrap:draft:${category.storage}`}
        />
      </div>
    );
  }

  return (
    <div className="wrap">
      <AccountButton /><AuthModal /><SyncToast sync={sync} />
      <h1>Freekrap Tier</h1>
      <p className="credit">hecho por <b>mesu_dlv</b></p>
      <p className="muted">
        {data.raps.length} raps de 2026 · actualizado {new Date(data.generatedAt).toLocaleString('es-CO')}
      </p>

      <h2 className="section-title">Grupos</h2>
      <div className="grid">
        {cfg.groups.map((g) => (
          <a className="card" key={g.key} href={`#/g/${g.key}`}>
            <b>{g.name}</b><span>{groupCount(g.key)} raps</span>
          </a>
        ))}
      </div>

      <h2 className="section-title">Artistas</h2>
      <div className="grid">
        {visibleCreators.map((c) => (
          <a className="card" key={c.key} href={`#/a/${c.key}`}>
            <b>{c.name}</b>
            <Avatar src={avatarOf(c.key)} name={c.name} />
            <span>{counts[c.key] || 0} raps</span>
          </a>
        ))}
      </div>
    </div>
  );
}
