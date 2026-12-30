import { useState } from 'react';
import Modal from './Modal.jsx';
import TierPreview from './TierPreview.jsx';
import { apiConfigured, errorText } from './api.js';
import { openAuthModal, useIdentity } from './identity.js';
import { buildTierImage } from './tierImage.js';

const slug = (s) => String(s).replace(/ø/gi, 'o').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Botón "Guardar" debajo de la tier list. Pide confirmación y la explicación del porqué.
export default function SaveBar({
  title, names, rows, order, rapById, description, onDescription, placedCount, published, dirty, onPublish, onLoadPublished,
}) {
  const identity = useIdentity();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [done, setDone] = useState(false); // ventana de "quedó guardada"
  const [imgBusy, setImgBusy] = useState(false);
  const [imgMsg, setImgMsg] = useState('');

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
      setImgMsg('');
      setDone(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setImgBusy(true); setImgMsg('');
    try {
      const { blob, missing } = await buildTierImage({ names, rows, order, rapById });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `freekrap-${slug(title)}-${slug(identity?.name || 'tier')}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setImgMsg(missing
        ? `Imagen descargada. ${missing} miniatura(s) no se pudieron incluir y aparecen con su título.`
        : '¡Imagen descargada!');
    } catch {
      setImgMsg('No se pudo generar la imagen en este navegador. Prueba con una captura de pantalla.');
    } finally {
      setImgBusy(false);
    }
  }

  function goCommunity() {
    setDone(false);
    setTimeout(() => document.getElementById('comunidad')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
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
          <TierPreview names={names} rows={rows} order={order} rapById={rapById} caption={`${title} · por ${identity?.name}`} />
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

      {done && (
        <Modal title="¡Tu tier list quedó guardada!" wide onClose={() => setDone(false)}>
          <TierPreview names={names} rows={rows} order={order} rapById={rapById} caption={`${title} · por ${identity?.name}`} />
          <p>¿Qué quieres hacer ahora?</p>
          <div className="row">
            <button className="btn" disabled={imgBusy} onClick={download}>{imgBusy ? 'Creando imagen…' : 'Descargar imagen'}</button>
            <button className="btn-ghost" disabled={imgBusy} onClick={goCommunity}>Bajar a la comunidad ↓</button>
          </div>
          {imgMsg && <p className="muted">{imgMsg}</p>}
        </Modal>
      )}
    </section>
  );
}
