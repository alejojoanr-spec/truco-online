import { useState, useEffect, useRef } from "react";
import { resolverGanadorMano, calcularFalta, valorTruco, resolverEnvido } from "./trucoReglas";
import { supabase } from "./supabase";
import { esperaReintento } from "./reintentos";
import { avatarSrc } from "./avatares";
import { leerConfig } from "./Configuracion";
import { btnStyle, GLOBO_TEXTOS } from "./GameComponents";
import { MesaJuego } from "./MesaJuego";
import { tienePartidaActiva } from "./partidasApi";
import { derivarEventosPartida, getCantoLabel, LABEL_ENV, textosCortosDeEventos, appendJugadasLog } from "./derivarEventosPartida";
import { LogJugadas } from "./LogJugadas";

const _vozQueue = [];
let _vozPlaying = false;
function _procesarVozQueue() {
  if (_vozPlaying || _vozQueue.length === 0) return;
  _vozPlaying = true;
  const audio = new Audio(`/sounds/${_vozQueue.shift()}.mp3`);
  audio.onended = () => { _vozPlaying = false; _procesarVozQueue(); };
  audio.onerror  = () => { _vozPlaying = false; _procesarVozQueue(); };
  audio.play().catch(() => { _vozPlaying = false; _procesarVozQueue(); });
}
function reproducirVoz(nombre) {
  if (!leerConfig().voces) return;
  _vozQueue.push(nombre);
  _procesarVozQueue();
}

const _audioCartaCacheM = { obj: null };
function reproducirSonidoCarta() {
  if (!leerConfig().sonidoCartas) return;
  try {
    if (!_audioCartaCacheM.obj) {
      _audioCartaCacheM.obj = new Audio("/sounds/carta.wav");
      _audioCartaCacheM.obj.volume = 0.45;
    }
    _audioCartaCacheM.obj.currentTime = 0;
    _audioCartaCacheM.obj.play().catch(() => {});
  } catch {}
}

const _audioVictoriaCacheM = { obj: null };
function reproducirSonidoVictoria() {
  if (!leerConfig().sonidoVictoria) return;
  try {
    if (!_audioVictoriaCacheM.obj) {
      _audioVictoriaCacheM.obj = new Audio("/sounds/victoria.wav");
      _audioVictoriaCacheM.obj.volume = 0.55;
    }
    _audioVictoriaCacheM.obj.currentTime = 0;
    _audioVictoriaCacheM.obj.play().catch(() => {});
  } catch {}
}

const _audioDerrotaCacheM = { obj: null };
function reproducirSonidoDerrota() {
  if (!leerConfig().sonidoVictoria) return;
  try {
    if (!_audioDerrotaCacheM.obj) {
      _audioDerrotaCacheM.obj = new Audio("/sounds/derrota.wav");
      _audioDerrotaCacheM.obj.volume = 0.55;
    }
    _audioDerrotaCacheM.obj.currentTime = 0;
    _audioDerrotaCacheM.obj.play().catch(() => {});
  } catch {}
}

const _audioRepartirCacheM = { obj: null };
function reproducirSonidoRepartir() {
  if (!leerConfig().sonidoCartas) return;
  try {
    if (!_audioRepartirCacheM.obj) {
      _audioRepartirCacheM.obj = new Audio("/sounds/repartir.mp3");
      _audioRepartirCacheM.obj.volume = 0.55;
    }
    _audioRepartirCacheM.obj.currentTime = 0;
    _audioRepartirCacheM.obj.play().catch(() => {});
  } catch {}
}

const VOZ_ENV = { envido: 'envido', real_envido: 'real_envido', falta_envido: 'falta_envido' };

function fmtARS(n) {
  const num = parseFloat(n) || 0;
  const [entero, decimal] = num.toFixed(2).split('.');
  return '$' + entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + decimal;
}

const PALO = { espada: "espada", basto: "basto", copa: "copa", oro: "oro" };
const MAZO = [
  { num: 1, palo: PALO.espada },{ num: 2, palo: PALO.espada },{ num: 3, palo: PALO.espada },
  { num: 4, palo: PALO.espada },{ num: 5, palo: PALO.espada },{ num: 6, palo: PALO.espada },
  { num: 7, palo: PALO.espada },{ num: 10, palo: PALO.espada },{ num: 11, palo: PALO.espada },
  { num: 12, palo: PALO.espada },{ num: 1, palo: PALO.basto },{ num: 2, palo: PALO.basto },
  { num: 3, palo: PALO.basto },{ num: 4, palo: PALO.basto },{ num: 5, palo: PALO.basto },
  { num: 6, palo: PALO.basto },{ num: 7, palo: PALO.basto },{ num: 10, palo: PALO.basto },
  { num: 11, palo: PALO.basto },{ num: 12, palo: PALO.basto },{ num: 1, palo: PALO.copa },
  { num: 2, palo: PALO.copa },{ num: 3, palo: PALO.copa },{ num: 4, palo: PALO.copa },
  { num: 5, palo: PALO.copa },{ num: 6, palo: PALO.copa },{ num: 7, palo: PALO.copa },
  { num: 10, palo: PALO.copa },{ num: 11, palo: PALO.copa },{ num: 12, palo: PALO.copa },
  { num: 1, palo: PALO.oro },{ num: 2, palo: PALO.oro },{ num: 3, palo: PALO.oro },
  { num: 4, palo: PALO.oro },{ num: 5, palo: PALO.oro },{ num: 6, palo: PALO.oro },
  { num: 7, palo: PALO.oro },{ num: 10, palo: PALO.oro },{ num: 11, palo: PALO.oro },
  { num: 12, palo: PALO.oro },
];

