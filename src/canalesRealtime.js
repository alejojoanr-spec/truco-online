import { supabase } from "./supabase";
import { esperaReintento } from "./reintentos";

// Crea un canal de Supabase Realtime que se reconecta solo si se cae (CHANNEL_ERROR, TIMED_OUT o CLOSED),
// con espera creciente y al azar. Realtime no reproduce lo que pasó durante la caída, así que después de
// recrear el canal se llama a onReconectado() para que el que lo usa vuelva a leer sus datos.
//
//   nombre            nombre del canal
//   configurarCanal   recibe el canal recién creado, le aplica los .on(...) y lo devuelve (se llama de nuevo en cada reconexión)
//   onReconectado     (opcional) se llama después de recrear el canal por una caída
//
// Devuelve una función para cancelar (saca el canal y apaga el reintento pendiente); usarla en el cleanup.
export function suscribirCanal(nombre, configurarCanal, onReconectado) {
  let canal = null;
  let timer = null;
  let activo = true;
  let intentos = 0; // no se reinicia al recrear el canal; vuelve a 0 con SUBSCRIBED

  function crear() {
    if (!activo) return;
    // Se suelta la referencia ANTES de remover el canal viejo: si su CLOSED llega enseguida, se ignora
    // (canal !== c) y no programa otro reintento.
    const viejo = canal;
    canal = null;
    if (viejo) supabase.removeChannel(viejo);
    const base = supabase.channel(nombre);
    const c = configurarCanal(base) || base;
    canal = c;
    c.subscribe((status) => {
      if (!activo || canal !== c) return; // ignora el estado de un canal ya reemplazado
      if (status === "SUBSCRIBED") { intentos = 0; return; }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        console.warn("[Realtime] Canal caído:", nombre, status);
        if (timer) return; // ya hay un reintento programado
        timer = setTimeout(() => {
          timer = null;
          crear();
          if (activo && onReconectado) onReconectado();
        }, esperaReintento(intentos++));
      }
    });
  }

  crear();

  return function cancelar() {
    activo = false;
    if (timer) { clearTimeout(timer); timer = null; }
    if (canal) { supabase.removeChannel(canal); canal = null; }
  };
}
