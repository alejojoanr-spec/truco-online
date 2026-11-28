import { useState, useEffect, useRef } from "react";
import { supabase } from "./supabase";
import { esperaReintento } from "./reintentos";
import { suscribirCanal } from "./canalesRealtime";
import { crearTorneo as crearTorneoApi, unirseATorneo as unirseATorneoApi } from "./torneosApi";
import { tienePartidaActiva } from "./partidasApi";
import { AVATARES_MASC, AVATARES_FEM, avatarSrc } from "./avatares";

function formatPesos(n) {
  if (n === 0) return "Gratis";
  const [entero, decimal] = n.toFixed(2).split('.');
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimal === '00' ? `$${miles}` : `$${miles},${decimal}`;
}

const OPCIONES_APUESTA = [
  { label: "Gratis", value: 0 },
  ...Array.from({ length: 10 }, (_, i) => {
    const v = (i + 1) * 100;
    return { label: formatPesos(v), value: v };
  }),
  ...Array.from({ length: 798 }, (_, i) => {
    const v = 1500 + i * 500;
    return { label: formatPesos(v), value: v };
  }),
];

const MAZO_LOBBY = [
  { num: 1, palo: "espada" },{ num: 2, palo: "espada" },{ num: 3, palo: "espada" },
  { num: 4, palo: "espada" },{ num: 5, palo: "espada" },{ num: 6, palo: "espada" },
  { num: 7, palo: "espada" },{ num: 10, palo: "espada" },{ num: 11, palo: "espada" },
  { num: 12, palo: "espada" },{ num: 1, palo: "basto" },{ num: 2, palo: "basto" },
  { num: 3, palo: "basto" },{ num: 4, palo: "basto" },{ num: 5, palo: "basto" },
  { num: 6, palo: "basto" },{ num: 7, palo: "basto" },{ num: 10, palo: "basto" },
  { num: 11, palo: "basto" },{ num: 12, palo: "basto" },{ num: 1, palo: "copa" },
  { num: 2, palo: "copa" },{ num: 3, palo: "copa" },{ num: 4, palo: "copa" },
  { num: 5, palo: "copa" },{ num: 6, palo: "copa" },{ num: 7, palo: "copa" },
  { num: 10, palo: "copa" },{ num: 11, palo: "copa" },{ num: 12, palo: "copa" },
  { num: 1, palo: "oro" },{ num: 2, palo: "oro" },{ num: 3, palo: "oro" },
  { num: 4, palo: "oro" },{ num: 5, palo: "oro" },{ num: 6, palo: "oro" },
  { num: 7, palo: "oro" },{ num: 10, palo: "oro" },{ num: 11, palo: "oro" },
  { num: 12, palo: "oro" },
];

function mezclarLobby(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ─── Partidas simuladas ─────────────────────────────────────── */
const NOMBRES_M_SIM = [
  "juan","mateo","tomas","lucas","santiago","agustin","franco","nicolas",
  "facundo","ezequiel","rodrigo","leandro","maxi","gonzalo","ignacio",
  "fernando","diego","mariano","alejandro","pablo","sebastian","andres",
  "gustavo","hernan","sergio","eduardo","cristian","dario","federico",
  "claudio","javier","martin","roberto","carlos","daniel","miguel",
  "raul","alberto","jorge","mario","ricardo","marcelo","ramiro",
  "emiliano","esteban","ariel","ivan","nestor","ruben","gabriel",
];
const NOMBRES_F_SIM = [
  "maria","valentina","camila","sofia","martina","florencia","milagros",
  "agustina","lucia","victoria","romina","natalia","daniela","rocio",
  "vanesa","paola","claudia","cecilia","veronica","mariana","soledad",
  "laura","sandra","monica","patricia","silvina","graciela","adriana",
  "beatriz","carolina","melina","nadia","valeria","brenda","carina",
  "susana","elena","lorena","karina","andrea","miriam","rosa","gladys",
  "norma","analia","sabrina","micaela","yanina","gisela","noelia",
];
const APUESTAS_SIM = [0, 0, 100, 200, 500, 1000, 1500, 2000];

function mkRand(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; };
}

function generarPartidasSimuladas() {
  const ventana = Math.floor(Date.now() / (30 * 60 * 1000));
  const r = mkRand(ventana * 2654435761);

  function username(esMasc) {
    const pool = esMasc ? NOMBRES_M_SIM : NOMBRES_F_SIM;
    const base = pool[Math.floor(r() * pool.length)];
    const tipo = Math.floor(r() * 3);
    if (tipo === 0) return base;
    if (tipo === 1) return `${base}${String(Math.floor(r() * 98) + 1).padStart(2, "0")}`;
    return `${base}${Math.floor(r() * 9000) + 1000}`;
  }

  const cantidad = 5 + Math.floor(r() * 2);
  return Array.from({ length: cantidad }, (_, i) => {
    const esM1 = r() > 0.5;
    const pool1 = esM1 ? AVATARES_MASC : AVATARES_FEM;
    const nombre1 = username(esM1);
    const av1idx = Math.floor(r() * pool1.length);

    const esM2 = r() > 0.5;
    const pool2 = esM2 ? AVATARES_MASC : AVATARES_FEM;
    const nombre2 = username(esM2);
    // Si ambos son del mismo género, garantizá que no repitan avatar
    let av2idx = Math.floor(r() * pool2.length);
    if (pool1 === pool2 && av2idx === av1idx) {
      av2idx = (av2idx + 1) % pool2.length;
    }
    return {
      id: `sim-${ventana}-${i}`,
      estado: "jugando",
      simulada: true,
      jugador1_nombre: nombre1,
      jugador1_avatar: pool1[av1idx],
      jugador2_nombre: nombre2,
      jugador2_avatar: pool2[av2idx],
      apuesta: APUESTAS_SIM[Math.floor(r() * APUESTAS_SIM.length)],
      puntos: r() > 0.5 ? 30 : 15,
      es_torneo: false,
    };
  });
}
/* ────────────────────────────────────────────────────────────── */

