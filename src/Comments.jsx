import { useEffect, useRef, useState } from 'react';
import { addComment, deleteComment, errorText, listComments } from './api.js';
import { openAuthModal, useIdentity } from './identity.js';

const when = (iso) =>
  new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Composer({ placeholder, initial = '', submitLabel, autoFocus, onSubmit, onCancel }) {
  const identity = useIdentity();
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!identity) {
    return (
      <div className="row">
        <button className="btn-ghost" onClick={() => openAuthModal()}>Inicia sesión para comentar</button>
      </div>
    );
  }

  async function send() {
    const body = text.trim();
    if (!body) return;
    setBusy(true); setError('');
    try { await onSubmit(body); setText(''); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <div className="composer">
      <textarea className="field" rows={2} maxLength={500} autoFocus={autoFocus} placeholder={placeholder} value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }} />
      <div className="row">
        <button className="btn" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Enviando…' : submitLabel}</button>
        {onCancel && <button className="btn-ghost" disabled={busy} onClick={onCancel}>Cancelar</button>}
        <span className="muted count">{text.length}/500</span>
      </div>
      {error && <p className="err">{error}</p>}
    </div>
  );
}

// Comentarios de una tier list, con respuestas. `ownerKey` = name_key de quien la publicó.
export default function Comments({ tierlistId, ownerKey, onDelta }) {
  const identity = useIdentity();
  const [list, setList] = useState(null); // null = cargando
  const [error, setError] = useState('');
  const [replyTo, setReplyTo] = useState(null); // { threadId, prefill }
  const me = identity?.name.toLowerCase();
  const ref = useRef(null);

  useEffect(() => {
    let alive = true;
    setList(null); setError(''); setReplyTo(null);
    listComments(tierlistId)
      .then((rows) => { if (alive) setList(rows); })
      .catch((e) => { if (alive) { setList([]); setError(errorText(e)); } });
    return () => { alive = false; };
  }, [tierlistId]);

  async function post(body, parentId = null) {
    const row = await addComment(identity, tierlistId, body, parentId);
    setList((l) => [...(l || []), row]);
    onDelta?.(1);
    setReplyTo(null);
  }

  async function remove(c) {
    const replies = (list || []).filter((x) => x.parent_id === c.id).length;
    const msg = replies ? `¿Borrar este comentario? También se borrarán sus ${replies} respuesta(s).` : '¿Borrar este comentario?';
    if (!window.confirm(msg)) return;
    try {
      await deleteComment(identity, c.id);
      setList((l) => l.filter((x) => x.id !== c.id && x.parent_id !== c.id));
      onDelta?.(-(1 + replies));
    } catch (e) {
      setError(errorText(e));
    }
  }

  const top = (list || []).filter((c) => !c.parent_id);
  const repliesOf = (id) => (list || []).filter((c) => c.parent_id === id);

  const Item = ({ c, threadId, isReply }) => {
    const canDelete = identity && (c.name_key === me || ownerKey === me);
    return (
      <div className={`comment${isReply ? ' reply' : ''}`}>
        <div className="c-head">
          <b>{c.name}</b>
          {c.name_key === ownerKey && <span className="badge">autor</span>}
          <time className="muted">{when(c.created_at)}</time>
        </div>
        <p className="c-body">{c.body}</p>
        <div className="c-actions">
          <button className="link" onClick={() => (identity ? setReplyTo({ threadId, prefill: isReply ? `@${c.name} ` : '' }) : openAuthModal())}>Responder</button>
          {canDelete && <button className="link" onClick={() => remove(c)}>Borrar</button>}
        </div>
      </div>
    );
  };

  return (
    <section className="comments" ref={ref}>
      <h3>Comentarios {list ? `(${list.length})` : ''}</h3>
      <Composer placeholder="Escribe un comentario…" submitLabel="Comentar" onSubmit={(b) => post(b)} />
      {error && <p className="err">{error}</p>}
      {list === null && <p className="muted">Cargando comentarios…</p>}
      {list && list.length === 0 && !error && <p className="muted">Todavía no hay comentarios. ¡Sé el primero!</p>}

      {top.map((c) => (
        <div className="thread" key={c.id}>
          <Item c={c} threadId={c.id} />
          {repliesOf(c.id).map((r) => <Item key={r.id} c={r} threadId={c.id} isReply />)}
          {replyTo?.threadId === c.id && (
            <div className="reply-box">
              <Composer key={replyTo.prefill} autoFocus initial={replyTo.prefill} placeholder="Escribe tu respuesta…" submitLabel="Responder"
                onSubmit={(b) => post(b, c.id)} onCancel={() => setReplyTo(null)} />
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
