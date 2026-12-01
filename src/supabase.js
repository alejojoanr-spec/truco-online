import { createClient } from '@supabase/supabase-js'

// Si la dirección trae un #access_token YA VENCIDO (link viejo guardado en favoritos o en el historial),
// se limpia antes de crear el cliente para que el arranque no intente procesarlo.
// Los links recientes (sin expires_at o con fecha futura) no se tocan: confirmación de mail y recuperación de contraseña.
function limpiarHashVencido() {
  try {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (!params.get("access_token")) return;
    const expiresAt = Number(params.get("expires_at"));
    if (!Number.isFinite(expiresAt) || !params.get("expires_at")) return;
    if (expiresAt * 1000 < Date.now()) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  } catch {}
}

limpiarHashVencido();

export const supabase = createClient(
  process.env.REACT_APP_SUPABASE_URL,
  process.env.REACT_APP_SUPABASE_ANON_KEY
)
