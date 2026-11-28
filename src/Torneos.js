import { useState, useEffect, useRef } from "react";
import { supabase } from "./supabase";
import { esperaReintento } from "./reintentos";
import BracketTorneo, { normalizarBracket } from "./BracketTorneo";
import { crearTorneo as crearTorneoApi, unirseATorneo as unirseATorneoApi, salirDeTorneo as salirDeTorneoApi } from "./torneosApi";
import { soportaPush, estadoNotificaciones, activarNotificaciones, desactivarNotificaciones, esAppInstalada, esCelular } from "./notificaciones";

// Soporta los dos formatos de bracket: v1 {ronda1:[...], final:{...}} y v2 {rondas:[{nombre, duelos:[...]}]}
function codigoPartidaPendiente(bracket, userId) {
  if (!bracket) return null;

  if (Array.isArray(bracket.rondas)) {
    for (const ronda of bracket.rondas) {
      const duelo = (ronda.duelos || []).find(
        d => (d.jugador1 === userId || d.jugador2 === userId) && d.codigo_partida && !d.ganador
      );
      if (duelo) return duelo.codigo_partida;
    }
    return null;
  }

  const parRonda1 = (bracket.ronda1 || []).find(p => p.jugador1 === userId || p.jugador2 === userId);
  if (parRonda1) return parRonda1.codigo_partida;
  const final = bracket.final;
  if (final && (final.jugador1 === userId || final.jugador2 === userId) && final.codigo_partida) return final.codigo_partida;
  return null;
}

