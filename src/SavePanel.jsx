import { useState } from 'react';
import { apiConfigured, claimName, loginCheck, errorText } from './api.js';
import { NAME_RE, formatToken, newToken, normalizeToken, setIdentity, useIdentity } from './identity.js';

// Panel para reservar tu nombre único (estilo Showdown) y publicar la tier list.
export default function SavePanel({
  description, onDescription, placedCount, published, dirty, onPublish, onLoadPublished,
}) {
  const identity = useIdentity();
  const [mode, setMode] = useState('claim'); // 'claim' | 'login'
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  async function run(fn) {
    setBusy(true); setError(''); setStatus('');
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  const claim = () => run(async () => {
    const n = name.trim();
    if (!NAME_RE.test(n)) throw Object.assign(new Error('x'), { code: 'invalid_name' });
    const token = newToken();
    await claimName(n, token);
    setIdentity({ name: n, token });
    setShowCode(true);
  });

  const login = () => run(async () => {
    const token = normalizeToken(code);
    const real = await loginCheck(name.trim(), token);
    setIdentity({ name: real, token });
  });

  const publish = () => run(async () => {
    if (placedCount < 1) { setError('Clasifica al menos un rap antes de publicar.'); return; }
    const res = await onPublish();
    setStatus(res?.changed === false ? 'Ya estaba publicada tal cual.' : `¡Publicada! (versión ${res?.version})`);
  });

  async function copyCode() {
    try { await navigator.clipboard.writeText(formatToken(identity.token)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* sin portapapeles */ }
  }

  function logout() {
    if (!window.confirm('¿Salir de este nombre en este dispositivo? Necesitarás tu código de recuperación para volver a entrar.')) return;
    setIdentity(null); setShowCode(false); setStatus(''); setError('');
  }

  return (
    <section className="save">
      <h2 className="section-title">Publicar mi tier list</h2>

      {!apiConfigured && (
        <p className="muted">El guardado todavía no está configurado (falta conectar Supabase en <code>src/config.js</code>).</p>
      )}

      {apiConfigured && !identity && (
        <div className="id-box">
          <div className="id-tabs">
            <button className={mode === 'claim' ? 'on' : ''} onClick={() => { setMode('claim'); setError(''); }}>Elegir mi nombre</button>
            <button className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError(''); }}>Ya tengo nombre</button>
          </div>
          {mode === 'claim' ? (
            <>
              <p className="muted">Tu nombre es único, como en Pokémon Showdown. Con él podrás volver a editar tu tier list cuando salgan raps nuevos.</p>
              <div className="row">
                <input className="field" placeholder="Tu nombre (3–20: letras, números, _ . -)" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && claim()} />
                <button className="btn" disabled={busy || !name.trim()} onClick={claim}>Reservar nombre</button>
              </div>
            </>
          ) : (
            <>
              <p className="muted">Escribe el nombre que reservaste y el código de recuperación que te dimos.</p>
              <div className="row">
                <input className="field" placeholder="Tu nombre" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
                <input className="field" placeholder="Código (XXXX-XXXX-…)" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && login()} />
                <button className="btn" disabled={busy || !name.trim() || !code.trim()} onClick={login}>Entrar</button>
              </div>
            </>
          )}
        </div>
      )}

      {apiConfigured && identity && (
        <>
          <p className="who">
            Publicando como <b>{identity.name}</b>
            <button className="link" onClick={() => setShowCode((v) => !v)}>{showCode ? 'Ocultar código' : 'Ver mi código'}</button>
            <button className="link" onClick={logout}>Salir</button>
          </p>

          {showCode && (
            <div className="code-box">
              <div className="code">{formatToken(identity.token)}</div>
              <button className="btn-ghost" onClick={copyCode}>{copied ? '¡Copiado!' : 'Copiar'}</button>
              <p className="muted">
                Guarda este código en un lugar seguro. Es la única forma de recuperar tu nombre en otro dispositivo o si borras los datos del navegador. Quien lo tenga puede editar tus tier lists.
              </p>
            </div>
          )}

          <label className="lbl" htmlFor="desc">Descripción (opcional)</label>
          <textarea id="desc" className="field desc" rows={3} maxLength={500} placeholder="Cuéntanos tu criterio, qué tanto te gustó el año, etc."
            value={description} onChange={(e) => onDescription(e.target.value)} />
          <div className="muted count">{description.length}/500</div>

          <div className="row">
            <button className="btn" disabled={busy || (published && !dirty)} onClick={publish}>
              {busy ? 'Guardando…' : published ? 'Actualizar mi tier list' : 'Publicar mi tier list'}
            </button>
            {published && dirty && <button className="btn-ghost" disabled={busy} onClick={onLoadPublished}>Volver a mi versión publicada</button>}
          </div>
          {published && (
            <p className="muted">
              Última publicación: {new Date(published.updated_at).toLocaleString('es-CO')} · {dirty ? 'tienes cambios sin publicar' : 'todo publicado'}
            </p>
          )}
        </>
      )}

      {error && <p className="err">{error}</p>}
      {status && <p className="ok">{status}</p>}
    </section>
  );
}
