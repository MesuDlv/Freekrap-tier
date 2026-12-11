import { useState } from 'react';
import Modal from './Modal.jsx';
import { apiConfigured, claimName, loginCheck, errorText } from './api.js';
import {
  NAME_RE, closeAuthModal, formatToken, newToken, normalizeToken, openAuthModal,
  setIdentity, useAuthModal, useIdentity,
} from './identity.js';

// Botón cuadrado/redondo de arriba a la derecha: abre la ventana de cuenta.
export function AccountButton() {
  const identity = useIdentity();
  return (
    <button
      className={`acct${identity ? ' on' : ''}`}
      onClick={() => openAuthModal()}
      title={identity ? `Sesión: ${identity.name}` : 'Iniciar sesión o crear mi nombre'}
      aria-label={identity ? `Cuenta de ${identity.name}` : 'Iniciar sesión o crear mi nombre'}
    >
      {identity ? identity.name.charAt(0).toUpperCase() : (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
        </svg>
      )}
    </button>
  );
}

function CodeBox({ token }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(formatToken(token));
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { /* sin portapapeles */ }
  }
  return (
    <div className="code-box">
      <div className="code">{formatToken(token)}</div>
      <button className="btn-ghost" onClick={copy}>{copied ? '¡Copiado!' : 'Copiar código'}</button>
    </div>
  );
}

function AuthInner({ onDone }) {
  const identity = useIdentity();
  const [tab, setTab] = useState('claim'); // 'claim' | 'login'
  const [step, setStep] = useState('form'); // 'form' | 'code'
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showCode, setShowCode] = useState(false);

  async function run(fn) {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  const finish = () => { closeAuthModal(); if (onDone) onDone(); };

  const claim = () => run(async () => {
    const n = name.trim();
    if (!NAME_RE.test(n)) throw Object.assign(new Error('x'), { code: 'invalid_name' });
    const token = newToken();
    await claimName(n, token);
    setIdentity({ name: n, token });
    setStep('code');
  });

  const login = () => run(async () => {
    const token = normalizeToken(code);
    const real = await loginCheck(name.trim(), token);
    setIdentity({ name: real, token });
    finish();
  });

  function logout() {
    if (!window.confirm('¿Salir de este nombre en este dispositivo? Necesitarás tu código de recuperación para volver a entrar.')) return;
    setIdentity(null); setShowCode(false);
  }

  if (!apiConfigured) {
    return (
      <Modal title="Mi cuenta" onClose={closeAuthModal}>
        <p className="muted">El guardado todavía no está configurado (falta conectar Supabase en <code>src/config.js</code>).</p>
      </Modal>
    );
  }

  // Paso tras reservar el nombre: mostrar el código de recuperación.
  if (step === 'code' && identity) {
    return (
      <Modal title="¡Nombre reservado!" onClose={finish}>
        <p>Tu nombre es <b>{identity.name}</b>. Este es tu <b>código de recuperación</b>:</p>
        <CodeBox token={identity.token} />
        <p className="muted">
          Guárdalo en un lugar seguro. Es la única forma de recuperar tu nombre en otro dispositivo o si borras los datos del navegador. Quien lo tenga puede editar tus tier lists. Podrás verlo de nuevo desde este botón de cuenta mientras no cierres sesión.
        </p>
        <button className="btn" onClick={finish}>Listo, ya lo guardé</button>
      </Modal>
    );
  }

  // Sesión ya iniciada: cuenta.
  if (identity) {
    return (
      <Modal title="Mi cuenta" onClose={closeAuthModal}>
        <p>Sesión iniciada como <b>{identity.name}</b>.</p>
        <button className="link" onClick={() => setShowCode((v) => !v)}>{showCode ? 'Ocultar mi código' : 'Ver mi código de recuperación'}</button>
        {showCode && <CodeBox token={identity.token} />}
        <div className="row"><button className="btn-ghost" onClick={logout}>Cerrar sesión</button></div>
      </Modal>
    );
  }

  // Sin sesión: crear nombre o entrar.
  return (
    <Modal title="Mi cuenta" onClose={closeAuthModal}>
      <div className="id-tabs">
        <button className={tab === 'claim' ? 'on' : ''} onClick={() => { setTab('claim'); setError(''); }}>Crear mi nombre</button>
        <button className={tab === 'login' ? 'on' : ''} onClick={() => { setTab('login'); setError(''); }}>Ya tengo nombre</button>
      </div>
      {tab === 'claim' ? (
        <>
          <p className="muted">Tu nombre es único, como en Pokémon Showdown. Con él podrás volver a editar tus tier lists cuando salgan raps nuevos.</p>
          <input className="field" autoFocus placeholder="Tu nombre (3–20: letras, números, _ . -)" value={name} maxLength={20}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && claim()} />
          <div className="row"><button className="btn" disabled={busy || !name.trim()} onClick={claim}>{busy ? 'Reservando…' : 'Reservar nombre'}</button></div>
        </>
      ) : (
        <>
          <p className="muted">Escribe el nombre que reservaste y tu código de recuperación.</p>
          <input className="field" autoFocus placeholder="Tu nombre" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <input className="field" placeholder="Código (XXXX-XXXX-…)" value={code} onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && name.trim() && code.trim() && login()} />
          <div className="row"><button className="btn" disabled={busy || !name.trim() || !code.trim()} onClick={login}>{busy ? 'Entrando…' : 'Entrar'}</button></div>
        </>
      )}
      {error && <p className="err">{error}</p>}
    </Modal>
  );
}

export function AuthModal() {
  const { open, onDone } = useAuthModal();
  return open ? <AuthInner onDone={onDone} /> : null;
}