export default function Torneos({ user, perfil, onVolver, onIrAPartidaTorneo, onPerfilActualizado, torneoInicialId }) {
  const [torneos, setTorneos] = useState([]);
  const [pantalla, setPantalla] = useState("lista"); // lista | crear | detalle
  const [torneoSeleccionado, setTorneoSeleccionado] = useState(null);
  const [jugadoresTorneo, setJugadoresTorneo] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [nombre, setNombre] = useState("");
  const [maxJugadores, setMaxJugadores] = useState(8);
  const [entrada, setEntrada] = useState(0);
  const channelRef = useRef(null);
  const navegadoRef = useRef(false);
  const [notifActivas, setNotifActivas] = useState(false);
  const [notifOcupado, setNotifOcupado] = useState(false);
  const [errorNotif, setErrorNotif] = useState("");
  const [mostrarAvisoInstalar, setMostrarAvisoInstalar] = useState(false);

  useEffect(() => { cargarTorneos(); }, []);

  // Nombre y avatar de los jugadores del cuadro (perfiles_publicos): se piden solo los que todavía no se tienen
  const [perfilesTorneo, setPerfilesTorneo] = useState({});
  const perfilesTorneoRef = useRef({});
  perfilesTorneoRef.current = perfilesTorneo;
  useEffect(() => {
    const ids = new Set(jugadoresTorneo.map(j => j.jugador_id).filter(Boolean));
    const rondas = normalizarBracket(torneoSeleccionado?.bracket) || [];
    rondas.forEach(r => r.duelos.forEach(d => { [d.jugador1, d.jugador2, d.ganador].forEach(id => { if (id) ids.add(id); }); }));
    const faltan = [...ids].filter(id => !perfilesTorneoRef.current[id]);
    if (faltan.length === 0) return;
    let vivo = true;
    supabase.from("perfiles_publicos").select("usuario_id, nombre, avatar").in("usuario_id", faltan)
      .then(({ data }) => {
        if (!vivo || !data) return;
        setPerfilesTorneo(prev => ({ ...prev, ...Object.fromEntries(data.map(p => [p.usuario_id, p])) }));
      });
    return () => { vivo = false; };
  }, [jugadoresTorneo, torneoSeleccionado?.bracket]);

  useEffect(() => {
    let vivo = true;
    estadoNotificaciones().then(v => { if (vivo) setNotifActivas(v); });
    return () => { vivo = false; };
  }, []);

  async function intentarActivarNotif() {
    if (!soportaPush()) { setErrorNotif("Este navegador no soporta notificaciones."); return; }
    setNotifOcupado(true);
    const r = await activarNotificaciones(user.id);
    if (r.ok) setNotifActivas(true); else setErrorNotif(r.error);
    setNotifOcupado(false);
  }

  async function toggleNotif() {
    if (notifOcupado) return;
    setErrorNotif("");
    if (notifActivas) {
      setNotifOcupado(true);
      const r = await desactivarNotificaciones(user.id);
      if (r.ok) setNotifActivas(false); else setErrorNotif(r.error);
      setNotifOcupado(false);
      return;
    }
    if (esCelular() && !esAppInstalada()) { setMostrarAvisoInstalar(true); return; }
    await intentarActivarNotif();
  }

  async function cerrarAvisoInstalar() {
    setMostrarAvisoInstalar(false);
    if (soportaPush()) await intentarActivarNotif();
    else setErrorNotif("Cuando lo agregues, abrí el juego desde ese ícono y activá los avisos.");
  }

  useEffect(() => {
    if (!torneoInicialId) return;
    (async () => {
      const { data: torneo } = await supabase.from("torneos").select("*").eq("id", torneoInicialId).single();
      if (!torneo) return;
      setTorneoSeleccionado(torneo);
      const { data: jugadores } = await supabase.from("torneo_jugadores").select("*").eq("torneo_id", torneoInicialId).order("posicion");
      if (jugadores) setJugadoresTorneo(jugadores);
      setPantalla("detalle");
    })();
  }, [torneoInicialId]);

  useEffect(() => {
    if (!torneoSeleccionado?.id) return;
    navegadoRef.current = false;

    const torneoId = torneoSeleccionado.id;
    const MAX_REINTENTOS = 5;
    let activo = true;
    let token = null; // identifica el canal vigente; el estado de un canal reemplazado se ignora
    let timer = null;
    let intentos = 0;
    let huboCaida = false;

    function irSiHayPartida(torneo) {
      if (navegadoRef.current) return;
      if (torneo?.estado === "en_curso" && torneo.bracket) {
        const codigoPartida = codigoPartidaPendiente(torneo.bracket, user.id);
        if (codigoPartida) { navegadoRef.current = true; onIrAPartidaTorneo(codigoPartida); }
      }
    }

    // Cambio del torneo (por el canal o por una lectura): se actualiza la cabecera y el cuadro, se vuelve a leer la lista de jugadores
    function aplicarTorneo(nuevo) {
      if (nuevo?.id === torneoId) setTorneoSeleccionado(prev => (prev && prev.id === torneoId ? { ...prev, ...nuevo } : prev));
    }
    async function leerJugadores() {
      const { data } = await supabase.from("torneo_jugadores").select("*").eq("torneo_id", torneoId).order("posicion");
      if (activo && data) setJugadoresTorneo(data);
    }

    // Lectura de la base: al entrar al detalle y cada vez que el canal se reconecta (por si se perdió un evento)
    async function leerTorneo() {
      const { data } = await supabase.from("torneos").select("*").eq("id", torneoId).maybeSingle();
      if (!activo) return;
      aplicarTorneo(data);
      leerJugadores();
      irSiHayPartida(data);
    }

    function crearCanal() {
      clearTimeout(timer);
      if (channelRef.current) supabase.removeChannel(channelRef.current);
      const miToken = {};
      token = miToken;
      channelRef.current = supabase.channel(`torneo-${torneoId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "torneos", filter: `id=eq.${torneoId}` },
          (payload) => {
            if (token !== miToken) return;
            aplicarTorneo(payload.new);
            leerJugadores();
            irSiHayPartida(payload.new);
          }
        )
        .subscribe((status) => {
          if (token !== miToken) return;
          if (status === "SUBSCRIBED") {
            intentos = 0;
            if (huboCaida) { huboCaida = false; leerTorneo(); }
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            console.warn("[Realtime] Canal caído:", status);
            huboCaida = true;
            if (intentos >= MAX_REINTENTOS) return;
            const espera = esperaReintento(intentos);
            intentos++;
            clearTimeout(timer);
            timer = setTimeout(crearCanal, espera);
          }
        });
    }

    crearCanal();
    leerTorneo();

    return () => {
      activo = false;
      token = null;
      clearTimeout(timer);
      if (channelRef.current) { supabase.removeChannel(channelRef.current); channelRef.current = null; }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [torneoSeleccionado?.id]);

  async function cargarTorneos() {
    setCargando(true);
    const { data } = await supabase.from("torneos").select("*").eq("estado", "abierto").order("id", { ascending: false });
    if (data) setTorneos(data);
    setCargando(false);
  }

  async function crearTorneo() {
    const { error } = await crearTorneoApi({ user, perfil, nombre, maxJugadores, entrada });
    if (error) { alert(error); return; }
    setNombre(""); setMaxJugadores(8); setEntrada(0);
    cargarTorneos();
    setPantalla("lista");
    const { data: fresh } = await supabase.from("perfiles").select("saldo").eq("usuario_id", user.id).single();
    if (fresh) onPerfilActualizado(p => ({ ...p, saldo: fresh.saldo }));
  }

  async function unirseATorneo(torneo) {
    const { error } = await unirseATorneoApi({ user, perfil, torneo });
    if (error) { alert(error); return; }
    cargarTorneos();
    const { data } = await supabase.from("torneo_jugadores").select("*").eq("torneo_id", torneo.id).order("posicion");
    if (data) setJugadoresTorneo(data);
    const { data: fresh } = await supabase.from("perfiles").select("saldo").eq("usuario_id", user.id).single();
    if (fresh) onPerfilActualizado(p => ({ ...p, saldo: fresh.saldo }));
  }

  async function salirDelTorneo(torneo) {
    if (!window.confirm("¿Salir del torneo? Se te devolverá la entrada si la pagaste.")) return;
    const { error } = await salirDeTorneoApi({ torneo });
    if (error) { alert(error); return; }
    cargarTorneos();
    const { data } = await supabase.from("torneo_jugadores").select("*").eq("torneo_id", torneo.id).order("posicion");
    if (data) setJugadoresTorneo(data);
    const { data: fresh } = await supabase.from("perfiles").select("saldo").eq("usuario_id", user.id).single();
    if (fresh) onPerfilActualizado(p => ({ ...p, saldo: fresh.saldo }));
    if (data && data.length === 0) setPantalla("lista");
  }

  async function verDetalle(torneo) {
    setTorneoSeleccionado(torneo);
    const { data } = await supabase.from("torneo_jugadores").select("*").eq("torneo_id", torneo.id).order("posicion");
    if (data) setJugadoresTorneo(data);
    setPantalla("detalle");
  }


  if (pantalla === "crear") return (
    <div style={{ minHeight:"100vh",background:"radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"Georgia,serif",padding:20 }}>
      <div style={{ background:"rgba(0,0,0,0.5)",border:"1px solid #2d6a4f",borderRadius:16,padding:32,width:"100%",maxWidth:380 }}>
        <div style={{ fontSize:24,color:"#fbbf24",fontWeight:900,textAlign:"center",marginBottom:24 }}>🏆 Crear Torneo</div>

        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:11,color:"#4ade80",letterSpacing:2,marginBottom:6 }}>NOMBRE DEL TORNEO</div>
          <input value={nombre} onChange={e=>setNombre(e.target.value)} placeholder="Ej: Gran Torneo de Truco" style={{ width:"100%",padding:"10px 14px",borderRadius:8,border:"1px solid #2d6a4f",background:"rgba(0,0,0,0.4)",color:"#e2f5e9",fontFamily:"Georgia",fontSize:14,outline:"none",boxSizing:"border-box" }} />
        </div>

        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:11,color:"#4ade80",letterSpacing:2,marginBottom:6 }}>MÁXIMO DE JUGADORES</div>
          <select value={maxJugadores} onChange={e=>setMaxJugadores(Number(e.target.value))} style={{ width:"100%",padding:"10px 14px",borderRadius:8,border:"1px solid #2d6a4f",background:"rgba(0,0,0,0.7)",color:"#e2f5e9",fontFamily:"Georgia",fontSize:14,outline:"none" }}>
            <option value={4}>4 jugadores</option>
            <option value={8}>8 jugadores</option>
            <option value={16}>16 jugadores</option>
            <option value={32}>32 jugadores</option>
          </select>
        </div>

        <div style={{ marginBottom:24 }}>
          <div style={{ fontSize:11,color:"#4ade80",letterSpacing:2,marginBottom:6 }}>ENTRADA (fichas virtuales)</div>
          <select value={entrada} onChange={e=>setEntrada(Number(e.target.value))} style={{ width:"100%",padding:"10px 14px",borderRadius:8,border:"1px solid #2d6a4f",background:"rgba(0,0,0,0.7)",color:"#e2f5e9",fontFamily:"Georgia",fontSize:14,outline:"none" }}>
            <option value={0}>Gratis</option>
            <option value={100}>100 fichas</option>
            <option value={500}>500 fichas</option>
            <option value={1000}>1000 fichas</option>
            <option value={5000}>5000 fichas</option>
          </select>
        </div>

        {entrada > 0 && (
          <div style={{ background:"rgba(251,191,36,0.1)",border:"1px solid #fbbf24",borderRadius:8,padding:12,marginBottom:16,fontSize:12,color:"#fbbf24",textAlign:"center" }}>
            💰 Premio estimado: {entrada * maxJugadores} fichas
          </div>
        )}

        <div style={{ display:"flex",gap:8 }}>
          <button onClick={()=>setPantalla("lista")} style={{ flex:1,padding:12,borderRadius:8,background:"transparent",border:"1px solid #374151",color:"#6b7280",fontSize:14,cursor:"pointer",fontFamily:"Georgia" }}>Cancelar</button>
          <button onClick={crearTorneo} style={{ flex:2,padding:12,borderRadius:8,background:"#1a472a",border:"1px solid #4ade80",color:"#4ade80",fontSize:14,cursor:"pointer",fontFamily:"Georgia",fontWeight:700 }}>Crear Torneo</button>
        </div>
      </div>
    </div>
  );

  if (pantalla === "detalle" && torneoSeleccionado) {
    const yaInscripto = jugadoresTorneo.some(j => j.jugador_id === user.id);
    return (
    <div style={{ minHeight:"100vh",background:"radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",padding:"24px 16px",fontFamily:"Georgia,serif" }}>
      <div style={{ maxWidth:500,margin:"0 auto" }}>
        <button onClick={()=>setPantalla("lista")} style={{ background:"transparent",border:"none",color:"#4ade80",fontSize:14,cursor:"pointer",marginBottom:16 }}>← Volver</button>

        <div style={{ textAlign:"center",marginBottom:24 }}>
          <div style={{ fontSize:22,color:"#fbbf24",fontWeight:900 }}>{torneoSeleccionado.nombre}</div>
          <div style={{ fontSize:12,color:"#6b9",marginTop:4 }}>
            {torneoSeleccionado.jugadores_actuales}/{torneoSeleccionado.max_jugadores} jugadores
          </div>
          {torneoSeleccionado.entrada > 0 && (
            <div style={{ fontSize:14,color:"#fbbf24",marginTop:8 }}>💰 Premio: {torneoSeleccionado.premio} fichas</div>
          )}
          {torneoSeleccionado.entrada === 0 && (
            <div style={{ fontSize:14,color:"#4ade80",marginTop:8 }}>🎮 Torneo gratuito</div>
          )}
        </div>

        {torneoSeleccionado.bracket && (
          <BracketTorneo bracket={torneoSeleccionado.bracket} jugadores={jugadoresTorneo} perfiles={perfilesTorneo} userId={user.id} />
        )}

        <div style={{ background:"rgba(0,0,0,0.4)",border:"1px solid #2d6a4f",borderRadius:12,padding:16,marginBottom:16 }}>
          <div style={{ fontSize:11,color:"#4ade80",letterSpacing:2,marginBottom:12 }}>JUGADORES INSCRIPTOS</div>
          {jugadoresTorneo.length === 0 && <div style={{ color:"#6b7280",fontSize:13,textAlign:"center" }}>Sin jugadores aún</div>}
          {jugadoresTorneo.map((j,i)=>(
            <div key={i} style={{ display:"flex",alignItems:"center",gap:12,padding:"8px 0",borderBottom:"1px solid rgba(45,106,79,0.3)" }}>
              <div style={{ fontSize:16 }}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":`${i+1}.`}</div>
              <div style={{ flex:1,color:j.jugador_id===user.id?"#4ade80":"#e2f5e9",fontSize:13 }}>{j.nombre_jugador}{j.jugador_id===user.id?" (vos)":""}</div>
              {j.eliminado && <div style={{ fontSize:11,color:"#f87171" }}>Eliminado</div>}
            </div>
          ))}
        </div>

        {torneoSeleccionado.estado === "abierto" && !yaInscripto && (
          <button onClick={()=>unirseATorneo(torneoSeleccionado)} style={{ width:"100%",padding:14,borderRadius:10,background:"#1a472a",border:"1px solid #4ade80",color:"#4ade80",fontSize:16,cursor:"pointer",fontFamily:"Georgia",fontWeight:700 }}>
            ✅ Inscribirme al torneo
          </button>
        )}

        {torneoSeleccionado.estado === "abierto" && yaInscripto && (
          <button onClick={()=>salirDelTorneo(torneoSeleccionado)} style={{ width:"100%",padding:14,borderRadius:10,background:"rgba(248,113,113,0.08)",border:"1px solid rgba(248,113,113,0.35)",color:"#f87171",fontSize:16,cursor:"pointer",fontFamily:"Georgia",fontWeight:700 }}>
            🚪 Irme del torneo
          </button>
        )}
      </div>
    </div>
    );
  }

  return (
    <div style={{ minHeight:"100vh",background:"radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",padding:"24px 16px",fontFamily:"Georgia,serif" }}>
      <div style={{ maxWidth:500,margin:"0 auto" }}>

        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:24 }}>
          <div>
            <div style={{ fontSize:10,color:"#4ade80",letterSpacing:3,textTransform:"uppercase" }}>Truco Online</div>
            <div style={{ fontSize:24,color:"#fbbf24",fontWeight:900 }}>🏆 Torneos</div>
          </div>
          <button onClick={onVolver} style={{ background:"rgba(0,0,0,0.4)",border:"1px solid #374151",borderRadius:8,padding:"6px 12px",color:"#6b7280",fontSize:12,cursor:"pointer" }}>← Volver</button>
        </div>

        <button onClick={()=>setPantalla("crear")} style={{ width:"100%",padding:14,borderRadius:10,background:"#1a472a",border:"1px solid #4ade80",color:"#4ade80",fontSize:16,cursor:"pointer",fontFamily:"Georgia",fontWeight:700,marginBottom:20 }}>
          ➕ Crear nuevo torneo
        </button>

        <div onClick={toggleNotif} style={{ display:"flex",alignItems:"flex-start",gap:10,marginBottom:20,cursor:notifOcupado?"default":"pointer",opacity:notifOcupado?0.6:1 }}>
          <input type="checkbox" checked={notifActivas} readOnly style={{ marginTop:2,width:16,height:16,accentColor:"#4ade80",pointerEvents:"none" }} />
          <div>
            <div style={{ fontSize:12,color:"#4ade80",letterSpacing:2 }}>ACTIVAR NOTIFICACIONES</div>
            <div style={{ fontSize:11,color:"#6b7280",marginTop:2 }}>Te avisamos cuando tu partida del torneo esté lista.</div>
            {errorNotif && <div style={{ fontSize:11,color:"#f87171",marginTop:4 }}>{errorNotif}</div>}
          </div>
        </div>

        {mostrarAvisoInstalar && (
          <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.78)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:300,padding:16 }}>
            <div style={{ background:"radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)",border:"1px solid #2d6a4f",borderRadius:20,padding:"28px 24px",maxWidth:340,width:"100%",fontFamily:"'Lato',sans-serif",boxShadow:"0 24px 60px rgba(0,0,0,0.7)",position:"relative" }}>
              <div style={{ fontSize:13,color:"#d1fae5",lineHeight:1.65,marginBottom:22 }}>
                Para tener el juego en tu inicio y recibir avisos: tocá COMPARTIR (iPhone) o el menú ⋮ (Android) y elegí AGREGAR A PANTALLA DE INICIO. Después abrí el juego desde ese ícono y activá los avisos ahí.
              </div>
              <button
                onClick={cerrarAvisoInstalar}
                style={{ width:"100%",padding:"12px",borderRadius:12,cursor:"pointer",background:"rgba(255,255,255,0.04)",border:"1px solid #374151",color:"#9ca3af",fontFamily:"'Lato',sans-serif",fontSize:14 }}
              >Entendido</button>
            </div>
          </div>
        )}

        <div style={{ fontSize:11,color:"#4ade80",letterSpacing:2,marginBottom:12 }}>TORNEOS DISPONIBLES</div>

        {cargando && <div style={{ color:"#6b7280",textAlign:"center",padding:20 }}>Cargando...</div>}

        {!cargando && torneos.length === 0 && (
          <div style={{ background:"rgba(0,0,0,0.3)",border:"1px solid #2d6a4f",borderRadius:12,padding:24,textAlign:"center",color:"#6b7280" }}>
            No hay torneos abiertos. ¡Creá uno!
          </div>
        )}

        {torneos.map((t,i)=>(
          <div key={i} onClick={()=>verDetalle(t)} style={{ background:"rgba(0,0,0,0.4)",border:"1px solid #2d6a4f",borderRadius:12,padding:16,marginBottom:12,cursor:"pointer" }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center" }}>
              <div>
                <div style={{ fontSize:15,color:"#e2f5e9",fontWeight:700 }}>{t.nombre}</div>
                <div style={{ fontSize:11,color:"#6b9",marginTop:4 }}>{t.jugadores_actuales}/{t.max_jugadores} jugadores</div>
              </div>
              <div style={{ textAlign:"right" }}>
                {t.entrada > 0 ? (
                  <div style={{ fontSize:13,color:"#fbbf24" }}>💰 {t.entrada} fichas</div>
                ) : (
                  <div style={{ fontSize:13,color:"#4ade80" }}>Gratis</div>
                )}
                <div style={{ fontSize:11,color:"#6b7280",marginTop:4 }}>Premio: {t.premio} fichas</div>
              </div>
            </div>
            <div style={{ marginTop:8,background:"rgba(45,106,79,0.2)",borderRadius:4,height:4,overflow:"hidden" }}>
              <div style={{ height:"100%",background:"#4ade80",width:`${(t.jugadores_actuales/t.max_jugadores)*100}%`,transition:"width 0.3s" }} />
            </div>
          </div>
        ))}

      </div>
    </div>
  );
}