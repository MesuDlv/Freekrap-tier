import { useSyncExternalStore } from 'react';

// "Quién soy" en este navegador: nombre único + código secreto. Se guarda en
// localStorage; en el servidor solo existe el hash del código.
const KEY = 'freekrap:identity';
export const NAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return v?.name && v?.token ? v : null;
  } catch { return null; }
}

let current = read();
const listeners = new Set();

export function setIdentity(value) {
  current = value;
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch { /* sin almacenamiento: queda solo en memoria */ }
  listeners.forEach((l) => l());
}

export function useIdentity() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => current,
  );
}

// Código de 128 bits (32 hex). Se muestra como XXXX-XXXX-... para copiarlo fácil.
export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
export const formatToken = (t) => t.match(/.{1,4}/g).join('-').toUpperCase();
export const normalizeToken = (s) => s.replace(/[\s-]/g, '').toLowerCase();

// Ventana emergente de cuenta (crear nombre / entrar / ver código / salir).
// Cualquier parte de la app puede abrirla; `onDone` se ejecuta al iniciar sesión.
let modal = { open: false, onDone: null };
const modalListeners = new Set();
const notifyModal = () => modalListeners.forEach((l) => l());
export function openAuthModal(onDone = null) { modal = { open: true, onDone }; notifyModal(); }
export function closeAuthModal() { modal = { open: false, onDone: null }; notifyModal(); }
export function useAuthModal() {
  return useSyncExternalStore(
    (cb) => { modalListeners.add(cb); return () => modalListeners.delete(cb); },
    () => modal,
  );
}
