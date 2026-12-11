import { useState } from 'react';
import Modal from './Modal.jsx';
import TierPreview from './TierPreview.jsx';
import { apiConfigured, errorText } from './api.js';
import { openAuthModal, useIdentity } from './identity.js';

// Botón "Guardar" debajo de la tier list. Pide confirmación y la explicación del porqué.
export default function SaveBar({
  title, names, rows, rapById, description, onDescription, placedCount, published, dirty, onPublish, onLoadPublished,
}) {
  const identity = useIdentity();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  function start() {
    setError(''); setStatus('');
    if (!apiConfigured) { setError('El guardado todavía no está configurado.'); return; }
    if (placedCount < 1) { setError('Clasifica al menos un rap antes de guardar.'); return; }
    if (!identity) { openAuthModal(() => setConfirm(true)); return; } // primero crea tu nombre
    setConfirm(true);
  }

  async function save() {
    setBusy(true); setError('');
    try {
      const res = await onPublish();
      setStatus(res?.changed === false ? 'Tu tier list ya estaba guardada tal cual.' : '¡Tu tier list quedó guardada!');
      setConfirm(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="save">
      <div className="row save-row">
        <button className="btn" onClick={start}>{published ? 'Actualizar tier list' : 'Guardar tier list'}</button>
        {published && dirty && (
          <button className="btn-ghost" onClick={onLoadPublished}>Volver a mi versión guardada</button>
        )}
      </div>
      {published && (
        <p className="muted">
          Última vez guardada: {new Date(published.updated_at).toLocaleString('es-CO')} · {dirty ? 'tienes cambios sin guardar' : 'todo guardado'}
        </p>
      )}
      {!confirm && error && <p className="err">{error}</p>}
      {status && <p className="ok">{status}</p>}

      {confirm && (
        <Modal title="¿Seguro?" wide onClose={() => !busy && setConfirm(false)}>
          <TierPreview names={names} rows={rows} rapById={rapById} caption={`${title} · por ${identity?.name}`} />
          <p>
            Vas a {published ? 'actualizar' : 'guardar'} tu <b>{title}</b> como <b>{identity?.name}</b>.
            {published ? ' Se conservará la versión anterior.' : ' Podrás editarla cuando quieras.'}
          </p>
          <label className="lbl" htmlFor="desc">¿Por qué hiciste tu tier list así? (opcional)</label>
          <textarea id="desc" className="field desc" rows={4} maxLength={500} autoFocus
            placeholder="Cuéntanos tu criterio: qué priorizaste, qué te sorprendió del año…"
            value={description} onChange={(e) => onDescription(e.target.value)} />
          <div className="muted count">{description.length}/500</div>
          {error && <p className="err">{error}</p>}
          <div className="row">
            <button className="btn" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Sí, guardar'}</button>
            <button className="btn-ghost" disabled={busy} onClick={() => setConfirm(false)}>Cancelar</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
