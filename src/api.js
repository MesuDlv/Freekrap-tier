import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// Acepta la URL con o sin barra final y con o sin "/rest/v1" (Supabase la muestra de ambas formas).
const BASE = String(SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');

export const apiConfigured =
  Boolean(BASE && SUPABASE_ANON_KEY) &&
  !BASE.includes('TU-PROYECTO') && SUPABASE_ANON_KEY !== 'TU_CLAVE_PUBLICA';

const headers = { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };

async function rpc(fn, args) {
  const res = await fetch(`${BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers, body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(body?.message || `http_${res.status}`);
    e.code = body?.message || `http_${res.status}`;
    throw e;
  }
  return body;
}

export const claimName = (name, token) => rpc('claim_name', { p_name: name, p_token: token });
export const loginCheck = (name, token) => rpc('login_check', { p_name: name, p_token: token });
export const saveTierlist = (id, category, description, data) =>
  rpc('save_tierlist', {
    p_name: id.name, p_token: id.token, p_category: category, p_description: description, p_data: data,
  });

// Lectura pública (vista): la tier list publicada por `name` en `category`.
export async function getTierlist(name, category) {
  const q = `name_key=eq.${encodeURIComponent(name.toLowerCase())}&category=eq.${encodeURIComponent(category)}`
    + '&select=description,data,updated_at&limit=1';
  const res = await fetch(`${BASE}/rest/v1/tierlists_public?${q}`, { headers });
  if (!res.ok) throw new Error(`http_${res.status}`);
  const rows = await res.json();
  return rows[0] || null;
}

// Tier lists publicadas en una categoría, ya ordenadas por votos (las mejores primero).
export async function listTierlists(category) {
  const q = `category=eq.${encodeURIComponent(category)}`
    + '&select=id,name,name_key,description,data,created_at,updated_at,ups,downs,score'
    + '&order=score.desc,ups.desc,updated_at.desc&limit=60';
  const res = await fetch(`${BASE}/rest/v1/tierlists_public?${q}`, { headers });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(body?.message || `http_${res.status}`);
    e.code = body?.message || `http_${res.status}`;
    throw e;
  }
  return body;
}

// Mis votos en una categoría: { [idTierList]: 1 | -1 }
export const getMyVotes = (id, category) =>
  rpc('get_my_votes', { p_name: id.name, p_token: id.token, p_category: category });

// value: 1 = flecha arriba, -1 = flecha abajo, 0 = quitar mi voto
export const voteTierlist = (id, tierlistId, value) =>
  rpc('vote_tierlist', { p_name: id.name, p_token: id.token, p_tierlist_id: tierlistId, p_value: value });

const MESSAGES = {
  own_list: 'No puedes votar tu propia tier list.',
  not_found: 'Esa tier list ya no existe.',
  invalid_vote: 'Voto no válido.',
  name_taken: 'Ese nombre ya está en uso. Prueba con otro.',
  invalid_name: 'El nombre debe tener de 3 a 20 caracteres: letras, números, _ . o -',
  bad_credentials: 'Nombre o código incorrecto.',
  invalid_token: 'Código no válido.',
  invalid_data: 'No se pudo guardar: datos no válidos.',
  invalid_category: 'Categoría no válida.',
};
export const errorText = (e) => {
  const code = String(e?.code || '');
  if (MESSAGES[code]) return MESSAGES[code];
  // 404 en las funciones = la base de datos todavía no tiene el esquema (schema.sql).
  if (code.includes('does not exist')) {
    return 'La base de datos necesita la actualización del Paso 6 (ejecutar step6.sql en Supabase).';
  }
  if (code === 'http_404' || code.includes('Could not find the function')) {
    return 'La base de datos aún no está lista: falta ejecutar schema.sql en Supabase.';
  }
  return 'No se pudo conectar con el servidor. Revisa tu internet e inténtalo de nuevo.';
};
