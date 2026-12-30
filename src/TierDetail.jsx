import { useEffect, useMemo, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import TierPreview from './TierPreview.jsx';
import Comments from './Comments.jsx';
import CardMenu from './CardMenu.jsx';
import { listVersions } from './api.js';
import { DEFAULT_NAMES } from './tiers.js';
import { diffVersions } from './versions.js';

const shortDate = (iso) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

function Arrow({ dir }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  );
}

// Ventana ampliada de una tier list: versiones en pestañas, cambios, votos y comentarios.
export default function TierDetail({ item, my, own, busy, rapById, focusComments, onVote, onEdit, onDelete, onCommentsDelta, onClose }) {
  const [versions, setVersions] = useState(null); // null = cargando
  const [sel, setSel] = useState(0); // 0 = la más reciente
  const commentsRef = useRef(null);

  useEffect(() => {
    let alive = true;
    listVersions(item.id)
      .then((rows) => { if (alive) setVersions(rows.length ? rows : null); })
      .catch(() => { if (alive) setVersions(null); });
    return () => { alive = false; };
  }, [item.id, item.updated_at]);

  // Si no hay historial (o no cargó), se muestra la versión actual.
  const list = versions || [{ version: 1, description: item.description, data: item.data, created_at: item.updated_at }];
  const cur = list[Math.min(sel, list.length - 1)];
  const prev = list[sel + 1];
  const names = cur.data?.names;
  const nameOf = (id) => names?.[id] ?? DEFAULT_NAMES[id];
  const title = (id) => rapById[id]?.title || 'Rap';

  const changes = useMemo(() => (prev ? diffVersions(prev.data, cur.data) : null), [prev, cur]);
  const marks = useMemo(() => {
    if (!changes) return null;
    const m = {};
    changes.moved.forEach((x) => { m[x.id] = 'moved'; });
    changes.added.forEach((x) => { m[x.id] = 'new'; });
    return m;
  }, [changes]);

  useEffect(() => {
    if (focusComments && commentsRef.current) commentsRef.current.scrollIntoView({ block: 'start' });
  }, [focusComments, item.id]);

  const total = changes ? changes.added.length + changes.moved.length + changes.removed.length : 0;
  const lines = (arr, render) => (
    <ul>
      {arr.slice(0, 6).map(render)}
      {arr.length > 6 && <li className="muted">y {arr.length - 6} más…</li>}
    </ul>
  );

  return (
    <Modal title={`Tier list de ${item.name}`} xl onClose={onClose}>
      <div className="detail-meta">
        <span className="muted">Actualizada el {shortDate(item.updated_at)}</span>
        {own && <CardMenu onEdit={onEdit} onDelete={onDelete} />}
      </div>

      {list.length > 1 && (
        <div className="vtabs" role="tablist" aria-label="Versiones">
          {list.map((v, i) => (
            <button key={v.version} role="tab" aria-selected={i === sel} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>
              v{v.version}{i === 0 ? ' · actual' : ''}<small>{shortDate(v.created_at)}</small>
            </button>
          ))}
        </div>
      )}
      {sel > 0 && <p className="muted old">Estás viendo una versión anterior (v{cur.version}, {shortDate(cur.created_at)}).</p>}
      {versions === null && list.length === 1 && null}

      {changes && (
        <div className="changes">
          <b>Cambios respecto a v{prev.version}</b>
          {total === 0 && <p className="muted">Solo cambió la descripción, el orden o los nombres de las filas.</p>}
          {changes.added.length > 0 && (
            <div><span className="tag new">+ {changes.added.length} nuevo(s)</span>
              {lines(changes.added, (x) => <li key={x.id}>{title(x.id)} <span className="muted">→ {nameOf(x.to)}</span></li>)}</div>
          )}
          {changes.moved.length > 0 && (
            <div><span className="tag moved">↔ {changes.moved.length} movido(s)</span>
              {lines(changes.moved, (x) => <li key={x.id}>{title(x.id)} <span className="muted">{nameOf(x.from)} → {nameOf(x.to)}</span></li>)}</div>
          )}
          {changes.removed.length > 0 && (
            <div><span className="tag removed">− {changes.removed.length} quitado(s)</span>
              {lines(changes.removed, (x) => <li key={x.id}>{title(x.id)}</li>)}</div>
          )}
        </div>
      )}

      <TierPreview big names={names} rows={cur.data?.rows} order={cur.data?.order} rapById={rapById} marks={marks} />
      {marks && <p className="muted legend"><i className="dot new" /> nuevo <i className="dot moved" /> movido de fila</p>}

      {cur.description && <p className="pdesc big-desc">{cur.description}</p>}

      <div className="votes">
        <button className={`vote up${my === 1 ? ' on' : ''}`} disabled={own || busy} onClick={() => onVote(1)}
          title={own ? 'No puedes votar tu propia tier list' : 'Me gusta'}><Arrow dir="up" /><span>{item.ups}</span></button>
        <button className={`vote down${my === -1 ? ' on' : ''}`} disabled={own || busy} onClick={() => onVote(-1)}
          title={own ? 'No puedes votar tu propia tier list' : 'No me gusta'}><Arrow dir="down" /><span>{item.downs}</span></button>
        <span className="score muted">{item.score > 0 ? `+${item.score}` : item.score}</span>
      </div>

      <div ref={commentsRef}>
        <Comments tierlistId={item.id} ownerKey={item.name_key} onDelta={onCommentsDelta} />
      </div>
    </Modal>
  );
}