function CardIA({ onJugar }) {
  return (
    <button
      onClick={onJugar}
      style={{
        width: "100%", cursor: "pointer",
        background: "linear-gradient(135deg,#1a472a,#0f2d1a)",
        border: "1px solid #4ade80", borderRadius: 14,
        padding: "14px", display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
        fontFamily: "'Lato',sans-serif",
      }}
    >
      <div style={{ fontSize: 26, flexShrink: 0, lineHeight: 1 }}>🤖</div>
      <div style={{ fontSize: 16, fontWeight: 900, color: "#ffffff" }}>Jugar contra la IA</div>
    </button>
  );
}

function TagsPts({ sala }) {
  if (!sala.puntos && !sala.es_torneo) return null;
  return (
    <div style={{ display: "flex", gap: 4, marginTop: 4, flexWrap: "wrap" }}>
      {sala.puntos && (
        <span style={{ fontSize: 10, color: "#60a5fa", background: "rgba(96,165,250,0.1)", borderRadius: 4, padding: "2px 5px", border: "1px solid rgba(96,165,250,0.2)" }}>
          {sala.puntos} pts
        </span>
      )}
      {sala.es_torneo && (
        <span style={{ fontSize: 10, color: "#fbbf24", background: "rgba(251,191,36,0.08)", borderRadius: 4, padding: "2px 5px", border: "1px solid rgba(251,191,36,0.25)" }}>
          🏆 Torneo
        </span>
      )}
    </div>
  );
}

function CardEsperando({ sala, onUnirse, uniendose, perfil }) {
  const cargando = uniendose === sala.codigo;
  const saldoInsuficiente = (sala.apuesta || 0) > 0 && (perfil?.saldo || 0) < (sala.apuesta || 0);
  const bloqueado = cargando || saldoInsuficiente;
  return (
    <div style={{
      background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f",
      borderRadius: 14, padding: "14px 18px",
      display: "flex", alignItems: "center", gap: 14,
    }}>
      <img src={sala.jugador1_avatar && sala.jugador1_avatar.startsWith("/avatars/") ? sala.jugador1_avatar : "/avatars/avatar_01.png"} alt="" style={{ width:40, height:40, borderRadius:"50%", objectFit:"cover", flexShrink:0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 900, color: "#fbbf24", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {sala.jugador1_nombre || "Jugador"}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
          {sala.apuesta > 0 ? (
            <span style={{ fontSize: 12, color: "#4ade80", fontWeight: 700 }}>
              {formatPesos(sala.apuesta)} apostados
            </span>
          ) : (
            <span style={{ fontSize: 11, color: "#4b5563" }}>Sin apuesta</span>
          )}
          <span style={{ width: 3, height: 3, borderRadius: "50%", background: "#4ade80", display: "inline-block" }} />
          <span style={{ fontSize: 11, color: "#4ade80" }}>Disponible</span>
        </div>
        <TagsPts sala={sala} />
      </div>
      <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
        <button
          onClick={() => !bloqueado && onUnirse(sala.codigo)}
          disabled={bloqueado}
          style={{
            padding: "9px 18px", borderRadius: 10,
            cursor: bloqueado ? "not-allowed" : "pointer",
            background: bloqueado ? "rgba(0,0,0,0.3)" : "linear-gradient(135deg,#1a472a,#2d6a4f)",
            border: "1px solid #4ade80", color: "#4ade80",
            fontFamily: "'Lato',sans-serif", fontSize: 13, fontWeight: 700,
            opacity: bloqueado ? 0.5 : 1, transition: "opacity 0.15s",
          }}
        >
          {cargando ? "..." : "Jugar"}
        </button>
        {saldoInsuficiente && (
          <span style={{ fontSize: 10, color: "#f87171" }}>Saldo insuficiente</span>
        )}
      </div>
    </div>
  );
}

function CardJugando({ sala }) {
  return (
    <div style={{
      background: "rgba(0,0,0,0.25)", border: "1px solid rgba(45,106,79,0.25)",
      borderRadius: 14, padding: "12px 18px",
      display: "flex", alignItems: "center", gap: 10,
      opacity: 0.75,
    }}>
      <img src={sala.jugador1_avatar && sala.jugador1_avatar.startsWith("/avatars/") ? sala.jugador1_avatar : "/avatars/avatar_01.png"} alt="" style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", flexShrink:0 }} />
      <div style={{ fontSize: 11, color: "#374151", fontWeight: 900, flexShrink: 0 }}>VS</div>
      <img src={sala.jugador2_avatar && sala.jugador2_avatar.startsWith("/avatars/") ? sala.jugador2_avatar : "/avatars/avatar_01.png"} alt="" style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", flexShrink:0 }} />
      <div style={{ flex: 1, minWidth: 0, paddingLeft: 4 }}>
        <div style={{ fontSize: 12, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {sala.jugador1_nombre || "Jugador 1"} vs {sala.jugador2_nombre || "Jugador 2"}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 2, alignItems: "center", flexWrap: "wrap" }}>
          {sala.apuesta > 0 && (
            <span style={{ fontSize: 11, color: "#ffffff" }}>{formatPesos(sala.apuesta)} en juego</span>
          )}
          {sala.puntos && <span style={{ fontSize: 10, color: "#60a5fa" }}>· {sala.puntos} pts</span>}
          {sala.es_torneo && <span style={{ fontSize: 10, color: "#fbbf24" }}>· 🏆</span>}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
        {(() => {
          const maxPts = Math.max(sala.puntos1 || 0, sala.puntos2 || 0);
          if (!maxPts) return null;
          const pct = maxPts <= 3 ? 25 : maxPts <= 7 ? 50 : maxPts <= 11 ? 75 : 100;
          return (
            <div style={{ width: 52, height: 4, borderRadius: 2, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
              <div style={{ width: `${pct}%`, height: "100%", borderRadius: 2, background: "#4ade80", transition: "width 0.3s" }} />
            </div>
          );
        })()}
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#4ade80", boxShadow: "0 0 6px #4ade80" }} />
          <span style={{ fontSize: 11, color: "#4ade80", fontWeight: 700 }}>Jugando</span>
        </div>
      </div>
    </div>
  );
}

function CardTorneo({ torneo, onUnirse, uniendose, perfil, yaInscripto, user, onCancelar, cancelando }) {
  const cargando = uniendose === `torneo-${torneo.id}`;
  return (
    <div style={{
      background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f",
      borderRadius: 14, padding: "14px 18px",
      display: "flex", alignItems: "center", gap: 14,
    }}>
      <div style={{ fontSize: 28, flexShrink: 0, lineHeight: 1 }}>🏆</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 900, color: "#fbbf24", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {torneo.nombre}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "#4ade80", fontWeight: 700 }}>
            {(torneo.premio || 0) > 0 ? `${formatPesos(torneo.premio)} pozo` : "Sin pozo"}
          </span>
          <span style={{ width: 3, height: 3, borderRadius: "50%", background: "#4ade80", display: "inline-block" }} />
          <span style={{ fontSize: 11, color: "#4ade80" }}>{torneo.jugadores_actuales}/{torneo.max_jugadores} jugadores</span>
        </div>
      </div>
      <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <div style={{ width: 28, height: 28, borderRadius: "50%", border: "1px solid #2d6a4f", background: "rgba(0,0,0,0.3)", color: "#ffffff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {torneo.puntos}
        </div>
        <button
          onClick={() => !yaInscripto && !cargando && onUnirse(torneo)}
          disabled={yaInscripto || cargando}
          style={{
            padding: "9px 18px", borderRadius: 10,
            cursor: (yaInscripto || cargando) ? "not-allowed" : "pointer",
            background: yaInscripto ? "rgba(251,191,36,0.1)" : "linear-gradient(135deg,#1a472a,#2d6a4f)",
            border: yaInscripto ? "1px solid #fbbf24" : "1px solid #4ade80",
            color: yaInscripto ? "#fbbf24" : "#4ade80",
            fontFamily: "'Lato',sans-serif", fontSize: 13, fontWeight: 700,
            opacity: cargando ? 0.5 : 1, transition: "opacity 0.15s",
          }}
        >
          {cargando ? "..." : yaInscripto ? "Anotado ✓" : "Unirse"}
        </button>
        {torneo.creado_por === user.id && torneo.estado === "abierto" && (
          <button
            onClick={() => !cancelando && onCancelar(torneo)}
            disabled={cancelando}
            style={{
              padding: "5px 11px", borderRadius: 8,
              cursor: cancelando ? "not-allowed" : "pointer",
              background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.35)",
              color: "#f87171", fontFamily: "'Lato',sans-serif", fontSize: 11, fontWeight: 700,
              opacity: cancelando ? 0.5 : 1, transition: "opacity 0.15s",
            }}
          >
            {cancelando ? "..." : "Cancelar"}
          </button>
        )}
      </div>
    </div>
  );
}

function CardMiSala({ sala, onEliminar, eliminando }) {
  return (
    <div style={{
      background: "rgba(251,191,36,0.05)", border: "1px solid rgba(251,191,36,0.35)",
      borderRadius: 14, padding: "13px 18px",
      display: "flex", alignItems: "center", gap: 12,
    }}>
      <img src={sala.jugador1_avatar && sala.jugador1_avatar.startsWith("/avatars/") ? sala.jugador1_avatar : "/avatars/avatar_01.png"} alt="" style={{ width:36, height:36, borderRadius:"50%", objectFit:"cover", flexShrink:0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: "#fbbf24" }}>Tu sala abierta</div>
        <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 2 }}>
          Código: <span style={{ color: "#fbbf24", letterSpacing: 1 }}>{sala.codigo}</span>
        </div>
        <TagsPts sala={sala} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#fbbf24", boxShadow: "0 0 6px #fbbf24" }} />
          <span style={{ fontSize: 11, color: "#fbbf24" }}>Esperando...</span>
        </div>
        <button
          onClick={() => !eliminando && onEliminar(sala)}
          disabled={eliminando}
          style={{
            padding: "5px 11px", borderRadius: 8,
            cursor: eliminando ? "not-allowed" : "pointer",
            background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.35)",
            color: "#f87171", fontFamily: "'Lato',sans-serif", fontSize: 11, fontWeight: 700,
            opacity: eliminando ? 0.5 : 1, transition: "opacity 0.15s",
          }}
        >
          {eliminando ? "..." : "Eliminar"}
        </button>
      </div>
    </div>
  );
}

