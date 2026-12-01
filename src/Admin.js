import { useState, useEffect, useRef } from "react";
import { supabase } from "./supabase";
import { esperaReintento } from "./reintentos";
import { suscribirCanal } from "./canalesRealtime";
import { avatarSrc } from "./avatares";
import { formatearEntradaJugadaLog } from "./derivarEventosPartida";
import { estadoNotificaciones, activarNotificaciones as activarNotificacionesPush } from "./notificaciones";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from "recharts";

/* ─── shared styles ─── */
const CARD = {
  background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f",
  borderRadius: 12, padding: "14px 16px",
};
const BTN_SM = (color = "#4ade80") => ({
  padding: "6px 12px", borderRadius: 8, cursor: "pointer", fontSize: 12,
  fontWeight: 700, fontFamily: "'Lato',sans-serif",
  background: `rgba(${
    color === "#4ade80" ? "74,222,128" :
    color === "#f87171" ? "248,113,113" :
    color === "#fb923c" ? "251,146,60" :
    "96,165,250"
  },0.08)`,
  border: `1px solid ${color}`, color,
});
const INPUT_STYLE = {
  width: "100%", padding: "11px 14px", borderRadius: 10,
  border: "1px solid #2d6a4f", background: "rgba(0,0,0,0.5)",
  color: "#ffffff", fontFamily: "'Lato',sans-serif", fontSize: 14,
  outline: "none", boxSizing: "border-box",
};

// iOS Safari hace zoom automático en inputs con font-size < 16px y no lo revierte al cerrar el modal.
// Blur + viewport trick fuerza el reset del zoom sin deshabilitar pinch-to-zoom globalmente.
function resetZoom() {
  if (document.activeElement && document.activeElement !== document.body) {
    document.activeElement.blur();
  }
  const meta = document.querySelector('meta[name=viewport]');
  if (meta) {
    meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1');
    requestAnimationFrame(() => {
      meta.setAttribute('content', 'width=device-width, initial-scale=1');
    });
  }
}

function StatCard({ label, valor, color = "#4ade80", onClick, activo }) {
  return (
    <div
      onClick={onClick}
      style={{
        ...CARD, textAlign: "center", padding: "12px 8px",
        ...(onClick ? { cursor: "pointer" } : {}),
        ...(activo ? {
          border: `1px solid ${color}`,
          background: `rgba(${
            color === "#4ade80" ? "74,222,128" :
            color === "#60a5fa" ? "96,165,250" :
            color === "#f87171" ? "248,113,113" :
            color === "#fbbf24" ? "251,191,36" : "74,222,128"
          },0.12)`,
        } : {}),
      }}
    >
      <div style={{ fontSize: 22, fontWeight: 900, color }}>{valor}</div>
      <div style={{ fontSize: 11, color: activo ? color : "#6b7280", marginTop: 2 }}>{label}</div>
    </div>
  );
}