function mezclar(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const NOMBRES_RONDA = { cuartos: "Cuartos de final", semifinal: "Semifinal", final: "Final" };

export default function Multijugador({ user, perfil, onVolver, onIrAPartidaTorneo, onRejoinFallido, codigoInicial, desdeLobby, autoCrear, apuesta, puntos, esTorneo, codigoYaCreado, codigoRejoin }) {
  const [pantalla, setPantalla] = useState(
    (codigoInicial || autoCrear || codigoYaCreado || codigoRejoin) ? "redirigiendo" : "menu"
  );
  const [codigo, setCodigo] = useState("");
  const [codigoInput, setCodigoInput] = useState("");
  const [partida, setPartida] = useState(null);
  const [soyJugador1, setSoyJugador1] = useState(false);
  const [miMano, setMiMano] = useState([]);
  const [manoRival, setManoRival] = useState([]);
  const [cartaSeleccionada, setCartaSeleccionada] = useState(null);
  const [elEnvidoPrimero, setElEnvidoPrimero] = useState(false);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [resolviendoMano, setResolviendoMano] = useState(false);
  const [mostrarConfirmSalir, setMostrarConfirmSalir] = useState(false);
  const [globoJugadorTexto, setGloboJugadorTexto] = useState(null);
  const [globoRivalTexto, setGloboRivalTexto] = useState(null);

  function mostrarGlobo(lado, tag, duracion = 2500) {
    const texto = GLOBO_TEXTOS[tag] || tag;
    if (lado === "jugador") { setGloboJugadorTexto(texto); setTimeout(() => setGloboJugadorTexto(null), duracion); }
    else { setGloboRivalTexto(texto); setTimeout(() => setGloboRivalTexto(null), duracion); }
  }

  const addLog = () => {};
  const [resultadoPartida, setResultadoPartida] = useState(null);
  const [torneoEstado, setTorneoEstado] = useState(null); // respuesta de estado_espera_torneo
  const [torneoCartelVisto, setTorneoCartelVisto] = useState(false); // pasaron los 3 s del cartel "¡Ganaste!"
  const torneoEstadoRef = useRef(null);
  const pagoProcesadoRef = useRef(false);
  const accionLogueadaRef = useRef(null);

  // PERMANENTE — log de jugadas para el panel lateral LogJugadas.js. No es parte del panel de debug temporal.
  const [jugadasLog, setJugadasLog] = useState([]);

  // revancha
  const [revanchaEstado, setRevanchaEstado] = useState(null);
  // null | 'esperando_rival' | 'rival_pide' | 'procesando' | 'rechazada' | 'cancelada'
  const [revanchaTimer, setRevanchaTimer] = useState(30);
  const channelRef = useRef(null);
  const partidaRef = useRef(null);
  const revanchaTimerRef = useRef(null);
  const [revanchaMensaje, setRevanchaMensaje] = useState(""); // texto del servidor cuando la revancha se cancela por un error
  const revanchaEntradaRef = useRef(false); // guard: entrar a la partida de revancha una sola vez (aviso en vivo o consulta de respaldo)
  const pidiendoRevanchaRef = useRef(false); // guard anti doble click mientras se registra el pedido
  const aceptandoRevanchaRef = useRef(false); // guard anti doble click mientras se acepta la revancha
  const revanchaConectandoRef = useRef(false); // true si la revancha ya está cobrada pero todavía no encontré la partida nueva
  const entrarRevanchaRef = useRef(null); // siempre apunta a la versión actual de entrarARevancha (la usa el handler del canal)
  const salaEnEsperaRef = useRef(null); // codigo de sala propia en "esperando"; se limpia al entrar a jugando o al cancelar
  const [displayTimer, setDisplayTimer] = useState(null);
  const [rivalSinConexionDesde, setRivalSinConexionDesde] = useState(null); // ms desde que el rival perdió la conexión (null = no se muestra el aviso)
  const [ahoraConexion, setAhoraConexion] = useState(() => Date.now()); // reloj de 1 s del aviso, solo corre mientras se ve
  const displayTimerIntervalRef = useRef(null);
  const timerAutoFiredRef = useRef(null);
  const irseAlMazoRef = useRef(null);
  const noQuieroRef = useRef(null);
  const irseAlMazoEjecutandoRef = useRef(false); // guard síncrono anti doble-ejecución (click + timeout)
  const [irseAlMazoBloqueado, setIrseAlMazoBloqueado] = useState(false); // espejo para disabled del botón
  const respuestaCantoEjecutandoRef = useRef(false); // guard síncrono anti doble-ejecución (quiero/no quiero: click + timeout de 15s vía noQuieroRef)
  const [respuestaCantoBloqueada, setRespuestaCantoBloqueada] = useState(false); // espejo para disabled de Quiero/No quiero
  const ultimoCantoMostradoRef = useRef(null);
  const resolviendoManoRef = useRef(false);
  const refetchPartidaRef = useRef(null);
  const reconectarRef = useRef(null);
  const reconectandoRef = useRef(false);
  const reconexionTimerRef = useRef(null);
  const reconexionCanalTimerRef = useRef(null); // reintento programado tras caída del canal de la partida
  const canalVigenteRef = useRef(null); // token del canal actual; el status de un canal reemplazado se ignora
  const rivalPresenteRef = useRef(false); // presencia Realtime: el rival está en el canal de la partida
  const presenciaListaRef = useRef(false); // hubo al menos un sync de presencia en el canal actual (si es false, no se sabe nada del rival)
  const rivalVistoRef = useRef(false); // el rival apareció en la presencia del canal actual (si nunca se lo vio, no se bloquea la revancha: puede tener una versión vieja sin presencia)
  const rivalAusenteDesdeRef = useRef(null); // ms desde que el rival dejó la presencia (aviso de "rival sin conexión" durante la partida)
  const rivalOffTimerRef = useRef(null); // margen de 4 s antes de mostrar el aviso (distinto de presenciaTimerRef, que es de la revancha)
  const presenciaTimerRef = useRef(null); // margen de 5 s tras el leave del rival, por si solo fue un corte corto
  const revanchaEstadoRef = useRef(null); // espejo de revanchaEstado para los handlers del canal

  useEffect(() => { partidaRef.current = partida; }, [partida]);
  useEffect(() => { revanchaEstadoRef.current = revanchaEstado; }, [revanchaEstado]);
  // El aviso solo vale mientras la partida está en juego
  const avisoRivalSinConexion = rivalSinConexionDesde != null && partida?.estado === "jugando" && !partida?.ganador_id;
  useEffect(() => {
    if (!avisoRivalSinConexion) return;
    setAhoraConexion(Date.now());
    const id = setInterval(() => setAhoraConexion(Date.now()), 1000);
    return () => clearInterval(id);
  }, [avisoRivalSinConexion]);
  // Margen de presencia: se cancela al cambiar el estado de la revancha (termina la espera, entro, acepto, rechazo...) y al desmontar
  useEffect(() => () => {
    if (presenciaTimerRef.current) { clearTimeout(presenciaTimerRef.current); presenciaTimerRef.current = null; }
  }, [revanchaEstado]);

  // Persistir partida activa en localStorage para sobrevivir recargas y cierres de pestaña
  useEffect(() => {
    if (codigo) localStorage.setItem(`truco_partida_${user.id}`, codigo);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo]);
  // Cleanup de sala fantasma: si el componente se desmonta mientras hay sala en espera (cierre de pestaña, back del browser), la borra
  useEffect(() => {
    return () => {
      const cod = salaEnEsperaRef.current;
      if (cod) {
        supabase.rpc("cancelar_sala", { p_codigo: cod }).then(({ error }) => {
          if (error) console.error("cleanup sala en espera:", error);
        });
      }
    };
  }, []);

  useEffect(() => {
    return () => { if (revanchaTimerRef.current) clearInterval(revanchaTimerRef.current); };
  }, []);

  async function procesarFinPartida(p) {
    if (pagoProcesadoRef.current) return;
    pagoProcesadoRef.current = true;
    localStorage.removeItem(`truco_partida_${user.id}`);
    const apuestaPartida = p.apuesta || 0;
    const pot = apuestaPartida * 2;

    let rakePct = 5;
    if (apuestaPartida > 0) {
      const { data: cfg } = await supabase
        .from("configuracion").select("valor").eq("clave", "rake_porcentaje").single();
      if (cfg?.valor) rakePct = parseFloat(cfg.valor);
    }

    const rakeAmount = apuestaPartida > 0
      ? Math.round(pot * rakePct / 100 * 100) / 100
      : 0;
    const premio = pot - rakeAmount;

    if (p.ganador_id === user.id && apuestaPartida > 0) {
      // El servidor calcula el pozo y la comisión, acredita el premio y anota las transacciones (true = pagó ahora, false = ya estaba pagado)
      const { error: errCobro } = await supabase.rpc("cobrar_premio_partida", { p_codigo: p.codigo });
      if (errCobro) console.error("cobrar_premio_partida:", errCobro);
    }

    const ganoPartida = p.ganador_id === user.id;
    if (ganoPartida) {
      reproducirSonidoVictoria();
      // El servidor suma los puntos del ranking semanal (sin bloquear la pantalla de resultado)
      supabase.rpc("sumar_puntos_ranking", { p_codigo: p.codigo }).then(({ error }) => { if (error) console.warn("[Ranking]", error.message); });
    } else {
      reproducirSonidoDerrota();
    }
    setResultadoPartida({
      ganaste: ganoPartida,
      premio: ganoPartida ? premio : 0,
      apuesta: apuestaPartida,
      rake: ganoPartida ? rakeAmount : 0,
      rakePct,
      porInactividad: !ganoPartida && p.motivo_fin === "abandono" && p.ultimo_canto?.tag === "abandono_inactividad",
      torneo: !!p.torneo_id,
    });
  }

  // Partida de torneo ganada: cartel 3 s, consulta del estado de espera cada 4 s y paso a la partida siguiente
  const esVictoriaTorneo = !!(resultadoPartida?.torneo && resultadoPartida.ganaste);

  useEffect(() => {
    if (!esVictoriaTorneo || !codigo) return;
    setTorneoCartelVisto(false);
    const t = setTimeout(() => setTorneoCartelVisto(true), 3000);
    return () => clearTimeout(t);
  }, [esVictoriaTorneo, codigo]);

  useEffect(() => {
    if (!esVictoriaTorneo || !codigo) return;
    let vivo = true;
    async function consultar() {
      const estadoActual = torneoEstadoRef.current?.estado;
      if (estadoActual && estadoActual !== "esperando" && estadoActual !== "en_juego" && estadoActual !== "sin_bracket") return;
      if (document.hidden) return;
      const { data, error: errRpc } = await supabase.rpc("estado_espera_torneo", { p_codigo: codigo });
      if (!vivo) return;
      if (errRpc || !data) return; // se reintenta en el siguiente ciclo; el panel sigue en "Esperando"
      torneoEstadoRef.current = data;
      setTorneoEstado(data);
    }
    consultar();
    const intervalo = setInterval(consultar, 4000);
    return () => { vivo = false; clearInterval(intervalo); };
  }, [esVictoriaTorneo, codigo]);

  useEffect(() => {
    if (!torneoCartelVisto || torneoEstado?.estado !== "lista" || !torneoEstado.codigo) return;
    const t = setTimeout(() => {
      localStorage.setItem(`truco_partida_${user.id}`, torneoEstado.codigo); // reemplaza el código de la partida vieja
      if (onIrAPartidaTorneo) onIrAPartidaTorneo(torneoEstado.codigo);
    }, 2000);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [torneoCartelVisto, torneoEstado]);

  function volver() {
    const deTorneo = !!(partida?.torneo_id || resultadoPartida?.torneo);
    onVolver(deTorneo ? { aTorneos: true } : undefined);
  }

  // Auto-unirse si viene del lobby con un código
  useEffect(() => {
    if (codigoInicial) {
      (async () => {
        const cod = codigoInicial.toUpperCase().trim();
        // El servidor valida, descuenta la apuesta, anota la transacción y me pone como jugador2
        const { data, error: err } = await supabase.rpc("unirse_a_sala", { p_codigo: cod, p_avatar: avatarSrc(perfil?.avatar) });
        if (err || !data) {
          const mensaje = err?.message || "No se pudo unir a la sala";
          if (desdeLobby) onVolver({ aLobby: true, mensaje });
          else { setError(mensaje); setPantalla("menu"); }
          return;
        }
        setCodigo(cod);
        setSoyJugador1(false);
        setMiMano(JSON.parse(data.mano_jugador2));
        setManoRival(JSON.parse(data.mano_jugador1));
        ultimoCantoMostradoRef.current = data.ultimo_canto?.ts ?? null;
        setPartida(data);
        setPantalla("jugando");
        addLog("¡Partida iniciada!");
      })();
    } else if (codigoYaCreado) {
      (async () => {
        const cod = codigoYaCreado.toUpperCase().trim();
        const { data, error: err } = await supabase.from("partidas").select("*").eq("codigo", cod).single();
        if (err || !data) { setError("No se pudo cargar la partida"); setPantalla("menu"); return; }
        setCodigo(cod);
        setSoyJugador1(true);
        setMiMano(JSON.parse(data.mano_jugador1));
        setManoRival(JSON.parse(data.mano_jugador2));
        ultimoCantoMostradoRef.current = data.ultimo_canto?.ts ?? null;
        setPartida(data);
        setPantalla("jugando");
        addLog("¡Partida iniciada!");
      })();
    } else if (codigoRejoin) {
      (async () => {
        const cod = codigoRejoin.toUpperCase().trim();
        const { data, error: err } = await supabase.from("partidas").select("*").eq("codigo", cod).single();
        if (err || !data || data.estado !== "jugando") {
          localStorage.removeItem(`truco_partida_${user.id}`);
          if (onRejoinFallido) onRejoinFallido(cod);
          setError("La partida ya no está activa");
          setPantalla("menu");
          return;
        }
        const esJ1 = data.jugador1_id === user.id;
        setCodigo(cod);
        setSoyJugador1(esJ1);
        setMiMano(JSON.parse(esJ1 ? data.mano_jugador1 : data.mano_jugador2));
        setManoRival(JSON.parse(esJ1 ? data.mano_jugador2 : data.mano_jugador1));
        ultimoCantoMostradoRef.current = data.ultimo_canto?.ts ?? null;
        setPartida(data);
        setPantalla("jugando");
        addLog("🔄 Reconectado a la partida");
      })();
    } else if (autoCrear) {
      crearSala();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!codigo) return;
    // Una sola vez por partida (no por cada reconexión del canal): si el rival ya se había ido, no se pierde esa información
    rivalVistoRef.current = false;
    rivalAusenteDesdeRef.current = null;
    setRivalSinConexionDesde(null);

    function procesarCambio(p) {
      if (!p) return;
      // Solo se comparan filas de la misma partida (si el estado local todavía es de otra, no se inventan líneas de log)
      const eventosPartida = partidaRef.current && partidaRef.current.codigo === p.codigo
        ? derivarEventosPartida(partidaRef.current, p, { userId: user.id })
        : [];

      // Log de jugadas permanente (panel lateral desktop) — mismos eventos, formato corto
      if (eventosPartida.length) {
        const rivalNombreCorto = (soyJugador1 ? p.jugador2_nombre : p.jugador1_nombre) || "Rival";
        for (const texto of textosCortosDeEventos(eventosPartida, { soyJugador1, rivalNombreCorto })) {
          setJugadasLog(prevLog => [...prevLog.slice(-59), { id: Date.now() + Math.random(), texto }]);
        }
      }
      if (p.ganador_id) { procesarFinPartida(p); return; }
      if (p.estado === "jugando") { setPantalla("jugando"); salaEnEsperaRef.current = null; }
      // Detect a card added by the rival (only plays sound for cards the rival adds, not our own)
      const prevMesa = JSON.parse(partidaRef.current?.mesa || "[]");
      const newMesa = JSON.parse(p.mesa || "[]");
      if (newMesa.length === prevMesa.length + 1) {
        const lastCard = newMesa[newMesa.length - 1];
        if (lastCard?.jugador !== user.id) reproducirSonidoCarta();
      }
      // Detect new hand dealt (mesa cleared after cards were on table)
      if (newMesa.length === 0 && prevMesa.length > 0) reproducirSonidoRepartir();
      if (p.mano_jugador1) {
        const mano1 = JSON.parse(p.mano_jugador1);
        const mano2 = JSON.parse(p.mano_jugador2);
        setCartaSeleccionada(null);
        if (soyJugador1) { setMiMano(mano1); setManoRival(mano2); }
        else { setMiMano(mano2); setManoRival(mano1); }
      }
      if (p.accion_pendiente && p.accion_pendiente.cantado_por !== user.id) {
        const acc = p.accion_pendiente;
        const key = acc.tipo + (acc.nivel || '') + (acc.subtipo || '') + (acc.si_quiero || '');
        if (accionLogueadaRef.current !== key) {
          accionLogueadaRef.current = key;
          addLog(`¡El rival canta ${getCantoLabel(acc)}!`);
          if (acc.tipo === 'truco') {
            reproducirVoz(['', 'truco', 'retruco', 'vale_cuatro'][acc.nivel] || 'truco');
          } else if (acc.tipo === 'envido') {
            reproducirVoz(VOZ_ENV[acc.subtipo] || 'envido');
          }
        }
      } else if (!p.accion_pendiente) {
        accionLogueadaRef.current = null;
      }
      // Globos de envido: disparar en ambos clientes cuando aparece envido_resultado
      if (p.envido_resultado && !partidaRef.current?.envido_resultado) {
        const textoJugador = soyJugador1 ? p.envido_resultado.texto_j1 : p.envido_resultado.texto_j2;
        const textoRival   = soyJugador1 ? p.envido_resultado.texto_j2 : p.envido_resultado.texto_j1;
        mostrarGlobo("jugador", textoJugador);
        mostrarGlobo("rival", textoRival);
      }
      // Globo de canto/respuesta: un solo punto reactivo, sirve para jugador y rival por igual
      if (p.ultimo_canto && p.ultimo_canto.ts !== ultimoCantoMostradoRef.current) {
        ultimoCantoMostradoRef.current = p.ultimo_canto.ts;
        const ladoCanto = p.ultimo_canto.por === user.id ? "jugador" : "rival";
        mostrarGlobo(ladoCanto, p.ultimo_canto.tag, ladoCanto === "rival" ? 4000 : undefined);
      }
    }

    // Campos que alcanzan para saber si la fila cambió respecto de lo que ya procesó este cliente
    const claveCambio = (r) => JSON.stringify([
      r.estado, r.ganador_id, r.turno, r.turno_inicio, r.accion_pendiente, r.mesa,
      r.puntos1, r.puntos2, r.puntos_mano, r.ultimo_canto, r.envido_resultado,
      r.ultima_actividad_j1, r.ultima_actividad_j2,
    ]);

    // soloSiCambio: lectura de respaldo por polling; no reprocesa (ni repite sonidos/globos) si la fila es igual
    async function refetchPartida({ soloSiCambio = false } = {}) {
      const claveLocal = () => (partidaRef.current ? claveCambio(partidaRef.current) : null);
      const claveAntes = claveLocal();
      const { data } = await supabase.from("partidas").select("*").eq("codigo", codigo).single();
      if (!data) return;
      if (soloSiCambio) {
        // Si mientras tanto llegó algo por Realtime, la respuesta del polling puede ser más vieja: descartarla
        if (claveLocal() !== claveAntes) return;
        if (partidaRef.current && claveCambio(partidaRef.current) === claveCambio(data)) return;
      }
      setPartida(data); procesarCambio(data);
    }
    refetchPartidaRef.current = refetchPartida;

    let intentosCanal = 0; // no se reinicia al recrear el canal; vuelve a 0 con SUBSCRIBED

    // Presencia: el rival es el id de la partida distinto del mío (si todavía no tengo la partida, cualquier clave que no sea la mía)
    function esClaveRival(key) {
      const p = partidaRef.current;
      const rivalId = p ? (soyJugador1 ? p.jugador2_id : p.jugador1_id) : null;
      return rivalId ? key === rivalId : key !== user.id;
    }
    // Aviso "rival sin conexión": se cancela todo (margen de 4 s, momento de la ausencia y cartel)
    function limpiarAvisoRivalSinConexion() {
      if (rivalOffTimerRef.current) { clearTimeout(rivalOffTimerRef.current); rivalOffTimerRef.current = null; }
      rivalAusenteDesdeRef.current = null;
      setRivalSinConexionDesde(null);
    }
    // El rival no está en la presencia: si ya lo había visto y la partida sigue, tras 4 s ausente se muestra el aviso
    function evaluarRivalAusente() {
      if (!presenciaListaRef.current || !rivalVistoRef.current || rivalPresenteRef.current) return;
      if (partidaRef.current?.estado !== "jugando") return;
      if (rivalAusenteDesdeRef.current == null) rivalAusenteDesdeRef.current = Date.now();
      if (rivalOffTimerRef.current) return;
      const espera = Math.max(0, 4000 - (Date.now() - rivalAusenteDesdeRef.current));
      rivalOffTimerRef.current = setTimeout(() => {
        rivalOffTimerRef.current = null;
        if (rivalPresenteRef.current || !presenciaListaRef.current || partidaRef.current?.estado !== "jugando") return;
        setRivalSinConexionDesde(rivalAusenteDesdeRef.current);
      }, espera);
    }
    function limpiarMargenPresencia() {
      if (presenciaTimerRef.current) { clearTimeout(presenciaTimerRef.current); presenciaTimerRef.current = null; }
    }
    // El rival (re)apareció: queda visto y presente, y se cancela el corte que estaba por vencer
    function marcarRivalPresente() {
      rivalPresenteRef.current = true;
      rivalVistoRef.current = true;
      limpiarMargenPresencia();
      limpiarAvisoRivalSinConexion();
    }
    function actualizarPresenciaDesdeEstado(ch) {
      const estado = ch.presenceState();
      const presente = Object.entries(estado).some(([key, metas]) => esClaveRival(key) && metas.length > 0);
      presenciaListaRef.current = true;
      if (presente) marcarRivalPresente();
      else { rivalPresenteRef.current = false; evaluarRivalAusente(); }
    }
    // Venció el margen de 5 s sin que el rival volviera: según el estado de la revancha, corto la espera o cierro el cartel
    function alVencerMargenPresencia() {
      presenciaTimerRef.current = null;
      if (rivalPresenteRef.current) return;
      if (revanchaEstadoRef.current === "esperando_rival") {
        cortarRevanchaPorRivalAusente();
      } else if (revanchaEstadoRef.current === "rival_pide") {
        // "cancelada" cierra el cartel (el cartel es solo para "rival_pide") y deja el mensaje visible 4 s en la pantalla de resultado
        setRevanchaMensaje("Tu rival ya salió de la partida");
        setRevanchaEstado("cancelada");
        setTimeout(() => setRevanchaEstado(prev => prev === "cancelada" ? null : prev), 4000);
      }
    }
    // El rival se fue (y no volvió en el margen) mientras espero su respuesta a la revancha: corto la espera (salvo que ya esté "conectando")
    async function cortarRevanchaPorRivalAusente() {
      if (revanchaEstadoRef.current !== "esperando_rival" || revanchaConectandoRef.current || revanchaEntradaRef.current) return;
      // Si justo aceptó y se fue, la partida de revancha ya existe (el servidor la crea antes del aviso): entro en vez de cortar
      const { data } = await supabase.from("partidas").select("codigo").eq("revancha_de", codigo).maybeSingle();
      if (data?.codigo) { entrarRevanchaRef.current?.(data.codigo); return; }
      if (revanchaEstadoRef.current !== "esperando_rival" || revanchaConectandoRef.current || revanchaEntradaRef.current) return;
      if (revanchaTimerRef.current) clearInterval(revanchaTimerRef.current);
      setRevanchaMensaje("Tu rival ya salió de la partida");
      setRevanchaEstado("cancelada");
      setTimeout(() => setRevanchaEstado(prev => prev === "cancelada" ? null : prev), 4000);
    }

    function crearCanal() {
      // Canal nuevo: todavía no sé nada de la presencia del rival (la solicitud de revancha falla abierto hasta el primer sync)
      rivalPresenteRef.current = false;
      presenciaListaRef.current = false;
      if (presenciaTimerRef.current) { clearTimeout(presenciaTimerRef.current); presenciaTimerRef.current = null; }
      // Mi canal se recrea: no sé nada del rival hasta el próximo sync, así que el aviso se oculta (el momento de la ausencia se conserva)
      if (rivalOffTimerRef.current) { clearTimeout(rivalOffTimerRef.current); rivalOffTimerRef.current = null; }
      setRivalSinConexionDesde(null);
      // Silenciar el canal que se reemplaza ANTES de removerlo (el nuevo token deja viejo al anterior),
      // para que su CLOSED no programe otro reintento ni toque el canal nuevo.
      const token = {};
      canalVigenteRef.current = token;
      if (reconexionCanalTimerRef.current) { clearTimeout(reconexionCanalTimerRef.current); reconexionCanalTimerRef.current = null; }
      if (channelRef.current) supabase.removeChannel(channelRef.current);
      const ch = supabase.channel(`partida-${codigo}`, { config: { presence: { key: user.id } } })
        .on("postgres_changes", { event: "*", schema: "public", table: "partidas", filter: `codigo=eq.${codigo}` },
          (payload) => { setPartida(payload.new); procesarCambio(payload.new); }
        )
        .on("presence", { event: "sync" }, () => { actualizarPresenciaDesdeEstado(ch); })
        .on("presence", { event: "join" }, ({ key }) => { if (esClaveRival(key)) marcarRivalPresente(); })
        .on("presence", { event: "leave" }, ({ key, currentPresences }) => {
          if (!esClaveRival(key) || (currentPresences && currentPresences.length > 0)) return; // sigue con otra pestaña en el canal
          rivalPresenteRef.current = false;
          evaluarRivalAusente();
          // Margen de 5 s: si estoy esperando la respuesta (o me pidieron revancha) y el rival no vuelve, recién ahí corto
          if (revanchaEstadoRef.current === "esperando_rival" || revanchaEstadoRef.current === "rival_pide") {
            limpiarMargenPresencia();
            presenciaTimerRef.current = setTimeout(alVencerMargenPresencia, 5000);
          }
        })
        .on("broadcast", { event: "revancha_request" }, () => {
          setRevanchaEstado("rival_pide");
        })
        .on("broadcast", { event: "revancha_reject" }, ({ payload }) => {
          if (revanchaTimerRef.current) clearInterval(revanchaTimerRef.current);
          setRevanchaMensaje(payload?.motivo || "");
          setRevanchaEstado("rechazada");
          setTimeout(() => setRevanchaEstado(null), 3000);
        })
        .on("broadcast", { event: "revancha_accept" }, ({ payload }) => {
          // El servidor ya cobró a los dos al aceptar: acá solo se entra a la partida nueva
          entrarRevanchaRef.current?.(payload?.nuevoCodigo);
        })
        .subscribe((status) => {
          if (canalVigenteRef.current !== token) return;
          if (status === "SUBSCRIBED") { intentosCanal = 0; ch.track({ en: true }); return; }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            console.warn("[Realtime] Canal caído:", status);
            presenciaListaRef.current = false; // canal caído: no sé si el rival está, la solicitud de revancha no se bloquea
            if (rivalOffTimerRef.current) { clearTimeout(rivalOffTimerRef.current); rivalOffTimerRef.current = null; }
            setRivalSinConexionDesde(null); // con mi propio canal caído no afirmo nada sobre el rival
            if (reconexionCanalTimerRef.current) return; // ya hay un reintento programado
            reconexionCanalTimerRef.current = setTimeout(() => {
              reconexionCanalTimerRef.current = null;
              crearCanal();
              refetchPartida(); // Realtime no reproduce eventos perdidos durante la caída
            }, esperaReintento(intentosCanal++, 1000, 10000));
          }
        });
      channelRef.current = ch;
    }
    reconectarRef.current = async () => { crearCanal(); await refetchPartida(); };

    crearCanal();
    return () => {
      canalVigenteRef.current = null; // silencia el canal antes de removerlo
      if (reconexionCanalTimerRef.current) { clearTimeout(reconexionCanalTimerRef.current); reconexionCanalTimerRef.current = null; }
      if (channelRef.current) { supabase.removeChannel(channelRef.current); channelRef.current = null; }
      rivalPresenteRef.current = false;
      presenciaListaRef.current = false;
      rivalVistoRef.current = false;
      if (presenciaTimerRef.current) { clearTimeout(presenciaTimerRef.current); presenciaTimerRef.current = null; }
      limpiarAvisoRivalSinConexion();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo, soyJugador1]);

  useEffect(() => { resolviendoManoRef.current = resolviendoMano; }, [resolviendoMano]);

  useEffect(() => {
    setElEnvidoPrimero(false);
  }, [partida?.accion_pendiente?.tipo, partida?.accion_pendiente?.nivel, partida?.accion_pendiente?.cantado_por]);

  // Timer sincronizado: ambos clientes calculan el tiempo restante desde turno_inicio (Supabase)
  useEffect(() => {
    if (displayTimerIntervalRef.current) clearInterval(displayTimerIntervalRef.current);
    const acc = partida?.accion_pendiente;
    const cantoPendienteParaMi = acc && acc.cantado_por !== user.id;
    const activo = partida?.estado === 'jugando' && (cantoPendienteParaMi || (!acc && partida?.turno_inicio)) && !resolviendoMano;
    if (!activo) { setDisplayTimer(null); return; }
    function tick() {
      const p = partidaRef.current;
      if (p?.estado !== 'jugando') {
        clearInterval(displayTimerIntervalRef.current);
        setDisplayTimer(null);
        return;
      }
      if (!p?.turno_inicio) { setDisplayTimer(null); return; }
      const elapsed = (Date.now() - new Date(p.turno_inicio).getTime()) / 1000;
      const remaining = Math.max(0, 15 - Math.floor(elapsed));
      setDisplayTimer(remaining);
      if (remaining <= 0) {
        const pAcc = p.accion_pendiente;
        if (pAcc && pAcc.cantado_por !== user.id) {
          if (timerAutoFiredRef.current !== p.turno_inicio) {
            timerAutoFiredRef.current = p.turno_inicio;
            clearInterval(displayTimerIntervalRef.current);
            noQuieroRef.current?.();
          }
        } else if (!pAcc && p.turno === user.id) {
          if (timerAutoFiredRef.current !== p.turno_inicio) {
            timerAutoFiredRef.current = p.turno_inicio;
            clearInterval(displayTimerIntervalRef.current);
            irseAlMazoRef.current?.("timeout");
          }
        }
      }
    }
    tick();
    displayTimerIntervalRef.current = setInterval(tick, 1000);
    return () => clearInterval(displayTimerIntervalRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partida?.turno, partida?.turno_inicio, partida?.accion_pendiente?.cantado_por, partida?.estado, resolviendoMano]);

  // Anti-injusticia: al volver a primer plano, re-verificar contra Supabase antes de auto-actuar
  useEffect(() => {
    if (!codigo) return;
    function onVisible() {
      if (document.hidden) return;
      const p = partidaRef.current;
      if (!p || p.estado !== 'jugando' || p.turno !== user.id || p.accion_pendiente || !p.turno_inicio || resolviendoManoRef.current) return;
      const elapsed = (Date.now() - new Date(p.turno_inicio).getTime()) / 1000;
      if (elapsed >= 15 && timerAutoFiredRef.current !== p.turno_inicio) {
        supabase.from("partidas").select("estado, turno, turno_inicio").eq("codigo", codigo).single()
          .then(({ data }) => {
            if (data && data.estado === 'jugando' && data.turno === user.id && data.turno_inicio === p.turno_inicio) {
              if (timerAutoFiredRef.current !== data.turno_inicio) {
                timerAutoFiredRef.current = data.turno_inicio;
                irseAlMazoRef.current?.("timeout");
              }
            }
          });
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo, user.id]);

  // Reconexión Realtime: al volver a primer plano o recuperar red, refetch + re-subscribe
  useEffect(() => {
    if (!codigo) return;
    async function ejecutarReconexion() {
      if (reconectandoRef.current) return;
      reconectandoRef.current = true;
      try { await reconectarRef.current?.(); }
      finally { reconectandoRef.current = false; }
    }
    function onVuelveAlFrente() {
      if (reconexionTimerRef.current) clearTimeout(reconexionTimerRef.current);
      reconexionTimerRef.current = setTimeout(ejecutarReconexion, 500);
    }
    function onVisible() { if (!document.hidden) onVuelveAlFrente(); }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVuelveAlFrente);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVuelveAlFrente);
      if (reconexionTimerRef.current) clearTimeout(reconexionTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo]);

  // Red de seguridad por polling: Realtime no reproduce eventos perdidos, así que mientras espero
  // al rival (sala sin rival, o partida en curso sin ser mi turno / con mi canto pendiente) releo
  // la fila cada 5s sin depender del canal. Solo reprocesa si la fila cambió.
  const esperandoRivalPolling = !!codigo && (
    pantalla === "esperando" ||
    (pantalla === "jugando" && partida?.estado === "jugando" && !partida?.ganador_id && (
      partida.accion_pendiente
        ? partida.accion_pendiente.cantado_por === user.id
        : partida.turno !== user.id
    ))
  );
  useEffect(() => {
    if (!esperandoRivalPolling) return;
    const id = setInterval(() => {
      if (document.hidden) return;
      refetchPartidaRef.current?.({ soloSiCambio: true });
    }, 5000);
    return () => clearInterval(id);
  }, [esperandoRivalPolling, codigo]);

  // Heartbeat de actividad propia (cada 20s) + detección de abandono del rival por
  // inactividad (>90s sin heartbeat suyo). Efecto separado del timer Anti-injusticia:
  // ese depende de "activo" (se detiene mientras espero respuesta a mi propio canto),
  // acá necesitamos cobertura continua en todo momento de la partida.
  useEffect(() => {
    if (!codigo) return;
    let abandonoDetectado = false;
    async function tick() {
      const p = partidaRef.current;
      if (!p || p.estado !== "jugando") return;
      if (abandonoDetectado) return;

      // El servidor anota mi latido, compara con el rival (hora del servidor) y declara el abandono si corresponde
      const { data, error } = await supabase.rpc("latido_partida", { p_codigo: codigo });
      if (error || !data) return; // error de red o respuesta vacía: se reintenta en el próximo ciclo

      if (data.estado === "abandono") {
        abandonoDetectado = true;
        refetchPartidaRef.current?.(); // relee la partida terminada: de ahí sale procesarFinPartida (victoria / torneo)
      } else if (data.estado !== "jugando") {
        refetchPartidaRef.current?.(); // la partida ya no está en juego: resincronizar el estado local
      }
    }
    tick();
    const intervalo = setInterval(tick, 20000);
    return () => clearInterval(intervalo);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo, soyJugador1]);

  async function tieneTorneoActivo() {
    const { data: inscripciones } = await supabase
      .from("torneo_jugadores")
      .select("torneo_id")
      .eq("jugador_id", user.id);
    const torneoIds = [...new Set((inscripciones || []).map(i => i.torneo_id))];
    if (torneoIds.length === 0) return false;
    const { data: torneosActivos } = await supabase
      .from("torneos")
      .select("id")
      .in("id", torneoIds)
      .in("estado", ["abierto", "en_curso"])
      .limit(1);
    return (torneosActivos?.length || 0) > 0;
  }

  async function crearSala() {
    if (await tieneTorneoActivo()) { setError("Estás anotado en un torneo en curso. No podés crear partidas 1vs1 hasta que termine."); setPantalla("menu"); return; }
    if (await tienePartidaActiva(user.id)) { setError("Ya tenés una partida activa. Finalizala antes de crear otra."); setPantalla("menu"); return; }

    // El servidor valida, descuenta la apuesta, anota la transacción y crea la sala
    const mazo = mezclar(MAZO);
    const mano1 = mazo.slice(0, 3);
    const mano2 = mazo.slice(3, 6);
    const { data, error: err } = await supabase.rpc("crear_sala", {
      p_apuesta: apuesta || 0,
      p_puntos: puntos || 30,
      p_mano1: JSON.stringify(mano1),
      p_mano2: JSON.stringify(mano2),
      p_avatar: avatarSrc(perfil?.avatar),
    });
    if (err || !data?.codigo) { setError(err?.message || "Error al crear sala"); setPantalla("menu"); return; }
    const cod = data.codigo;
    setCodigo(cod);
    salaEnEsperaRef.current = cod;
    setSoyJugador1(true);
    setMiMano(mano1);
    setManoRival(mano2);
    setPantalla("esperando");
  }

  async function unirseASala() {
    const cod = codigoInput.toUpperCase().trim();
    if (await tieneTorneoActivo()) { setError("Estás anotado en un torneo en curso. No podés unirte a partidas 1vs1 hasta que termine."); return; }
    // Verificar que el usuario no tenga ya una partida activa
    if (await tienePartidaActiva(user.id)) { setError("Ya tenés una partida activa. Finalizala antes de unirte a otra."); return; }
    // El servidor valida, descuenta la apuesta, anota la transacción y me pone como jugador2
    const { data, error: err } = await supabase.rpc("unirse_a_sala", { p_codigo: cod, p_avatar: avatarSrc(perfil?.avatar) });
    if (err || !data) { setError(err?.message || "No se pudo unir a la sala"); return; }
    setCodigo(cod);
    setSoyJugador1(false);
    setMiMano(JSON.parse(data.mano_jugador2));
    setManoRival(JSON.parse(data.mano_jugador1));
    setPartida(data);
    setPantalla("jugando");
    addLog("¡Partida iniciada!");
  }

  async function jugarCarta(idx) {
    if (!partida) return;
    if (resolviendoMano) return;
    if (partida.accion_pendiente) { setCartaSeleccionada(null); return; }
    if (partida.turno !== user.id) { addLog("No es tu turno"); return; }
    if (cartaSeleccionada !== idx) { setCartaSeleccionada(idx); return; }

    const carta = miMano[idx];
    const mesaActual = JSON.parse(partida.mesa || "[]");
    const nuevaMesa = [...mesaActual, { carta, jugador: user.id }];
    const rivalId = soyJugador1 ? partida.jugador2_id : partida.jugador1_id;
    const nuevaMiMano = miMano.filter((_, i) => i !== idx);
    const manoField = soyJugador1 ? 'mano_jugador1' : 'mano_jugador2';

    // Optimistic update: remove played card immediately
    setMiMano(nuevaMiMano);
    setCartaSeleccionada(null);
    reproducirSonidoCarta();
    addLog(`Jugaste: ${carta.num} de ${carta.palo}`);

    let updateData = {
      mesa: JSON.stringify(nuevaMesa),
      turno: rivalId,
      [manoField]: JSON.stringify(nuevaMiMano),
      turno_inicio: new Date().toISOString(),
    };

    // When both players have played in this round, resolve it
    if (nuevaMesa.length % 2 === 0) {
      const nRondas = nuevaMesa.length / 2;
      const cardA = nuevaMesa[nuevaMesa.length - 2];
      const cardB = nuevaMesa[nuevaMesa.length - 1];
      const vA = valorTruco(cardA.carta), vB = valorTruco(cardB.carta);
      const ganadorRonda = vA > vB ? cardA.jugador : vB > vA ? cardB.jugador : null;

      addLog(ganadorRonda
        ? `Ronda ${nRondas}: ganó ${ganadorRonda === user.id ? 'vos' : 'el rival'}`
        : `Ronda ${nRondas}: empate`
      );

      // Build bazas array for resolverGanadorMano (A=jugador1, B=jugador2)
      const j1 = partida.jugador1_id, j2 = partida.jugador2_id;
      const bazas = [];
      for (let i = 0; i < nuevaMesa.length; i += 2) {
        const a = nuevaMesa[i], b = nuevaMesa[i + 1];
        const va = valorTruco(a.carta), vb = valorTruco(b.carta);
        if (va > vb) bazas.push(a.jugador === j1 ? "A" : "B");
        else if (vb > va) bazas.push(b.jugador === j1 ? "A" : "B");
        else bazas.push("parda");
      }
      const manoEs = (partida.mano_id || j1) === j1 ? "A" : "B";
      const res = resolverGanadorMano(bazas, manoEs);
      const ganadorMano = res === "A" ? j1 : res === "B" ? j2 : null;

      if (ganadorMano) {
        const { data: freshMano, error: errFreshMano } = await supabase
          .from("partidas")
          .select("puntos_mano, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
          .eq("codigo", codigo)
          .single();
        if (errFreshMano || !freshMano) { console.error("jugarCarta fetch fresco mano:", errFreshMano); return; }
        const puntosMano = freshMano.puntos_mano || 1;
        const nuevoPuntos1 = (freshMano.puntos1 || 0) + (ganadorMano === partida.jugador1_id ? puntosMano : 0);
        const nuevoPuntos2 = (freshMano.puntos2 || 0) + (ganadorMano === partida.jugador2_id ? puntosMano : 0);
        const puntosObjetivo = partida.puntos || 15;
        addLog(`¡${ganadorMano === user.id ? 'Ganaste' : 'Perdiste'} la mano! (+${puntosMano} pt${puntosMano > 1 ? 's' : ''})`);

        if (nuevoPuntos1 >= puntosObjetivo || nuevoPuntos2 >= puntosObjetivo) {
          const ganadorId = nuevoPuntos1 >= puntosObjetivo ? partida.jugador1_id : partida.jugador2_id;
          updateData = { ...updateData, puntos1: nuevoPuntos1, puntos2: nuevoPuntos2, puntos_mano: 1, accion_pendiente: null, ganador_id: ganadorId, estado: "terminada", finalizado_en: new Date().toISOString(), motivo_fin: "puntaje", debia_jugada_id: null };
          // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
          appendJugadasLog({ ...partida, ...freshMano }, updateData, { userId: user.id });
        } else {
          // New hand: two-step update so both players see the mesa before it clears
          setResolviendoMano(true);
          // Step 1: keep mesa visible, update scores; turno=user.id blocks both players
          const paso1 = {
            mesa: JSON.stringify(nuevaMesa),
            [manoField]: JSON.stringify(nuevaMiMano),
            puntos1: nuevoPuntos1,
            puntos2: nuevoPuntos2,
            puntos_mano: 1,
            envido_jugado: false,
            truco_jugado: false,
            truco_nivel: null,
            truco_derecho_de: null,
            truco_en_pausa: null,
            accion_pendiente: null,
            envido_resultado: null,
            turno: user.id,
          };
          // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
          appendJugadasLog({ ...partida, ...freshMano }, paso1, { userId: user.id });
          await supabase.from("partidas").update(paso1).eq("codigo", codigo);
          // Step 2: after delay, clear mesa and deal new hand
          await new Promise(resolve => setTimeout(resolve, 1500));
          const nuevoMazo = mezclar(MAZO);
          reproducirSonidoRepartir();
          const manoActual = partida.mano_id || partida.jugador1_id;
          const siguienteMano = manoActual === partida.jugador1_id ? partida.jugador2_id : partida.jugador1_id;
          await supabase.from("partidas").update({
            mesa: JSON.stringify([]),
            mano_jugador1: JSON.stringify(nuevoMazo.slice(0, 3)),
            mano_jugador2: JSON.stringify(nuevoMazo.slice(3, 6)),
            mano_original_j1: JSON.stringify(nuevoMazo.slice(0, 3)),
            mano_original_j2: JSON.stringify(nuevoMazo.slice(3, 6)),
            turno: siguienteMano,
            mano_id: siguienteMano,
            turno_inicio: new Date().toISOString(),
          }).eq("codigo", codigo);
          setResolviendoMano(false);
          return;
        }
      } else {
        updateData.turno = ganadorRonda !== null ? ganadorRonda : cardA.jugador;
      }
    }

    await supabase.from("partidas").update(updateData).eq("codigo", codigo);
  }

  async function salirDePartida() {
    if (pantalla === "esperando" && codigo) {
      // Sala sin rival: el servidor la cancela y devuelve la apuesta, solo si sigue en "esperando"
      const { data: res, error: errCancel } = await supabase.rpc("cancelar_sala", { p_codigo: codigo });
      if (errCancel) {
        console.error("salirDePartida esperando cancelar_sala:", errCancel);
      } else if (res && res.cancelada === false) {
        if (res.estado === "jugando") {
          // El rival se unió justo: no salgo, releo la partida para entrar a jugar
          refetchPartidaRef.current?.();
          return;
        }
      }
      // Solo si no hubo error: si falló, la ref queda para que el cleanup al desmontar reintente la cancelación
      if (!errCancel) salaEnEsperaRef.current = null;
    } else if (partida && partida.estado === "jugando") {
      const rivalId = soyJugador1 ? partida.jugador2_id : partida.jugador1_id;
      if (rivalId) {
        pagoProcesadoRef.current = true;
        const updateAbandono = {
          ganador_id: rivalId, estado: "terminada", finalizado_en: new Date().toISOString(),
          motivo_fin: "abandono", debia_jugada_id: null,
          ultimo_canto: { tag: "salio_de_partida", por: user.id, ts: Date.now() },
        };
        // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
        appendJugadasLog({ ...partida }, updateAbandono, { userId: user.id });
        await supabase.from("partidas")
          .update(updateAbandono)
          .eq("codigo", codigo);
      }
    }
    localStorage.removeItem(`truco_partida_${user.id}`); // solo si efectivamente salgo (no si me quedo porque el rival se unió justo)
    volver();
  }

  async function cantarTruco() {
    if (!partida || partida.accion_pendiente || partida.truco_jugado) return;
    if (partida.turno !== user.id) return;
    reproducirVoz('truco');
    const nuevoEstado = {
      accion_pendiente: { tipo: 'truco', nivel: 1, cantado_por: user.id, si_quiero: 2, si_no: 1 },
      truco_jugado: true,
      turno_inicio: new Date().toISOString(),
      ultimo_canto: { tag: "truco", por: user.id, ts: Date.now() },
    };
    // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
    appendJugadasLog({ ...partida }, nuevoEstado, { userId: user.id });
    await supabase.from("partidas").update(nuevoEstado).eq("codigo", codigo);
    addLog("¡Truco!");
  }

  async function subirTruco() {
    const acc = partida?.accion_pendiente;
    if (!acc || acc.tipo !== 'truco' || acc.cantado_por === user.id || acc.nivel >= 3) return;
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida?.accion_pendiente) { console.error("subirTruco fetch fresco:", errFresh); return; }
    const accFresh = freshPartida.accion_pendiente;
    if (accFresh.tipo !== 'truco' || accFresh.cantado_por === user.id || accFresh.nivel >= 3) return;
    const nuevoNivel = accFresh.nivel + 1;
    const labels = { 2: 'Retruco', 3: 'Vale cuatro' };
    reproducirVoz(nuevoNivel === 2 ? 'retruco' : 'vale_cuatro');
    const nuevoEstado = {
      accion_pendiente: { tipo: 'truco', nivel: nuevoNivel, cantado_por: user.id, si_quiero: nuevoNivel + 1, si_no: nuevoNivel },
      turno_inicio: new Date().toISOString(),
      ultimo_canto: { tag: nuevoNivel === 2 ? "retruco" : "vale_cuatro", por: user.id, ts: Date.now() },
    };
    // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
    appendJugadasLog({ ...partida, ...freshPartida }, nuevoEstado, { userId: user.id });
    await supabase.from("partidas").update(nuevoEstado).eq("codigo", codigo);
    addLog(`¡${labels[nuevoNivel]}!`);
  }

  // Escalada DIFERIDA: el que tiene el derecho (aceptó el último nivel) la ejerce
  // en su propio turno, sin que haya un canto del rival pendiente en este momento.
  async function escalarTrucoDiferido() {
    if (!partida || partida.accion_pendiente) return;
    if (partida.turno !== user.id) return;
    if (partida.truco_derecho_de !== user.id) return;
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, turno, truco_derecho_de, truco_nivel, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida) { console.error("escalarTrucoDiferido fetch fresco:", errFresh); return; }
    if (freshPartida.accion_pendiente) return;
    if (freshPartida.turno !== user.id) return;
    if (freshPartida.truco_derecho_de !== user.id) return;
    const nivelActual = freshPartida.truco_nivel || 0;
    if (nivelActual >= 3) return;
    const nuevoNivel = nivelActual + 1;
    const labels = { 2: 'Retruco', 3: 'Vale cuatro' };
    reproducirVoz(nuevoNivel === 2 ? 'retruco' : 'vale_cuatro');
    const nuevoEstado = {
      accion_pendiente: { tipo: 'truco', nivel: nuevoNivel, cantado_por: user.id, si_quiero: nuevoNivel + 1, si_no: nuevoNivel },
      turno_inicio: new Date().toISOString(),
      ultimo_canto: { tag: nuevoNivel === 2 ? "retruco" : "vale_cuatro", por: user.id, ts: Date.now() },
    };
    // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
    appendJugadasLog({ ...partida, ...freshPartida }, nuevoEstado, { userId: user.id });
    await supabase.from("partidas").update(nuevoEstado).eq("codigo", codigo);
    addLog(`¡${labels[nuevoNivel]}!`);
  }

  async function cantarEnvido(subtipo) {
    if (!partida || partida.accion_pendiente || partida.envido_jugado) return;
    if (partida.turno !== user.id) return;
    if (JSON.parse(partida.mesa || "[]").length >= 2) return;
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, envido_jugado, turno, mesa, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida) { console.error("cantarEnvido fetch fresco:", errFresh); return; }
    if (freshPartida.accion_pendiente || freshPartida.envido_jugado) return;
    if (freshPartida.turno !== user.id) return;
    if (JSON.parse(freshPartida.mesa || "[]").length >= 2) return;
    const puntosObj = partida.puntos || 15;
    const falta = calcularFalta(puntosObj, freshPartida.puntos1 || 0, freshPartida.puntos2 || 0);
    const VALS = { envido: 2, real_envido: 3, falta_envido: falta };
    reproducirVoz(VOZ_ENV[subtipo] || 'envido');
    const nuevoEstado = {
      accion_pendiente: {
        tipo: 'envido', subtipo, cadena: [subtipo],
        cantado_por: user.id, si_quiero: VALS[subtipo], si_no: 1,
      },
      envido_jugado: true,
      turno_inicio: new Date().toISOString(),
      ultimo_canto: { tag: subtipo, por: user.id, ts: Date.now() },
    };
    // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
    appendJugadasLog({ ...partida, ...freshPartida }, nuevoEstado, { userId: user.id });
    await supabase.from("partidas").update(nuevoEstado).eq("codigo", codigo);
    addLog(`¡${LABEL_ENV[subtipo]}!`);
  }

  async function cantarEnvidoSobreTruco(subtipo) {
    const acc = partida?.accion_pendiente;
    if (!acc || acc.tipo !== 'truco' || acc.nivel !== 1 || acc.cantado_por === user.id) return;
    if (partida.envido_jugado) return;
    if (JSON.parse(partida.mesa || "[]").length >= 2) return;
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, envido_jugado, mesa, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida) { console.error("cantarEnvidoSobreTruco fetch fresco:", errFresh); return; }
    const accFresh = freshPartida.accion_pendiente;
    if (!accFresh || accFresh.tipo !== 'truco' || accFresh.nivel !== 1 || accFresh.cantado_por === user.id) return;
    if (freshPartida.envido_jugado) return;
    if (JSON.parse(freshPartida.mesa || "[]").length >= 2) return;
    const puntosObj = partida.puntos || 15;
    const falta = calcularFalta(puntosObj, freshPartida.puntos1 || 0, freshPartida.puntos2 || 0);
    const VALS = { envido: 2, real_envido: 3, falta_envido: falta };
    reproducirVoz(VOZ_ENV[subtipo] || 'envido');
    const nuevoEstado = {
      truco_en_pausa: accFresh,
      accion_pendiente: {
        tipo: 'envido', subtipo, cadena: [subtipo],
        cantado_por: user.id, si_quiero: VALS[subtipo], si_no: 1,
      },
      envido_jugado: true,
      turno_inicio: new Date().toISOString(),
      ultimo_canto: { tag: subtipo, por: user.id, ts: Date.now() },
    };
    // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
    appendJugadasLog({ ...partida, ...freshPartida }, nuevoEstado, { userId: user.id });
    await supabase.from("partidas").update(nuevoEstado).eq("codigo", codigo);
    addLog(`¡${LABEL_ENV[subtipo]}! (el Truco queda en pausa)`);
  }

  async function escalarEnvido(subtipo) {
    const acc = partida?.accion_pendiente;
    if (!acc || acc.tipo !== 'envido' || acc.cantado_por === user.id) return;
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida?.accion_pendiente) { console.error("escalarEnvido fetch fresco:", errFresh); return; }
    const accFresh = freshPartida.accion_pendiente;
    if (accFresh.subtipo === 'falta_envido') return;
    if (accFresh.subtipo === 'real_envido' && subtipo !== 'falta_envido') return;
    const vecesEnvido = (accFresh.cadena || []).filter(s => s === 'envido').length;
    if (subtipo === 'envido' && vecesEnvido >= 2) return;
    const puntosObj = partida.puntos || 15;
    const falta = calcularFalta(puntosObj, freshPartida.puntos1 || 0, freshPartida.puntos2 || 0);
    const VALS = { envido: 2, real_envido: 3, falta_envido: falta };
    const nuevaCadena = [...(accFresh.cadena || [accFresh.subtipo]), subtipo];
    reproducirVoz(VOZ_ENV[subtipo] || 'envido');
    const nuevoEstado = {
      accion_pendiente: {
        tipo: 'envido', subtipo, cadena: nuevaCadena,
        cantado_por: user.id,
        si_quiero: subtipo === 'falta_envido' ? falta : accFresh.si_quiero + VALS[subtipo],
        si_no: accFresh.si_quiero,
      },
      turno_inicio: new Date().toISOString(),
      ultimo_canto: { tag: subtipo, por: user.id, ts: Date.now() },
    };
    // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
    appendJugadasLog({ ...partida, ...freshPartida }, nuevoEstado, { userId: user.id });
    await supabase.from("partidas").update(nuevoEstado).eq("codigo", codigo);
    addLog(`¡${nuevaCadena.map(s => LABEL_ENV[s]).join(' + ')}!`);
  }

  async function quiero() {
    if (respuestaCantoEjecutandoRef.current) return;
    const acc = partida?.accion_pendiente;
    if (!acc || acc.cantado_por === user.id) return;
    respuestaCantoEjecutandoRef.current = true;
    setRespuestaCantoBloqueada(true);
    reproducirVoz('quiero');
    const puntosObj = partida.puntos || 15;

    if (acc.tipo === 'truco') {
      const { data: freshPartida, error: errFresh } = await supabase
        .from("partidas")
        .select("accion_pendiente, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
        .eq("codigo", codigo)
        .single();
      if (errFresh || !freshPartida?.accion_pendiente) {
        console.error("quiero truco fetch fresco:", errFresh);
        respuestaCantoEjecutandoRef.current = false;
        setRespuestaCantoBloqueada(false);
        return;
      }
      const accFresh = freshPartida.accion_pendiente;
      if (accFresh.cantado_por === user.id) {
        respuestaCantoEjecutandoRef.current = false;
        setRespuestaCantoBloqueada(false);
        return;
      }
      const updateTruco = {
        accion_pendiente: null,
        puntos_mano: accFresh.si_quiero,
        truco_nivel: accFresh.nivel,
        truco_derecho_de: user.id,
        turno_inicio: new Date().toISOString(),
        ultimo_canto: { tag: "quiero", por: user.id, ts: Date.now() },
      };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, updateTruco, { userId: user.id });
      const { error: errQuieroTruco } = await supabase.from("partidas").update(updateTruco).eq("codigo", codigo);
      if (errQuieroTruco) {
        console.error("[quiero truco] UPDATE falló:", errQuieroTruco);
      } else {
        addLog(`Quiero. Mano vale ${accFresh.si_quiero} pt${accFresh.si_quiero > 1 ? 's' : ''}.`);
      }
      respuestaCantoEjecutandoRef.current = false;
      setRespuestaCantoBloqueada(false);
      return;
    }

    // Envido: fetch fresco antes de comparar y sumar
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida?.accion_pendiente) {
      console.error("quiero envido fetch fresco:", errFresh);
      respuestaCantoEjecutandoRef.current = false;
      setRespuestaCantoBloqueada(false);
      return;
    }
    const accFresh = freshPartida.accion_pendiente;
    if (accFresh.cantado_por === user.id) {
      respuestaCantoEjecutandoRef.current = false;
      setRespuestaCantoBloqueada(false);
      return;
    }

    // Envido: comparar valores
    const mano1 = JSON.parse(partida.mano_original_j1 || partida.mano_jugador1);
    const mano2 = JSON.parse(partida.mano_original_j2 || partida.mano_jugador2);
    const manoEsJ1 = (partida.mano_id || partida.jugador1_id) === partida.jugador1_id; // mismo criterio que jugarCarta: sin mano_id, el mano es j1
    const { puntosJ1: v1, puntosJ2: v2, ganador: ganadorEnvJ } = resolverEnvido(mano1, mano2, manoEsJ1);
    const ganadorEnv = ganadorEnvJ === "j1" ? partida.jugador1_id : partida.jugador2_id;
    const miVal = soyJugador1 ? v1 : v2, rivalVal = soyJugador1 ? v2 : v1;

    const ptosEnvido = accFresh.si_quiero;

    addLog(`Quiero. Vos: ${miVal} | Rival: ${rivalVal}. +${ptosEnvido} para ${ganadorEnv === user.id ? 'vos' : 'rival'}`);

    // Textos para los globos: el ganador muestra sus puntos, el perdedor "Son buenas"
    const j1GanaEnv = ganadorEnv === partida.jugador1_id;
    const envidoRes = {
      texto_j1: j1GanaEnv ? `¡Son ${v1}!` : "Son buenas",
      texto_j2: j1GanaEnv ? "Son buenas" : `¡Son ${v2}!`,
    };

    const np1 = (freshPartida.puntos1 || 0) + (ganadorEnv === partida.jugador1_id ? ptosEnvido : 0);
    const np2 = (freshPartida.puntos2 || 0) + (ganadorEnv === partida.jugador2_id ? ptosEnvido : 0);
    if (np1 >= puntosObj || np2 >= puntosObj) {
      const ganadorId = np1 >= puntosObj ? partida.jugador1_id : partida.jugador2_id;
      const updateGameOver = { accion_pendiente: null, truco_en_pausa: null, puntos1: np1, puntos2: np2, ganador_id: ganadorId, estado: "terminada", envido_resultado: envidoRes, finalizado_en: new Date().toISOString(), motivo_fin: "puntaje", debia_jugada_id: null, ultimo_canto: { tag: "quiero", por: user.id, ts: Date.now() } };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, updateGameOver, { userId: user.id });
      const { error } = await supabase.from("partidas").update(updateGameOver).eq("codigo", codigo);
      if (error) console.error("quiero envido gameOver:", error);
    } else {
      const updateContinua = { accion_pendiente: partida.truco_en_pausa || null, truco_en_pausa: null, puntos1: np1, puntos2: np2, turno_inicio: new Date().toISOString(), envido_resultado: envidoRes, ultimo_canto: { tag: "quiero", por: user.id, ts: Date.now() } };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, updateContinua, { userId: user.id });
      const { error } = await supabase.from("partidas").update(updateContinua).eq("codigo", codigo);
      if (error) console.error("quiero envido:", error);
      // Limpiar envido_resultado después de que ambos clientes alcancen a mostrarlo (2.5s display + margen de red)
      setTimeout(async () => {
        const { error: errClean } = await supabase.from("partidas").update({ envido_resultado: null }).eq("codigo", codigo);
        if (errClean) console.error("quiero envido cleanup:", errClean);
      }, 4000);
    }
    respuestaCantoEjecutandoRef.current = false;
    setRespuestaCantoBloqueada(false);
  }

  async function noQuiero() {
    if (respuestaCantoEjecutandoRef.current) return;
    const acc = partida?.accion_pendiente;
    if (!acc || acc.cantado_por === user.id) return;
    respuestaCantoEjecutandoRef.current = true;
    setRespuestaCantoBloqueada(true);
    reproducirVoz('no_quiero');
    const puntosObj = partida.puntos || 15;

    if (acc.tipo === 'envido') {
      const { data: freshPartida, error: errFresh } = await supabase
        .from("partidas")
        .select("accion_pendiente, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
        .eq("codigo", codigo)
        .single();
      if (errFresh || !freshPartida?.accion_pendiente) {
        console.error("noQuiero envido fetch fresco:", errFresh);
        respuestaCantoEjecutandoRef.current = false;
        setRespuestaCantoBloqueada(false);
        return;
      }
      const accFresh = freshPartida.accion_pendiente;
      if (accFresh.cantado_por === user.id) {
        respuestaCantoEjecutandoRef.current = false;
        setRespuestaCantoBloqueada(false);
        return;
      }
      const callerEsJ1 = accFresh.cantado_por === partida.jugador1_id;
      const np1 = (freshPartida.puntos1 || 0) + (callerEsJ1 ? accFresh.si_no : 0);
      const np2 = (freshPartida.puntos2 || 0) + (!callerEsJ1 ? accFresh.si_no : 0);
      addLog(`No quiero. El rival suma ${accFresh.si_no} pt${accFresh.si_no > 1 ? 's' : ''}.`);
      const gameOver = np1 >= puntosObj || np2 >= puntosObj;
      const ganadorId = np1 >= puntosObj ? partida.jugador1_id : partida.jugador2_id;
      if (gameOver) {
        const updateGameOver = { accion_pendiente: null, truco_en_pausa: null, puntos1: np1, puntos2: np2, ganador_id: ganadorId, estado: "terminada", finalizado_en: new Date().toISOString(), motivo_fin: "puntaje", debia_jugada_id: null, ultimo_canto: { tag: "no_quiero", por: user.id, ts: Date.now() } };
        // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
        appendJugadasLog({ ...partida, ...freshPartida }, updateGameOver, { userId: user.id });
        const { error } = await supabase.from("partidas").update(updateGameOver).eq("codigo", codigo);
        if (error) console.error("noQuiero envido gameOver:", error);
      } else {
        const updateContinua = { accion_pendiente: partida.truco_en_pausa || null, truco_en_pausa: null, puntos1: np1, puntos2: np2, turno_inicio: new Date().toISOString(), ultimo_canto: { tag: "no_quiero", por: user.id, ts: Date.now() } };
        // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
        appendJugadasLog({ ...partida, ...freshPartida }, updateContinua, { userId: user.id });
        const { error } = await supabase.from("partidas").update(updateContinua).eq("codigo", codigo);
        if (error) console.error("noQuiero envido:", error);
      }
      respuestaCantoEjecutandoRef.current = false;
      setRespuestaCantoBloqueada(false);
      return;
    }

    // Truco rechazado: termina la mano
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("accion_pendiente, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh || !freshPartida?.accion_pendiente) {
      console.error("noQuiero truco fetch fresco:", errFresh);
      respuestaCantoEjecutandoRef.current = false;
      setRespuestaCantoBloqueada(false);
      return;
    }
    const accFresh = freshPartida.accion_pendiente;
    if (accFresh.cantado_por === user.id) {
      respuestaCantoEjecutandoRef.current = false;
      setRespuestaCantoBloqueada(false);
      return;
    }
    const callerEsJ1 = accFresh.cantado_por === partida.jugador1_id;
    const np1 = (freshPartida.puntos1 || 0) + (callerEsJ1 ? accFresh.si_no : 0);
    const np2 = (freshPartida.puntos2 || 0) + (!callerEsJ1 ? accFresh.si_no : 0);
    addLog(`No quiero. El rival suma ${accFresh.si_no} pt${accFresh.si_no > 1 ? 's' : ''}.`);
    const gameOver = np1 >= puntosObj || np2 >= puntosObj;
    const ganadorId = np1 >= puntosObj ? partida.jugador1_id : partida.jugador2_id;
    if (gameOver) {
      const updateGameOver = { accion_pendiente: null, puntos1: np1, puntos2: np2, puntos_mano: 1, ganador_id: ganadorId, estado: "terminada", finalizado_en: new Date().toISOString(), motivo_fin: "puntaje", debia_jugada_id: null, ultimo_canto: { tag: "no_quiero", por: user.id, ts: Date.now() } };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, updateGameOver, { userId: user.id });
      const { error } = await supabase.from("partidas").update(updateGameOver).eq("codigo", codigo);
      if (error) console.error("noQuiero truco gameOver:", error);
    } else {
      const nuevoMazo = mezclar(MAZO);
      const manoActualNQ = partida.mano_id || partida.jugador1_id;
      const siguienteManoNQ = manoActualNQ === partida.jugador1_id ? partida.jugador2_id : partida.jugador1_id;
      const updateRedeal = {
        accion_pendiente: null, puntos1: np1, puntos2: np2, puntos_mano: 1,
        envido_jugado: false, truco_jugado: false,
        truco_nivel: null, truco_derecho_de: null, truco_en_pausa: null,
        envido_resultado: null,
        mesa: JSON.stringify([]),
        mano_jugador1: JSON.stringify(nuevoMazo.slice(0, 3)),
        mano_jugador2: JSON.stringify(nuevoMazo.slice(3, 6)),
        mano_original_j1: JSON.stringify(nuevoMazo.slice(0, 3)),
        mano_original_j2: JSON.stringify(nuevoMazo.slice(3, 6)),
        turno: siguienteManoNQ,
        mano_id: siguienteManoNQ,
        turno_inicio: new Date().toISOString(),
        ultimo_canto: { tag: "no_quiero", por: user.id, ts: Date.now() },
      };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, updateRedeal, { userId: user.id });
      const { error } = await supabase.from("partidas").update(updateRedeal).eq("codigo", codigo);
      if (error) console.error("noQuiero truco:", error);
    }
    respuestaCantoEjecutandoRef.current = false;
    setRespuestaCantoBloqueada(false);
  }

  async function irseAlMazo(origen = "manual") {
    if (irseAlMazoEjecutandoRef.current) return;
    if (!partida || resolviendoMano || partida.accion_pendiente) return;
    if (partidaRef.current?.estado !== 'jugando') return;
    irseAlMazoEjecutandoRef.current = true;
    setIrseAlMazoBloqueado(true);
    const { data: freshPartida, error: errFresh } = await supabase
      .from("partidas")
      .select("estado, puntos_mano, envido_jugado, mesa, truco_nivel, puntos1, puntos2, jugadas_log") // DEBUG TEMPORAL — PERSISTENCIA: agregar jugadas_log al select
      .eq("codigo", codigo)
      .single();
    if (errFresh) { console.error("irseAlMazo fetch fresco:", errFresh); irseAlMazoEjecutandoRef.current = false; setIrseAlMazoBloqueado(false); return; }
    if (freshPartida?.estado !== 'jugando') { irseAlMazoEjecutandoRef.current = false; setIrseAlMazoBloqueado(false); return; }
    const motivoFin = origen === "timeout" ? "timeout" : "abandono";
    const debiaJugadaId = origen === "timeout" ? partida.turno : null;
    const puntosObj = partida.puntos || 15;
    const rivalId = user.id === partida.jugador1_id ? partida.jugador2_id : partida.jugador1_id;
    const rivalEsJ1 = rivalId === partida.jugador1_id;
    const mesaLen = JSON.parse(freshPartida.mesa || "[]").length;
    const envidoVivo = !freshPartida.envido_jugado && mesaLen < 2;
    const puntoEnvido = envidoVivo ? 1 : 0;
    const ptsParaRival = (freshPartida.puntos_mano || 1) + puntoEnvido;
    const np1 = (freshPartida.puntos1 || 0) + (rivalEsJ1 ? ptsParaRival : 0);
    const np2 = (freshPartida.puntos2 || 0) + (!rivalEsJ1 ? ptsParaRival : 0);
    addLog(`Te fuiste al mazo. Rival suma ${ptsParaRival} pt${ptsParaRival > 1 ? 's' : ''}${puntoEnvido ? ' (incl. envido)' : ''}.`);
    reproducirVoz('me_voy_al_mazo');
    const gameOver = np1 >= puntosObj || np2 >= puntosObj;
    const ganadorId = np1 >= puntosObj ? partida.jugador1_id : partida.jugador2_id;
    if (gameOver) {
      const updateGameOver = {
        accion_pendiente: null, puntos1: np1, puntos2: np2,
        puntos_mano: 1, ganador_id: ganadorId, estado: "terminada",
        finalizado_en: new Date().toISOString(), motivo_fin: motivoFin, debia_jugada_id: debiaJugadaId,
        ultimo_canto: { tag: "me_voy_al_mazo", por: user.id, ts: Date.now() },
      };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, updateGameOver, { userId: user.id });
      const { error } = await supabase.from("partidas").update(updateGameOver).eq("codigo", codigo);
      if (error) console.error("irseAlMazo gameOver:", error);
      irseAlMazoEjecutandoRef.current = false;
      setIrseAlMazoBloqueado(false);
    } else {
      // Paso 1: publicar puntaje — la suscripción lo muestra en ambos clientes
      setResolviendoMano(true);
      const paso1 = {
        accion_pendiente: null, puntos1: np1, puntos2: np2, puntos_mano: 1,
        envido_jugado: false, truco_jugado: false,
        truco_nivel: null, truco_derecho_de: null, truco_en_pausa: null,
        envido_resultado: null,
        turno: user.id,
        ultimo_canto: { tag: "me_voy_al_mazo", por: user.id, ts: Date.now() },
      };
      // DEBUG TEMPORAL — PERSISTENCIA jugadas_log (sacar junto con el panel de debug — ver checklist DROP COLUMN)
      appendJugadasLog({ ...partida, ...freshPartida }, paso1, { userId: user.id });
      const { error: err1 } = await supabase.from("partidas").update(paso1).eq("codigo", codigo);
      if (err1) { console.error("irseAlMazo paso1:", err1); setResolviendoMano(false); irseAlMazoEjecutandoRef.current = false; setIrseAlMazoBloqueado(false); return; }
      // Paso 2: tras la misma pausa que jugarCarta, repartir nueva mano
      await new Promise(resolve => setTimeout(resolve, 1500));
      const nuevoMazo = mezclar(MAZO);
      const manoActual = partida.mano_id || partida.jugador1_id;
      const siguienteMano = manoActual === partida.jugador1_id ? partida.jugador2_id : partida.jugador1_id;
      const { error: err2 } = await supabase.from("partidas").update({
        mesa: JSON.stringify([]),
        mano_jugador1: JSON.stringify(nuevoMazo.slice(0, 3)),
        mano_jugador2: JSON.stringify(nuevoMazo.slice(3, 6)),
        mano_original_j1: JSON.stringify(nuevoMazo.slice(0, 3)),
        mano_original_j2: JSON.stringify(nuevoMazo.slice(3, 6)),
        turno: siguienteMano,
        mano_id: siguienteMano,
        turno_inicio: new Date().toISOString(),
      }).eq("codigo", codigo);
      if (err2) console.error("irseAlMazo paso2:", err2);
      setResolviendoMano(false);
      irseAlMazoEjecutandoRef.current = false;
      setIrseAlMazoBloqueado(false);
    }
  }

  irseAlMazoRef.current = irseAlMazo;
  noQuieroRef.current = noQuiero;

  /* ─── revancha ─── */
  async function solicitarRevancha() {
    if (!channelRef.current || pidiendoRevanchaRef.current) return;
    // Solo bloqueo si el rival ya estuvo en el canal y ahora no está (si nunca lo vi, puede tener una versión sin presencia: dejo pasar;
    // si todavía no hubo sync o el canal está caído, también)
    if (presenciaListaRef.current && rivalVistoRef.current && !rivalPresenteRef.current) {
      setRevanchaMensaje("Tu rival ya salió de la partida");
      setRevanchaEstado("cancelada");
      setTimeout(() => setRevanchaEstado(null), 4000);
      return;
    }
    pidiendoRevanchaRef.current = true;
    const { error: errPedir } = await supabase.rpc("pedir_revancha", { p_codigo: codigo });
    pidiendoRevanchaRef.current = false;
    if (errPedir) {
      setRevanchaMensaje(errPedir.message || "");
      setRevanchaEstado("cancelada");
      setTimeout(() => setRevanchaEstado(null), 4000);
      return;
    }
    if (!channelRef.current) return;
    revanchaEntradaRef.current = false;
    revanchaConectandoRef.current = false;
    setRevanchaMensaje("");
    setRevanchaEstado("esperando_rival");
    channelRef.current.send({ type: "broadcast", event: "revancha_request" });
    arrancarTemporizadorRevancha();
  }

  // Cuenta regresiva de 30 s mientras espero al rival. Si se agota estando "conectando" (revancha ya cobrada pero sin encontrar
  // la partida nueva), avisa cómo pedir ayuda; si no, simplemente vuelve al estado inicial.
  function arrancarTemporizadorRevancha() {
    if (revanchaTimerRef.current) clearInterval(revanchaTimerRef.current);
    setRevanchaTimer(30);
    revanchaTimerRef.current = setInterval(() => {
      setRevanchaTimer(t => {
        if (t <= 1) {
          clearInterval(revanchaTimerRef.current);
          if (revanchaConectandoRef.current) {
            revanchaConectandoRef.current = false;
            setRevanchaMensaje(`No pudimos abrir la revancha. Si te cobraron la apuesta, avisá a soporte con el código ${codigo}`);
            setRevanchaEstado(prev => prev === "esperando_rival" ? "cancelada" : prev);
            setTimeout(() => setRevanchaEstado(null), 10000);
          } else {
            setRevanchaMensaje("Tu rival no respondió a tiempo");
            setRevanchaEstado(prev => prev === "esperando_rival" ? "cancelada" : prev);
            setTimeout(() => setRevanchaEstado(prev => prev === "cancelada" ? null : prev), 3000);
          }
          return 30;
        }
        return t - 1;
      });
    }, 1000);
  }

  function cancelarRevancha() {
    if (revanchaTimerRef.current) clearInterval(revanchaTimerRef.current);
    revanchaConectandoRef.current = false;
    setRevanchaMensaje("");
    setRevanchaEstado(null);
    setRevanchaTimer(30);
  }

  async function aceptarRevancha() {
    if (aceptandoRevanchaRef.current) return;
    aceptandoRevanchaRef.current = true;
    try {
      setRevanchaMensaje("");
      setRevanchaEstado("procesando");
      const mazo = mezclar(MAZO);
      const mano1 = mazo.slice(0, 3);
      const mano2 = mazo.slice(3, 6);

      // El servidor valida a los dos, cobra la apuesta a los dos, anota las transacciones y crea la partida nueva
      const { data, error: errAceptar } = await supabase.rpc("aceptar_revancha", {
        p_codigo: codigo,
        p_mano1: JSON.stringify(mano1),
        p_mano2: JSON.stringify(mano2),
      });
      if (errAceptar || !data) {
        setRevanchaMensaje(errAceptar?.message || "");
        setRevanchaEstado("cancelada");
        setTimeout(() => setRevanchaEstado(null), 4000);
        const motivo = /saldo/i.test(errAceptar?.message || "") ? errAceptar.message : "La revancha no se pudo crear";
        if (channelRef.current) channelRef.current.send({ type: "broadcast", event: "revancha_reject", payload: { motivo } });
        return;
      }

      // Avisar al rival antes de cambiar de código (el cambio recrea el canal); espera máxima de 3 s, después sigo igual
      if (channelRef.current) {
        await Promise.race([
          channelRef.current.send({ type: "broadcast", event: "revancha_accept", payload: { nuevoCodigo: data.codigo } }).catch(() => {}),
          new Promise(r => setTimeout(r, 3000)),
        ]);
      }

      // Aceptante entra como jugador1
      pagoProcesadoRef.current = false;
      accionLogueadaRef.current = null;
      setResultadoPartida(null);
      setRevanchaEstado(null);
      setCartaSeleccionada(null);
      setJugadasLog(prev => [...prev.slice(-59), { id: Date.now() + Math.random(), texto: "Comienza la revancha" }]);
      setPartida(data);
      setSoyJugador1(true);
      setMiMano(JSON.parse(data.mano_jugador1));
      setManoRival(JSON.parse(data.mano_jugador2));
      setPantalla("jugando");
      setCodigo(data.codigo);
    } finally {
      aceptandoRevanchaRef.current = false;
    }
  }

  // Quien pidió la revancha entra como jugador2 a la partida que creó el rival (el servidor ya cobró a los dos).
  // Se la llama por el aviso en vivo o por la consulta de respaldo; el guard evita entrar dos veces.
  async function entrarARevancha(nuevoCodigo) {
    if (!nuevoCodigo || revanchaEntradaRef.current) return;
    revanchaEntradaRef.current = true;
    if (revanchaTimerRef.current) clearInterval(revanchaTimerRef.current);
    setRevanchaEstado("procesando");

    let nuevaPartida = null;
    for (let intento = 0; intento < 4 && !nuevaPartida; intento++) { // 1 lectura + hasta 3 reintentos con 1 s de espera
      if (intento > 0) await new Promise(r => setTimeout(r, 1000));
      const { data } = await supabase.from("partidas").select("*").eq("codigo", nuevoCodigo).maybeSingle();
      if (data) nuevaPartida = data;
    }
    if (!nuevaPartida) {
      // El servidor ya cobró y la partida existe: no la doy por cancelada; sigo buscándola con la consulta de respaldo
      revanchaEntradaRef.current = false;
      revanchaConectandoRef.current = true;
      setRevanchaMensaje("Conectando con la revancha...");
      setRevanchaEstado("esperando_rival");
      arrancarTemporizadorRevancha();
      return;
    }
    revanchaConectandoRef.current = false;

    pagoProcesadoRef.current = false;
    accionLogueadaRef.current = null;
    setResultadoPartida(null);
    setRevanchaEstado(null);
    setCartaSeleccionada(null);
    setJugadasLog(prev => [...prev.slice(-59), { id: Date.now() + Math.random(), texto: "Comienza la revancha" }]);
    setPartida(nuevaPartida);
    setSoyJugador1(false);
    setMiMano(JSON.parse(nuevaPartida.mano_jugador2));
    setManoRival(JSON.parse(nuevaPartida.mano_jugador1));
    setPantalla("jugando");
    setCodigo(nuevoCodigo);
  }
  entrarRevanchaRef.current = entrarARevancha;

  // Respaldo por si se pierde el aviso en vivo: mientras espero la respuesta, busco la partida de revancha en la base
  useEffect(() => {
    if (revanchaEstado !== "esperando_rival" || !codigo) return;
    const id = setInterval(async () => {
      if (revanchaEntradaRef.current) return;
      const { data } = await supabase.from("partidas").select("codigo").eq("revancha_de", codigo).maybeSingle();
      if (data?.codigo) entrarRevanchaRef.current?.(data.codigo);
    }, 3000);
    return () => clearInterval(id);
  }, [revanchaEstado, codigo]);

  // Cartel "tu rival quiere revancha": el servidor solo deja aceptar durante 30 s, así que se cierra solo a los 28
  useEffect(() => {
    if (revanchaEstado !== "rival_pide") return;
    const id = setTimeout(() => setRevanchaEstado(prev => prev === "rival_pide" ? null : prev), 28000);
    return () => clearTimeout(id);
  }, [revanchaEstado, codigo]);

  function rechazarRevancha() {
    setRevanchaEstado(null);
    if (channelRef.current) channelRef.current.send({ type: "broadcast", event: "revancha_reject" });
  }
  /* ─────────────── */

  const miTurno = partida?.turno === user.id;
  const mesaActual = partida?.mesa ? JSON.parse(partida.mesa) : [];
  const puedoActuar = miTurno && !partida?.accion_pendiente && !resolviendoMano;
  const estaEsperandoRival = !miTurno && !partida?.accion_pendiente && !resolviendoMano;

  if (resultadoPartida && !esVictoriaTorneo) return (
    <div style={{ minHeight:"100vh",background:"#101010",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Lato',sans-serif",padding:24 }}>
      {resultadoPartida.ganaste ? (
        /* ── Pantalla de victoria ── */
        <div style={{ textAlign:"center",maxWidth:320,width:"100%" }}>
          <div style={{ fontSize:64,marginBottom:16 }}>🏆</div>
          <div style={{ fontSize:28,fontWeight:900,color:"#fbbf24",marginBottom:8 }}>¡Ganaste!</div>
          {resultadoPartida.premio > 0 && (
            <>
              <div style={{ fontSize:18,color:"#4ade80",fontWeight:700,marginBottom:4 }}>
                +{fmtARS(resultadoPartida.premio)} acreditados
              </div>
              {resultadoPartida.rake > 0 && (
                <div style={{ fontSize:12,color:"#6b7280",marginBottom:8 }}>
                  Comisión de la casa: {resultadoPartida.rakePct}%
                </div>
              )}
            </>
          )}
          <div style={{ display:"flex",flexDirection:"column",gap:10,marginTop:20 }}>
            {revanchaEstado === null && (
              <button onClick={solicitarRevancha} style={{ padding:"12px 28px",borderRadius:12,cursor:"pointer",background:"rgba(251,191,36,0.1)",border:"1px solid #fbbf24",color:"#fbbf24",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>🔄 Revancha</button>
            )}
            {revanchaEstado === "esperando_rival" && (
              <div style={{ background:"rgba(251,191,36,0.07)",border:"1px solid rgba(251,191,36,0.3)",borderRadius:12,padding:"14px 16px" }}>
                <div style={{ fontSize:13,color:"#fbbf24",fontWeight:700,marginBottom:4 }}>{revanchaMensaje || "Esperando respuesta del rival..."}</div>
                <div style={{ fontSize:28,color:"#fbbf24",fontWeight:900,marginBottom:10 }}>{revanchaTimer}s</div>
                <button onClick={cancelarRevancha} style={{ padding:"6px 16px",borderRadius:8,cursor:"pointer",background:"none",border:"1px solid #374151",color:"#6b7280",fontFamily:"'Lato',sans-serif",fontSize:12 }}>Cancelar</button>
              </div>
            )}
            {revanchaEstado === "procesando" && <div style={{ fontSize:13,color:"#4ade80",padding:"10px" }}>⏳ Preparando la revancha...</div>}
            {(revanchaEstado === "rechazada" || revanchaEstado === "cancelada") && (
              <div style={{ fontSize:13,color:"#f87171",background:"rgba(248,113,113,0.07)",border:"1px solid rgba(248,113,113,0.25)",borderRadius:10,padding:"12px" }}>
                {revanchaEstado === "rechazada" ? (revanchaMensaje || "El rival no aceptó la revancha") : (revanchaMensaje || "La revancha fue cancelada")}
              </div>
            )}
            <button onClick={volver} style={{ padding:"12px 28px",borderRadius:12,cursor:"pointer",background:"linear-gradient(135deg,#1a472a,#2d6a4f)",border:"1px solid #4ade80",color:"#4ade80",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>Volver al inicio</button>
          </div>
        </div>
      ) : (
        /* ── Modal de derrota ── */
        <div style={{ background:"radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)",border:"1px solid rgba(248,113,113,0.25)",borderRadius:24,padding:"36px 28px",maxWidth:300,width:"100%",textAlign:"center",fontFamily:"'Lato',sans-serif",boxShadow:"0 24px 60px rgba(0,0,0,0.7),0 0 0 1px rgba(248,113,113,0.12)" }}>
          <div style={{ fontSize:56,marginBottom:12 }}>😞</div>
          <div style={{ fontSize:28,fontWeight:900,color:"#f87171",marginBottom:6 }}>¡Perdiste!</div>
          <div style={{ fontSize:14,color:"#9ca3af",marginBottom:4 }}>{resultadoPartida.porInactividad ? "Perdiste por inactividad" : "Volvé a intentarlo"}</div>
          {resultadoPartida.apuesta > 0 && (
            <div style={{ fontSize:13,color:"#4b5563",marginBottom:16 }}>Perdiste {fmtARS(resultadoPartida.apuesta)}</div>
          )}
          <div style={{ display:"flex",flexDirection:"column",gap:10,marginTop:20 }}>
            {revanchaEstado === null && !resultadoPartida.torneo && (
              <button onClick={solicitarRevancha} style={{ padding:"12px 28px",borderRadius:12,cursor:"pointer",background:"rgba(251,191,36,0.1)",border:"1px solid #fbbf24",color:"#fbbf24",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>🔄 Revancha</button>
            )}
            {revanchaEstado === "esperando_rival" && (
              <div style={{ background:"rgba(251,191,36,0.07)",border:"1px solid rgba(251,191,36,0.3)",borderRadius:12,padding:"14px 16px" }}>
                <div style={{ fontSize:13,color:"#fbbf24",fontWeight:700,marginBottom:4 }}>{revanchaMensaje || "Esperando respuesta del rival..."}</div>
                <div style={{ fontSize:28,color:"#fbbf24",fontWeight:900,marginBottom:10 }}>{revanchaTimer}s</div>
                <button onClick={cancelarRevancha} style={{ padding:"6px 16px",borderRadius:8,cursor:"pointer",background:"none",border:"1px solid #374151",color:"#6b7280",fontFamily:"'Lato',sans-serif",fontSize:12 }}>Cancelar</button>
              </div>
            )}
            {revanchaEstado === "procesando" && <div style={{ fontSize:13,color:"#4ade80",padding:"10px" }}>⏳ Preparando la revancha...</div>}
            {(revanchaEstado === "rechazada" || revanchaEstado === "cancelada") && (
              <div style={{ fontSize:13,color:"#f87171",background:"rgba(248,113,113,0.07)",border:"1px solid rgba(248,113,113,0.25)",borderRadius:10,padding:"12px" }}>
                {revanchaEstado === "rechazada" ? (revanchaMensaje || "El rival no aceptó la revancha") : (revanchaMensaje || "La revancha fue cancelada")}
              </div>
            )}
            <button onClick={volver} style={{ width:"100%",padding:"13px",borderRadius:12,cursor:"pointer",background:"linear-gradient(135deg,#1a472a,#2d6a4f)",border:"1px solid #4ade80",color:"#4ade80",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>{resultadoPartida.torneo ? "Volver a Torneos" : "Volver al inicio"}</button>
          </div>
        </div>
      )}

      {/* Popup: rival quiere revancha */}
      {revanchaEstado === "rival_pide" && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.88)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:70,padding:16 }}>
          <div style={{ background:"radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)",border:"1px solid rgba(251,191,36,0.45)",borderRadius:20,padding:"28px 24px",maxWidth:300,width:"100%",textAlign:"center",fontFamily:"'Lato',sans-serif" }}>
            <div style={{ fontSize:48,marginBottom:10 }}>🔄</div>
            <div style={{ fontSize:18,color:"#fbbf24",fontWeight:900,marginBottom:6 }}>¡Tu rival quiere una revancha!</div>
            <div style={{ fontSize:14,color:"rgba(255,255,255,0.7)",marginBottom: (partidaRef.current?.apuesta || 0) > 0 ? 6 : 20 }}>¿Aceptás?</div>
            {(partidaRef.current?.apuesta || 0) > 0 && (
              <div style={{ fontSize:13,color:"#9ca3af",marginBottom:20 }}>
                Se descontarán {fmtARS(partidaRef.current.apuesta)} de tu saldo
              </div>
            )}
            <div style={{ display:"flex",flexDirection:"column",gap:10 }}>
              <button onClick={aceptarRevancha} style={{ padding:"13px",borderRadius:10,cursor:"pointer",background:"linear-gradient(135deg,#1a472a,#2d6a4f)",border:"1px solid #4ade80",color:"#4ade80",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>
                ✅ Aceptar
              </button>
              <button onClick={rechazarRevancha} style={{ padding:"13px",borderRadius:10,cursor:"pointer",background:"rgba(248,113,113,0.08)",border:"1px solid #f87171",color:"#f87171",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>
                ❌ Rechazar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (pantalla === "redirigiendo") return (
    <div style={{ minHeight:"100vh",background:"radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"Georgia,serif",gap:20 }}>
      <div style={{ fontSize:48 }}>⏳</div>
      <div style={{ fontSize:20,color:"#fbbf24",fontWeight:900 }}>Te estamos llevando a la mesa...</div>
    </div>
  );

  if (pantalla === "menu") return (
    <div style={{ minHeight:"100vh",background:"radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"Georgia,serif",gap:20,padding:20 }}>
      <div style={{ fontSize:10,color:"#4ade80",letterSpacing:3,textTransform:"uppercase" }}>Truco</div>
      <div style={{ fontSize:32,color:"#fbbf24",fontWeight:900 }}>2 Jugadores</div>
      <div style={{ display:"flex",flexDirection:"column",gap:12,width:"100%",maxWidth:320 }}>
        <button onClick={crearSala} style={{ padding:"14px",borderRadius:10,background:"#1a472a",border:"1px solid #4ade80",color:"#4ade80",fontSize:16,cursor:"pointer",fontFamily:"Georgia" }}>
          ➕ Crear sala
        </button>
        <div style={{ display:"flex",gap:8 }}>
          <input value={codigoInput} onChange={e=>setCodigoInput(e.target.value)} placeholder="Código de sala" style={{ flex:1,padding:"12px",borderRadius:10,border:"1px solid #2d6a4f",background:"rgba(0,0,0,0.4)",color:"#e2f5e9",fontFamily:"Georgia",fontSize:14,outline:"none" }} />
          <button onClick={unirseASala} style={{ padding:"12px 16px",borderRadius:10,background:"#1a472a",border:"1px solid #4ade80",color:"#4ade80",fontSize:14,cursor:"pointer",fontFamily:"Georgia" }}>Unirse</button>
        </div>
        {error && <div style={{ color:"#f87171",fontSize:13,textAlign:"center" }}>{error}</div>}
        <button onClick={volver} style={{ padding:"10px",borderRadius:10,background:"transparent",border:"1px solid #374151",color:"#6b7280",fontSize:13,cursor:"pointer",fontFamily:"Georgia" }}>← Volver</button>
      </div>
    </div>
  );

  if (pantalla === "esperando") return (
    <div style={{ minHeight:"100vh",background:"radial-gradient(ellipse at center,#1a472a 0%,#0a2414 50%,#050f08 100%)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"Georgia,serif",gap:20 }}>
      <div style={{ fontSize:48 }}>⏳</div>
      <div style={{ fontSize:22,color:"#fbbf24",fontWeight:900 }}>Esperando rival...</div>
      <div style={{ background:"rgba(0,0,0,0.4)",border:"1px solid #2d6a4f",borderRadius:12,padding:"16px 32px",textAlign:"center" }}>
        <div style={{ fontSize:12,color:"#6b9",marginBottom:8 }}>Compartí este código</div>
        <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:12 }}>
          <div style={{ fontSize:36,color:"#4ade80",fontWeight:900,letterSpacing:8 }}>{codigo}</div>
          <button
            onClick={() => {
              navigator.clipboard.writeText(codigo).then(() => {
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              });
            }}
            title="Copiar código"
            style={{ background:"rgba(74,222,128,0.1)",border:"1px solid rgba(74,222,128,0.4)",borderRadius:8,padding:"6px 8px",cursor:"pointer",color:"#4ade80",display:"flex",alignItems:"center",flexShrink:0 }}
          >
            {copiado
              ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            }
          </button>
        </div>
        {copiado && (
          <div style={{ fontSize:12,color:"#4ade80",marginTop:6,fontFamily:"'Lato',sans-serif" }}>¡Copiado!</div>
        )}
      </div>
      <button
        onClick={() => setMostrarConfirmSalir(true)}
        style={{ padding:"10px 20px",borderRadius:10,background:"transparent",border:"1px solid #374151",color:"#6b7280",fontSize:13,cursor:"pointer",fontFamily:"'Lato',sans-serif" }}
      >
        Cancelar
      </button>

      {mostrarConfirmSalir && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.88)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:30 }}>
          <div style={{ background:"radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)",border:"1px solid #2d6a4f",borderRadius:20,padding:"32px 28px",textAlign:"center",maxWidth:320,width:"100%",fontFamily:"'Lato',sans-serif" }}>
            <div style={{ fontSize:40,marginBottom:12 }}>🚪</div>
            <div style={{ fontSize:18,color:"#fbbf24",fontWeight:900,marginBottom:24,lineHeight:1.4 }}>¿Querés abandonar la partida?</div>
            <div style={{ display:"flex",gap:10 }}>
              <button
                onClick={() => setMostrarConfirmSalir(false)}
                style={{ flex:1,padding:"11px",borderRadius:10,cursor:"pointer",background:"rgba(255,255,255,0.05)",border:"1px solid #374151",color:"#ffffff",fontFamily:"'Lato',sans-serif",fontSize:14 }}
              >Cancelar</button>
              <button
                onClick={salirDePartida}
                style={{ flex:1,padding:"11px",borderRadius:10,cursor:"pointer",background:"linear-gradient(135deg,#7f1d1d,#991b1b)",border:"1px solid #f87171",color:"#ffffff",fontFamily:"'Lato',sans-serif",fontSize:14,fontWeight:700 }}
              >Salir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <LogJugadas entries={jugadasLog} />
      <MesaJuego
        avatarJugador={avatarSrc(perfil?.avatar)}
        nombreJugador={perfil?.nombre || user.email?.split("@")[0] || "Vos"}
        puntosJugador={soyJugador1 ? (partida?.puntos1||0) : (partida?.puntos2||0)}
        avatarRival={avatarSrc(soyJugador1 ? partida?.jugador2_avatar : partida?.jugador1_avatar)}
        nombreRival={(soyJugador1 ? partida?.jugador2_nombre : partida?.jugador1_nombre)||"Rival"}
        puntosRival={soyJugador1 ? (partida?.puntos2||0) : (partida?.puntos1||0)}
        limitePuntos={partida?.puntos || 15}
        rivalHand={manoRival.length}
        rondas={[0,1,2].map(ri => {
          const par = mesaActual.slice(ri*2, ri*2+2);
          return {
            jugador: par.find(c => c.jugador === user.id)?.carta || null,
            rival: par.find(c => c.jugador !== user.id)?.carta || null,
          };
        })}
        manoJugador={miMano}
        jugadasJugador={[]}
        cartaSeleccionada={cartaSeleccionada}
        esMiTurno={puedoActuar}
        onClickCarta={(i) => jugarCarta(i)}
        timerSegundos={miTurno && !partida?.accion_pendiente && !resolviendoMano ? displayTimer : null}
        rivalTimerSegundos={!miTurno && !partida?.accion_pendiente && !resolviendoMano ? displayTimer : null}
        instruccion={
          partida?.accion_pendiente
            ? (partida.accion_pendiente.cantado_por !== user.id
                ? (elEnvidoPrimero && partida.accion_pendiente.tipo === 'truco' && partida.accion_pendiente.nivel === 1
                    ? "🃏 Elegí qué envido cantar"
                    : "")
                : "⏳ Canto pendiente...")
            : miTurno ? "👆 Tu turno — tocá una carta" : estaEsperandoRival ? "" : "⏳ Turno del rival..."
        }
        onSalir={() => setMostrarConfirmSalir(true)}
        log={null}
        globoJugador={globoJugadorTexto}
        globoRival={globoRivalTexto}
        botonesSlot={<>
          {!partida?.accion_pendiente && (
            <>
              {miTurno && mesaActual.length < 2 && !partida?.envido_jugado && (
                <>
                  <button onClick={()=>cantarEnvido("envido")} style={{ ...btnStyle("#1d4ed8","#60a5fa"), flex:"0 1 30%", minWidth:100 }}>Envido</button>
                  <button onClick={()=>cantarEnvido("real_envido")} style={{ ...btnStyle("#5b21b6","#a78bfa"), flex:"0 1 30%", minWidth:100 }}>Real Envido</button>
                  <button onClick={()=>cantarEnvido("falta_envido")} style={{ ...btnStyle("#065f46","#34d399"), flex:"0 1 30%", minWidth:100 }}>Falta Envido!</button>
                </>
              )}
              {miTurno && !partida?.truco_jugado && (
                <button onClick={cantarTruco} style={{ ...btnStyle("#b45309","#fbbf24"), flex:"0 1 30%", minWidth:100 }}>Truco!</button>
              )}
              {miTurno && partida?.truco_derecho_de === user.id && (partida?.truco_nivel || 0) < 3 && (
                <button onClick={escalarTrucoDiferido} style={{ ...btnStyle("#92400e","#fbbf24"), flex:"0 1 30%", minWidth:100 }}>
                  {partida.truco_nivel === 1 ? "Retruco" : "Vale Cuatro"}
                </button>
              )}
            </>
          )}
          {partida?.accion_pendiente && partida.accion_pendiente.cantado_por !== user.id && (() => {
            const acc = partida.accion_pendiente;
            const esTruco = acc.tipo === 'truco';
            const envidoVivo = !partida.envido_jugado && JSON.parse(partida.mesa || "[]").length < 2;
            const mostrarPasoEnvido = elEnvidoPrimero && esTruco && acc.nivel === 1;
            return mostrarPasoEnvido ? (
              <>
                <button onClick={()=>cantarEnvidoSobreTruco('envido')} style={{ ...btnStyle("#1d4ed8","#60a5fa"), flex:"0 1 30%", minWidth:100 }}>Envido</button>
                <button onClick={()=>cantarEnvidoSobreTruco('real_envido')} style={{ ...btnStyle("#5b21b6","#a78bfa"), flex:"0 1 30%", minWidth:100 }}>Real Envido</button>
                <button onClick={()=>cantarEnvidoSobreTruco('falta_envido')} style={{ ...btnStyle("#065f46","#34d399"), flex:"0 1 30%", minWidth:100 }}>Falta Envido!</button>
                <button onClick={()=>setElEnvidoPrimero(false)} style={{ ...btnStyle("#374151","#9ca3af"), flex:"0 1 30%", minWidth:100 }}>‹ Volver</button>
              </>
            ) : (
              <>
                <button disabled={respuestaCantoBloqueada} onClick={quiero} style={{ ...btnStyle("#065f46","#4ade80"), flex:"0 1 30%", minWidth:100, opacity: respuestaCantoBloqueada ? 0.5 : 1, cursor: respuestaCantoBloqueada ? "not-allowed" : "pointer" }}>Quiero</button>
                {esTruco && acc.nivel === 1 && (
                  <button onClick={subirTruco} style={{ ...btnStyle("#92400e","#fbbf24"), flex:"0 1 30%", minWidth:100 }}>Quiero Retruco</button>
                )}
                {esTruco && acc.nivel === 1 && envidoVivo && (
                  <button onClick={()=>setElEnvidoPrimero(true)} style={{ ...btnStyle("#1d4ed8","#60a5fa"), flex:"0 1 30%", minWidth:100 }}>El envido está primero</button>
                )}
                {esTruco && acc.nivel === 2 && (
                  <button onClick={subirTruco} style={{ ...btnStyle("#92400e","#fbbf24"), flex:"0 1 30%", minWidth:100 }}>Quiero Vale Cuatro!</button>
                )}
                {!esTruco && acc.subtipo === 'envido' && (
                  <>
                    {(acc.cadena || []).filter(s => s === 'envido').length < 2 && (
                      <button onClick={()=>escalarEnvido('envido')} style={{ ...btnStyle("#1d4ed8","#60a5fa"), flex:"0 1 30%", minWidth:100 }}>Envido</button>
                    )}
                    <button onClick={()=>escalarEnvido('real_envido')} style={{ ...btnStyle("#5b21b6","#a78bfa"), flex:"0 1 30%", minWidth:100 }}>Real Envido</button>
                    <button onClick={()=>escalarEnvido('falta_envido')} style={{ ...btnStyle("#065f46","#34d399"), flex:"0 1 30%", minWidth:100 }}>Falta Envido!</button>
                  </>
                )}
                {!esTruco && acc.subtipo === 'real_envido' && (
                  <button onClick={()=>escalarEnvido('falta_envido')} style={{ ...btnStyle("#065f46","#34d399"), flex:"0 1 30%", minWidth:100 }}>Falta Envido</button>
                )}
                <button disabled={respuestaCantoBloqueada} onClick={noQuiero} style={{ ...btnStyle("#7f1d1d","#f87171"), flex:"0 1 30%", minWidth:100, opacity: respuestaCantoBloqueada ? 0.5 : 1, cursor: respuestaCantoBloqueada ? "not-allowed" : "pointer" }}>No quiero</button>
              </>
            );
          })()}
          {!resolviendoMano && (miTurno || partida?.accion_pendiente?.cantado_por === user.id) && (
            <button disabled={irseAlMazoBloqueado} onClick={() => irseAlMazo()} style={{ ...btnStyle("#7f1d1d","#f87171"), flex:"0 1 30%", minWidth:100, opacity: irseAlMazoBloqueado ? 0.5 : 1, cursor: irseAlMazoBloqueado ? "not-allowed" : "pointer" }}>Ir al mazo</button>
          )}
          {avisoRivalSinConexion && (() => {
            const seg = Math.max(0, Math.floor((ahoraConexion - rivalSinConexionDesde) / 1000));
            const mmss = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}`;
            return (
              <div style={{ order:-1, flex:"1 1 100%", boxSizing:"border-box", textAlign:"center", padding:"7px 12px", borderRadius:10, background:"rgba(120,53,15,0.35)", border:"1px solid rgba(251,191,36,0.45)", color:"#fbbf24", fontSize:13, lineHeight:1.35, fontFamily:"'Lato',sans-serif", pointerEvents:"none" }}>
                📡 Tu rival perdió la conexión · hace {mmss}. Si no vuelve, ganás la partida
              </div>
            );
          })()}
          {estaEsperandoRival && !avisoRivalSinConexion && (
            <div style={{ padding:"9px 18px", borderRadius:10, background:"rgba(0,0,0,0.35)", border:"1px solid rgba(45,106,79,0.4)", color:"#9ca3af", fontSize:16, fontFamily:"'Lato',sans-serif", letterSpacing:0.65, pointerEvents:"none" }}>
              ⏳ Esperando a tu rival…
            </div>
          )}
        </>}
      />

      {mostrarConfirmSalir && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.88)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:30 }}>
          <div style={{ background:"radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)",border:"1px solid #2d6a4f",borderRadius:20,padding:"32px 28px",textAlign:"center",maxWidth:320,width:"100%",fontFamily:"'Lato',sans-serif" }}>
            <div style={{ fontSize:40,marginBottom:12 }}>🚪</div>
            <div style={{ fontSize:18,color:"#fbbf24",fontWeight:900,marginBottom:24,lineHeight:1.4 }}>¿Querés abandonar la partida?</div>
            <div style={{ display:"flex",gap:10 }}>
              <button
                onClick={() => setMostrarConfirmSalir(false)}
                style={{ flex:1,padding:"11px",borderRadius:10,cursor:"pointer",background:"rgba(255,255,255,0.05)",border:"1px solid #374151",color:"#ffffff",fontFamily:"'Lato',sans-serif",fontSize:14 }}
              >Cancelar</button>
              <button
                onClick={salirDePartida}
                style={{ flex:1,padding:"11px",borderRadius:10,cursor:"pointer",background:"linear-gradient(135deg,#7f1d1d,#991b1b)",border:"1px solid #f87171",color:"#ffffff",fontFamily:"'Lato',sans-serif",fontSize:14,fontWeight:700 }}
              >Salir</button>
            </div>
          </div>
        </div>
      )}

      {esVictoriaTorneo && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:60,padding:16 }}>
          <div style={{ background:"radial-gradient(ellipse at top,#0f2d1a 0%,#050f08 100%)",border:"1px solid #2d6a4f",borderRadius:20,padding:"28px 24px",maxWidth:320,width:"100%",textAlign:"center",fontFamily:"'Lato',sans-serif",boxShadow:"0 24px 60px rgba(0,0,0,0.7)" }}>
            {!torneoCartelVisto ? (
              <>
                <div style={{ fontSize:56,marginBottom:10 }}>🏆</div>
                <div style={{ fontSize:26,fontWeight:900,color:"#fbbf24" }}>¡Ganaste!</div>
              </>
            ) : torneoEstado?.estado === "campeon" ? (
              <>
                <div style={{ fontSize:56,marginBottom:10 }}>🏆</div>
                <div style={{ fontSize:22,fontWeight:900,color:"#fbbf24",marginBottom:20,lineHeight:1.3 }}>¡Sos el campeón del torneo!</div>
                <button onClick={volver} style={{ width:"100%",padding:"13px",borderRadius:12,cursor:"pointer",background:"linear-gradient(135deg,#1a472a,#2d6a4f)",border:"1px solid #4ade80",color:"#4ade80",fontFamily:"'Lato',sans-serif",fontSize:15,fontWeight:700 }}>Volver a Torneos</button>
              </>
            ) : torneoEstado?.estado === "lista" ? (
              <>
                <div style={{ fontSize:48,marginBottom:10 }}>🎴</div>
                <div style={{ fontSize:20,fontWeight:900,color:"#4ade80" }}>¡Tu partida está lista!</div>
              </>
            ) : (
              <>
                <div style={{ fontSize:18,fontWeight:900,color:"#fbbf24",marginBottom:16 }}>Esperando a tu próximo rival</div>
                {torneoEstado?.estado === "esperando" && typeof torneoEstado.progreso === "number" && (
                  <div style={{ background:"rgba(255,255,255,0.1)",borderRadius:6,height:8,overflow:"hidden",marginBottom:10 }}>
                    <div style={{ height:"100%",background:"#4ade80",width:`${Math.max(0, Math.min(1, torneoEstado.progreso)) * 100}%`,transition:"width 0.8s ease" }} />
                  </div>
                )}
                {torneoEstado?.ronda && (
                  <div style={{ fontSize:12,color:"#9ca3af" }}>Próxima ronda: {NOMBRES_RONDA[String(torneoEstado.ronda).trim().toLowerCase()] || torneoEstado.ronda}</div>
                )}
              </>
            )}
          </div>
        </div>
      )}

    </>
  );
}