const wrapperStyle = {
  minHeight: "100dvh",
  background: "radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",
  fontFamily: "'Lato', sans-serif", color: "#e2f5e9",
};

const headerStyle = {
  display: "flex", alignItems: "center", gap: 12, padding: "14px 16px",
  borderBottom: "1px solid rgba(45,106,79,0.4)",
  position: "sticky", top: 0,
  background: "rgba(5,15,8,0.96)", backdropFilter: "blur(8px)", zIndex: 10,
};

const btnVolverStyle = {
  background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 8,
  padding: "7px 13px", color: "#4ade80", fontSize: 13, cursor: "pointer",
  fontFamily: "'Lato',sans-serif", display: "flex", alignItems: "center", gap: 6,
};

const IconVolver = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5M12 5l-7 7 7 7"/>
  </svg>
);

export default function Lobby({ user, perfil, onPerfilActualizado, onJugarIA, onUnirse, onPartidaIniciada, onVolver, avisoLobby, onAvisoLobbyMostrado }) {
  const [salas, setSalas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [torneosAbiertos, setTorneosAbiertos] = useState([]);
  const [simuladas, setSimuladas] = useState(() => generarPartidasSimuladas());
  const [marketingActivo, setMarketingActivo] = useState(true);
  const [marketingCantidad, setMarketingCantidad] = useState(5);

  useEffect(() => {
    const intervalo = setInterval(() => setSimuladas(generarPartidasSimuladas()), 30 * 60 * 1000);
    return () => clearInterval(intervalo);
  }, []);

  useEffect(() => {
    async function cargarMarketing() {
      const [{ data: da }, { data: dc }] = await Promise.all([
        supabase.from("configuracion").select("valor").eq("clave", "marketing_activo").maybeSingle(),
        supabase.from("configuracion").select("valor").eq("clave", "marketing_cantidad").maybeSingle(),
      ]);
      if (da?.valor != null) setMarketingActivo(da.valor === "true");
      if (dc?.valor != null) setMarketingCantidad(Number(dc.valor) || 5);
    }
    cargarMarketing();
    return suscribirCanal(
      "marketing-config-lobby",
      (canal) => canal.on("postgres_changes", { event: "*", schema: "public", table: "configuracion" }, ({ new: row }) => {
        if (row?.clave === "marketing_activo")  setMarketingActivo(row.valor === "true");
        if (row?.clave === "marketing_cantidad") setMarketingCantidad(Number(row.valor) || 5);
      }),
      cargarMarketing
    );
  }, []);
  const [uniendose, setUniendose] = useState(null);
  const [cancelandoTorneo, setCancelandoTorneo] = useState(null);
  const [errorTorneo, setErrorTorneo] = useState("");
  const [aviso, setAviso] = useState("");
  const [pantalla, setPantalla] = useState("lobby");

  // Datos del formulario de creación
  const [apuestaCrear, setApuestaCrear] = useState(0);
  const [puntosCrear, setPuntosCrear] = useState(15);
  const [esTorneoCrear, setEsTorneoCrear] = useState(false);
  const [cantJugadoresCrear, setCantJugadoresCrear] = useState(4);
  const [rakePct, setRakePct] = useState(5);
  const [rakeTorneoPct, setRakeTorneoPct] = useState(6);
  const [creandoSala, setCreandoSala] = useState(false);
  const [errorCrear, setErrorCrear] = useState("");

  // Sala creada por este usuario en esta sesión
  const [miCodigoSala, setMiCodigoSala] = useState(null);
  const [eliminandoSala, setEliminandoSala] = useState(false);
  const [confirmarSalida, setConfirmarSalida] = useState(null); // null o { accion }: salida del Lobby pendiente de confirmar
  const navegandoRef = useRef(false);
  const canalRef = useRef(null);
  const salaAbiertaRef = useRef(null);
  const timerSalaRef = useRef(null);
  const cargandoRef = useRef(false);
  const reconexionLobbyTimerRef = useRef(null);

  useEffect(() => {
    // Freno de frecuencia: como máximo una llamada cada MS_FRENO; si llega otra antes, queda UNA sola pendiente
    // para cuando se cumpla el plazo (las que lleguen mientras hay una pendiente se descartan).
    const MS_FRENO = 2000;
    function crearFreno(fn) {
      let ultima = 0;
      let timer = null;
      return {
        llamar() {
          const falta = MS_FRENO - (Date.now() - ultima);
          if (falta <= 0) {
            ultima = Date.now();
            fn();
          } else if (!timer) {
            timer = setTimeout(() => { timer = null; ultima = Date.now(); fn(); }, falta);
          }
        },
        cancelar() { if (timer) { clearTimeout(timer); timer = null; } },
      };
    }
    const frenoCargar = crearFreno(() => {
      // Si hay una carga en vuelo no se descarta: se reprograma para no perder el último cambio
      if (cargandoRef.current) { frenoCargar.llamar(); return; }
      cargar();
    });
    const frenoTorneos = crearFreno(() => { cargarTorneos(); });
    frenoCargar.llamar();
    frenoTorneos.llamar();
    const disparar = frenoCargar.llamar;
    const dispararTorneos = frenoTorneos.llamar;
    // "montado" se apaga en el cleanup ANTES de desmontar el canal activo, para que un
    // CLOSED disparado por ese removeChannel del unmount no programe un reintento después
    // de que el efecto ya se limpió (canal huérfano que nadie volvería a remover).
    let montado = true;
    let intentosCanalLobby = 0; // no se reinicia al recrear el canal; vuelve a 0 con SUBSCRIBED

    function crearCanalLobby() {
      // "vigente" se apaga ANTES de llamar removeChannel() en el reintento, para que
      // un CLOSED disparado por ese mismo removeChannel (sea sync o async) no reprograme
      // otro reintento ni termine removiendo el canal nuevo recién creado.
      let vigente = true;
      const canal = supabase.channel("truco-lobby")
        .on("postgres_changes", { event: "*", schema: "public", table: "torneos" }, dispararTorneos)
        // Las salas (partidas) avisan por broadcast desde un trigger del servidor cuando se crean, se borran o cambian de estado
        .on("broadcast", { event: "sala_actualizada" }, disparar)
        .subscribe((status) => {
          if (!vigente || !montado) return;
          if (status === "SUBSCRIBED") { intentosCanalLobby = 0; return; }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            console.warn("[Realtime] Canal caído:", status);
            if (reconexionLobbyTimerRef.current) return; // ya hay un reintento programado
            reconexionLobbyTimerRef.current = setTimeout(() => {
              reconexionLobbyTimerRef.current = null;
              vigente = false;
              supabase.removeChannel(canal);
              canalRef.current = crearCanalLobby();
            }, esperaReintento(intentosCanalLobby++));
          }
        });
      return canal;
    }

    canalRef.current = crearCanalLobby();

    // Red de seguridad: al volver a la pestaña, refetch manual sin depender del canal
    function onVisible() {
      if (!document.hidden) cargar();
    }
    document.addEventListener("visibilitychange", onVisible);

    // Red de seguridad por polling: Supabase Realtime no reproduce eventos perdidos
    // durante una desconexión, así que ni el canal ni su reconexión garantizan que
    // el creador se entere de que un rival se unió. Mientras haya una sala propia
    // esperando, refetch cada 5s sin depender en absoluto del estado del canal.
    const pollingSalaPropia = setInterval(() => {
      if (salaAbiertaRef.current) disparar();
    }, 5000);

    // Refresco periódico de la lista (la barra de progreso de las partidas en juego ya no llega por eventos)
    const refrescoLista = setInterval(() => {
      if (!document.hidden) disparar();
    }, 20000);

    return () => {
      montado = false;
      if (reconexionLobbyTimerRef.current) clearTimeout(reconexionLobbyTimerRef.current);
      clearInterval(pollingSalaPropia);
      clearInterval(refrescoLista);
      frenoCargar.cancelar();
      frenoTorneos.cancelar();
      document.removeEventListener("visibilitychange", onVisible);
      if (canalRef.current) supabase.removeChannel(canalRef.current);
      canalRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (pantalla !== "crear") return;
    supabase.from("configuracion").select("valor").eq("clave", "rake_porcentaje").single()
      .then(({ data }) => { if (data?.valor) setRakePct(parseFloat(data.valor)); });
  }, [pantalla]);

  useEffect(() => {
    if (pantalla !== "crear") return;
    supabase.from("configuracion").select("valor").eq("clave", "rake_torneo_porcentaje").single()
      .then(({ data }) => { if (data?.valor) setRakeTorneoPct(parseFloat(data.valor)); });
  }, [pantalla]);

  // Detecta cuando la sala abierta obtiene un contrincante y empieza la partida
  useEffect(() => {
    if (!miCodigoSala) {
      // Restaurar miCodigoSala si el usuario ya tenía una sala abierta al entrar
      const existente = salas.find(s => s.estado === "esperando" && s.jugador1_id === user.id);
      if (existente) setMiCodigoSala(existente.codigo);
      return;
    }
    if (navegandoRef.current) return;
    const iniciada = salas.find(s => s.codigo === miCodigoSala && s.estado === "jugando");
    if (iniciada) {
      navegandoRef.current = true;
      salaAbiertaRef.current = null; // partida iniciada, no cancelar en unmount
      onPartidaIniciada(miCodigoSala);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salas, miCodigoSala]);

  // Sincroniza salaAbiertaRef con la sala abierta actual
  useEffect(() => {
    if (!miCodigoSala) { salaAbiertaRef.current = null; return; }
    const sala = salas.find(s => s.codigo === miCodigoSala);
    if (sala?.estado === "esperando") {
      salaAbiertaRef.current = { codigo: sala.codigo, apuesta: sala.apuesta || 0 };
    } else {
      salaAbiertaRef.current = null;
    }
  }, [miCodigoSala, salas]);

  // Auto-cancelar sala después de 30 minutos sin rival
  useEffect(() => {
    if (timerSalaRef.current) { clearTimeout(timerSalaRef.current); timerSalaRef.current = null; }
    if (!miCodigoSala) return;
    timerSalaRef.current = setTimeout(async () => {
      const info = salaAbiertaRef.current;
      if (!info) return;
      const cancelada = await cancelarSalaConReembolso(info.codigo);
      if (!cancelada) return;
      setMiCodigoSala(null);
      cargar();
      canalRef.current?.send({ type: "broadcast", event: "sala_actualizada", payload: {} });
    }, 30 * 60 * 1000);
    return () => { if (timerSalaRef.current) { clearTimeout(timerSalaRef.current); timerSalaRef.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [miCodigoSala]);

  // Cancelar sala abierta si el usuario abandona el lobby sin unirse a partida
  useEffect(() => {
    return () => {
      if (navegandoRef.current) return;
      const info = salaAbiertaRef.current;
      if (!info) return;
      supabase.rpc("cancelar_sala", { p_codigo: info.codigo }).then(({ error }) => {
        if (error) console.error("cancelar_sala (cleanup):", error);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aviso que llega desde App (p. ej. la sala a la que quería unirme ya no estaba disponible): se muestra ~4 s y se refresca la lista
  useEffect(() => {
    if (!avisoLobby) return;
    setAviso(avisoLobby);
    if (onAvisoLobbyMostrado) onAvisoLobbyMostrado();
    cargar();
    // Sin cleanup a propósito: App limpia avisoLobby enseguida y eso volvería a correr el efecto cancelando este timer
    setTimeout(() => setAviso(""), 4000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisoLobby]);

  async function cargarTorneos() {
    const { data: torneos } = await supabase
      .from("torneos")
      .select("id, nombre, estado, max_jugadores, jugadores_actuales, entrada, premio, puntos, creado_por")
      .eq("estado", "abierto")
      .order("id", { ascending: false })
      .limit(50);

    if (!torneos || torneos.length === 0) { setTorneosAbiertos([]); return; }

    const { data: inscripciones } = await supabase
      .from("torneo_jugadores")
      .select("torneo_id")
      .eq("jugador_id", user.id)
      .in("torneo_id", torneos.map(t => t.id));

    const inscriptoEn = new Set((inscripciones || []).map(i => i.torneo_id));
    setTorneosAbiertos(torneos.map(t => ({ ...t, yaInscripto: inscriptoEn.has(t.id) })));
  }

  async function cargar() {
    cargandoRef.current = true;
    const { data: rawSalas } = await supabase
      .from("partidas")
      .select("id, codigo, estado, jugador1_id, jugador1_nombre, jugador1_avatar, jugador2_id, jugador2_nombre, jugador2_avatar, apuesta, puntos, puntos1, puntos2, es_torneo")
      .in("estado", ["esperando", "jugando"])
      .not("jugador1_id", "is", null)
      .order("id", { ascending: false })
      .limit(50);

    // Deduplicar por id y filtrar jugando sin segundo jugador
    const unicas = Array.from(new Map((rawSalas || []).map(s => [s.id, s])).values());
    const salas = unicas.filter(s =>
      s.estado === "esperando" || (s.estado === "jugando" && s.jugador2_id)
    );

    // Enriquecer con nombres/avatares reales desde perfiles
    const ids = [...new Set(salas.flatMap(s => [s.jugador1_id, s.jugador2_id].filter(Boolean)))];
    if (ids.length > 0) {
      const { data: perfiles } = await supabase
        .from("perfiles_publicos")
        .select("usuario_id, nombre, avatar")
        .in("usuario_id", ids);
      if (perfiles?.length) {
        const mapa = Object.fromEntries(perfiles.map(p => [p.usuario_id, p]));
        const enriquecidas = salas.map(s => ({
          ...s,
          jugador1_nombre: mapa[s.jugador1_id]?.nombre || s.jugador1_nombre || "Jugador",
          jugador1_avatar: avatarSrc(mapa[s.jugador1_id]?.avatar || s.jugador1_avatar),
          jugador2_nombre: s.jugador2_id ? (mapa[s.jugador2_id]?.nombre || s.jugador2_nombre || "Jugador") : null,
          jugador2_avatar: s.jugador2_id ? avatarSrc(mapa[s.jugador2_id]?.avatar || s.jugador2_avatar) : null,
        }));
        setSalas(enriquecidas);
        setCargando(false);
        cargandoRef.current = false;
        return;
      }
    }
    setSalas(salas);
    setCargando(false);
    cargandoRef.current = false;
  }

  // Devuelve true si la sala quedó cancelada (o ya no existe); false si ya no estaba esperando (p. ej. el rival se unió justo)
  async function cancelarSalaConReembolso(codigo) {
    const { data, error } = await supabase.rpc("cancelar_sala", { p_codigo: codigo });
    if (error) { console.error("cancelar_sala:", error); return false; }
    if (!data?.cancelada) {
      if (data?.estado === "inexistente") return true; // la sala ya no existe: mismo resultado que cancelarla
      cargar();
      return false;
    }
    return true;
  }

  async function crearSalaPublica() {
    setErrorCrear("");
    setCreandoSala(true);

    if (esTorneoCrear) {
      const { error } = await crearTorneoApi({
        user, perfil,
        nombre: `Torneo de ${perfil?.nombre || "Jugador"}`,
        maxJugadores: cantJugadoresCrear,
        entrada: apuestaCrear,
        puntos: puntosCrear,
      });
      setCreandoSala(false);
      if (error) { setErrorCrear(error); return; }
      setPantalla("lobby");
      cargarTorneos();
      const { data: fresh } = await supabase.from("perfiles").select("saldo").eq("usuario_id", user.id).single();
      if (fresh) onPerfilActualizado(p => ({ ...p, saldo: fresh.saldo }));
      return;
    }

    // 0. Verificar que el usuario no tenga ya una partida activa
    if (await tienePartidaActiva(user.id)) {
      setErrorCrear("Ya tenés una partida activa. Finalizala antes de crear una nueva.");
      setCreandoSala(false);
      return;
    }
    // 1. El servidor valida, descuenta la apuesta, anota la transacción y crea la sala
    const mazo = mezclarLobby(MAZO_LOBBY);
    const mano1 = mazo.slice(0, 3);
    const mano2 = mazo.slice(3, 6);
    const { data, error: err } = await supabase.rpc("crear_sala", {
      p_apuesta: apuestaCrear,
      p_puntos: puntosCrear,
      p_mano1: JSON.stringify(mano1),
      p_mano2: JSON.stringify(mano2),
      p_avatar: avatarSrc(perfil?.avatar),
    });
    if (err || !data?.codigo) {
      setErrorCrear(err?.message || "Error al crear la sala");
      setCreandoSala(false);
      return;
    }
    const cod = data.codigo;
    setMiCodigoSala(cod);
    localStorage.setItem(`truco_partida_${user.id}`, cod);
    setCreandoSala(false);
    setPantalla("lobby");
    cargar();
    canalRef.current?.send({ type: "broadcast", event: "sala_actualizada", payload: {} });
  }

  async function eliminarSala(sala) {
    setEliminandoSala(true);
    const cancelada = await cancelarSalaConReembolso(sala.codigo);
    if (cancelada) setMiCodigoSala(null);
    setEliminandoSala(false);
    cargar();
    canalRef.current?.send({ type: "broadcast", event: "sala_actualizada", payload: {} });
  }

  function unirse(codigo) {
    setUniendose(codigo);
    onUnirse(codigo);
  }

  async function unirseTorneo(torneo) {
    setErrorTorneo("");
    setUniendose(`torneo-${torneo.id}`);
    const { error } = await unirseATorneoApi({ user, perfil, torneo });
    setUniendose(null);
    if (error) { setErrorTorneo(error); return; }
    cargarTorneos();
    const { data: fresh } = await supabase.from("perfiles").select("saldo").eq("usuario_id", user.id).single();
    if (fresh) onPerfilActualizado(p => ({ ...p, saldo: fresh.saldo }));
  }

  async function jugarContraIA() {
    if (await tienePartidaActiva(user.id)) {
      setErrorTorneo("Ya tenés una partida activa. Finalizala antes de jugar contra la IA.");
      return;
    }
    onJugarIA();
  }

  async function cancelarTorneo(torneo) {
    if (!window.confirm("¿Cancelar el torneo? Se reembolsará a todos los inscriptos.")) return;
    setErrorTorneo("");
    setCancelandoTorneo(torneo.id);
    const { error } = await supabase.rpc("cancelar_torneo", { p_torneo_id: torneo.id });
    setCancelandoTorneo(null);
    if (error) { setErrorTorneo(error.message || "Error al cancelar el torneo."); return; }
    cargarTorneos();
  }

  const mySala = salas.find(s => s.estado === "esperando" && s.jugador1_id === user.id);
  const disponibles = salas.filter(s => s.estado === "esperando" && s.jugador1_id !== user.id);
  const jugando = salas.filter(s => s.estado === "jugando");
  // Mezclar partidas reales jugando con simuladas (controlado por config de admin)
  const simuladasVisibles = marketingActivo ? simuladas.slice(0, marketingCantidad) : [];
  const jugandoTotal = mezclarLobby([...jugando, ...simuladasVisibles]);
  const lista = [...disponibles, ...jugandoTotal];

  // Salida del Lobby iniciada por el usuario: si tiene una sala propia esperando rival, pide confirmación antes.
  // La cancelación y el reembolso los sigue haciendo el cleanup de desmontaje (no se duplican acá).
  function intentarSalir(accion) {
    if (mySala) setConfirmarSalida({ accion });
    else accion();
  }

  // Si la sala se llena o se cancela con el cartel abierto, se cierra solo
  useEffect(() => {
    if (confirmarSalida && !mySala) setConfirmarSalida(null);
  }, [confirmarSalida, mySala]);

  if (pantalla === "crear") {
    const pot = apuestaCrear * 2;
    const rakeAmount = apuestaCrear > 0 ? Math.round(pot * rakePct / 100 * 100) / 100 : 0;
    const premio = pot - rakeAmount;

    return (
      <div style={wrapperStyle}>
        <div style={headerStyle}>
          <button onClick={() => setPantalla("lobby")} style={btnVolverStyle}>
            <IconVolver />
            Volver
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 9, color: "#4ade80", letterSpacing: 3, textTransform: "uppercase" }}>Truco Online</div>
            <div style={{ fontSize: 18, color: "#fbbf24", fontWeight: 900 }}>Crear sala pública</div>
          </div>
        </div>

        <div style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 48px", display: "flex", flexDirection: "column", gap: 14 }}>

          <div style={{ background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 14, padding: "16px 18px" }}>
            <div style={{ fontSize: 10, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Monto de apuesta</div>
            <select
              value={apuestaCrear}
              onChange={e => setApuestaCrear(Number(e.target.value))}
              style={{
                width: "100%", background: "#0a2414", border: "1px solid #2d6a4f", borderRadius: 8,
                color: "#e2f5e9", padding: "10px 12px", fontSize: 15, fontFamily: "'Lato',sans-serif",
                cursor: "pointer", outline: "none",
              }}
            >
              {OPCIONES_APUESTA.map(o => (
                <option key={o.value} value={o.value} style={{ background: "#0a2414" }}>{o.label}</option>
              ))}
            </select>
          </div>

          <div style={{ background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 14, padding: "16px 18px" }}>
            <div style={{ fontSize: 10, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Puntos para ganar</div>
            <div style={{ display: "flex", gap: 10 }}>
              {[15, 30].map(pts => (
                <button
                  key={pts}
                  onClick={() => setPuntosCrear(pts)}
                  style={{
                    flex: 1, padding: "10px", borderRadius: 10, cursor: "pointer",
                    background: puntosCrear === pts ? "rgba(74,222,128,0.12)" : "rgba(0,0,0,0.3)",
                    border: puntosCrear === pts ? "1.5px solid #4ade80" : "1px solid rgba(45,106,79,0.4)",
                    color: puntosCrear === pts ? "#4ade80" : "#6b7280",
                    fontFamily: "'Lato',sans-serif", fontSize: 15, fontWeight: puntosCrear === pts ? 900 : 400,
                    transition: "all 0.15s",
                  }}
                >
                  {pts} puntos
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 14, padding: "16px 18px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 10, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 3 }}>Torneo</div>
                <div style={{ fontSize: 12, color: "#6b7280" }}>Crear un torneo en vez de una partida 1vs1</div>
              </div>
              <button
                onClick={() => setEsTorneoCrear(v => !v)}
                style={{
                  width: 52, height: 28, borderRadius: 14, cursor: "pointer",
                  background: esTorneoCrear ? "rgba(251,191,36,0.15)" : "rgba(0,0,0,0.5)",
                  border: esTorneoCrear ? "1.5px solid #fbbf24" : "1px solid rgba(45,106,79,0.4)",
                  position: "relative", transition: "all 0.2s", flexShrink: 0,
                }}
              >
                <div style={{
                  width: 20, height: 20, borderRadius: "50%",
                  background: esTorneoCrear ? "#fbbf24" : "#374151",
                  position: "absolute", top: 3, left: esTorneoCrear ? 27 : 3,
                  transition: "left 0.2s",
                }} />
              </button>
            </div>
          </div>

          {esTorneoCrear && (
            <div style={{ background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 14, padding: "16px 18px" }}>
              <div style={{ fontSize: 10, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Cantidad de jugadores</div>
              <div style={{ display: "flex", gap: 10 }}>
                {[4, 8].map(n => (
                  <button
                    key={n}
                    onClick={() => setCantJugadoresCrear(n)}
                    style={{
                      flex: 1, padding: "10px", borderRadius: 10, cursor: "pointer",
                      background: cantJugadoresCrear === n ? "rgba(251,191,36,0.12)" : "rgba(0,0,0,0.3)",
                      border: cantJugadoresCrear === n ? "1.5px solid #fbbf24" : "1px solid rgba(45,106,79,0.4)",
                      color: cantJugadoresCrear === n ? "#fbbf24" : "#6b7280",
                      fontFamily: "'Lato',sans-serif", fontSize: 15, fontWeight: cantJugadoresCrear === n ? 900 : 400,
                      transition: "all 0.15s",
                    }}
                  >
                    {n} jugadores
                  </button>
                ))}
              </div>
            </div>
          )}

          {esTorneoCrear ? (
            <div style={{ background: "rgba(251,191,36,0.06)", border: "1px solid rgba(251,191,36,0.25)", borderRadius: 12, padding: "12px 14px", fontSize: 13, color: "#fbbf24", lineHeight: 1.7 }}>
              Premio {formatPesos(apuestaCrear * cantJugadoresCrear)}. Jugarás a {puntosCrear} puntos. Comisión {rakeTorneoPct}% del total.
            </div>
          ) : apuestaCrear > 0 ? (
            <div style={{ background: "rgba(74,222,128,0.04)", border: "1px solid rgba(74,222,128,0.2)", borderRadius: 12, padding: "12px 14px", fontSize: 13, color: "#4ade80", lineHeight: 1.7 }}>
              <span style={{ fontWeight: 700 }}>Apostando {formatPesos(apuestaCrear)}</span>
              {" · "}Comisión {rakePct}%: −{formatPesos(rakeAmount)}
              {" · "}Si ganás recibís{" "}
              <span style={{ fontWeight: 700, color: "#fbbf24" }}>{formatPesos(premio)}</span>
            </div>
          ) : (
            <div style={{ background: "rgba(74,222,128,0.04)", border: "1px solid rgba(74,222,128,0.12)", borderRadius: 12, padding: "12px 14px", fontSize: 13, color: "#6b9", lineHeight: 1.7 }}>
              Partida gratuita · Sin apuesta ni comisión
            </div>
          )}

          {errorCrear && (
            <div style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.3)", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#f87171" }}>
              {errorCrear}
            </div>
          )}

          <button
            onClick={crearSalaPublica}
            disabled={creandoSala}
            style={{
              width: "100%", padding: "15px", borderRadius: 12,
              cursor: creandoSala ? "not-allowed" : "pointer",
              background: "rgba(167,139,250,0.07)", border: "1.5px solid rgba(167,139,250,0.5)",
              color: "#a78bfa", fontFamily: "'Lato',sans-serif", fontSize: 15, fontWeight: 900,
              opacity: creandoSala ? 0.6 : 1, transition: "opacity 0.15s",
            }}
          >
            {creandoSala ? "Creando..." : esTorneoCrear ? "¡Crear torneo!" : "+ Crear sala"}
          </button>

        </div>
      </div>
    );
  }

  return (
    <div style={wrapperStyle}>

      <div style={headerStyle}>
        <button onClick={() => intentarSalir(onVolver)} style={btnVolverStyle}>
          <IconVolver />
          Volver
        </button>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9, color: "#4ade80", letterSpacing: 3, textTransform: "uppercase" }}>Truco Online</div>
          <div style={{ fontSize: 18, color: "#fbbf24", fontWeight: 900 }}>Buscando partida</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#4ade80", boxShadow: "0 0 8px #4ade80" }} />
          <span style={{ fontSize: 11, color: "#4ade80" }}>En vivo</span>
        </div>
      </div>

      <div style={{ maxWidth: 480, margin: "0 auto", padding: "14px 16px 48px", display: "flex", flexDirection: "column", gap: 8 }}>

        {!cargando && !mySala && (
          <button
            onClick={() => setPantalla("crear")}
            style={{
              width: "100%", padding: "18px", borderRadius: 14, cursor: "pointer",
              background: "rgba(167,139,250,0.07)", border: "1px solid rgba(167,139,250,0.4)",
              color: "#ffffff", fontFamily: "'Lato',sans-serif", fontSize: 17, fontWeight: 800,
            }}
          >
            + Crear sala pública
          </button>
        )}

        <CardIA onJugar={jugarContraIA} />

        {mySala && (
          <CardMiSala sala={mySala} onEliminar={eliminarSala} eliminando={eliminandoSala} />
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0", marginTop: 2 }}>
          <div style={{ flex: 1, height: 1, background: "rgba(45,106,79,0.3)" }} />
          <span style={{ fontSize: 11, color: "#9ca3af", whiteSpace: "nowrap" }}>
            {cargando
              ? "Cargando..."
              : `${disponibles.length} disponible${disponibles.length !== 1 ? "s" : ""} · ${jugandoTotal.length} jugando`}
          </span>
          <div style={{ flex: 1, height: 1, background: "rgba(45,106,79,0.3)" }} />
        </div>

        {cargando && (
          <div style={{ textAlign: "center", padding: "32px 0", color: "#4ade80", fontSize: 13 }}>
            Buscando jugadores...
          </div>
        )}

        {!cargando && disponibles.length === 0 && jugando.length === 0 && simuladasVisibles.length === 0 && (
          <div style={{ textAlign: "center", padding: "28px 0" }}>
            <div style={{ fontSize: 36, marginBottom: 10 }}>🃏</div>
            <div style={{ fontSize: 14, color: "#e2f5e9" }}>No hay jugadores disponibles</div>
            <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>¡Sé el primero en abrir una sala!</div>
          </div>
        )}

        {lista.map(s =>
          s.estado === "esperando"
            ? <CardEsperando key={s.id} sala={s} onUnirse={(cod) => intentarSalir(() => unirse(cod))} uniendose={uniendose} perfil={perfil} />
            : <CardJugando key={s.id} sala={s} />
        )}

        {aviso && (
          <div style={{ background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.35)", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#fbbf24" }}>
            {aviso}
          </div>
        )}

        {errorTorneo && (
          <div style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.3)", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#f87171" }}>
            {errorTorneo}
          </div>
        )}

        {torneosAbiertos.map(t =>
          <CardTorneo
            key={`torneo-${t.id}`}
            torneo={t}
            onUnirse={unirseTorneo}
            uniendose={uniendose}
            perfil={perfil}
            yaInscripto={t.yaInscripto}
            user={user}
            onCancelar={cancelarTorneo}
            cancelando={cancelandoTorneo === t.id}
          />
        )}

      </div>

      {confirmarSalida && mySala && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: 16 }}>
          <div style={{ background: "radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)", border: "1px solid rgba(251,191,36,0.45)", borderRadius: 20, padding: "28px 24px", maxWidth: 320, width: "100%", textAlign: "center", fontFamily: "'Lato',sans-serif" }}>
            <div style={{ fontSize: 44, marginBottom: 10 }}>🚪</div>
            <div style={{ fontSize: 15, color: "rgba(255,255,255,0.85)", marginBottom: 20, lineHeight: 1.4 }}>
              {(mySala.apuesta || 0) > 0
                ? `Tenés una sala abierta de ${formatPesos(mySala.apuesta)}. Si salís del Lobby, se cancela y se te devuelve la plata.`
                : "Si salís del Lobby, tu sala se cancela."}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                onClick={() => setConfirmarSalida(null)}
                style={{ padding: "13px", borderRadius: 10, cursor: "pointer", background: "linear-gradient(135deg,#1a472a,#2d6a4f)", border: "1px solid #4ade80", color: "#4ade80", fontFamily: "'Lato',sans-serif", fontSize: 15, fontWeight: 700 }}
              >
                Quedarme
              </button>
              <button
                onClick={() => { const { accion } = confirmarSalida; setConfirmarSalida(null); accion(); }}
                style={{ padding: "13px", borderRadius: 10, cursor: "pointer", background: "rgba(248,113,113,0.08)", border: "1px solid #f87171", color: "#f87171", fontFamily: "'Lato',sans-serif", fontSize: 15, fontWeight: 700 }}
              >
                Salir y cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