function fecha(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`;
}

function fechaHora(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}

const TIPO_LABEL = {
  deposito: "Depósito",
  retiro: "Retiro",
  ajuste: "Ajuste manual",
  premio: "Ganancia de partida",
  apuesta: "Apuesta",
  rake: "Rake (comisión)",
  reembolso: "Reembolso",
};
const TIPO_SIGNO_POSITIVO = new Set(["deposito", "premio", "reembolso"]);

function formatARS(n) {
  const num = parseFloat(n) || 0;
  const [entero, decimal] = num.toFixed(2).split('.');
  return '$' + entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + decimal;
}

// Tag chico con el código de la partida a la que pertenece un movimiento de plata
function TagPartida({ codigo }) {
  if (!codigo) return null;
  return (
    <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, border: "1px solid rgba(96,165,250,0.4)", color: "#60a5fa", background: "rgba(0,0,0,0.3)", marginLeft: 6, whiteSpace: "nowrap" }}>
      partida {codigo}
    </span>
  );
}

const TIPO_LABEL_PARTIDA = { apuesta: "Apuesta", premio: "Premio", rake: "Comisión", reembolso: "Reembolso" };

/* ══════════════════════════════════════════
   TAB 1 — USUARIOS
══════════════════════════════════════════ */
function TabUsuarios({ rol, ejecutadoPor, usuarioId }) {
  const [usuarios, setUsuarios] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [cargando, setCargando] = useState(true);
  const [confirmBan, setConfirmBan] = useState(null);
  const [procesandoBan, setProcesandoBan] = useState(false);
  const [errorBan, setErrorBan] = useState("");
  const [modalSaldo, setModalSaldo] = useState(null); // usuario seleccionado
  const [saldoValor, setSaldoValor] = useState("");
  const [saldoNota, setSaldoNota] = useState("");
  const [procesandoSaldo, setProcesandoSaldo] = useState(false);
  const [errorSaldo, setErrorSaldo] = useState("");
  const [mostrarBtnTicket, setMostrarBtnTicket] = useState(false);
  const [modalMovimientos, setModalMovimientos] = useState(null);
  const [movimientos, setMovimientos] = useState([]);
  const [cargandoMov, setCargandoMov] = useState(false);

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    setCargando(true);
    const { data, error, status, statusText } = await supabase
      .from("perfiles")
      .select("*")
      .order("nombre", { ascending: true });
    console.log("[Admin] cargarUsuarios →", { status, statusText, rows: data?.length, data, error });
    if (error) console.error("[Admin] error:", error.message, error.code, error.details);
    setUsuarios(data || []);
    setCargando(false);
  }

  async function ejecutarBan(usuario_id, banear) {
    setProcesandoBan(true); setErrorBan("");
    const { error } = await supabase.from("perfiles").update({ is_banned: banear }).eq("usuario_id", usuario_id);
    if (error) { setErrorBan("No se pudo completar la acción."); }
    else {
      setUsuarios(prev => prev.map(u => u.usuario_id === usuario_id ? { ...u, is_banned: banear } : u));
      setConfirmBan(null);
    }
    setProcesandoBan(false);
  }

  async function ajustarSaldo() {
    const monto = parseFloat(saldoValor);
    if (isNaN(monto) || monto === 0) { setErrorSaldo("Ingresá un monto válido (puede ser negativo)."); return; }
    if (rol === 'asesor' && modalSaldo.usuario_id === usuarioId) { setErrorSaldo("No podés ajustar tu propio saldo."); return; }
    if (rol === 'asesor' && Math.abs(monto) > 50000) { setErrorSaldo("Superás el límite máximo por operación."); setMostrarBtnTicket(true); return; }
    setProcesandoSaldo(true); setErrorSaldo("");
    // El servidor valida el rol y las reglas del asesor, suma sobre el saldo real, verifica que no quede negativo y anota la transacción
    const { data: saldoNuevo, error } = await supabase.rpc("ajustar_saldo", {
      p_usuario_id: modalSaldo.usuario_id,
      p_monto: monto,
      p_nota: saldoNota.trim(),
    });
    if (error) {
      console.error("[Admin] ajustarSaldo error:", error);
      setErrorSaldo(error.message || "No se pudo ajustar el saldo.");
      if (/l[ií]mite|tope/i.test(error.message || "")) setMostrarBtnTicket(true);
      setProcesandoSaldo(false);
      return;
    }
    setUsuarios(prev => prev.map(u => u.usuario_id === modalSaldo.usuario_id ? { ...u, saldo: saldoNuevo } : u));
    resetZoom(); setModalSaldo(null); setSaldoValor(""); setSaldoNota(""); setMostrarBtnTicket(false);
    setProcesandoSaldo(false);
  }

  async function solicitarAutorizacion() {
    const monto = parseFloat(saldoValor);
    const { error } = await supabase.from("tickets_internos").insert({
      creado_por: ejecutadoPor,
      usuario_afectado_id: modalSaldo.usuario_id,
      monto: Math.abs(monto),
      descripcion: `Solicitud de autorización: ${ejecutadoPor} solicita ajuste de ${monto >= 0 ? '+' : ''}${formatARS(monto)} en usuario ${modalSaldo.nombre}${saldoNota.trim() ? `. Nota: ${saldoNota.trim()}` : ''}.`,
      estado: 'pendiente',
    });
    if (error) { setErrorSaldo("No se pudo crear el ticket. Intentá de nuevo."); return; }
    setErrorSaldo("✓ Ticket enviado. El administrador revisará tu solicitud.");
    setMostrarBtnTicket(false);
  }

  async function cambiarRol(usuario_id, nuevoRol) {
    const { error } = await supabase.from("perfiles").update({ rol: nuevoRol }).eq("usuario_id", usuario_id);
    if (!error) {
      setUsuarios(prev => prev.map(u => u.usuario_id === usuario_id ? { ...u, rol: nuevoRol } : u));
    }
  }

  async function abrirMovimientos(u) {
    setModalMovimientos(u);
    setMovimientos([]);
    setCargandoMov(true);
    const { data } = await supabase
      .from("transacciones")
      .select("*")
      .eq("usuario_id", u.usuario_id)
      .order("created_at", { ascending: false });
    setMovimientos(data || []);
    setCargandoMov(false);
  }

  const [filtroStats, setFiltroStats] = useState(null); // null | 'verificados' | 'baneados' | 'novedades'

  function toggleFiltroStats(clave) { setFiltroStats(f => f === clave ? null : clave); }

  const filtrados = usuarios.filter(u => {
    if (filtroStats === 'verificados' && !u.is_verified) return false;
    if (filtroStats === 'baneados' && !u.is_banned) return false;
    if (filtroStats === 'novedades' && !u.recibe_novedades) return false;
    if (!busqueda.trim()) return true;
    const q = busqueda.trim();
    const esNumero = /^\d+/.test(q);
    if (esNumero) return u.dni?.includes(q);
    const ql = q.toLowerCase();
    return u.nombre?.toLowerCase().includes(ql) || u.email?.toLowerCase().includes(ql) || u.dni?.includes(q);
  });

  const stats = {
    total: usuarios.length,
    verificados: usuarios.filter(u => u.is_verified).length,
    baneados: usuarios.filter(u => u.is_banned).length,
    novedades: usuarios.filter(u => u.recibe_novedades).length,
  };

  function exportarEmailsMarketing() {
    const suscriptores = usuarios.filter(u => u.recibe_novedades && u.email);
    if (!suscriptores.length) { alert("No hay usuarios suscritos a novedades."); return; }
    const filas = suscriptores.map(u => `"${(u.nombre || "").replace(/"/g, '""')}","${u.email.replace(/"/g, '""')}","${(u.telefono || "").replace(/"/g, '""')}"`);
    const csv = "Nombre,Email,Teléfono\n" + filas.join("\n");
    const blob = new Blob(["﻿" + csv, ""], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `suscriptores_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function winrate(u) {
    if (!u.partidas_jugadas) return "—";
    return Math.round((u.partidas_ganadas / u.partidas_jugadas) * 100) + "%";
  }

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 8 }}>
        <StatCard label="Usuarios" valor={stats.total} color="#4ade80" onClick={() => setFiltroStats(null)} activo={filtroStats === null} />
        <StatCard label="Verificados" valor={stats.verificados} color="#60a5fa" onClick={() => toggleFiltroStats('verificados')} activo={filtroStats === 'verificados'} />
        <StatCard label="Baneados" valor={stats.baneados} color="#f87171" onClick={() => toggleFiltroStats('baneados')} activo={filtroStats === 'baneados'} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <div style={{ flex: 1 }}>
          <StatCard label="Suscritos a novedades" valor={stats.novedades} color="#fbbf24" onClick={() => toggleFiltroStats('novedades')} activo={filtroStats === 'novedades'} />
        </div>
        <button
          onClick={exportarEmailsMarketing}
          style={{
            ...BTN_SM("#fbbf24"),
            padding: "10px 14px", fontSize: 12, whiteSpace: "nowrap", height: "100%",
            display: "flex", alignItems: "center", gap: 6,
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          Exportar CSV
        </button>
      </div>

      {/* Buscador */}
      <div style={{ position: "relative", marginBottom: 16 }}>
        <input
          type="text" placeholder="Buscar por nombre, email o DNI..."
          value={busqueda} onChange={e => setBusqueda(e.target.value)}
          style={{ ...INPUT_STYLE, paddingLeft: 40 }}
        />
        <svg style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)" }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4b5563" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
        </svg>
        {busqueda && (
          <button onClick={() => setBusqueda("")} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "#6b7280", cursor: "pointer", fontSize: 16 }}>✕</button>
        )}
      </div>

      {cargando ? (
        <div style={{ textAlign: "center", color: "#4ade80", padding: 40 }}>Cargando usuarios...</div>
      ) : filtrados.length === 0 ? (
        <div style={{ textAlign: "center", color: "#6b7280", padding: 40 }}>Sin resultados para "{busqueda}"</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtrados.map(u => (
            <div key={u.usuario_id} style={{
              ...CARD,
              background: u.is_banned ? "rgba(248,113,113,0.04)" : "rgba(0,0,0,0.4)",
              border: `1px solid ${u.is_banned ? "rgba(248,113,113,0.3)" : "#2d6a4f"}`,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <img src={avatarSrc(u.avatar)} alt="" style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span
                      onClick={() => abrirMovimientos(u)}
                      style={{ fontSize: 14, fontWeight: 900, color: u.is_banned ? "#f87171" : "#fbbf24", cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: 3 }}
                    >{u.nombre}</span>
                    {u.is_verified && <span style={{ fontSize: 10, background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.35)", borderRadius: 4, padding: "1px 6px", color: "#60a5fa", fontWeight: 700 }}>✓ Verificado</span>}
                    {u.is_banned && <span style={{ fontSize: 10, background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.35)", borderRadius: 4, padding: "1px 6px", color: "#f87171", fontWeight: 700 }}>Baneado</span>}
                    {u.rol === 'asesor' && <span style={{ fontSize: 10, background: "rgba(167,139,250,0.12)", border: "1px solid rgba(167,139,250,0.35)", borderRadius: 4, padding: "1px 6px", color: "#a78bfa", fontWeight: 700 }}>Asesor</span>}
                    {u.recibe_novedades && <span style={{ fontSize: 10, background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.3)", borderRadius: 4, padding: "1px 6px", color: "#fbbf24", fontWeight: 700 }}>📧 Novedades</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.email || <span style={{ fontStyle: "italic" }}>email no disponible</span>}</div>
                  <div style={{ display: "flex", gap: 8, marginTop: 5, fontSize: 11, color: "#4b5563", flexWrap: "wrap" }}>
                    <span>{fecha(u.created_at)}</span>
                    <span>·</span>
                    <span>Winrate: {winrate(u)}</span>
                    <span>·</span>
                    <span>{u.partidas_jugadas || 0} partidas</span>
                    <span>·</span>
                    <span>Saldo: {formatARS(u.saldo)}</span>
                    {u.dni && <><span>·</span><span style={{ color: "#6b7280" }}>DNI: {u.dni}</span></>}
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                  <button onClick={() => abrirMovimientos(u)} style={BTN_SM("#a78bfa")}>
                    Historial
                  </button>
                  <button onClick={() => { setModalSaldo(u); setSaldoValor(""); setSaldoNota(""); setErrorSaldo(""); }} style={BTN_SM("#60a5fa")}>
                    Saldo
                  </button>
                  {rol !== 'asesor' && (
                    <button onClick={() => { setErrorBan(""); setConfirmBan(u); }} style={BTN_SM(u.is_banned ? "#4ade80" : "#f87171")}>
                      {u.is_banned ? "Desbanear" : "Banear"}
                    </button>
                  )}
                  {rol === 'admin' && u.rol !== 'admin' && (
                    <button onClick={() => cambiarRol(u.usuario_id, u.rol === 'asesor' ? 'usuario' : 'asesor')} style={BTN_SM("#fb923c")}>
                      {u.rol === 'asesor' ? 'Quitar asesor' : 'Asesor'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal ban */}
      {confirmBan && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: 16 }}>
          <div style={{ background: "#0a2414", border: `1px solid ${confirmBan.is_banned ? "#2d6a4f" : "rgba(248,113,113,0.4)"}`, borderRadius: 20, padding: "28px 24px", maxWidth: 320, width: "100%", textAlign: "center", fontFamily: "'Lato',sans-serif" }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>{confirmBan.is_banned ? "🔓" : "🚫"}</div>
            <div style={{ fontSize: 17, color: "#fbbf24", fontWeight: 900, marginBottom: 8 }}>{confirmBan.is_banned ? "Restaurar acceso" : "Banear cuenta"}</div>
            <div style={{ fontSize: 13, color: "#9ca3af", marginBottom: 20, lineHeight: 1.7 }}>
              {confirmBan.is_banned
                ? <>¿Restaurar el acceso a <strong style={{ color: "#e2f5e9" }}>{confirmBan.nombre}</strong>?</>
                : <>¿Suspender la cuenta de <strong style={{ color: "#e2f5e9" }}>{confirmBan.nombre}</strong>? No podrá iniciar sesión ni jugar.</>}
            </div>
            {errorBan && <div style={{ fontSize: 12, color: "#f87171", background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.2)", borderRadius: 8, padding: "8px 12px", marginBottom: 16 }}>{errorBan}</div>}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setConfirmBan(null); setErrorBan(""); }} disabled={procesandoBan} style={{ flex: 1, padding: 11, borderRadius: 10, cursor: "pointer", background: "rgba(255,255,255,0.05)", border: "1px solid #374151", color: "#9ca3af", fontFamily: "'Lato',sans-serif", fontSize: 14 }}>Cancelar</button>
              <button onClick={() => ejecutarBan(confirmBan.usuario_id, !confirmBan.is_banned)} disabled={procesandoBan} style={{ flex: 1, padding: 11, borderRadius: 10, cursor: procesandoBan ? "not-allowed" : "pointer", background: confirmBan.is_banned ? "linear-gradient(135deg,#1a472a,#2d6a4f)" : "linear-gradient(135deg,#7f1d1d,#991b1b)", border: confirmBan.is_banned ? "1px solid #4ade80" : "1px solid #f87171", color: confirmBan.is_banned ? "#4ade80" : "#f87171", fontFamily: "'Lato',sans-serif", fontSize: 14, fontWeight: 700, opacity: procesandoBan ? 0.7 : 1 }}>
                {procesandoBan ? "..." : confirmBan.is_banned ? "Restaurar" : "Banear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal historial de movimientos */}
      {modalMovimientos && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 60, padding: "16px 16px 32px", overflowY: "auto" }}>
          <div style={{ background: "radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)", border: "1px solid rgba(167,139,250,0.4)", borderRadius: 20, padding: "24px", width: "100%", maxWidth: 480, fontFamily: "'Lato',sans-serif", marginTop: 16 }}>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 9, color: "#a78bfa", letterSpacing: 3, textTransform: "uppercase" }}>Historial</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 17, color: "#fbbf24", fontWeight: 900 }}>
                  <img src={avatarSrc(modalMovimientos.avatar)} alt="" style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }} />
                  {modalMovimientos.nombre}
                </div>
              </div>
              <button onClick={() => { resetZoom(); setModalMovimientos(null); }} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid #374151", borderRadius: 8, width: 32, height: 32, cursor: "pointer", color: "#9ca3af", fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
            </div>

            {cargandoMov ? (
              <div style={{ textAlign: "center", color: "#a78bfa", padding: 40 }}>Cargando movimientos...</div>
            ) : movimientos.length === 0 ? (
              <div style={{ textAlign: "center", padding: "32px 0" }}>
                <div style={{ fontSize: 32, marginBottom: 10 }}>📭</div>
                <div style={{ fontSize: 13, color: "#6b7280" }}>Sin movimientos registrados</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {movimientos.map(m => {
                  const esPositivo = m.tipo === 'ajuste' ? parseFloat(m.monto) >= 0 : TIPO_SIGNO_POSITIVO.has(m.tipo);
                  const colorMonto = esPositivo ? "#4ade80" : "#f87171";
                  const signo = esPositivo ? "+" : "−";
                  const montoAbs = formatARS(Math.abs(parseFloat(m.monto)));
                  const tipoLabel = TIPO_LABEL[m.tipo] || m.tipo;
                  return (
                    <div key={m.id} style={{ background: "rgba(0,0,0,0.35)", border: `1px solid ${esPositivo ? "rgba(74,222,128,0.2)" : "rgba(248,113,113,0.2)"}`, borderRadius: 12, padding: "12px 14px", display: "flex", alignItems: "flex-start", gap: 12 }}>
                      <div style={{ fontSize: 20, lineHeight: 1, flexShrink: 0, marginTop: 2 }}>
                        {esPositivo ? "💚" : "🔴"}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                          <span style={{ fontSize: 18, fontWeight: 900, color: colorMonto }}>
                            {signo}{montoAbs}
                          </span>
                          <span style={{ fontSize: 10, padding: "1px 7px", borderRadius: 4, background: "rgba(0,0,0,0.4)", border: `1px solid ${esPositivo ? "rgba(74,222,128,0.3)" : "rgba(248,113,113,0.3)"}`, color: esPositivo ? "#4ade80" : "#f87171", fontWeight: 700 }}>
                            {tipoLabel}
                          </span>
                          {m.estado && m.estado !== "aprobado" && (
                            <span style={{ fontSize: 10, padding: "1px 7px", borderRadius: 4, background: "rgba(0,0,0,0.4)", border: `1px solid ${m.estado === "pendiente" ? "rgba(251,191,36,0.4)" : "rgba(107,114,128,0.4)"}`, color: m.estado === "pendiente" ? "#fbbf24" : "#6b7280" }}>
                              {m.estado}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "#9ca3af" }}>{fechaHora(m.created_at)}</div>
                        {m.nota && (
                          <div style={{ fontSize: 11, color: "#6b7280", marginTop: 3, fontStyle: "italic" }}>"{m.nota}"</div>
                        )}
                        {m.partida_codigo && <div style={{ marginTop: 3 }}><TagPartida codigo={m.partida_codigo} /></div>}
                        {m.tipo === 'ajuste' && m.ejecutado_por && (
                          <div style={{ fontSize: 11, color: "#a78bfa", marginTop: 3 }}>Por: {m.ejecutado_por}</div>
                        )}
                        {m.tipo === 'ajuste' && m.saldo_anterior != null && m.saldo_nuevo != null && (
                          <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>{formatARS(m.saldo_anterior)} → {formatARS(m.saldo_nuevo)}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          </div>
        </div>
      )}

      {/* Modal ajuste saldo */}
      {modalSaldo && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: 16 }}>
          <div style={{ background: "#0a2414", border: "1px solid rgba(96,165,250,0.4)", borderRadius: 20, padding: "28px 24px", maxWidth: 320, width: "100%", fontFamily: "'Lato',sans-serif" }}>
            <div style={{ fontSize: 17, color: "#fbbf24", fontWeight: 900, marginBottom: 4 }}>Ajustar saldo</div>
            <div style={{ fontSize: 13, color: "#9ca3af", marginBottom: 20 }}>
              Usuario: <strong style={{ color: "#e2f5e9" }}>{modalSaldo.nombre}</strong><br />
              Saldo actual: <strong style={{ color: "#4ade80" }}>{formatARS(modalSaldo.saldo)}</strong>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, color: "#60a5fa", letterSpacing: 2, textTransform: "uppercase", display: "block", marginBottom: 6 }}>Monto a sumar/restar</label>
              <input
                type="number"
                placeholder="ej: 100 o -50"
                value={saldoValor}
                onChange={e => { setSaldoValor(e.target.value); setErrorSaldo(""); setMostrarBtnTicket(false); }}
                style={INPUT_STYLE}
              />
              <div style={{ fontSize: 11, color: "#6b7280", marginTop: 4 }}>Usá valores negativos para descontar</div>
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 11, color: "#60a5fa", letterSpacing: 2, textTransform: "uppercase", display: "block", marginBottom: 6 }}>Nota interna (opcional)</label>
              <input
                type="text"
                placeholder="ej: corrección manual"
                value={saldoNota}
                onChange={e => setSaldoNota(e.target.value)}
                style={INPUT_STYLE}
              />
            </div>
            {errorSaldo && (
              <div style={{ fontSize: 12, color: mostrarBtnTicket ? "#fbbf24" : errorSaldo.startsWith("✓") ? "#4ade80" : "#f87171", background: mostrarBtnTicket ? "rgba(251,191,36,0.06)" : errorSaldo.startsWith("✓") ? "rgba(74,222,128,0.06)" : "rgba(248,113,113,0.08)", border: `1px solid ${mostrarBtnTicket ? "rgba(251,191,36,0.3)" : errorSaldo.startsWith("✓") ? "rgba(74,222,128,0.3)" : "rgba(248,113,113,0.2)"}`, borderRadius: 8, padding: "8px 12px", marginBottom: 14 }}>
                {errorSaldo}
                {mostrarBtnTicket && (
                  <button onClick={solicitarAutorizacion} style={{ display: "block", marginTop: 8, padding: "6px 14px", borderRadius: 8, cursor: "pointer", fontSize: 11, fontWeight: 700, fontFamily: "'Lato',sans-serif", background: "rgba(251,191,36,0.1)", border: "1px solid #fbbf24", color: "#fbbf24" }}>
                    Solicitar autorización
                  </button>
                )}
              </div>
            )}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { resetZoom(); setModalSaldo(null); setMostrarBtnTicket(false); }} style={{ flex: 1, padding: 11, borderRadius: 10, cursor: "pointer", background: "rgba(255,255,255,0.05)", border: "1px solid #374151", color: "#9ca3af", fontFamily: "'Lato',sans-serif", fontSize: 14 }}>Cancelar</button>
              <button onClick={ajustarSaldo} disabled={procesandoSaldo} style={{ flex: 1, padding: 11, borderRadius: 10, cursor: procesandoSaldo ? "not-allowed" : "pointer", background: "linear-gradient(135deg,#1a3a6a,#1e4d8c)", border: "1px solid #60a5fa", color: "#60a5fa", fontFamily: "'Lato',sans-serif", fontSize: 14, fontWeight: 700, opacity: procesandoSaldo ? 0.7 : 1 }}>
                {procesandoSaldo ? "..." : "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   TAB 2 — PARTIDAS
══════════════════════════════════════════ */
function MarketingConfig() {
  const [activo, setActivo]       = useState(true);
  const [cantidad, setCantidad]   = useState(5);
  const [cargando, setCargando]   = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado]   = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: da }, { data: dc }] = await Promise.all([
        supabase.from("configuracion").select("valor").eq("clave", "marketing_activo").maybeSingle(),
        supabase.from("configuracion").select("valor").eq("clave", "marketing_cantidad").maybeSingle(),
      ]);
      if (da?.valor != null) setActivo(da.valor === "true");
      if (dc?.valor != null) setCantidad(Number(dc.valor) || 5);
      setCargando(false);
    })();
  }, []);

  async function guardar(nuevoActivo, nuevaCantidad) {
    setGuardando(true);
    await Promise.all([
      supabase.from("configuracion").upsert({ clave: "marketing_activo",  valor: String(nuevoActivo)  }),
      supabase.from("configuracion").upsert({ clave: "marketing_cantidad", valor: String(nuevaCantidad) }),
    ]);
    setGuardando(false);
    setGuardado(true);
    setTimeout(() => setGuardado(false), 2000);
  }

  async function toggleActivo() {
    const nuevo = !activo;
    setActivo(nuevo);
    await guardar(nuevo, cantidad);
  }

  if (cargando) return null;

  return (
    <div style={{ ...CARD, marginBottom: 16, border: "1px solid rgba(167,139,250,0.3)", background: "rgba(167,139,250,0.04)" }}>
      <div style={{ fontSize: 10, color: "#a78bfa", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>
        Actividad simulada · Lobby
      </div>

      {/* Toggle */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: activo ? 14 : 0 }}>
        <div>
          <div style={{ fontSize: 13, color: "#e2f5e9", fontWeight: 700 }}>Partidas simuladas</div>
          <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>
            {activo ? "Activo — visible en el lobby" : "Desactivado — no se muestran"}
          </div>
        </div>
        <button
          onClick={toggleActivo}
          disabled={guardando}
          style={{
            width: 44, height: 24, borderRadius: 12, border: "none",
            cursor: guardando ? "not-allowed" : "pointer",
            background: activo ? "#a78bfa" : "#374151",
            position: "relative", transition: "background 0.2s", flexShrink: 0,
          }}
        >
          <div style={{
            position: "absolute", top: 2, left: activo ? 22 : 2, width: 20, height: 20,
            borderRadius: "50%", background: "#fff", transition: "left 0.2s",
          }} />
        </button>
      </div>

      {/* Cantidad */}
      {activo && (
        <>
          <div style={{ fontSize: 12, color: "#9ca3af", marginBottom: 8 }}>
            Cantidad a mostrar: <strong style={{ color: "#a78bfa" }}>{cantidad}</strong>
          </div>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 12 }}>
            {[1,2,3,4,5,6,7,8,9,10].map(n => (
              <button key={n} onClick={() => setCantidad(n)} style={{
                width: 32, height: 32, borderRadius: 8, cursor: "pointer",
                fontFamily: "'Lato',sans-serif", fontSize: 13, fontWeight: 700,
                border: `1px solid ${cantidad === n ? "#a78bfa" : "rgba(45,106,79,0.35)"}`,
                background: cantidad === n ? "rgba(167,139,250,0.18)" : "rgba(0,0,0,0.3)",
                color: cantidad === n ? "#a78bfa" : "#6b7280",
                transition: "all 0.12s",
              }}>
                {n}
              </button>
            ))}
          </div>
          <button
            onClick={() => guardar(activo, cantidad)}
            disabled={guardando}
            style={{ ...BTN_SM(guardado ? "#4ade80" : "#a78bfa"), width: "100%", padding: "8px", textAlign: "center" }}
          >
            {guardando ? "Guardando..." : guardado ? "✓ Guardado" : "Guardar cantidad"}
          </button>
        </>
      )}
    </div>
  );
}

function TabPartidas() {
  const [partidas, setPartidas]     = useState([]);
  const [sospechosos, setSospechosos] = useState([]);
  const [rakeMap, setRakeMap]       = useState({});
  const [cargando, setCargando]     = useState(true);
  const [queryError, setQueryError] = useState(null);
  const [filtroEstado, setFiltroEstado] = useState("todas");
  const [partidaSel, setPartidaSel] = useState(null);
  const [codigoBusqueda, setCodigoBusqueda] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [msgBusqueda, setMsgBusqueda] = useState("");
  const [movs, setMovs] = useState(null);            // movimientos de plata de la partida abierta (null = sin cargar)
  const [cargandoMovs, setCargandoMovs] = useState(false);
  const [revanchaHija, setRevanchaHija] = useState(null); // código de la partida que tuvo esta como origen de revancha
  const [jugadasAbiertas, setJugadasAbiertas] = useState(false);
  const [rankingSumado, setRankingSumado] = useState(null); // filas de ranking_partidas_sumadas de la partida abierta (null = sin dato)

  // Puntos de ranking que sumó el ganador: una sola consulta por partida finalizada abierta
  useEffect(() => {
    setRankingSumado(null);
    const p = partidaSel;
    if (!p?.codigo || p.eliminada || !p.ganador_id) return;
    let vivo = true;
    supabase.from("ranking_partidas_sumadas").select("user_id, incremento").eq("partida_codigo", p.codigo)
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) { console.error("[Admin] ranking_partidas_sumadas error:", error.message, error.code); return; }
        setRankingSumado(data || []);
      });
    return () => { vivo = false; };
  }, [partidaSel?.codigo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al abrir el detalle: movimientos de plata de la partida y su eventual revancha
  useEffect(() => {
    const cod = partidaSel?.codigo;
    setJugadasAbiertas(false);
    setMsgBusqueda("");
    setMovs(null);
    setRevanchaHija(null);
    if (!cod) return;
    let vivo = true;
    setCargandoMovs(true);
    (async () => {
      const [{ data: txs }, { data: hija }] = await Promise.all([
        supabase.from("transacciones").select("*").eq("partida_codigo", cod).order("created_at", { ascending: true }),
        partidaSel.eliminada
          ? Promise.resolve({ data: null })
          : supabase.from("partidas").select("codigo").eq("revancha_de", cod).limit(1),
      ]);
      if (!vivo) return;
      setMovs(txs || []);
      setRevanchaHija(hija?.[0]?.codigo || null);
      setCargandoMovs(false);
    })();
    return () => { vivo = false; };
  }, [partidaSel?.codigo]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Filtro de período ──────────────────────────────────────────
  const ahoraLocal = new Date();
  const [filtroPeriodo, setFiltroPeriodo] = useState("dia");
  const [fechaSel, setFechaSel] = useState(
    `${ahoraLocal.getFullYear()}-${String(ahoraLocal.getMonth()+1).padStart(2,"0")}-${String(ahoraLocal.getDate()).padStart(2,"0")}`
  );

  function getBounds(periodo, fecha) {
    if (periodo === "dia") {
      const [y, m, d] = fecha.split("-").map(Number);
      return {
        inicio: new Date(y, m-1, d,  0,  0,  0,   0).toISOString(),
        fin:    new Date(y, m-1, d, 23, 59, 59, 999).toISOString(),
      };
    }
    if (periodo === "mes") {
      const [y, m] = fecha.split("-").map(Number);
      return {
        inicio: new Date(y, m-1, 1,  0,  0,  0,   0).toISOString(),
        fin:    new Date(y, m,   0, 23, 59, 59, 999).toISOString(), // día 0 del mes siguiente = último del actual
      };
    }
    const y = Number(fecha);
    return {
      inicio: new Date(y,  0,  1,  0,  0,  0,   0).toISOString(),
      fin:    new Date(y, 11, 31, 23, 59, 59, 999).toISOString(),
    };
  }

  function labelPeriodo() {
    if (filtroPeriodo === "dia") {
      const [y, m, d] = fechaSel.split("-").map(Number);
      const dt = new Date(y, m-1, d);
      if (dt.toDateString() === ahoraLocal.toDateString()) return "Hoy";
      const ayer = new Date(ahoraLocal); ayer.setDate(ayer.getDate()-1);
      if (dt.toDateString() === ayer.toDateString()) return "Ayer";
      return dt.toLocaleDateString("es-AR", { day:"numeric", month:"short", year:"numeric" });
    }
    if (filtroPeriodo === "mes") {
      const [y, m] = fechaSel.split("-").map(Number);
      return new Date(y, m-1, 1).toLocaleDateString("es-AR", { month:"long", year:"numeric" });
    }
    return `Año ${fechaSel}`;
  }

  function navegarPeriodo(dir) {
    if (filtroPeriodo === "dia") {
      const [y, m, d] = fechaSel.split("-").map(Number);
      const dt = new Date(y, m-1, d);
      dt.setDate(dt.getDate() + dir);
      setFechaSel(`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}`);
    } else if (filtroPeriodo === "mes") {
      const [y, m] = fechaSel.split("-").map(Number);
      const dt = new Date(y, m-1+dir, 1);
      setFechaSel(`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}`);
    } else {
      setFechaSel(String(Number(fechaSel) + dir));
    }
  }

  function cambiarPeriodo(nuevo) {
    if (nuevo === filtroPeriodo) return;
    setFiltroPeriodo(nuevo);
    if (nuevo === "dia") {
      if (filtroPeriodo === "mes")  setFechaSel(fechaSel + "-01");
      if (filtroPeriodo === "anio") setFechaSel(fechaSel + "-01-01");
    } else if (nuevo === "mes") {
      if (filtroPeriodo === "dia")  setFechaSel(fechaSel.slice(0, 7));
      if (filtroPeriodo === "anio") setFechaSel(fechaSel + "-01");
    } else {
      setFechaSel(fechaSel.slice(0, 4));
    }
  }
  // ──────────────────────────────────────────────────────────────

  useEffect(() => {
    const { inicio, fin } = getBounds(filtroPeriodo, fechaSel);
    cargar(inicio, fin);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtroPeriodo, fechaSel]);

  async function cargar(inicio, fin) {
    setCargando(true);
    setQueryError(null);
    let q = supabase.from("partidas").select("*").order("created_at", { ascending: false });
    if (inicio) q = q.gte("created_at", inicio);
    if (fin)    q = q.lte("created_at", fin);
    const [{ data: p, error: errP }, { data: perfiles }, { data: rakeTxs }] = await Promise.all([
      q.limit(500),
      supabase.from("perfiles").select("usuario_id,nombre,avatar,partidas_jugadas,partidas_ganadas,is_banned"),
      supabase.from("transacciones").select("monto,nota,partida_codigo").eq("tipo", "rake"),
    ]);
    if (errP) {
      console.error("[Admin] partidas error:", errP.message, errP.code);
      setQueryError(errP.message);
    }
    setPartidas(p || []);

    const rm = {};
    (rakeTxs || []).forEach(t => {
      // Preferimos la columna partida_codigo; si es null (movimientos viejos) se cae a la nota "Comisión partida XXXXXX"
      if (t.partida_codigo) {
        rm[t.partida_codigo] = (rm[t.partida_codigo] || 0) + parseFloat(t.monto);
        return;
      }
      const nota = t.nota || "";
      const prefix = "Comisión partida ";
      if (nota.startsWith(prefix)) {
        const cod = nota.slice(prefix.length).trim();
        if (cod) rm[cod] = (rm[cod] || 0) + parseFloat(t.monto);
      }
    });
    setRakeMap(rm);

    const sosp = (perfiles || []).filter(u =>
      u.partidas_jugadas >= 10 && (u.partidas_ganadas / u.partidas_jugadas) > 0.8
    ).sort((a, b) => (b.partidas_ganadas / b.partidas_jugadas) - (a.partidas_ganadas / a.partidas_jugadas));
    setSospechosos(sosp);
    setCargando(false);
  }

  const esEnJuego   = p => p.estado === "jugando" && !p.ganador_id;
  const esFinalizada = p => !!p.ganador_id;
  const winratePct  = u => Math.round((u.partidas_ganadas / u.partidas_jugadas) * 100);
  const MOTIVO_FIN_LABEL = { puntaje: "Por puntos", abandono: "Abandono", timeout: "Timeout", timeout_cron: "Timeout (auto)" };
  function duracionPartida(p) {
    if (!p.finalizado_en || !p.created_at) return null;
    const totalMin = Math.round((new Date(p.finalizado_en) - new Date(p.created_at)) / 60000);
    if (totalMin >= 60) return `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`;
    return `${totalMin}min`;
  }
  function nombreDebiaJugar(p) {
    if (!p.debia_jugada_id) return null;
    if (p.debia_jugada_id === p.jugador1_id) return p.jugador1_nombre;
    if (p.debia_jugada_id === p.jugador2_id) return p.jugador2_nombre;
    return null;
  }

  // Stats calculados sobre el período seleccionado (partidas ya filtradas por fecha desde Supabase)
  const stats = {
    total:     partidas.length,
    enJuego:   partidas.filter(esEnJuego).length,
    rakeTotal: partidas.reduce((s, p) => s + (rakeMap[p.codigo] || 0), 0),
  };

  const filtradas = partidas.filter(p => {
    if (filtroEstado === "jugando")    return esEnJuego(p);
    if (filtroEstado === "finalizada") return esFinalizada(p);
    return true;
  });

  const BACK_BTN = { display:"flex", alignItems:"center", gap:6, background:"none", border:"none", color:"#4ade80", cursor:"pointer", fontSize:13, fontFamily:"'Lato',sans-serif", marginBottom:16, padding:0 };
  const BACK_ICON = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>;

  // Busca una partida por código (sin depender del período ni del límite de 500). Si ya no existe pero quedaron
  // movimientos de plata con ese partida_codigo, abre una versión reducida del detalle.
  async function buscarPartidaPorCodigo(codigoRaw) {
    const cod = String(codigoRaw || "").toUpperCase().replace(/\s/g, "");
    if (!cod || buscando) return;
    setBuscando(true);
    setMsgBusqueda("");
    const { data: p, error: errP } = await supabase.from("partidas").select("*").eq("codigo", cod).maybeSingle();
    if (errP) { setMsgBusqueda(`Error al buscar: ${errP.message}`); setBuscando(false); return; }
    if (p) { setPartidaSel(p); setBuscando(false); return; }
    const { data: txs } = await supabase.from("transacciones").select("id").eq("partida_codigo", cod).limit(1);
    if (txs && txs.length > 0) setPartidaSel({ codigo: cod, eliminada: true });
    else setMsgBusqueda("No se encontró ninguna partida con ese código");
    setBuscando(false);
  }

  const BTN_CODIGO = { background:"none", border:"none", padding:0, cursor:"pointer", color:"#60a5fa", fontWeight:700, fontFamily:"inherit", fontSize:"inherit", textDecoration:"underline" };

  // Sección "MOVIMIENTOS DE PLATA" del detalle (p puede ser la versión reducida de una partida que ya no existe)
  function renderMovimientos(p) {
    const lista = movs || [];
    const nombreDe = (uid) => {
      if (uid && uid === p.jugador1_id) return p.jugador1_nombre || "Jugador 1";
      if (uid && uid === p.jugador2_id) return p.jugador2_nombre || "Jugador 2";
      return uid ? String(uid).slice(0, 8) : "—";
    };
    const suma = (tipo) => lista.filter(m => m.tipo === tipo).reduce((s, m) => s + Math.abs(parseFloat(m.monto) || 0), 0);
    const apuestas = suma("apuesta"), premio = suma("premio"), comision = suma("rake"), reembolsos = suma("reembolso");
    const hayPremio = lista.some(m => m.tipo === "premio");
    // Indicador solo si la partida terminó, tenía apuesta y el premio ya se pagó
    const mostrarIndicador = !p.eliminada && esFinalizada(p) && (parseFloat(p.apuesta) || 0) > 0 && hayPremio;
    const cuadra = Math.abs(apuestas - (premio + comision)) < 0.01;
    // Terminó con apuesta, hay movimientos atados al código pero ninguno de premio (ya cargaron los movimientos)
    const sinPremio = !p.eliminada && movs !== null && !cargandoMovs && esFinalizada(p) && (parseFloat(p.apuesta) || 0) > 0 && lista.length > 0 && !hayPremio;
    // Aviso rojo solo si tampoco hay comisión atada y el premio no figura pagado; nota gris si figura pagado; si no, nada
    const premioNoPagado = sinPremio && comision === 0 && p.premio_pagado_en == null;
    const premioSinMovimiento = sinPremio && p.premio_pagado_en != null;
    return (
      <div style={{ ...CARD, marginBottom:12 }}>
        <div style={{ fontSize:11, color:"#4ade80", letterSpacing:2, textTransform:"uppercase", marginBottom:10 }}>Movimientos de plata</div>
        {cargandoMovs || movs === null ? (
          <div style={{ textAlign:"center", color:"#4ade80", padding:12, fontSize:12 }}>Cargando...</div>
        ) : lista.length === 0 ? (
          <div style={{ textAlign:"center", color:"#6b7280", padding:12, fontSize:12 }}>Sin movimientos de plata</div>
        ) : (
          <>
            {lista.map(m => {
              const abs = Math.abs(parseFloat(m.monto) || 0);
              const esApuesta = m.tipo === "apuesta";
              const esRake = m.tipo === "rake";
              const color = esApuesta ? "#f87171" : esRake ? "#6b7280" : "#4ade80";
              const montoTxt = esApuesta ? `−${formatARS(abs)}` : esRake ? formatARS(abs) : `+${formatARS(abs)}`;
              const hora = m.created_at ? new Date(m.created_at).toLocaleTimeString("es-AR", { hour:"2-digit", minute:"2-digit", second:"2-digit" }) : "—";
              return (
                <div key={m.id} style={{ padding:"8px 0", borderBottom:"1px solid rgba(45,106,79,0.25)" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", gap:8 }}>
                    <div style={{ fontSize:12, color:"#e2f5e9", minWidth:0 }}>
                      <span style={{ color:"#6b7280", marginRight:6 }}>{hora}</span>
                      <strong style={{ color:"#fbbf24" }}>{nombreDe(m.usuario_id)}</strong>
                      <span style={{ marginLeft:6, fontSize:10, padding:"1px 6px", borderRadius:4, border:"1px solid #374151", color:"#9ca3af" }}>
                        {TIPO_LABEL_PARTIDA[m.tipo] || m.tipo}
                      </span>
                    </div>
                    <div style={{ fontSize:13, fontWeight:900, color, flexShrink:0 }}>{montoTxt}</div>
                  </div>
                  {(m.saldo_anterior != null && m.saldo_nuevo != null) && (
                    <div style={{ fontSize:11, color:"#6b7280", marginTop:2 }}>Saldo: {formatARS(m.saldo_anterior)} → {formatARS(m.saldo_nuevo)}</div>
                  )}
                  {m.ejecutado_por && <div style={{ fontSize:11, color:"#a78bfa", marginTop:1 }}>Por: {m.ejecutado_por}</div>}
                  {m.nota && <div style={{ fontSize:11, color:"#6b7280", marginTop:1, fontStyle:"italic" }}>"{m.nota}"</div>}
                </div>
              );
            })}
            <div style={{ marginTop:10, display:"grid", gridTemplateColumns:"1fr 1fr", gap:6, fontSize:12 }}>
              <div style={{ color:"#9ca3af" }}>Apuestas: <strong style={{ color:"#f87171" }}>{formatARS(apuestas)}</strong></div>
              <div style={{ color:"#9ca3af" }}>Premio: <strong style={{ color:"#4ade80" }}>{formatARS(premio)}</strong></div>
              <div style={{ color:"#9ca3af" }}>Comisión: <strong style={{ color:"#9ca3af" }}>{formatARS(comision)}</strong></div>
              {reembolsos > 0 && <div style={{ color:"#9ca3af" }}>Reembolsos: <strong style={{ color:"#4ade80" }}>{formatARS(reembolsos)}</strong></div>}
            </div>
            {mostrarIndicador && (
              <div style={{
                marginTop:10, padding:"8px 12px", borderRadius:8, fontSize:12, fontWeight:700, textAlign:"center",
                color: cuadra ? "#4ade80" : "#f87171",
                background: cuadra ? "rgba(74,222,128,0.08)" : "rgba(248,113,113,0.08)",
                border: `1px solid ${cuadra ? "rgba(74,222,128,0.3)" : "rgba(248,113,113,0.3)"}`,
              }}>
                {cuadra ? "✓ Cuadra" : "⚠️ No cuadra, revisar"}
              </div>
            )}
          </>
        )}
        {premioNoPagado && (
          <div style={{
            marginTop:10, padding:"8px 12px", borderRadius:8, fontSize:12, fontWeight:700, textAlign:"center",
            color:"#f87171", background:"rgba(248,113,113,0.08)", border:"1px solid rgba(248,113,113,0.3)",
          }}>
            ⚠️ Terminó con apuesta pero el premio no se pagó
          </div>
        )}
        {premioSinMovimiento && (
          <div style={{ marginTop:10, fontSize:11, color:"#6b7280", textAlign:"center" }}>
            El premio figura pagado pero no se encontró el movimiento (puede ser de antes de la marca de códigos)
          </div>
        )}
      </div>
    );
  }

  // Bloque colapsable "Jugadas" con jugadas_log
  function renderJugadas(p) {
    let log = p.jugadas_log;
    if (typeof log === "string") { try { log = JSON.parse(log); } catch { log = null; } }
    if (!Array.isArray(log)) log = [];
    const nombre1 = p.jugador1_nombre || "Jugador 1";
    const nombre2 = p.jugador2_nombre || "Jugador 2";
    function textoJugada(e) {
      const t = formatearEntradaJugadaLog(e, { soyJugador1: true, rivalNombreCorto: nombre2 }) || e.tipo;
      return e.jugador === "j1" ? t.replace(/^Vos/, nombre1) : t;
    }
    // Resumen del resultado: queda visible aunque la lista esté plegada
    const marcador = `${nombre1} ${p.puntos1 ?? 0} - ${nombre2} ${p.puntos2 ?? 0}`;
    let resumen;
    if (esFinalizada(p)) {
      const ganador = p.ganador_id === p.jugador1_id ? p.jugador1_nombre : p.jugador2_nombre;
      const motivo = p.motivo_fin ? (MOTIVO_FIN_LABEL[p.motivo_fin] || p.motivo_fin) : null;
      let ranking = "";
      if (rankingSumado) {
        ranking = rankingSumado.length === 0
          ? " · Ranking: no sumó"
          : " · Ranking: " + rankingSumado.map(r => {
              const quien = r.user_id === p.jugador1_id ? p.jugador1_nombre : r.user_id === p.jugador2_id ? p.jugador2_nombre : null;
              return `+${r.incremento} para ${quien || "—"}`;
            }).join(", ");
      }
      resumen = `Ganó ${ganador || "—"} · ${marcador}${motivo ? ` · ${motivo}` : ""}${ranking}`;
    } else if (p.estado === "terminada") {
      resumen = `Terminada sin ganador registrado · ${marcador}`;
    } else if (esEnJuego(p)) {
      resumen = `En juego · ${marcador}`;
    } else {
      resumen = "Esperando rival";
    }
    return (
      <div style={{ ...CARD, marginBottom:12 }}>
        <button
          onClick={() => setJugadasAbiertas(a => !a)}
          style={{ width:"100%", display:"flex", justifyContent:"space-between", alignItems:"center", background:"none", border:"none", padding:0, cursor:"pointer", color:"#4ade80", fontFamily:"'Lato',sans-serif", fontSize:11, letterSpacing:2, textTransform:"uppercase" }}
        >
          <span>Jugadas ({log.length})</span>
          <span>{jugadasAbiertas ? "▾" : "▸"}</span>
        </button>
        {resumen && (
          <div style={{ marginTop:8, fontSize:12, color:"#e2f5e9" }}>
            {resumen}
          </div>
        )}
        {jugadasAbiertas && (
          log.length === 0 ? (
            <div style={{ textAlign:"center", color:"#6b7280", padding:12, fontSize:12 }}>Sin jugadas registradas</div>
          ) : (
            <div style={{ marginTop:10, maxHeight:320, overflowY:"auto" }}>
              {log.map((e, i) => {
                const hora = typeof e.id === "number" && e.id > 1e12
                  ? new Date(Math.floor(e.id)).toLocaleTimeString("es-AR", { hour:"2-digit", minute:"2-digit", second:"2-digit" })
                  : "";
                return (
                  <div key={i} style={{ display:"flex", gap:8, fontSize:12, padding:"4px 0", borderBottom:"1px solid rgba(255,255,255,0.05)", color:"#e2f5e9" }}>
                    <span style={{ color:"#4b5563", minWidth:22, textAlign:"right" }}>{i + 1}</span>
                    {hora && <span style={{ color:"#6b7280", flexShrink:0 }}>{hora}</span>}
                    <span style={{ minWidth:0, wordBreak:"break-word" }}>{textoJugada(e)}</span>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    );
  }

  /* ── Detalle de partida ── */
  if (partidaSel?.eliminada) {
    return (
      <>
        <button onClick={() => setPartidaSel(null)} style={BACK_BTN}>{BACK_ICON} Volver a partidas</button>
        <div style={{ fontSize:11, color:"#4ade80", letterSpacing:2, textTransform:"uppercase", marginBottom:12 }}>Detalle de partida</div>
        <div style={{ ...CARD, marginBottom:12 }}>
          <div style={{ fontSize:11, color:"#6b7280", marginBottom:8 }}>Código: <strong style={{ color:"#9ca3af" }}>{partidaSel.codigo}</strong></div>
          <div style={{ fontSize:13, color:"#fbbf24" }}>La partida ya no existe (sala cancelada o borrada)</div>
        </div>
        {renderMovimientos(partidaSel)}
      </>
    );
  }
  if (partidaSel) {
    const rake = rakeMap[partidaSel.codigo] || 0;
    const finalizada = esFinalizada(partidaSel);
    const enJuego    = esEnJuego(partidaSel);
    const statusColor = finalizada ? "#4ade80" : enJuego ? "#60a5fa" : "#fbbf24";
    const statusLabel = finalizada ? "Finalizada" : enJuego ? "En juego" : "Esperando";
    const duracion = duracionPartida(partidaSel);
    const debiaNombre = nombreDebiaJugar(partidaSel);
    return (
      <>
        <button onClick={() => setPartidaSel(null)} style={BACK_BTN}>{BACK_ICON} Volver a partidas</button>
        <div style={{ fontSize:11, color:"#4ade80", letterSpacing:2, textTransform:"uppercase", marginBottom:12 }}>Detalle de partida</div>

        <div style={{ ...CARD, marginBottom:12 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
            <div style={{ fontSize:11, color:"#6b7280" }}>Código: <strong style={{ color:"#9ca3af" }}>{partidaSel.codigo || "—"}</strong></div>
            <div style={{ display:"flex", gap:6, alignItems:"center" }}>
              <span style={{ fontSize:10, padding:"2px 8px", borderRadius:4, border:`1px solid ${statusColor}`, color:statusColor, fontWeight:700 }}>{statusLabel}</span>
              {partidaSel.motivo_fin && (
                <span style={{ fontSize:10, padding:"2px 8px", borderRadius:4, border:"1px solid #6b7280", color:"#9ca3af", fontWeight:700 }}>
                  {MOTIVO_FIN_LABEL[partidaSel.motivo_fin] || partidaSel.motivo_fin}
                </span>
              )}
            </div>
          </div>

          {(partidaSel.revancha_de || revanchaHija) && (
            <div style={{ fontSize:11, color:"#9ca3af", marginBottom:12, display:"flex", flexDirection:"column", gap:3 }}>
              {partidaSel.revancha_de && (
                <div>Revancha de <button onClick={() => buscarPartidaPorCodigo(partidaSel.revancha_de)} style={BTN_CODIGO}>{partidaSel.revancha_de}</button></div>
              )}
              {revanchaHija && (
                <div>Tuvo revancha: <button onClick={() => buscarPartidaPorCodigo(revanchaHija)} style={BTN_CODIGO}>{revanchaHija}</button></div>
              )}
            </div>
          )}
          {msgBusqueda && <div style={{ fontSize:12, color:"#f87171", marginBottom:12 }}>{msgBusqueda}</div>}

          {/* Jugadores */}
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:16 }}>
            <div style={{ flex:1, textAlign:"center" }}>
              <img src={avatarSrc(partidaSel.jugador1_avatar)} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
              <div style={{ fontSize:13, fontWeight:900, marginTop:4, color: partidaSel.ganador_id === partidaSel.jugador1_id ? "#fbbf24" : "#e2f5e9" }}>
                {partidaSel.jugador1_nombre || "—"}
              </div>
              {partidaSel.ganador_id === partidaSel.jugador1_id && (
                <div style={{ fontSize:11, color:"#fbbf24", marginTop:2 }}>🏆 Ganador</div>
              )}
            </div>
            <div style={{ fontSize:13, fontWeight:900, color:"#4b5563" }}>VS</div>
            <div style={{ flex:1, textAlign:"center" }}>
              <img src={avatarSrc(partidaSel.jugador2_avatar)} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
              <div style={{ fontSize:13, fontWeight:900, marginTop:4, color: partidaSel.ganador_id === partidaSel.jugador2_id ? "#fbbf24" : "#e2f5e9" }}>
                {partidaSel.jugador2_nombre || "—"}
              </div>
              {partidaSel.ganador_id === partidaSel.jugador2_id && (
                <div style={{ fontSize:11, color:"#fbbf24", marginTop:2 }}>🏆 Ganador</div>
              )}
            </div>
          </div>

          {debiaNombre && (
            <div style={{ textAlign:"center", fontSize:11, color:"#9ca3af", marginTop:-8, marginBottom:16 }}>
              No respondió: <strong style={{ color:"#e2f5e9" }}>{debiaNombre}</strong>
            </div>
          )}

          {/* Stats grid */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
            <div style={{ background:"rgba(0,0,0,0.3)", borderRadius:8, padding:"10px 12px" }}>
              <div style={{ fontSize:11, color:"#6b7280" }}>Apuesta</div>
              <div style={{ fontSize:18, fontWeight:900, color:"#4ade80", marginTop:4 }}>
                {(partidaSel.apuesta || 0) > 0 ? formatARS(partidaSel.apuesta) : "Sin apuesta"}
              </div>
            </div>
            <div style={{ background:"rgba(0,0,0,0.3)", borderRadius:8, padding:"10px 12px" }}>
              <div style={{ fontSize:11, color:"#6b7280" }}>Pozo total</div>
              <div style={{ fontSize:18, fontWeight:900, color:"#fbbf24", marginTop:4 }}>
                {(partidaSel.apuesta || 0) > 0 ? formatARS(parseFloat(partidaSel.apuesta) * 2) : "—"}
              </div>
            </div>
            <div style={{ background:"rgba(0,0,0,0.3)", borderRadius:8, padding:"10px 12px" }}>
              <div style={{ fontSize:11, color:"#6b7280" }}>Rake cobrado</div>
              <div style={{ fontSize:18, fontWeight:900, color:"#a78bfa", marginTop:4 }}>
                {rake > 0 ? formatARS(rake) : "—"}
              </div>
            </div>
            <div style={{ background:"rgba(0,0,0,0.3)", borderRadius:8, padding:"10px 12px" }}>
              <div style={{ fontSize:11, color:"#6b7280" }}>Fecha</div>
              <div style={{ fontSize:12, fontWeight:700, color:"#9ca3af", marginTop:4 }}>{partidaSel.created_at ? fechaHora(partidaSel.created_at) : "—"}</div>
              {duracion && (
                <div style={{ fontSize:11, color:"#6b7280", marginTop:2 }}>Duración: {duracion}</div>
              )}
            </div>
          </div>

          {/* Sospechoso warning */}
          {(finalizada && partidaSel.ganador_id &&
            sospechosos.some(s => s.usuario_id === partidaSel.ganador_id)) && (
            <div style={{ marginTop:12, padding:"8px 12px", borderRadius:8, background:"rgba(248,113,113,0.08)", border:"1px solid rgba(248,113,113,0.3)", fontSize:12, color:"#f87171" }}>
              ⚠️ El ganador tiene winrate sospechoso (&gt;80%)
            </div>
          )}
        </div>

        {renderMovimientos(partidaSel)}
        {renderJugadas(partidaSel)}
      </>
    );
  }

  if (cargando) return <div style={{ textAlign:"center", color:"#4ade80", padding:40 }}>Cargando partidas...</div>;

  return (
    <>
      <MarketingConfig />

      {/* ── Buscador por código ── */}
      <div style={{ marginBottom:14 }}>
        <div style={{ display:"flex", gap:8 }}>
          <input
            value={codigoBusqueda}
            onChange={e => { setCodigoBusqueda(e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 6)); setMsgBusqueda(""); }}
            onKeyDown={e => { if (e.key === "Enter") buscarPartidaPorCodigo(codigoBusqueda); }}
            placeholder="Buscar partida por código"
            maxLength={6}
            style={{ ...INPUT_STYLE, flex:1, letterSpacing:2, textTransform:"uppercase" }}
          />
          <button
            onClick={() => buscarPartidaPorCodigo(codigoBusqueda)}
            disabled={!codigoBusqueda || buscando}
            style={{ ...BTN_SM("#4ade80"), opacity: (!codigoBusqueda || buscando) ? 0.5 : 1 }}
          >{buscando ? "..." : "Buscar"}</button>
        </div>
        {msgBusqueda && <div style={{ fontSize:12, color:"#f87171", marginTop:6 }}>{msgBusqueda}</div>}
      </div>

      {/* ── Selector de período ── */}
      <div style={{ marginBottom:14 }}>
        {/* Tabs Día / Mes / Año */}
        <div style={{ display:"flex", gap:6, marginBottom:10 }}>
          {[["dia","Día"], ["mes","Mes"], ["anio","Año"]].map(([v, label]) => (
            <button key={v} onClick={() => cambiarPeriodo(v)} style={{
              flex:1, padding:"7px 4px", borderRadius:8, cursor:"pointer", fontSize:11, fontWeight:700,
              fontFamily:"'Lato',sans-serif",
              border:`1px solid ${filtroPeriodo === v ? "#fbbf24" : "#2d6a4f"}`,
              background: filtroPeriodo === v ? "rgba(251,191,36,0.1)" : "rgba(0,0,0,0.3)",
              color: filtroPeriodo === v ? "#fbbf24" : "#6b7280",
            }}>{label}</button>
          ))}
        </div>
        {/* Navegación ← período → */}
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <button onClick={() => navegarPeriodo(-1)} style={{ background:"rgba(0,0,0,0.4)", border:"1px solid #2d6a4f", borderRadius:8, padding:"6px 12px", cursor:"pointer", color:"#9ca3af", fontFamily:"'Lato',sans-serif", fontSize:16, lineHeight:1 }}>‹</button>
          <div style={{ flex:1, textAlign:"center", fontSize:14, fontWeight:900, color:"#fbbf24" }}>{labelPeriodo()}</div>
          <button onClick={() => navegarPeriodo(+1)} style={{ background:"rgba(0,0,0,0.4)", border:"1px solid #2d6a4f", borderRadius:8, padding:"6px 12px", cursor:"pointer", color:"#9ca3af", fontFamily:"'Lato',sans-serif", fontSize:16, lineHeight:1 }}>›</button>
        </div>
      </div>

      {/* Stats clickeables */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:8, marginBottom:16 }}>
        <StatCard label="Total" valor={stats.total} color="#4ade80"
          onClick={() => setFiltroEstado("todas")} activo={filtroEstado === "todas"} />
        <StatCard label="En juego" valor={stats.enJuego} color="#60a5fa"
          onClick={() => setFiltroEstado(f => f === "jugando" ? "todas" : "jugando")} activo={filtroEstado === "jugando"} />
        <StatCard label="Rake total" valor={formatARS(stats.rakeTotal)} color="#a78bfa" />
      </div>

      {/* Alerta sospechosos */}
      {sospechosos.length > 0 && (
        <button
          onClick={() => setFiltroEstado(f => f === "sospechosos" ? "todas" : "sospechosos")}
          style={{ width:"100%", marginBottom:14, ...CARD, cursor:"pointer", textAlign:"left",
            border:`1px solid ${filtroEstado === "sospechosos" ? "#f87171" : "rgba(248,113,113,0.4)"}`,
            background: filtroEstado === "sospechosos" ? "rgba(248,113,113,0.08)" : "rgba(248,113,113,0.03)",
            display:"flex", alignItems:"center", justifyContent:"space-between", fontFamily:"'Lato',sans-serif",
            padding:"10px 14px",
          }}
        >
          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
            <span>⚠️</span>
            <div>
              <div style={{ fontSize:12, fontWeight:700, color:"#f87171" }}>
                {sospechosos.length} jugador{sospechosos.length > 1 ? "es" : ""} con winrate sospechoso
              </div>
              <div style={{ fontSize:11, color:"#6b7280", marginTop:1 }}>Winrate &gt; 80% con ≥10 partidas</div>
            </div>
          </div>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={filtroEstado === "sospechosos" ? "#f87171" : "#4b5563"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
        </button>
      )}

      {/* Lista sospechosos */}
      {filtroEstado === "sospechosos" && (
        <div style={{ display:"flex", flexDirection:"column", gap:8, marginBottom:16 }}>
          {sospechosos.map(u => (
            <div key={u.usuario_id} style={{ ...CARD, border:"1px solid rgba(248,113,113,0.35)", background:"rgba(248,113,113,0.04)" }}>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <img src={avatarSrc(u.avatar)} alt="" style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:14, fontWeight:900, color:"#fbbf24" }}>{u.nombre}</div>
                  <div style={{ fontSize:12, color:"#9ca3af", marginTop:2 }}>
                    {u.partidas_jugadas} partidas · {u.partidas_ganadas} ganadas
                  </div>
                </div>
                <div style={{ textAlign:"right" }}>
                  <div style={{ fontSize:22, fontWeight:900, color:"#f87171" }}>{winratePct(u)}%</div>
                  <div style={{ fontSize:10, color:"#6b7280" }}>winrate</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filtros + lista de partidas */}
      {filtroEstado !== "sospechosos" && (
        <>
          <div style={{ display:"flex", gap:6, marginBottom:12 }}>
            {[["todas","Todas"], ["jugando","En juego"], ["finalizada","Finalizadas"]].map(([v, label]) => (
              <button key={v} onClick={() => setFiltroEstado(v)} style={{
                flex:1, padding:"7px 4px", borderRadius:8, cursor:"pointer", fontSize:11, fontWeight:700,
                fontFamily:"'Lato',sans-serif",
                border:`1px solid ${filtroEstado === v ? "#4ade80" : "#2d6a4f"}`,
                background: filtroEstado === v ? "rgba(74,222,128,0.1)" : "rgba(0,0,0,0.3)",
                color: filtroEstado === v ? "#4ade80" : "#6b7280",
              }}>
                {label}
              </button>
            ))}
          </div>

          {queryError && (
            <div style={{ background:"rgba(248,113,113,0.08)", border:"1px solid rgba(248,113,113,0.4)", borderRadius:10, padding:"12px 14px", marginBottom:12, fontSize:12, color:"#f87171" }}>
              ⚠️ Error al leer partidas: <strong>{queryError}</strong>
              <div style={{ marginTop:6, color:"#9ca3af", lineHeight:1.5 }}>
                Probable causa: la política RLS de Supabase no permite que el admin vea todas las filas de la tabla <code>partidas</code>. Ejecutá en el SQL Editor de Supabase:
                <pre style={{ marginTop:6, background:"rgba(0,0,0,0.4)", borderRadius:6, padding:"8px 10px", fontSize:11, overflowX:"auto", color:"#d1fae5" }}>{`CREATE POLICY "admin_read_all_partidas" ON partidas\nFOR SELECT USING (\n  EXISTS (\n    SELECT 1 FROM perfiles\n    WHERE perfiles.usuario_id = auth.uid()\n    AND perfiles.rol = 'admin'\n  )\n);`}</pre>
              </div>
            </div>
          )}
          {filtradas.length === 0 ? (
            <div style={{ textAlign:"center", color:"#6b7280", padding:30, fontSize:13 }}>
              {queryError ? "No se pudieron cargar las partidas (ver error arriba)" :
               filtroEstado === "jugando" ? "No hay partidas en curso" :
               filtroEstado === "finalizada" ? "No hay partidas finalizadas" :
               "No hay partidas registradas"}
            </div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              {filtradas.map(p => {
                const rake = rakeMap[p.codigo] || 0;
                const finalizada = esFinalizada(p);
                const enJuego    = esEnJuego(p);
                const statusColor = finalizada ? "#4ade80" : enJuego ? "#60a5fa" : "#fbbf24";
                const statusLabel = finalizada ? "Finalizada" : enJuego ? "En juego" : "Esperando";
                const ganadorSosp = finalizada && sospechosos.some(s => s.usuario_id === p.ganador_id);
                const duracion = duracionPartida(p);
                const debiaNombre = nombreDebiaJugar(p);
                return (
                  <div key={p.id} onClick={() => setPartidaSel(p)}
                    style={{ ...CARD, padding:"10px 14px", cursor:"pointer" }}
                    onMouseEnter={e => e.currentTarget.style.borderColor = "#4ade80"}
                    onMouseLeave={e => e.currentTarget.style.borderColor = "#2d6a4f"}
                  >
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ display:"flex", alignItems:"center", gap:6, flexWrap:"wrap" }}>
                          <span style={{ fontSize:13, fontWeight:700, color:"#e2f5e9" }}>
                            {p.jugador1_nombre || "—"} vs {p.jugador2_nombre || "—"}
                          </span>
                          <span style={{ fontSize:10, padding:"1px 6px", borderRadius:4, border:`1px solid ${statusColor}`, color:statusColor }}>
                            {statusLabel}
                          </span>
                          {p.motivo_fin && (
                            <span style={{ fontSize:10, padding:"1px 6px", borderRadius:4, border:"1px solid #6b7280", color:"#9ca3af" }}>
                              {MOTIVO_FIN_LABEL[p.motivo_fin] || p.motivo_fin}
                            </span>
                          )}
                          {ganadorSosp && <span style={{ fontSize:11 }}>⚠️</span>}
                        </div>
                        <div style={{ display:"flex", gap:10, marginTop:5, flexWrap:"wrap" }}>
                          <span style={{ fontSize:11, color:"#6b7280" }}>{p.created_at ? fechaHora(p.created_at) : ""}</span>
                          {duracion && (
                            <span style={{ fontSize:11, color:"#6b7280" }}>Duración: {duracion}</span>
                          )}
                          {(p.apuesta || 0) > 0 && (
                            <span style={{ fontSize:11, color:"#fbbf24" }}>Apuesta: {formatARS(p.apuesta)}</span>
                          )}
                          {rake > 0 && (
                            <span style={{ fontSize:11, color:"#a78bfa" }}>Rake: {formatARS(rake)}</span>
                          )}
                        </div>
                        {finalizada && p.ganador_id && (
                          <div style={{ fontSize:11, color:"#4ade80", marginTop:3 }}>Ganó: {p.ganador_id === p.jugador1_id ? p.jugador1_nombre : p.jugador2_nombre}</div>
                        )}
                        {debiaNombre && (
                          <div style={{ fontSize:11, color:"#9ca3af", marginTop:2 }}>No respondió: {debiaNombre}</div>
                        )}
                      </div>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#4b5563" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink:0, marginTop:3 }}><path d="M9 18l6-6-6-6"/></svg>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   TAB 3 — FINANZAS
══════════════════════════════════════════ */
function RakeConfig({ clave, label, valorDefault }) {
  const [valor, setValor] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [valorEdit, setValorEdit] = useState("");

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("configuracion").select("valor").eq("clave", clave).single();
      setValor(data?.valor || valorDefault);
      setCargando(false);
    })();
  }, [clave, valorDefault]);

  async function guardar() {
    const num = parseFloat(valorEdit);
    if (isNaN(num) || num < 0 || num > 100) return;
    setGuardando(true);
    await supabase.from("configuracion").upsert({ clave, valor: String(num) });
    setValor(String(num));
    setEditando(false);
    setGuardando(false);
  }

  if (cargando) return <div style={{ color: "#4ade80", fontSize: 13 }}>Cargando...</div>;

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div>
        <div style={{ fontSize: 12, color: "#9ca3af" }}>{label}</div>
        {editando ? (
          <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
            <input
              type="number" min="0" max="100" step="0.5"
              value={valorEdit}
              onChange={e => setValorEdit(e.target.value)}
              style={{ ...INPUT_STYLE, width: 80, padding: "8px 10px" }}
            />
            <span style={{ color: "#9ca3af", fontSize: 13 }}>%</span>
            <button onClick={guardar} disabled={guardando} style={BTN_SM("#4ade80")}>
              {guardando ? "..." : "Guardar"}
            </button>
            <button onClick={() => setEditando(false)} style={BTN_SM("#f87171")}>
              Cancelar
            </button>
          </div>
        ) : (
          <div style={{ fontSize: 26, fontWeight: 900, color: "#4ade80", marginTop: 4 }}>{valor}%</div>
        )}
      </div>
      {!editando && (
        <button onClick={() => { setValorEdit(valor); setEditando(true); }} style={BTN_SM("#60a5fa")}>
          Editar
        </button>
      )}
    </div>
  );
}

function DatosTransferenciaConfig() {
  const [valor, setValor] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [valorEdit, setValorEdit] = useState("");

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("configuracion").select("valor").eq("clave", "alias_deposito").single();
      setValor(data?.valor || "");
      setCargando(false);
    })();
  }, []);

  async function guardar() {
    if (!valorEdit.trim()) return;
    setGuardando(true);
    await supabase.from("configuracion").upsert({ clave: "alias_deposito", valor: valorEdit.trim() });
    setValor(valorEdit.trim());
    setEditando(false);
    setGuardando(false);
  }

  if (cargando) return <div style={{ color: "#4ade80", fontSize: 13 }}>Cargando...</div>;

  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, color: "#9ca3af" }}>CBU / CVU o Alias de destino</div>
        {editando ? (
          <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              placeholder="ej: 0000003100012345678901 o mi.alias"
              value={valorEdit}
              onChange={e => setValorEdit(e.target.value)}
              style={{ ...INPUT_STYLE, flex: 1, minWidth: 140, padding: "8px 10px" }}
            />
            <button onClick={guardar} disabled={guardando || !valorEdit.trim()} style={BTN_SM("#4ade80")}>
              {guardando ? "..." : "Guardar"}
            </button>
            <button onClick={() => setEditando(false)} style={BTN_SM("#f87171")}>Cancelar</button>
          </div>
        ) : (
          <div style={{ fontSize: 14, fontWeight: 700, color: valor ? "#e2f5e9" : "#6b7280", marginTop: 4, fontFamily: valor ? "monospace" : "inherit", wordBreak: "break-all" }}>
            {valor || "No configurado"}
          </div>
        )}
      </div>
      {!editando && (
        <button onClick={() => { setValorEdit(valor); setEditando(true); }} style={{ ...BTN_SM("#60a5fa"), flexShrink: 0 }}>
          Editar
        </button>
      )}
    </div>
  );
}

function PermisosAsesoresConfig() {
  const [activo, setActivo] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState("");

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("configuracion").select("valor").eq("clave", "asesores_aprueban_retiros").maybeSingle();
      setActivo(data?.valor === "true");
      setCargando(false);
    })();
  }, []);

  async function toggleActivo() {
    const anterior = activo;
    const nuevo = !anterior;
    setActivo(nuevo);
    setGuardando(true);
    setErrorGuardar("");
    const { error } = await supabase.from("configuracion").upsert({ clave: "asesores_aprueban_retiros", valor: String(nuevo) });
    setGuardando(false);
    if (error) {
      console.error("[PermisosAsesores] upsert error:", error);
      setActivo(anterior);
      setErrorGuardar("No se pudo guardar el permiso. Intentá de nuevo.");
    }
  }

  if (cargando) return <div style={{ color: "#4ade80", fontSize: 13 }}>Cargando...</div>;

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <div style={{ fontSize: 13, color: "#e2f5e9", fontWeight: 700 }}>Asesores aprueban retiros</div>
          <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>Los asesores pueden aprobar y rechazar retiros de hasta $50.000</div>
        </div>
        <button
          onClick={toggleActivo}
          disabled={guardando}
          style={{
            width: 44, height: 24, borderRadius: 12, border: "none",
            cursor: guardando ? "not-allowed" : "pointer",
            background: activo ? "#a78bfa" : "#374151",
            position: "relative", transition: "background 0.2s", flexShrink: 0,
          }}
        >
          <div style={{
            position: "absolute", top: 2, left: activo ? 22 : 2, width: 20, height: 20,
            borderRadius: "50%", background: "#fff", transition: "left 0.2s",
          }} />
        </button>
      </div>
      {errorGuardar && <div style={{ fontSize: 12, color: "#f87171", background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.2)", borderRadius: 8, padding: "8px 12px", marginTop: 10 }}>{errorGuardar}</div>}
    </>
  );
}

// Suscripción en vivo a INSERT y UPDATE de una tabla; si el canal se cae lo recrea (una vez cada 1,5 s) y vuelve a avisar.
// Devuelve la función de limpieza.
function suscribirTabla(nombreCanal, tabla, onEvento, filtro) {
  let canal = null;
  let timer = null;
  let activo = true;
  let intentos = 0; // no se reinicia al recrear el canal; vuelve a 0 con SUBSCRIBED
  function crear() {
    if (!activo) return;
    if (canal) supabase.removeChannel(canal);
    const c = supabase.channel(nombreCanal)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: tabla, ...(filtro ? { filter: filtro } : {}) }, () => onEvento())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: tabla, ...(filtro ? { filter: filtro } : {}) }, () => onEvento());
    canal = c;
    c.subscribe((status) => {
      if (!activo || canal !== c) return; // ignora el estado de un canal ya reemplazado
      if (status === "SUBSCRIBED") { intentos = 0; return; }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        console.warn("[Realtime] Canal caído:", nombreCanal, status);
        clearTimeout(timer);
        timer = setTimeout(() => { crear(); onEvento(); }, esperaReintento(intentos++));
      }
    });
  }
  crear();
  return () => {
    activo = false;
    clearTimeout(timer);
    if (canal) supabase.removeChannel(canal);
    canal = null;
  };
}

function TabFinanzas({ rol = 'admin' }) {
  const [transacciones, setTransacciones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [procesando, setProcesando] = useState(null);
  const [filtro, setFiltro] = useState("pendiente"); // todas | pendiente | aprobado | rechazado
  const [rakeStats, setRakeStats] = useState({ hoy: 0, semana: 0, mes: 0, anio: 0 });
  const [periodoRake, setPeriodoRake] = useState("semana");
  const [copiadoId, setCopiadoId] = useState(null);
  const [modalMov, setModalMov] = useState(null);
  const [movimientos, setMovimientos] = useState([]);
  const [cargandoMov, setCargandoMov] = useState(false);

  const modalMovRef = useRef(null);
  modalMovRef.current = modalMov;

  // Asesor: modo reducido (solo retiros pendientes, tope de aprobación en el servidor)
  const esAsesor = rol === 'asesor';
  const TOPE_ASESOR = 50000;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { cargar(); }, []);

  // En vivo: ante cualquier INSERT/UPDATE de transacciones se recarga la lista (agrupando ráfagas en una sola recarga)
  useEffect(() => {
    let timer = null;
    async function refrescar() {
      await cargar(true);
      const u = modalMovRef.current;
      if (u) {
        const { data } = await supabase.from("transacciones").select("*").eq("usuario_id", u.usuario_id).order("created_at", { ascending: false });
        if (data && modalMovRef.current === u) setMovimientos(data);
      }
    }
    const limpiar = suscribirTabla("finanzas-tab-admin", "transacciones", () => {
      clearTimeout(timer);
      timer = setTimeout(refrescar, 500);
    });
    return () => { clearTimeout(timer); limpiar(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function abrirMovimientos(u) {
    setModalMov(u);
    setMovimientos([]);
    setCargandoMov(true);
    const { data } = await supabase
      .from("transacciones")
      .select("*")
      .eq("usuario_id", u.usuario_id)
      .order("created_at", { ascending: false });
    setMovimientos(data || []);
    setCargandoMov(false);
  }

  async function cargar(silencioso = false) {
    if (!silencioso) setCargando(true);
    let consultaTxs = supabase.from("transacciones").select("*");
    if (esAsesor) consultaTxs = consultaTxs.eq("tipo", "retiro").eq("estado", "pendiente");
    const { data: txs, error } = await consultaTxs
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) { console.error("[TabFinanzas] cargar error:", error); setCargando(false); return; }

    const ids = [...new Set((txs || []).flatMap(t => [t.usuario_id, t.resuelto_por]).filter(Boolean))];
    let perfilesMap = {};
    if (ids.length > 0) {
      const { data: perfs } = await supabase
        .from("perfiles")
        .select("usuario_id, nombre, avatar")
        .in("usuario_id", ids);
      if (perfs) perfilesMap = Object.fromEntries(perfs.map(p => [p.usuario_id, p]));
    }

    setTransacciones((txs || []).map(t => ({ ...t, perfiles: perfilesMap[t.usuario_id] || null, resolutor: perfilesMap[t.resuelto_por] || null })));

    if (esAsesor) { setCargando(false); return; } // el asesor no ve el rake

    // Rake stats (fetch from start of year to cover all periods)
    const ahora = new Date();
    const anioInicio = new Date(ahora.getFullYear(), 0, 1).toISOString();
    const { data: rakeTxs } = await supabase
      .from("transacciones")
      .select("monto, created_at")
      .eq("tipo", "rake")
      .gte("created_at", anioInicio);
    if (rakeTxs) {
      const hoyInicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).toISOString();
      const semanaInicio = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const mesInicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString();
      const sum = (desde) => rakeTxs
        .filter(t => new Date(t.created_at) >= new Date(desde))
        .reduce((s, t) => s + parseFloat(t.monto), 0);
      setRakeStats({
        hoy: sum(hoyInicio),
        semana: sum(semanaInicio),
        mes: sum(mesInicio),
        anio: rakeTxs.reduce((s, t) => s + parseFloat(t.monto), 0),
      });
    }

    setCargando(false);
  }

  async function cambiarEstado(id, nuevoEstado) {
    setProcesando(id);
    const tx = transacciones.find(t => t.id === id);
    if (tx && tx.tipo === 'retiro') {
      // Retiros: el servidor resuelve estado y saldo (el monto ya quedó reservado al pedirlo)
      const rpc = nuevoEstado === 'aprobado' ? "aprobar_retiro" : nuevoEstado === 'rechazado' ? "rechazar_retiro" : null;
      if (!rpc) { setProcesando(null); return; }
      const { error } = await supabase.rpc(rpc, { p_id: id });
      if (error) { console.error(`[TabFinanzas] ${rpc} error:`, error); alert(error.message || "No se pudo procesar el retiro."); setProcesando(null); return; }
    } else {
      // Solo los retiros se resuelven desde acá: el resto de las transacciones no se modifica desde el cliente
      setProcesando(null);
      return;
    }

    setTransacciones(prev => prev.map(t => t.id === id ? { ...t, estado: nuevoEstado } : t));
    setProcesando(null);
  }

  const filtradas = esAsesor
    ? transacciones.filter(t => t.tipo === "retiro" && t.estado === "pendiente")
    : transacciones.filter(t => filtro === "todas" || t.estado === filtro);

  const stats = {
    pendientes: transacciones.filter(t => t.estado === "pendiente").length,
    aprobados: transacciones.filter(t => t.estado === "aprobado").reduce((s, t) => s + parseFloat(t.monto), 0),
    volumen: transacciones.reduce((s, t) => s + parseFloat(t.monto), 0),
  };

  function colorEstado(estado) {
    if (estado === "aprobado") return "#4ade80";
    if (estado === "rechazado") return "#f87171";
    return "#fbbf24";
  }

  if (cargando) return <div style={{ textAlign: "center", color: "#4ade80", padding: 40 }}>Cargando transacciones...</div>;

  return (
    <>
      {!esAsesor && (<>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 16 }}>
        <StatCard label="Pendientes" valor={stats.pendientes} color="#fbbf24" onClick={() => setFiltro(f => f === "pendiente" ? "todas" : "pendiente")} activo={filtro === "pendiente"} />
        <StatCard label="Aprobado total" valor={formatARS(stats.aprobados)} color="#4ade80" onClick={() => setFiltro(f => f === "aprobado" ? "todas" : "aprobado")} activo={filtro === "aprobado"} />
        <StatCard label="Volumen total" valor={formatARS(stats.volumen)} color="#60a5fa" onClick={() => setFiltro("todas")} activo={filtro === "todas"} />
      </div>

      {/* Filtro rechazado */}
      <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
        <button onClick={() => setFiltro(f => f === "rechazado" ? "todas" : "rechazado")} style={{
          padding: "6px 14px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontWeight: 700,
          fontFamily: "'Lato',sans-serif", border: "1px solid",
          borderColor: filtro === "rechazado" ? "#f87171" : "#2d6a4f",
          background: filtro === "rechazado" ? "rgba(248,113,113,0.12)" : "rgba(0,0,0,0.3)",
          color: filtro === "rechazado" ? "#f87171" : "#6b7280",
        }}>
          Ver rechazados
        </button>
      </div>
      </>)}

      {filtradas.length === 0 ? (
        <div style={{ textAlign: "center", color: "#6b7280", padding: 30, fontSize: 13 }}>{esAsesor ? "Sin retiros pendientes" : "Sin transacciones"}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtradas.map(t => (
            <div key={t.id} style={{ ...CARD }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <img src={avatarSrc(t.perfiles?.avatar)} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span
                      onClick={esAsesor ? undefined : () => t.usuario_id && abrirMovimientos({ usuario_id: t.usuario_id, nombre: t.perfiles?.nombre || "—", avatar: t.perfiles?.avatar || "👤" })}
                      style={esAsesor
                        ? { fontSize: 13, fontWeight: 900, color: "#fbbf24" }
                        : { fontSize: 13, fontWeight: 900, color: "#fbbf24", cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: 3 }}
                    >{t.perfiles?.nombre || "—"}</span>
                    <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, border: `1px solid ${colorEstado(t.estado)}`, color: colorEstado(t.estado), background: `rgba(0,0,0,0.3)` }}>{t.estado}</span>
                    <span style={{ fontSize: 10, color: "#6b7280", background: "rgba(0,0,0,0.3)", border: "1px solid #374151", borderRadius: 4, padding: "1px 6px" }}>{t.tipo}</span>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 900, marginTop: 3, color: t.tipo === 'ajuste' ? (parseFloat(t.monto) >= 0 ? "#4ade80" : "#f87171") : t.tipo === 'rake' ? "#a78bfa" : "#4ade80" }}>
                    {t.tipo === 'ajuste' ? (parseFloat(t.monto) >= 0 ? `+${formatARS(t.monto)}` : `−${formatARS(Math.abs(parseFloat(t.monto)))}`) : formatARS(t.monto)}
                  </div>
                  <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>
                    {fechaHora(t.created_at)}{t.tipo !== 'retiro' && t.nota ? ` · ${t.nota}` : ""}
                    <TagPartida codigo={t.partida_codigo} />
                  </div>
                  {t.tipo === 'retiro' && t.nota && (
                    <div style={{ display:"flex", alignItems:"center", gap:6, marginTop:4 }}>
                      <span style={{ fontSize:12, color:"#e2f5e9", fontFamily:"monospace", background:"rgba(0,0,0,0.3)", borderRadius:5, padding:"2px 7px", letterSpacing:0.5 }}>{t.nota}</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(t.nota).then(() => {
                            setCopiadoId(t.id);
                            setTimeout(() => setCopiadoId(null), 2000);
                          });
                        }}
                        title="Copiar CBU/alias"
                        style={{ background:"rgba(74,222,128,0.08)", border:"1px solid rgba(74,222,128,0.3)", borderRadius:6, padding:"3px 6px", cursor:"pointer", color:"#4ade80", display:"flex", alignItems:"center", flexShrink:0 }}
                      >
                        {copiadoId === t.id
                          ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                          : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        }
                      </button>
                      {copiadoId === t.id && <span style={{ fontSize:11, color:"#4ade80" }}>¡Copiado!</span>}
                    </div>
                  )}
                  {t.tipo === 'ajuste' && t.ejecutado_por && (
                    <div style={{ fontSize: 11, color: "#a78bfa", marginTop: 2 }}>Por: {t.ejecutado_por}</div>
                  )}
                  {rol === 'admin' && t.tipo === 'retiro' && t.estado !== 'pendiente' && t.resuelto_por && (
                    <div style={{ fontSize: 11, color: "#a78bfa", marginTop: 2 }}>Resuelto por: {t.resolutor?.nombre || "—"}{t.resuelto_en ? ` · ${fechaHora(t.resuelto_en)}` : ""}</div>
                  )}
                  {t.tipo === 'ajuste' && t.saldo_anterior != null && t.saldo_nuevo != null && (
                    <div style={{ fontSize: 11, color: "#6b7280", marginTop: 1 }}>{formatARS(t.saldo_anterior)} → {formatARS(t.saldo_nuevo)}</div>
                  )}
                </div>
                {t.estado === "pendiente" && esAsesor && parseFloat(t.monto) > TOPE_ASESOR && (
                  <div style={{ fontSize: 11, color: "#fbbf24", maxWidth: 130, textAlign: "right", flexShrink: 0, lineHeight: 1.4 }}>
                    Supera el tope de $50.000: lo resuelve un administrador
                  </div>
                )}
                {t.estado === "pendiente" && t.tipo === "retiro" && !(esAsesor && parseFloat(t.monto) > TOPE_ASESOR) && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5, flexShrink: 0 }}>
                    <button onClick={() => cambiarEstado(t.id, "aprobado")} disabled={procesando === t.id} style={BTN_SM("#4ade80")}>
                      {procesando === t.id ? "..." : "Aprobar"}
                    </button>
                    <button onClick={() => cambiarEstado(t.id, "rechazado")} disabled={procesando === t.id} style={BTN_SM("#f87171")}>
                      {procesando === t.id ? "..." : "Rechazar"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {!esAsesor && (<>
      {/* Rake configuration */}
      <div style={{ ...CARD, marginTop: 20 }}>
        <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>Configuración de comisiones</div>
        <RakeConfig clave="rake_porcentaje" label="Rake por partida" valorDefault="5" />
        <div style={{ height: 1, background: "rgba(45,106,79,0.3)", margin: "14px 0" }} />
        <RakeConfig clave="rake_torneo_porcentaje" label="Rake de torneos" valorDefault="6" />
      </div>

      {/* Datos de transferencia — solo admin principal */}
      {rol === 'admin' && (
        <div style={{ ...CARD, marginTop: 12 }}>
          <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>Datos de transferencia</div>
          <DatosTransferenciaConfig />
        </div>
      )}

      {/* Permisos de asesores — solo admin principal */}
      {rol === 'admin' && (
        <div style={{ ...CARD, marginTop: 12 }}>
          <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>Permisos de asesores</div>
          <PermisosAsesoresConfig />
        </div>
      )}

      {/* Rake stats widget */}
      <div style={{ ...CARD, marginTop: 12 }}>
        <div style={{ fontSize: 11, color: "#a78bfa", letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Rake cobrado</div>
        <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
          {[["hoy", "Hoy"], ["semana", "Semana"], ["mes", "Mes"], ["anio", "Año"]].map(([p, label]) => (
            <button key={p} onClick={() => setPeriodoRake(p)} style={{
              flex: 1, padding: "5px 2px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontWeight: 700,
              fontFamily: "'Lato',sans-serif",
              border: `1px solid ${periodoRake === p ? "#a78bfa" : "#2d6a4f"}`,
              background: periodoRake === p ? "rgba(167,139,250,0.12)" : "rgba(0,0,0,0.3)",
              color: periodoRake === p ? "#a78bfa" : "#6b7280",
            }}>
              {label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 30, fontWeight: 900, color: "#a78bfa", textAlign: "center" }}>
          {formatARS(rakeStats[periodoRake])}
        </div>
      </div>
      </>)}

      {/* Modal historial de movimientos */}
      {!esAsesor && modalMov && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 60, padding: "16px 16px 32px", overflowY: "auto" }}>
          <div style={{ background: "radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)", border: "1px solid rgba(167,139,250,0.4)", borderRadius: 20, padding: "24px", width: "100%", maxWidth: 480, fontFamily: "'Lato',sans-serif", marginTop: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 9, color: "#a78bfa", letterSpacing: 3, textTransform: "uppercase" }}>Historial</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 17, color: "#fbbf24", fontWeight: 900 }}>
                  <img src={avatarSrc(modalMov.avatar)} alt="" style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }} />
                  {modalMov.nombre}
                </div>
              </div>
              <button onClick={() => { resetZoom(); setModalMov(null); }} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid #374151", borderRadius: 8, width: 32, height: 32, cursor: "pointer", color: "#9ca3af", fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
            </div>
            {cargandoMov ? (
              <div style={{ textAlign: "center", color: "#a78bfa", padding: 40 }}>Cargando movimientos...</div>
            ) : movimientos.length === 0 ? (
              <div style={{ textAlign: "center", padding: "32px 0" }}>
                <div style={{ fontSize: 32, marginBottom: 10 }}>📭</div>
                <div style={{ fontSize: 13, color: "#6b7280" }}>Sin movimientos registrados</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {movimientos.map(m => {
                  const esPositivo = m.tipo === 'ajuste' ? parseFloat(m.monto) >= 0 : TIPO_SIGNO_POSITIVO.has(m.tipo);
                  const colorMonto = esPositivo ? "#4ade80" : "#f87171";
                  const signo = esPositivo ? "+" : "−";
                  const montoAbs = formatARS(Math.abs(parseFloat(m.monto)));
                  const tipoLabel = TIPO_LABEL[m.tipo] || m.tipo;
                  return (
                    <div key={m.id} style={{ background: "rgba(0,0,0,0.35)", border: `1px solid ${esPositivo ? "rgba(74,222,128,0.2)" : "rgba(248,113,113,0.2)"}`, borderRadius: 12, padding: "12px 14px", display: "flex", alignItems: "flex-start", gap: 12 }}>
                      <div style={{ fontSize: 20, lineHeight: 1, flexShrink: 0, marginTop: 2 }}>{esPositivo ? "💚" : "🔴"}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                          <span style={{ fontSize: 18, fontWeight: 900, color: colorMonto }}>{signo}{montoAbs}</span>
                          <span style={{ fontSize: 10, padding: "1px 7px", borderRadius: 4, background: "rgba(0,0,0,0.4)", border: `1px solid ${esPositivo ? "rgba(74,222,128,0.3)" : "rgba(248,113,113,0.3)"}`, color: esPositivo ? "#4ade80" : "#f87171", fontWeight: 700 }}>{tipoLabel}</span>
                          {m.estado && m.estado !== "aprobado" && (
                            <span style={{ fontSize: 10, padding: "1px 7px", borderRadius: 4, background: "rgba(0,0,0,0.4)", border: `1px solid ${m.estado === "pendiente" ? "rgba(251,191,36,0.4)" : "rgba(107,114,128,0.4)"}`, color: m.estado === "pendiente" ? "#fbbf24" : "#6b7280" }}>{m.estado}</span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "#9ca3af" }}>{fechaHora(m.created_at)}</div>
                        {m.nota && <div style={{ fontSize: 11, color: "#6b7280", marginTop: 3, fontStyle: "italic" }}>"{m.nota}"</div>}
                        {m.partida_codigo && <div style={{ marginTop: 3 }}><TagPartida codigo={m.partida_codigo} /></div>}
                        {m.tipo === 'ajuste' && m.ejecutado_por && <div style={{ fontSize: 11, color: "#a78bfa", marginTop: 3 }}>Por: {m.ejecutado_por}</div>}
                        {m.tipo === 'ajuste' && m.saldo_anterior != null && m.saldo_nuevo != null && <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>{formatARS(m.saldo_anterior)} → {formatARS(m.saldo_nuevo)}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   TAB 4 — SOPORTE (casos con chat)
══════════════════════════════════════════ */
const ESTADO_COLOR_S = { abierto: "#fbbf24", en_curso: "#60a5fa", resuelto: "#4ade80" };
const ESTADO_LABEL_S = { abierto: "Abierto", en_curso: "En curso", resuelto: "Resuelto" };

function TabSoporte({ ejecutadoPor, usuarioId }) {
  const [casos, setCasos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState("abierto");
  const [casoActivo, setCasoActivo] = useState(null);
  const [mensajes, setMensajes] = useState([]);
  const [cargandoMensajes, setCargandoMensajes] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [cambiandoEstado, setCambiandoEstado] = useState(false);
  const [activandoNotif, setActivandoNotif] = useState(false);
  const [notifActivas, setNotifActivas] = useState(false);
  const [errorNotif, setErrorNotif] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => { cargar(); }, []);

  useEffect(() => {
    let vivo = true;
    estadoNotificaciones().then(v => { if (vivo) setNotifActivas(v); });
    return () => { vivo = false; };
  }, []);

  async function activarNotificaciones() {
    if (activandoNotif || notifActivas) return;
    setActivandoNotif(true); setErrorNotif("");
    const r = await activarNotificacionesPush(usuarioId);
    if (r.ok) setNotifActivas(true); else setErrorNotif(r.error);
    setActivandoNotif(false);
  }

  useEffect(() => {
    if (bottomRef.current) bottomRef.current.scrollIntoView({ behavior: "smooth" });
  }, [mensajes]);

  useEffect(() => {
    if (!casoActivo) return;
    let vivo = true;
    // Tras una caída del canal se relee la conversación (Realtime no reproduce lo perdido)
    async function releerMensajes() {
      const { data } = await supabase
        .from("mensajes_soporte")
        .select("*").eq("caso_id", casoActivo.id)
        .order("created_at", { ascending: true });
      if (vivo && data) setMensajes(data);
    }
    const cancelar = suscribirCanal(
      `soporte-admin-${casoActivo.id}`,
      (canal) => canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "mensajes_soporte" },
        (payload) => {
          if (payload.new.caso_id !== casoActivo.id) return;
          setMensajes(prev => prev.find(m => m.id === payload.new.id) ? prev : [...prev, payload.new]);
        }),
      releerMensajes
    );
    return () => { vivo = false; cancelar(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [casoActivo?.id]);

  async function cargar() {
    setCargando(true);
    const { data: casosData } = await supabase
      .from("casos_soporte")
      .select("*")
      .order("updated_at", { ascending: false });
    if (!casosData) { setCargando(false); return; }

    const ids = [...new Set(casosData.filter(c => c.usuario_id).map(c => c.usuario_id))];
    let perfilesMap = {};
    if (ids.length > 0) {
      const { data: perfs } = await supabase
        .from("perfiles").select("usuario_id, nombre, avatar").in("usuario_id", ids);
      if (perfs) perfilesMap = Object.fromEntries(perfs.map(p => [p.usuario_id, p]));
    }

    const casoIds = casosData.map(c => c.id);
    let primerMsgMap = {};
    if (casoIds.length > 0) {
      const { data: msgs } = await supabase
        .from("mensajes_soporte")
        .select("caso_id, mensaje")
        .in("caso_id", casoIds)
        .order("created_at", { ascending: true });
      if (msgs) {
        for (const m of msgs) {
          if (!primerMsgMap[m.caso_id]) primerMsgMap[m.caso_id] = m.mensaje;
        }
      }
    }

    setCasos(casosData.map(c => ({
      ...c,
      perfil: perfilesMap[c.usuario_id] || null,
      primerMensaje: primerMsgMap[c.id] || "",
    })));
    setCargando(false);
  }

  async function abrirCaso(c) {
    setCasoActivo(c);
    setTexto("");
    setCargandoMensajes(true);
    const { data: msgs } = await supabase
      .from("mensajes_soporte")
      .select("*").eq("caso_id", c.id)
      .order("created_at", { ascending: true });
    setMensajes(msgs || []);
    setCargandoMensajes(false);
  }

  async function enviarRespuesta() {
    const msg = texto.trim();
    if (!msg || enviando || !casoActivo) return;
    setEnviando(true);

    const { data: nuevoMsg } = await supabase
      .from("mensajes_soporte")
      .insert({
        caso_id: casoActivo.id,
        autor_id: usuarioId || null,
        autor_nombre: ejecutadoPor || "Admin",
        es_admin: true,
        mensaje: msg,
      })
      .select().single();

    if (nuevoMsg) {
      setMensajes(prev => prev.find(m => m.id === nuevoMsg.id) ? prev : [...prev, nuevoMsg]);
    }

    // Auto-cambiar a en_curso si estaba abierto
    if (casoActivo.estado === "abierto") {
      await supabase.from("casos_soporte")
        .update({ estado: "en_curso", updated_at: new Date().toISOString() })
        .eq("id", casoActivo.id);
      setCasoActivo(prev => ({ ...prev, estado: "en_curso" }));
      setCasos(prev => prev.map(c => c.id === casoActivo.id ? { ...c, estado: "en_curso" } : c));
    } else {
      await supabase.from("casos_soporte")
        .update({ updated_at: new Date().toISOString() }).eq("id", casoActivo.id);
    }

    setTexto("");
    setEnviando(false);
  }

  async function cambiarEstado(nuevoEstado) {
    if (!casoActivo || cambiandoEstado) return;
    setCambiandoEstado(true);
    await supabase.from("casos_soporte")
      .update({ estado: nuevoEstado, updated_at: new Date().toISOString() })
      .eq("id", casoActivo.id);
    setCasoActivo(prev => ({ ...prev, estado: nuevoEstado }));
    setCasos(prev => prev.map(c => c.id === casoActivo.id ? { ...c, estado: nuevoEstado } : c));
    setCambiandoEstado(false);
  }

  const stats = {
    abiertos: casos.filter(c => c.estado === "abierto").length,
    en_curso: casos.filter(c => c.estado === "en_curso").length,
    resueltos: casos.filter(c => c.estado === "resuelto").length,
  };

  const filtrados = filtro === "todos" ? casos : casos.filter(c => c.estado === filtro);

  if (cargando) return <div style={{ textAlign: "center", color: "#4ade80", padding: 40 }}>Cargando casos...</div>;

  /* ── Vista chat de un caso ── */
  if (casoActivo) {
    return (
      <>
        {/* Volver + número de caso */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
          <button
            onClick={() => { setCasoActivo(null); cargar(); }}
            style={{ background: "none", border: "none", color: "#4ade80", fontSize: 20, cursor: "pointer", padding: "2px 6px", lineHeight: 1 }}
          >←</button>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 14, color: "#fbbf24", fontWeight: 800, fontFamily: "monospace" }}>
                Caso #{String(casoActivo.numero).padStart(3, "0")}
              </span>
              <span style={{ fontSize: 13, color: "#e2f5e9", fontWeight: 700 }}>
                {casoActivo.perfil?.nombre || "Usuario"}
              </span>
            </div>
            <div style={{ fontSize: 10, color: "#6b7280", marginTop: 1 }}>{fechaHora(casoActivo.created_at)}</div>
          </div>
        </div>

        {/* Selectores de estado */}
        <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
          {["abierto", "en_curso", "resuelto"].map(est => {
            const activo = casoActivo.estado === est;
            const color = ESTADO_COLOR_S[est];
            return (
              <button key={est} onClick={() => !activo && cambiarEstado(est)}
                disabled={activo || cambiandoEstado}
                style={{
                  padding: "5px 13px", borderRadius: 20, fontSize: 11, fontWeight: 700,
                  cursor: activo ? "default" : "pointer", fontFamily: "'Lato', sans-serif", letterSpacing: 0.5,
                  background: activo ? `${color}18` : "rgba(0,0,0,0.3)",
                  border: `1px solid ${activo ? color : "rgba(107,114,128,0.3)"}`,
                  color: activo ? color : "#6b7280", transition: "all 0.15s",
                }}>
                {ESTADO_LABEL_S[est]}
              </button>
            );
          })}
        </div>

        {/* Mensajes */}
        <div style={{
          ...CARD, minHeight: 240, maxHeight: 360,
          overflowY: "auto", padding: "14px",
          display: "flex", flexDirection: "column", gap: 10, marginBottom: 12,
        }}>
          {cargandoMensajes ? (
            <div style={{ textAlign: "center", color: "#4ade80", padding: 20, fontSize: 13 }}>Cargando...</div>
          ) : mensajes.length === 0 ? (
            <div style={{ textAlign: "center", color: "#6b7280", padding: 20, fontSize: 13 }}>Sin mensajes aún</div>
          ) : (
            mensajes.map(m => (
              <div key={m.id} style={{ display: "flex", flexDirection: "column", alignItems: m.es_admin ? "flex-end" : "flex-start" }}>
                {!m.es_admin && (
                  <div style={{ fontSize: 10, color: "#fbbf24", fontWeight: 700, marginBottom: 3, paddingLeft: 4 }}>
                    {m.autor_nombre}
                  </div>
                )}
                <div style={{
                  maxWidth: "82%", padding: "9px 13px",
                  borderRadius: m.es_admin ? "12px 2px 12px 12px" : "2px 12px 12px 12px",
                  background: m.es_admin ? "rgba(74,222,128,0.1)" : "rgba(255,255,255,0.06)",
                  border: m.es_admin ? "1px solid rgba(74,222,128,0.25)" : "1px solid rgba(255,255,255,0.1)",
                  fontSize: 13, color: "#e2f5e9", lineHeight: 1.55, wordBreak: "break-word",
                }}>
                  {m.mensaje}
                </div>
                <div style={{ fontSize: 10, color: "#4b5563", marginTop: 3 }}>
                  {new Date(m.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                  {m.es_admin && <span style={{ color: "#4ade80", marginLeft: 4 }}>· {m.es_bot ? "Soporte (automático)" : m.autor_nombre}</span>}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input respuesta */}
        {casoActivo.estado === "resuelto" ? (
          <div style={{ textAlign: "center", fontSize: 12, color: "#4ade80", padding: "8px 0" }}>✅ Caso resuelto</div>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            <input
              value={texto}
              onChange={e => setTexto(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarRespuesta(); } }}
              placeholder="Escribir respuesta..."
              style={{ flex: 1, padding: "11px 14px", borderRadius: 10, border: "1px solid #2d6a4f", background: "rgba(0,0,0,0.5)", color: "#ffffff", fontFamily: "'Lato', sans-serif", fontSize: 14, outline: "none" }}
            />
            <button
              onClick={enviarRespuesta}
              disabled={!texto.trim() || enviando}
              style={{
                padding: "11px 16px", borderRadius: 10,
                border: `1px solid ${texto.trim() && !enviando ? "#4ade80" : "#374151"}`,
                background: texto.trim() && !enviando ? "linear-gradient(135deg,#1a472a,#2d6a4f)" : "rgba(0,0,0,0.3)",
                color: texto.trim() && !enviando ? "#4ade80" : "#4b5563",
                cursor: texto.trim() && !enviando ? "pointer" : "default",
                fontFamily: "'Lato', sans-serif", fontSize: 14, fontWeight: 700,
              }}
            >
              {enviando ? "..." : "Enviar"}
            </button>
          </div>
        )}
      </>
    );
  }

  /* ── Vista lista de casos ── */
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 16 }}>
        <StatCard label="Abiertos" valor={stats.abiertos} color="#fbbf24"
          onClick={() => setFiltro(f => f === "abierto" ? "todos" : "abierto")} activo={filtro === "abierto"} />
        <StatCard label="En curso" valor={stats.en_curso} color="#60a5fa"
          onClick={() => setFiltro(f => f === "en_curso" ? "todos" : "en_curso")} activo={filtro === "en_curso"} />
        <StatCard label="Resueltos" valor={stats.resueltos} color="#4ade80"
          onClick={() => setFiltro(f => f === "resuelto" ? "todos" : "resuelto")} activo={filtro === "resuelto"} />
      </div>

      <div style={{ marginBottom: 16 }}>
        <button onClick={activarNotificaciones} disabled={activandoNotif || notifActivas} style={{
          ...BTN_SM("#4ade80"),
          opacity: activandoNotif || notifActivas ? 0.6 : 1,
          cursor: activandoNotif || notifActivas ? "default" : "pointer",
        }}>
          {notifActivas ? "✓ Notificaciones activadas" : activandoNotif ? "Activando..." : "Activar notificaciones"}
        </button>
        {errorNotif && <div style={{ fontSize: 12, color: "#f87171", background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.2)", borderRadius: 8, padding: "8px 12px", marginTop: 8 }}>{errorNotif}</div>}
      </div>

      {filtrados.length === 0 ? (
        <div style={{ textAlign: "center", color: "#6b7280", padding: 32, fontSize: 13 }}>
          {filtro === "abierto" ? "No hay casos abiertos" :
           filtro === "en_curso" ? "No hay casos en curso" :
           filtro === "resuelto" ? "No hay casos resueltos" : "Sin casos"}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtrados.map(c => (
            <div key={c.id} onClick={() => abrirCaso(c)} style={{
              ...CARD, cursor: "pointer",
              border: c.estado === "abierto"
                ? "1px solid rgba(251,191,36,0.35)"
                : c.estado === "en_curso"
                ? "1px solid rgba(96,165,250,0.3)"
                : "1px solid rgba(74,222,128,0.2)",
              background: c.estado === "abierto" ? "rgba(251,191,36,0.04)" : "rgba(0,0,0,0.4)",
              transition: "background 0.15s",
            }}
              onMouseEnter={e => { e.currentTarget.style.background = "rgba(74,222,128,0.06)"; }}
              onMouseLeave={e => { e.currentTarget.style.background = c.estado === "abierto" ? "rgba(251,191,36,0.04)" : "rgba(0,0,0,0.4)"; }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: "#fbbf24", fontWeight: 800, fontFamily: "monospace" }}>
                      #{String(c.numero).padStart(3, "0")}
                    </span>
                    <span style={{ fontSize: 13, color: "#e2f5e9", fontWeight: 700 }}>
                      {c.perfil?.nombre || "Usuario"}
                    </span>
                    <span style={{
                      fontSize: 9, fontWeight: 800, padding: "1px 7px", borderRadius: 10, letterSpacing: 1,
                      background: `${ESTADO_COLOR_S[c.estado]}15`,
                      color: ESTADO_COLOR_S[c.estado],
                      border: `1px solid ${ESTADO_COLOR_S[c.estado]}35`,
                    }}>
                      {ESTADO_LABEL_S[c.estado].toUpperCase()}
                    </span>
                  </div>
                  {c.primerMensaje && (
                    <div style={{ fontSize: 12, color: "#9ca3af", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {c.primerMensaje}
                    </div>
                  )}
                  <div style={{ fontSize: 10, color: "#4b5563", marginTop: 5 }}>{fechaHora(c.created_at)}</div>
                </div>
                <div style={{ color: "#4ade80", fontSize: 18, flexShrink: 0, lineHeight: 1, marginTop: 2 }}>›</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   TAB 5 — MÉTRICAS
══════════════════════════════════════════ */
const PROVINCIAS_ORDEN = [
  "Buenos Aires","CABA","Córdoba","Santa Fe","Mendoza","Tucumán","Entre Ríos",
  "Salta","Chaco","Corrientes","Misiones","Santiago del Estero","San Juan",
  "Jujuy","Río Negro","Neuquén","Formosa","San Luis","Catamarca","La Pampa",
  "La Rioja","Chubut","Santa Cruz","Tierra del Fuego",
];

const GENERO_LABELS = {
  masculino: "Masculino",
  femenino: "Femenino",
  no_binario: "No binario",
  otro: "Otro",
};

const TOOLTIP_STYLE = {
  contentStyle: { background: "#0a2414", border: "1px solid #2d6a4f", borderRadius: 8, fontFamily: "'Lato',sans-serif", fontSize: 12, color: "#e2f5e9" },
  itemStyle: { color: "#e2f5e9" },
  cursor: { fill: "rgba(74,222,128,0.06)" },
};

function calcularEdad(fecha_nacimiento) {
  if (!fecha_nacimiento) return null;
  const hoy = new Date();
  const nac = new Date(fecha_nacimiento);
  let edad = hoy.getFullYear() - nac.getFullYear();
  const m = hoy.getMonth() - nac.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) edad--;
  return edad;
}

function rangoEdad(edad) {
  if (edad === null || edad < 18) return null;
  if (edad <= 25) return "18-25";
  if (edad <= 35) return "26-35";
  if (edad <= 45) return "36-45";
  return "46+";
}

const GENERO_COLORS = {
  "Masculino":    "#60a5fa",
  "Femenino":     "#f472b6",
  "No binario":   "#4ade80",
  "Otro":         "#fbbf24",
  "No especifica":"#fbbf24",
};

function TabMetricas() {
  const [data, setData] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    setCargando(true);

    const { data: todos } = await supabase
      .from("perfiles")
      .select("provincia, fecha_nacimiento, genero, partidas_jugadas, ultimo_acceso, is_verified");

    if (!todos) { setCargando(false); return; }

    const verificados = todos.filter(p => p.is_verified);
    const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const activos = todos.filter(p => p.ultimo_acceso && new Date(p.ultimo_acceso) >= hace7dias).length;
    const totalPartidas = todos.reduce((s, p) => s + (p.partidas_jugadas || 0), 0);

    // Province distribution
    const provCount = {};
    verificados.forEach(p => {
      if (p.provincia) provCount[p.provincia] = (provCount[p.provincia] || 0) + 1;
    });
    const provincias = PROVINCIAS_ORDEN
      .filter(pr => provCount[pr])
      .map(pr => ({ name: pr, value: provCount[pr] }))
      .sort((a, b) => b.value - a.value);

    // Age distribution
    const ageCount = { "18-25": 0, "26-35": 0, "36-45": 0, "46+": 0 };
    verificados.forEach(p => {
      const rango = rangoEdad(calcularEdad(p.fecha_nacimiento));
      if (rango) ageCount[rango]++;
    });
    const edades = Object.entries(ageCount).map(([name, value]) => ({ name, value }));

    // Gender distribution
    const genCount = {};
    verificados.forEach(p => {
      const g = p.genero && GENERO_LABELS[p.genero] ? GENERO_LABELS[p.genero] : "No especifica";
      genCount[g] = (genCount[g] || 0) + 1;
    });
    const generos = Object.entries(genCount).map(([name, value]) => ({ name, value }));

    setData({
      totalRegistrados: todos.length,
      totalVerificados: verificados.length,
      activos7dias: activos,
      totalPartidas,
      provincias,
      edades,
      generos,
    });
    setCargando(false);
  }

  if (cargando) return <div style={{ textAlign: "center", color: "#4ade80", padding: 40 }}>Cargando métricas...</div>;
  if (!data) return <div style={{ textAlign: "center", color: "#6b7280", padding: 40 }}>Sin datos</div>;

  const sinDemograficos = data.totalVerificados === 0;

  return (
    <>
      {/* Stats generales */}
      <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Estadísticas generales</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8, marginBottom: 24 }}>
        <StatCard label="Registrados" valor={data.totalRegistrados} color="#4ade80" />
        <StatCard label="Verificados" valor={data.totalVerificados} color="#60a5fa" />
        <StatCard label="Activos (7 días)" valor={data.activos7dias} color="#fbbf24" />
        <StatCard label="Partidas jugadas" valor={data.totalPartidas} color="#a78bfa" />
      </div>

      {sinDemograficos ? (
        <div style={{ textAlign: "center", color: "#6b7280", padding: 32, fontSize: 13, background: "rgba(0,0,0,0.3)", borderRadius: 12, border: "1px solid #2d6a4f" }}>
          Aún no hay usuarios verificados con datos demográficos
        </div>
      ) : (
        <>
          {/* Distribución por provincia */}
          {data.provincias.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>
                Distribución por provincia
              </div>
              <div style={{ background: "rgba(0,0,0,0.35)", border: "1px solid #2d6a4f", borderRadius: 12, padding: "16px 8px 8px" }}>
                <ResponsiveContainer width="100%" height={Math.max(180, data.provincias.length * 28)}>
                  <BarChart data={data.provincias} layout="vertical" margin={{ left: 0, right: 20, top: 0, bottom: 0 }}>
                    <XAxis type="number" tick={{ fill: "#6b7280", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" width={130} tick={{ fill: "#9ca3af", fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip {...TOOLTIP_STYLE} formatter={(v) => [v, "Usuarios"]} />
                    <Bar dataKey="value" fill="#4ade80" radius={[0, 4, 4, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Distribución por edad */}
          {data.edades.some(e => e.value > 0) && (
            <div style={{ marginBottom: 28 }}>
              <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>
                Distribución por edad
              </div>
              <div style={{ background: "rgba(0,0,0,0.35)", border: "1px solid #2d6a4f", borderRadius: 12, padding: "16px 8px 8px" }}>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={data.edades} margin={{ left: 0, right: 10, top: 0, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fill: "#9ca3af", fontSize: 12 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fill: "#6b7280", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip {...TOOLTIP_STYLE} formatter={(v) => [v, "Usuarios"]} />
                    <Bar dataKey="value" fill="#60a5fa" radius={[4, 4, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Distribución por género */}
          {data.generos.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>
                Distribución por género
              </div>
              <div style={{ background: "rgba(0,0,0,0.35)", border: "1px solid #2d6a4f", borderRadius: 12, padding: "16px 8px 8px" }}>
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={data.generos}
                      cx="50%"
                      cy="45%"
                      outerRadius={75}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      labelLine={{ stroke: "#4b5563" }}
                    >
                      {data.generos.map((entry, i) => (
                        <Cell key={i} fill={GENERO_COLORS[entry.name] ?? "#6b7280"} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE.contentStyle}
                      itemStyle={TOOLTIP_STYLE.itemStyle}
                      formatter={(v, name) => [v + " usuarios", name]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   TAB 6 — EQUIPO (tickets + chat)
══════════════════════════════════════════ */

function localHoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function rangoLocal(fechaStr) {
  const [y, m, d] = fechaStr.split('-').map(Number);
  const inicio = new Date(y, m-1, d, 0, 0, 0, 0);
  const fin    = new Date(y, m-1, d+1, 0, 0, 0, 0);
  return [inicio.toISOString(), fin.toISOString()];
}

function soloHora(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function agruparMensajes(mensajes, miAutor) {
  const grupos = [];
  for (const m of mensajes) {
    const minuto = soloHora(m.created_at);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.autor === m.autor && ultimo.minuto === minuto) {
      ultimo.items.push(m);
    } else {
      grupos.push({ autor: m.autor, esPropio: m.autor === miAutor, minuto, items: [m] });
    }
  }
  return grupos;
}

function GrupoMensajes({ grupo }) {
  const { esPropio, autor, minuto, items } = grupo;
  const n = items.length;
  const radio = (i) => {
    if (esPropio) return i < n - 1 ? "12px 12px 4px 12px" : "12px 12px 2px 12px";
    return i < n - 1 ? "12px 12px 12px 4px" : "12px 12px 12px 2px";
  };
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems: esPropio ? "flex-end" : "flex-start", gap:2 }}>
      {items.map((m, i) => (
        <div key={m.id} style={{ maxWidth:"85%" }}>
          <div style={{
            background: esPropio ? "rgba(74,222,128,0.12)" : "rgba(0,0,0,0.35)",
            border: `1px solid ${esPropio ? "rgba(74,222,128,0.3)" : "rgba(45,106,79,0.4)"}`,
            borderRadius: radio(i),
            padding:"8px 12px",
          }}>
            <div style={{ fontSize:13, color:"#e2f5e9", lineHeight:1.5, wordBreak:"break-word" }}>{m.mensaje}</div>
          </div>
        </div>
      ))}
      <div style={{ fontSize:10, color:"#4b5563", marginTop:1, textAlign: esPropio ? "right" : "left", paddingLeft: esPropio ? 0 : 4 }}>
        {minuto}
        {!esPropio && <span style={{ marginLeft:4, color:"#fbbf24", fontWeight:700 }}>{autor}</span>}
        {esPropio && <span style={{ marginLeft:4, color:"#6b7280" }}>· Vos</span>}
      </div>
    </div>
  );
}

function ChatEquipo({ ejecutadoPor }) {
  const [mensajes, setMensajes]             = useState([]);
  const [texto, setTexto]                   = useState("");
  const [enviando, setEnviando]             = useState(false);
  const [cargando, setCargando]             = useState(true);
  const [vistaChat, setVistaChat]           = useState("hoy"); // "hoy" | "diasList" | "diaDetalle"
  const [diasConMensajes, setDiasConMensajes] = useState([]);
  const [diaSeleccionado, setDiaSeleccionado] = useState(null);
  const [mensajesHistorial, setMensajesHistorial] = useState([]);
  const [cargandoHist, setCargandoHist]     = useState(false);
  const bottomRef = useRef(null);
  const broadcastCh = useRef(null);

  // Canal de broadcast para enviar/recibir señales de badge en tiempo real
  useEffect(() => {
    const hoy = localHoy();
    const cancelar = suscribirCanal(
      "chat-equipo-admin-notif",
      (canal) => {
        const ch = canal.on("broadcast", { event: "nuevo_mensaje" }, (payload) => {
          // Mostrar mensaje de otro usuario sin necesitar postgres_changes
          const msg = payload.payload?.msg;
          if (msg && vistaChat === "hoy") {
            const d = new Date(msg.created_at);
            const diaMsg = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
            if (diaMsg === hoy) setMensajes(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
          }
        });
        broadcastCh.current = ch; // se actualiza en cada reconexión: es el canal por el que se envían las señales
        return ch;
      },
      () => { if (vistaChat === "hoy") cargarHoy(); }
    );
    return () => { cancelar(); broadcastCh.current = null; };
  }, [vistaChat]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { cargarHoy(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (vistaChat !== "hoy") return;
    const hoy = localHoy();
    return suscribirCanal(
      "chat-equipo-live",
      (canal) => canal.on("postgres_changes", { event:"INSERT", schema:"public", table:"chat_equipo" }, (payload) => {
        const msg = payload.new;
        const d = new Date(msg.created_at);
        const diaMsg = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        if (diaMsg === hoy) setMensajes(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
      }),
      cargarHoy
    );
  }, [vistaChat]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (vistaChat === "hoy") bottomRef.current?.scrollIntoView({ behavior:"smooth" });
  }, [mensajes, vistaChat]);

  async function cargarHoy() {
    setCargando(true);
    const [inicio, fin] = rangoLocal(localHoy());
    const { data } = await supabase.from("chat_equipo").select("*")
      .gte("created_at", inicio).lt("created_at", fin)
      .order("created_at", { ascending:true });
    setMensajes(data || []);
    setCargando(false);
  }

  async function abrirHistorial() {
    setVistaChat("diasList");
    setCargandoHist(true);
    const [inicioHoy] = rangoLocal(localHoy());
    const { data } = await supabase.from("chat_equipo").select("created_at")
      .lt("created_at", inicioHoy).order("created_at", { ascending:false });
    if (data) {
      const dias = [...new Set(data.map(m => {
        const d = new Date(m.created_at);
        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      }))];
      setDiasConMensajes(dias);
    }
    setCargandoHist(false);
  }

  async function abrirDia(dia) {
    setDiaSeleccionado(dia);
    setVistaChat("diaDetalle");
    setCargandoHist(true);
    const [inicio, fin] = rangoLocal(dia);
    const { data } = await supabase.from("chat_equipo").select("*")
      .gte("created_at", inicio).lt("created_at", fin)
      .order("created_at", { ascending:true });
    setMensajesHistorial(data || []);
    setCargandoHist(false);
  }

  async function enviar() {
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    const { data } = await supabase
      .from("chat_equipo")
      .insert({ autor: ejecutadoPor, mensaje: texto.trim() })
      .select()
      .single();
    if (data) {
      setMensajes(prev => prev.some(m => m.id === data.id) ? prev : [...prev, data]);
      broadcastCh.current?.send({
        type: "broadcast", event: "nuevo_mensaje",
        payload: { autor: ejecutadoPor, msg: data },
      });
    }
    setTexto("");
    setEnviando(false);
  }

  const BTN_BACK = { display:"flex", alignItems:"center", gap:6, background:"none", border:"none", color:"#4ade80", cursor:"pointer", fontSize:13, fontFamily:"'Lato',sans-serif", marginBottom:16, padding:0 };
  const BACK_ICON = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>;

  if (vistaChat === "diasList") return (
    <>
      <button onClick={() => setVistaChat("hoy")} style={BTN_BACK}>{BACK_ICON} Chat de hoy</button>
      <div style={{ fontSize:11, color:"#4ade80", letterSpacing:2, textTransform:"uppercase", marginBottom:12 }}>Historial de chats</div>
      {cargandoHist ? (
        <div style={{ textAlign:"center", color:"#4ade80", padding:24 }}>Cargando...</div>
      ) : diasConMensajes.length === 0 ? (
        <div style={{ textAlign:"center", color:"#6b7280", padding:24, fontSize:13 }}>No hay chats anteriores</div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          {diasConMensajes.map(dia => (
            <button key={dia} onClick={() => abrirDia(dia)} style={{ ...CARD, cursor:"pointer", textAlign:"left", display:"flex", alignItems:"center", justifyContent:"space-between", border:"1px solid rgba(45,106,79,0.5)", fontFamily:"'Lato',sans-serif" }}>
              <span style={{ fontSize:14, color:"#e2f5e9" }}>{fecha(dia + "T12:00:00")}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4b5563" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
            </button>
          ))}
        </div>
      )}
    </>
  );

  if (vistaChat === "diaDetalle") return (
    <>
      <button onClick={() => { setVistaChat("diasList"); setDiaSeleccionado(null); }} style={BTN_BACK}>{BACK_ICON} Historial</button>
      <div style={{ fontSize:11, color:"#4ade80", letterSpacing:2, textTransform:"uppercase", marginBottom:12 }}>
        {diaSeleccionado ? fecha(diaSeleccionado + "T12:00:00") : ""}
      </div>
      {cargandoHist ? (
        <div style={{ textAlign:"center", color:"#4ade80", padding:24 }}>Cargando...</div>
      ) : mensajesHistorial.length === 0 ? (
        <div style={{ textAlign:"center", color:"#6b7280", padding:24, fontSize:13 }}>Sin mensajes ese día</div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {agruparMensajes(mensajesHistorial, ejecutadoPor).map((g, i) => <GrupoMensajes key={i} grupo={g} />)}
        </div>
      )}
    </>
  );

  return (
    <>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12 }}>
        <div style={{ fontSize:11, color:"#4ade80", letterSpacing:2, textTransform:"uppercase" }}>Chat de hoy</div>
        <button onClick={abrirHistorial} style={{ background:"none", border:"1px solid #2d6a4f", borderRadius:6, color:"#6b7280", fontSize:11, cursor:"pointer", padding:"4px 10px", fontFamily:"'Lato',sans-serif" }}>
          Ver historial
        </button>
      </div>
      <div style={{ background:"rgba(0,0,0,0.3)", border:"1px solid #2d6a4f", borderRadius:12, padding:12, minHeight:180, maxHeight:320, overflowY:"auto", display:"flex", flexDirection:"column", gap:8, marginBottom:10 }}>
        {cargando ? (
          <div style={{ textAlign:"center", color:"#4ade80", padding:20 }}>Cargando...</div>
        ) : mensajes.length === 0 ? (
          <div style={{ textAlign:"center", color:"#4b5563", padding:20, fontSize:13 }}>No hay mensajes hoy. ¡Empezá la conversación!</div>
        ) : (
          agruparMensajes(mensajes, ejecutadoPor).map((g, i) => <GrupoMensajes key={i} grupo={g} />)
        )}
        <div ref={bottomRef} />
      </div>
      <div style={{ display:"flex", gap:8 }}>
        <input
          type="text"
          placeholder="Escribí un mensaje..."
          value={texto}
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) enviar(); }}
          style={{ ...INPUT_STYLE, flex:1, fontSize:13 }}
        />
        <button onClick={enviar} disabled={!texto.trim() || enviando}
          style={{ ...BTN_SM("#4ade80"), flexShrink:0, opacity: !texto.trim() || enviando ? 0.5 : 1 }}>
          {enviando ? "..." : "Enviar"}
        </button>
      </div>
    </>
  );
}

function TabEquipo({ rol, ejecutadoPor, pendientesBadge = 0, chatBadge = 0, onChatLeido }) {
  const [subtab, setSubtab] = useState("tickets"); // "tickets" | "chat"
  const [tickets, setTickets] = useState([]);
  const [filtro, setFiltro] = useState("pendiente");
  const [cargando, setCargando] = useState(true);
  const [ticketSel, setTicketSel] = useState(null);
  const [comentarios, setComentarios] = useState([]);
  const [cargandoCom, setCargandoCom] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    setCargando(true);
    const { data } = await supabase
      .from("tickets_internos")
      .select("*")
      .order("created_at", { ascending: false });
    setTickets(data || []);
    setCargando(false);
  }

  async function abrirTicket(t) {
    setTicketSel(t);
    setCargandoCom(true);
    const { data } = await supabase
      .from("ticket_comentarios")
      .select("*")
      .eq("ticket_id", t.id)
      .order("created_at", { ascending: true });
    setComentarios(data || []);
    setCargandoCom(false);
  }

  async function enviarComentario() {
    if (!texto.trim() || !ticketSel) return;
    setEnviando(true);
    const { data } = await supabase
      .from("ticket_comentarios")
      .insert({ ticket_id: ticketSel.id, autor: ejecutadoPor, mensaje: texto.trim() })
      .select().single();
    if (data) setComentarios(p => [...p, data]);
    setTexto("");
    setEnviando(false);
  }

  async function cambiarEstado(id, nuevoEstado) {
    await supabase.from("tickets_internos").update({ estado: nuevoEstado }).eq("id", id);
    setTickets(p => p.map(t => t.id === id ? { ...t, estado: nuevoEstado } : t));
    if (ticketSel?.id === id) setTicketSel(p => ({ ...p, estado: nuevoEstado }));
  }

  const ESTADO_COLOR = { pendiente: "#fbbf24", en_revision: "#60a5fa", resuelto: "#4ade80" };
  const ESTADO_LABEL = { pendiente: "Pendiente", en_revision: "En revisión", resuelto: "Resuelto" };
  const filtrados = filtro === "todos" ? tickets : tickets.filter(t => t.estado === filtro);
  const pendientesCount = tickets.filter(t => t.estado === "pendiente").length;

  if (ticketSel) {
    const color = ESTADO_COLOR[ticketSel.estado] || "#9ca3af";
    return (
      <>
        <button
          onClick={() => setTicketSel(null)}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "#4ade80", cursor: "pointer", fontSize: 13, fontFamily: "'Lato',sans-serif", marginBottom: 16, padding: 0 }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
          Volver a la lista
        </button>

        <div style={{ ...CARD, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: "#6b7280" }}>#{String(ticketSel.id).slice(0, 8).toUpperCase()}</div>
            <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 4, border: `1px solid ${color}`, color, fontWeight: 700, flexShrink: 0 }}>
              {ESTADO_LABEL[ticketSel.estado] || ticketSel.estado}
            </span>
          </div>
          <div style={{ fontSize: 13, color: "#e2f5e9", lineHeight: 1.7, marginBottom: 12 }}>{ticketSel.descripcion}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 11, color: "#6b7280" }}>
            <span>Por: <strong style={{ color: "#fbbf24" }}>{ticketSel.creado_por}</strong></span>
            <span>·</span>
            <span>{fechaHora(ticketSel.created_at)}</span>
            {ticketSel.monto != null && <><span>·</span><span style={{ color: "#4ade80" }}>{formatARS(ticketSel.monto)}</span></>}
          </div>
        </div>

        {rol === 'admin' && ticketSel.estado !== 'resuelto' && (
          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
            {ticketSel.estado === 'pendiente' && (
              <button onClick={() => cambiarEstado(ticketSel.id, 'en_revision')} style={BTN_SM("#60a5fa")}>
                Tomar en revisión
              </button>
            )}
            <button onClick={() => cambiarEstado(ticketSel.id, 'resuelto')} style={BTN_SM("#4ade80")}>
              ✓ Resolver
            </button>
          </div>
        )}

        <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>
          Notas internas
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
          {cargandoCom && <div style={{ textAlign: "center", color: "#4ade80", padding: 16, fontSize: 12 }}>Cargando...</div>}
          {!cargandoCom && comentarios.length === 0 && (
            <div style={{ textAlign: "center", color: "#6b7280", padding: "16px 0", fontSize: 12 }}>Sin notas aún.</div>
          )}
          {comentarios.map(c => (
            <div key={c.id} style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(45,106,79,0.3)", borderRadius: 10, padding: "10px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#fbbf24" }}>{c.autor}</span>
                <span style={{ fontSize: 10, color: "#6b7280" }}>{fechaHora(c.created_at)}</span>
              </div>
              <div style={{ fontSize: 13, color: "#e2f5e9", lineHeight: 1.6 }}>{c.mensaje}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            type="text"
            placeholder="Agregar nota interna..."
            value={texto}
            onChange={e => setTexto(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !enviando && enviarComentario()}
            style={{ ...INPUT_STYLE, flex: 1, fontSize: 13 }}
          />
          <button
            onClick={enviarComentario}
            disabled={enviando || !texto.trim()}
            style={{ ...BTN_SM("#4ade80"), flexShrink: 0, opacity: !texto.trim() || enviando ? 0.5 : 1 }}
          >
            {enviando ? "..." : "Enviar"}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {/* Sub-tabs: Tickets | Chat */}
      <div style={{ display:"flex", gap:6, marginBottom:16 }}>
        {[["tickets","Tickets"], ["chat","Chat del equipo"]].map(([val, lbl]) => {
          const badgeCount = val === "tickets" ? pendientesBadge : chatBadge;
          const activo = subtab === val;
          return (
            <button key={val} onClick={() => { setSubtab(val); if (val === "chat" && onChatLeido) onChatLeido(); }} style={{
              padding:"6px 14px", borderRadius:8, cursor:"pointer", fontSize:12, fontWeight:700,
              fontFamily:"'Lato',sans-serif", border:"1px solid",
              borderColor: activo ? "#a78bfa" : "#2d6a4f",
              background: activo ? "rgba(167,139,250,0.12)" : "rgba(0,0,0,0.3)",
              color: activo ? "#a78bfa" : "#6b7280",
              display:"flex", alignItems:"center", gap:6, position:"relative",
            }}>
              {lbl}
              {badgeCount > 0 && (
                <span style={{ background:"#f87171", color:"#fff", fontSize:9, fontWeight:900, borderRadius:"50%", minWidth:16, height:16, display:"inline-flex", alignItems:"center", justifyContent:"center", lineHeight:1, padding:"0 3px" }}>
                  {badgeCount > 9 ? "9+" : badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {subtab === "chat" ? <ChatEquipo ejecutadoPor={ejecutadoPor} /> : (
      <>
      <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
        {[["pendiente", "Pendientes"], ["en_revision", "En revisión"], ["resuelto", "Resueltos"], ["todos", "Todos"]].map(([val, lbl]) => (
          <button key={val} onClick={() => setFiltro(val)} style={{
            padding: "6px 14px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontWeight: 700,
            fontFamily: "'Lato',sans-serif", border: "1px solid",
            borderColor: filtro === val ? "#4ade80" : "#2d6a4f",
            background: filtro === val ? "rgba(74,222,128,0.12)" : "rgba(0,0,0,0.3)",
            color: filtro === val ? "#4ade80" : "#6b7280",
          }}>
            {lbl}{val === "pendiente" && pendientesCount > 0 ? ` (${pendientesCount})` : ""}
          </button>
        ))}
      </div>

      {cargando ? (
        <div style={{ textAlign: "center", color: "#4ade80", padding: 40 }}>Cargando tickets...</div>
      ) : filtrados.length === 0 ? (
        <div style={{ textAlign: "center", padding: "32px 0" }}>
          <div style={{ fontSize: 32, marginBottom: 10 }}>📭</div>
          <div style={{ fontSize: 13, color: "#6b7280" }}>Sin tickets en esta categoría</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtrados.map(t => {
            const color = ESTADO_COLOR[t.estado] || "#9ca3af";
            return (
              <div
                key={t.id}
                onClick={() => abrirTicket(t)}
                style={{ ...CARD, cursor: "pointer", border: `1px solid ${t.estado === "pendiente" ? "rgba(251,191,36,0.35)" : t.estado === "en_revision" ? "rgba(96,165,250,0.35)" : "rgba(74,222,128,0.25)"}` }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 10, padding: "1px 7px", borderRadius: 4, border: `1px solid ${color}`, color, fontWeight: 700, flexShrink: 0 }}>
                        {ESTADO_LABEL[t.estado] || t.estado}
                      </span>
                      {t.monto != null && <span style={{ fontSize: 11, color: "#4ade80", fontWeight: 700 }}>{formatARS(t.monto)}</span>}
                    </div>
                    <div style={{ fontSize: 13, color: "#e2f5e9", lineHeight: 1.5, marginBottom: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t.descripcion}
                    </div>
                    <div style={{ fontSize: 11, color: "#6b7280" }}>
                      {t.creado_por} · {fechaHora(t.created_at)}
                    </div>
                  </div>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4b5563" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 3 }}><path d="M9 18l6-6-6-6"/></svg>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </>)}
    </>
  );
}

/* ══════════════════════════════════════════
   TAB 7 — CUENTAS DE COBRO
══════════════════════════════════════════ */
function TabCuentas() {
  const [cuentas, setCuentas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(null); // null | { modo: 'nueva' | 'editar', cuenta? }
  const [confirmEliminar, setConfirmEliminar] = useState(null); // id
  const [procesando, setProcesando] = useState(null);
  const [form, setForm] = useState({ nombre: "", alias: "", cbu: "", titular: "" });
  const [formError, setFormError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    setCargando(true);
    const { data } = await supabase
      .from("cuentas_cobro")
      .select("*")
      .order("created_at", { ascending: false });
    setCuentas(data || []);
    setCargando(false);
  }

  function abrirNueva() {
    setForm({ nombre: "", alias: "", cbu: "", titular: "" });
    setFormError("");
    setModal({ modo: "nueva" });
  }

  function abrirEditar(cuenta) {
    setForm({ nombre: cuenta.nombre, alias: cuenta.alias, cbu: cuenta.cbu, titular: cuenta.titular });
    setFormError("");
    setModal({ modo: "editar", cuenta });
  }

  async function guardar() {
    const { nombre, alias, cbu, titular } = form;
    if (!nombre.trim()) { setFormError("El nombre identificador es obligatorio."); return; }
    if (!alias.trim()) { setFormError("El alias es obligatorio."); return; }
    if (!cbu.trim()) { setFormError("El CBU/CVU es obligatorio."); return; }
    if (cbu.trim().replace(/\s/g, "").length < 22) { setFormError("El CBU/CVU debe tener al menos 22 caracteres."); return; }
    if (!titular.trim()) { setFormError("El titular es obligatorio."); return; }

    setGuardando(true);
    setFormError("");

    if (modal.modo === "nueva") {
      const { error } = await supabase.from("cuentas_cobro").insert({
        nombre: nombre.trim(), alias: alias.trim(),
        cbu: cbu.trim(), titular: titular.trim(), activa: false,
      });
      if (error) { setFormError("Error al guardar. Intentá de nuevo."); setGuardando(false); return; }
    } else {
      const { error } = await supabase.from("cuentas_cobro").update({
        nombre: nombre.trim(), alias: alias.trim(),
        cbu: cbu.trim(), titular: titular.trim(),
      }).eq("id", modal.cuenta.id);
      if (error) { setFormError("Error al guardar. Intentá de nuevo."); setGuardando(false); return; }
    }

    setGuardando(false);
    resetZoom();
    setModal(null);
    cargar();
  }

  async function usarCuenta(id) {
    setProcesando(id);
    await supabase.from("cuentas_cobro").update({ activa: false }).neq("id", id);
    await supabase.from("cuentas_cobro").update({ activa: true }).eq("id", id);
    setProcesando(null);
    cargar();
  }

  async function eliminar(id) {
    setProcesando(id);
    await supabase.from("cuentas_cobro").delete().eq("id", id);
    setProcesando(null);
    setConfirmEliminar(null);
    cargar();
  }

  const activa = cuentas.find(c => c.activa);

  if (cargando) return <div style={{ textAlign: "center", color: "#4ade80", padding: 40 }}>Cargando cuentas...</div>;

  return (
    <>
      {/* Indicador de cuenta en uso */}
      <div style={{
        ...CARD,
        background: activa ? "rgba(74,222,128,0.08)" : "rgba(248,113,113,0.06)",
        border: activa ? "1px solid #2d6a4f" : "1px solid rgba(248,113,113,0.35)",
        marginBottom: 16, display: "flex", alignItems: "center", gap: 14,
      }}>
        <div style={{ fontSize: 24 }}>{activa ? "🟢" : "🔴"}</div>
        <div>
          <div style={{ fontSize: 9, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 3 }}>
            Cuenta actualmente en uso
          </div>
          {activa ? (
            <>
              <div style={{ fontSize: 14, color: "#ffffff", fontWeight: 700 }}>{activa.alias}</div>
              <div style={{ fontSize: 12, color: "#9ca3af" }}>{activa.titular}</div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: "#f87171" }}>Ninguna cuenta activa</div>
          )}
        </div>
      </div>

      {/* Encabezado + botón agregar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ fontSize: 15, color: "#e2f5e9", fontWeight: 700 }}>
          Cuentas de cobro ({cuentas.length})
        </div>
        <button onClick={abrirNueva} style={{ ...BTN_SM("#4ade80"), padding: "8px 14px", fontSize: 13 }}>
          + Agregar cuenta
        </button>
      </div>

      {/* Lista de cuentas */}
      {cuentas.length === 0 ? (
        <div style={{ ...CARD, textAlign: "center", color: "#6b7280", padding: 32 }}>
          No hay cuentas configuradas.<br />
          <span style={{ fontSize: 12 }}>Agregá una para que los usuarios puedan hacer depósitos.</span>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {cuentas.map(c => (
            <div key={c.id} style={{
              ...CARD,
              border: c.activa ? "1px solid #4ade80" : "1px solid #2d6a4f",
              background: c.activa ? "rgba(74,222,128,0.06)" : "rgba(0,0,0,0.4)",
            }}>
              {/* Nombre + badge */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <div style={{ fontSize: 14, color: "#e2f5e9", fontWeight: 700 }}>{c.nombre}</div>
                <span style={{
                  fontSize: 9, fontWeight: 800, padding: "2px 8px", borderRadius: 20, letterSpacing: 1,
                  background: c.activa ? "rgba(74,222,128,0.15)" : "rgba(107,114,128,0.12)",
                  color: c.activa ? "#4ade80" : "#6b7280",
                  border: c.activa ? "1px solid rgba(74,222,128,0.3)" : "1px solid rgba(107,114,128,0.2)",
                }}>
                  {c.activa ? "ACTIVA" : "INACTIVA"}
                </span>
              </div>
              {/* Titular */}
              <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 10 }}>Titular: {c.titular}</div>
              {/* Alias y CBU */}
              <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                  <span style={{ fontSize: 9, color: "#6b7280", minWidth: 36, textTransform: "uppercase", letterSpacing: 1 }}>Alias</span>
                  <span style={{ fontSize: 12, color: "#e2f5e9", fontFamily: "monospace", wordBreak: "break-all" }}>{c.alias}</span>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                  <span style={{ fontSize: 9, color: "#6b7280", minWidth: 36, textTransform: "uppercase", letterSpacing: 1 }}>CBU</span>
                  <span style={{ fontSize: 12, color: "#e2f5e9", fontFamily: "monospace", wordBreak: "break-all" }}>{c.cbu}</span>
                </div>
              </div>
              {/* Acciones */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {!c.activa && (
                  <button
                    disabled={!!procesando}
                    onClick={() => usarCuenta(c.id)}
                    style={{ ...BTN_SM("#4ade80"), opacity: procesando === c.id ? 0.6 : 1 }}
                  >
                    {procesando === c.id ? "⏳" : "✓ Usar esta cuenta"}
                  </button>
                )}
                <button onClick={() => abrirEditar(c)} style={BTN_SM("#60a5fa")}>✏️ Editar</button>
                <button onClick={() => setConfirmEliminar(c.id)} style={BTN_SM("#f87171")}>🗑 Eliminar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal agregar / editar */}
      {modal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: 16 }}>
          <div style={{ background: "radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)", border: "1px solid #2d6a4f", borderRadius: 20, padding: "24px 20px", width: "100%", maxWidth: 400, fontFamily: "'Lato', sans-serif", display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ fontSize: 18, color: "#fbbf24", fontWeight: 900 }}>
              {modal.modo === "nueva" ? "+ Nueva cuenta" : "✏️ Editar cuenta"}
            </div>
            {[
              { key: "nombre", label: "Nombre identificador", placeholder: "ej: Cuenta Principal, Cuenta Juan" },
              { key: "alias", label: "Alias", placeholder: "ej: mi.alias.banco" },
              { key: "cbu", label: "CBU / CVU", placeholder: "22 dígitos" },
              { key: "titular", label: "Titular", placeholder: "Nombre y apellido" },
            ].map(({ key, label, placeholder }) => (
              <div key={key}>
                <div style={{ fontSize: 9, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 5 }}>{label}</div>
                <input
                  value={form[key]}
                  onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                  placeholder={placeholder}
                  style={INPUT_STYLE}
                />
              </div>
            ))}
            {formError && (
              <div style={{ fontSize: 12, color: "#f87171", background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.25)", borderRadius: 8, padding: "8px 12px" }}>
                {formError}
              </div>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
              <button onClick={() => { resetZoom(); setModal(null); }} style={{ flex: 1, padding: "11px", borderRadius: 10, cursor: "pointer", background: "rgba(255,255,255,0.05)", border: "1px solid #374151", color: "#ffffff", fontFamily: "'Lato', sans-serif", fontSize: 14 }}>
                Cancelar
              </button>
              <button onClick={guardar} disabled={guardando} style={{ flex: 1, padding: "11px", borderRadius: 10, cursor: guardando ? "not-allowed" : "pointer", background: "linear-gradient(135deg,#1a472a,#2d6a4f)", border: "1px solid #4ade80", color: "#4ade80", fontFamily: "'Lato', sans-serif", fontSize: 14, fontWeight: 700, opacity: guardando ? 0.7 : 1 }}>
                {guardando ? "⏳ Guardando..." : "✅ Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmar eliminar */}
      {confirmEliminar && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: 16 }}>
          <div style={{ background: "radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)", border: "1px solid rgba(248,113,113,0.4)", borderRadius: 20, padding: "28px 24px", width: "100%", maxWidth: 340, fontFamily: "'Lato', sans-serif", display: "flex", flexDirection: "column", gap: 16, textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 2 }}>🗑️</div>
            <div style={{ fontSize: 16, color: "#f87171", fontWeight: 700 }}>¿Eliminar esta cuenta?</div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }}>Esta acción no se puede deshacer.</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setConfirmEliminar(null)} style={{ flex: 1, padding: "11px", borderRadius: 10, cursor: "pointer", background: "rgba(255,255,255,0.05)", border: "1px solid #374151", color: "#ffffff", fontFamily: "'Lato', sans-serif", fontSize: 14 }}>
                Cancelar
              </button>
              <button onClick={() => eliminar(confirmEliminar)} disabled={!!procesando} style={{ flex: 1, padding: "11px", borderRadius: 10, cursor: "pointer", background: "rgba(248,113,113,0.12)", border: "1px solid #f87171", color: "#f87171", fontFamily: "'Lato', sans-serif", fontSize: 14, fontWeight: 700 }}>
                {procesando ? "⏳" : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   ADMIN ROOT
══════════════════════════════════════════ */
const TABS = [
  { id: "usuarios", label: "Usuarios" },
  { id: "partidas", label: "Partidas" },
  { id: "finanzas", label: "Finanzas" },
  { id: "soporte", label: "Soporte" },
  { id: "metricas", label: "Métricas" },
  { id: "cuentas", label: "Cuentas" },
  { id: "equipo", label: "Equipo" },
];

export default function Admin({ onVolver, rol = 'admin', ejecutadoPor = '', usuarioId = '' }) {
  // Permiso (lo escribe un admin en configuracion): con "true" el asesor ve Finanzas en modo reducido
  const [asesoresAprueban, setAsesoresAprueban] = useState(false);
  const puedeVerFinanzas = rol === 'admin' || asesoresAprueban;
  const tabsVisibles = rol === 'asesor'
    ? TABS.filter(t => t.id === 'usuarios' || t.id === 'equipo' || t.id === 'soporte' || (t.id === 'finanzas' && asesoresAprueban))
    : TABS;
  const [tab, setTab] = useState(() => {
    const guardada = localStorage.getItem('truco_admin_tab');
    return guardada && tabsVisibles.some(t => t.id === guardada) ? guardada : tabsVisibles[0].id;
  });
  const [ticketsBadge, setTicketsBadge] = useState(0);
  const [chatBadge, setChatBadge] = useState(0);
  const [soporteBadge, setSoporteBadge] = useState(0);
  const [finanzasBadge, setFinanzasBadge] = useState(0);
  const tabRef = useRef(tab);
  tabRef.current = tab; // el callback en vivo siempre lee la pestaña actual

  async function cargarFinanzasBadge() {
    const { count } = await supabase
      .from("transacciones")
      .select("*", { count: "exact", head: true })
      .eq("tipo", "retiro")
      .eq("estado", "pendiente");
    setFinanzasBadge(count || 0);
  }

  // Asesor: lee la clave al montar y la mantiene al día en vivo (con reintento si el canal se cae)
  useEffect(() => {
    if (rol !== 'asesor') return;
    let vivo = true;
    async function leerPermiso() {
      const { data } = await supabase.from("configuracion").select("valor").eq("clave", "asesores_aprueban_retiros").maybeSingle();
      if (vivo) setAsesoresAprueban(data?.valor === "true");
    }
    leerPermiso();
    const limpiar = suscribirTabla("config-asesores-retiros", "configuracion", leerPermiso, "clave=eq.asesores_aprueban_retiros");
    return () => { vivo = false; limpiar(); };
  }, [rol]);

  // Si la pestaña actual deja de estar visible (p. ej. se apagó el permiso estando en Finanzas), va a la primera visible
  useEffect(() => {
    if (!tabsVisibles.some(t => t.id === tab)) cambiarTab(tabsVisibles[0].id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asesoresAprueban, rol, tab]);

  // Al montar y en cada cambio de pestaña (también al entrar a Finanzas) se recalcula
  useEffect(() => {
    if (!puedeVerFinanzas) return;
    cargarFinanzasBadge();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, puedeVerFinanzas]);

  useEffect(() => {
    if (!puedeVerFinanzas) return;
    let timer = null;
    const limpiar = suscribirTabla("finanzas-badge-admin", "transacciones", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (tabRef.current !== "finanzas") cargarFinanzasBadge();
      }, 1000);
    }, "tipo=eq.retiro");
    return () => { clearTimeout(timer); limpiar(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puedeVerFinanzas]);

  function cambiarTab(id) {
    localStorage.setItem('truco_admin_tab', id);
    setTab(id);
    if (id === "soporte") setSoporteBadge(0);
  }

  useEffect(() => {
    async function cargarBadge() {
      const { count } = await supabase
        .from("tickets_internos")
        .select("*", { count: "exact", head: true })
        .eq("estado", "pendiente");
      setTicketsBadge(count || 0);
    }
    cargarBadge();
    return suscribirCanal(
      "tickets-badge-admin",
      (canal) => canal.on("postgres_changes", { event: "*", schema: "public", table: "tickets_internos" }, cargarBadge),
      cargarBadge
    );
  }, []);

  useEffect(() => {
    async function cargarSoporteBadge() {
      const { count } = await supabase
        .from("casos_soporte")
        .select("*", { count: "exact", head: true })
        .eq("estado", "abierto");
      setSoporteBadge(count || 0);
    }
    if (tab !== "soporte") cargarSoporteBadge();
    const refrescarBadge = () => { if (tab !== "soporte") cargarSoporteBadge(); };
    return suscribirCanal(
      "soporte-badge-admin",
      (canal) => canal.on("postgres_changes", { event: "*", schema: "public", table: "casos_soporte" }, refrescarBadge),
      refrescarBadge
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ejecutadoPor) return;
    const lsKey = `truco_chat_leido_${ejecutadoPor}`;
    async function cargarChatBadge() {
      const ultimaLectura = localStorage.getItem(lsKey) || new Date(0).toISOString();
      const { count } = await supabase
        .from("chat_equipo")
        .select("*", { count: "exact", head: true })
        .gt("created_at", ultimaLectura)
        .neq("autor", ejecutadoPor);
      setChatBadge(count || 0);
    }
    cargarChatBadge();
    // Broadcast (no requiere configuración de publicación en Supabase)
    return suscribirCanal(
      "chat-equipo-admin-notif",
      (canal) => canal.on("broadcast", { event: "nuevo_mensaje" }, (payload) => {
        if (payload.payload?.autor !== ejecutadoPor) setChatBadge(prev => prev + 1);
      }),
      cargarChatBadge
    );
  }, [ejecutadoPor]);

  function marcarChatLeido() {
    if (!ejecutadoPor) return;
    localStorage.setItem(`truco_chat_leido_${ejecutadoPor}`, new Date().toISOString());
    setChatBadge(0);
  }

  return (
    <div style={{ minHeight: "100vh", background: "radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)", fontFamily: "'Lato', sans-serif", color: "#e2f5e9" }}>

      {/* Header sticky */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 16px 0", position: "sticky", top: 0, background: "rgba(5,15,8,0.96)", backdropFilter: "blur(8px)", zIndex: 10, borderBottom: "1px solid rgba(45,106,79,0.4)" }}>
        <div onClick={onVolver} style={{ paddingBottom: 14, cursor: "pointer" }}>
          <div style={{ fontSize: 9, color: "#4ade80", letterSpacing: 3, textTransform: "uppercase" }}>Truco Online</div>
          <div style={{ fontSize: 19, color: "#fbbf24", fontWeight: 900 }}>{rol === 'asesor' ? 'Panel de asesor' : 'Panel de administrador'}</div>
        </div>
        <button onClick={onVolver} style={{ background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 8, padding: "8px 14px", color: "#4ade80", fontSize: 13, cursor: "pointer", fontFamily: "'Lato',sans-serif", marginBottom: 14 }}>
          ← Volver
        </button>
      </div>

      {/* Tab bar */}
      <div style={{ display: "flex", borderBottom: "1px solid rgba(45,106,79,0.3)", background: "rgba(5,15,8,0.92)", position: "sticky", top: 57, zIndex: 9 }}>
        {tabsVisibles.map(t => (
          <button key={t.id} onClick={() => cambiarTab(t.id)} style={{
            flex: 1, padding: "11px 2px", border: "none", background: "none",
            cursor: "pointer", fontFamily: "'Lato',sans-serif", fontSize: 11, fontWeight: 700,
            color: tab === t.id ? "#4ade80" : "#9ca3af",
            borderBottom: tab === t.id ? "2px solid #4ade80" : "2px solid transparent",
            transition: "color 0.15s, border-color 0.15s",
            position: "relative",
          }}>
            {t.label}
            {t.id === "equipo" && (ticketsBadge + chatBadge) > 0 && (
              <span style={{ position: "absolute", top: 6, right: "50%", transform: "translateX(calc(50% + 16px))", background: "#f87171", color: "#fff", fontSize: 9, fontWeight: 900, borderRadius: "50%", minWidth: 16, height: 16, display: "inline-flex", alignItems: "center", justifyContent: "center", lineHeight: 1, padding: "0 3px" }}>
                {(ticketsBadge + chatBadge) > 9 ? "9+" : (ticketsBadge + chatBadge)}
              </span>
            )}
            {t.id === "finanzas" && puedeVerFinanzas && tab !== "finanzas" && finanzasBadge > 0 && (
              <span style={{ position: "absolute", top: 6, right: "50%", transform: "translateX(calc(50% + 20px))", background: "#f87171", color: "#fff", fontSize: 9, fontWeight: 900, borderRadius: "50%", minWidth: 16, height: 16, display: "inline-flex", alignItems: "center", justifyContent: "center", lineHeight: 1, padding: "0 3px" }}>
                {finanzasBadge > 9 ? "9+" : finanzasBadge}
              </span>
            )}
            {t.id === "soporte" && soporteBadge > 0 && (
              <span style={{ position: "absolute", top: 6, right: "50%", transform: "translateX(calc(50% + 20px))", background: "#fbbf24", color: "#050f08", fontSize: 9, fontWeight: 900, borderRadius: "50%", minWidth: 16, height: 16, display: "inline-flex", alignItems: "center", justifyContent: "center", lineHeight: 1, padding: "0 3px" }}>
                {soporteBadge > 9 ? "9+" : soporteBadge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div style={{ padding: "16px", maxWidth: 640, margin: "0 auto" }}>
        {tab === "usuarios" && <TabUsuarios rol={rol} ejecutadoPor={ejecutadoPor} usuarioId={usuarioId} />}
        {tab === "partidas" && <TabPartidas />}
        {tab === "finanzas" && <TabFinanzas rol={rol} />}
        {tab === "soporte" && <TabSoporte ejecutadoPor={ejecutadoPor} usuarioId={usuarioId} />}
        {tab === "metricas" && <TabMetricas />}
        {tab === "cuentas" && <TabCuentas />}
        {tab === "equipo" && <TabEquipo rol={rol} ejecutadoPor={ejecutadoPor} pendientesBadge={ticketsBadge} chatBadge={chatBadge} onChatLeido={marcarChatLeido} />}
      </div>

    </div>
  );
}
