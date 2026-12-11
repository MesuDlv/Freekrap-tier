// Conexión a Supabase. Estos dos valores son PÚBLICOS por diseño (van en el
// navegador); la seguridad la dan las reglas de la base de datos (schema.sql).
// En Supabase: Project Settings → API.
//   SUPABASE_URL      → "Project URL"
//   SUPABASE_ANON_KEY → "anon public" (o "Publishable key")
// NUNCA pegues aquí la clave "service_role" ni la "secret".
export const SUPABASE_URL = 'https://httcfhftqszcizrpoqjv.supabase.co/rest/v1/';
export const SUPABASE_ANON_KEY = 'sb_publishable_cRGyE-DqvVbD5SLRf4S_Yw_0efvMWhs';
