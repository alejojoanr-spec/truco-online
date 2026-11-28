import { avatarSrc } from "./avatares";

// Dibuja el cuadro (bracket) de un torneo en forma de árbol: una columna por ronda, de izquierda a derecha,
// con la final a la derecha. Cada duelo es una tarjeta de dos filas; líneas SVG unen cada par de duelos con el
// de la ronda siguiente (el duelo i de una ronda alimenta al duelo floor(i/2) de la siguiente).

const CARD_W = 168;
const CARD_H = 60;
const GAP_X = 38;
const SLOT_H = CARD_H + 20; // alto de un casillero de la primera ronda
const TITLE_H = 28;

const DUELO_VACIO = { jugador1: null, jugador2: null, codigo_partida: null, ganador: null };

// Acepta el formato nuevo { rondas: [{ nombre, duelos: [...] }] } y el viejo { ronda1: [...], final: {...} };
// completa las rondas que falten con casilleros vacíos ("Por definir") hasta llegar a una final de un solo duelo.
export function normalizarBracket(bracket) {
  let b = bracket;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== "object") return null;

  let rondas;
  if (Array.isArray(b.rondas)) {
    rondas = b.rondas.map(r => ({ duelos: Array.isArray(r?.duelos) ? r.duelos : [] }));
  } else {
    rondas = [{ duelos: Array.isArray(b.ronda1) ? b.ronda1 : [] }];
    if (b.final) rondas.push({ duelos: [b.final] });
  }
  if (rondas.length === 0 || rondas[0].duelos.length === 0) return null;

  while (rondas[rondas.length - 1].duelos.length > 1) {
    const n = Math.ceil(rondas[rondas.length - 1].duelos.length / 2);
    rondas.push({ duelos: Array.from({ length: n }, () => ({ ...DUELO_VACIO })) });
  }
  return rondas;
}

function tituloRonda(indice, total) {
  const desdeElFinal = total - 1 - indice;
  if (desdeElFinal === 0) return "Final";
  if (desdeElFinal === 1) return "Semifinales";
  if (desdeElFinal === 2) return "Cuartos";
  if (desdeElFinal === 3) return "Octavos";
  return `Ronda ${indice + 1}`;
}

// Una fila (un jugador) de la tarjeta de un duelo. Está a nivel de módulo para que React no la remonte en cada render del cuadro.
function FilaJugador({ id, duelo, arriba, nombre, avatar, esYo }) {
  const hayGanador = !!duelo.ganador;
  const esGanador = hayGanador && id && id === duelo.ganador;
  const atenuado = hayGanador && !esGanador;
  const color = esGanador ? "#fbbf24" : id ? "#e2f5e9" : "#6b7280";
  return (
    <div style={{
      flex: 1, display: "flex", alignItems: "center", gap: 6, padding: "0 8px", minWidth: 0,
      borderTop: arriba ? "none" : "1px solid rgba(45,106,79,0.4)",
      opacity: atenuado ? 0.45 : 1,
    }}>
      {id ? (
        <img src={avatarSrc(avatar)} alt="" style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
      ) : (
        <div style={{ width: 24, height: 24, borderRadius: "50%", background: "rgba(255,255,255,0.06)", border: "1px dashed #374151", flexShrink: 0, boxSizing: "border-box" }} />
      )}
      <div style={{
        fontSize: 12, color, fontWeight: esGanador ? 900 : 400, fontStyle: id ? "normal" : "italic",
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0,
      }}>
        {id ? `${nombre}${esYo ? " (vos)" : ""}` : "Por definir"}
      </div>
      {esGanador && <span style={{ fontSize: 11, marginLeft: "auto", flexShrink: 0 }}>🏆</span>}
    </div>
  );
}

export default function BracketTorneo({ bracket, jugadores = [], perfiles = {}, userId }) {
  const rondas = normalizarBracket(bracket);
  if (!rondas) return null;

  const nombreDe = (id) => {
    const j = jugadores.find(x => x.jugador_id === id);
    return j?.nombre_jugador || perfiles[id]?.nombre || "Jugador";
  };

  const n0 = rondas[0].duelos.length;
  const totalW = rondas.length * CARD_W + (rondas.length - 1) * GAP_X;
  const totalH = TITLE_H + n0 * SLOT_H;
  const centroY = (i, j) => TITLE_H + (j + 0.5) * SLOT_H * Math.pow(2, i);
  const izqX = (i) => i * (CARD_W + GAP_X);

  const final = rondas[rondas.length - 1].duelos[0];
  const campeonId = final?.ganador || null;

  const conectores = [];
  rondas.forEach((r, i) => {
    if (i === rondas.length - 1) return;
    r.duelos.forEach((_, j) => {
      const x1 = izqX(i) + CARD_W;
      const y1 = centroY(i, j);
      const xm = x1 + GAP_X / 2;
      const x2 = izqX(i + 1);
      const y2 = centroY(i + 1, Math.floor(j / 2));
      conectores.push(<path key={`${i}-${j}`} d={`M ${x1} ${y1} H ${xm} V ${y2} H ${x2}`} fill="none" stroke="#2d6a4f" strokeWidth="1.5" />);
    });
  });

  return (
    <div style={{ background: "rgba(0,0,0,0.4)", border: "1px solid #2d6a4f", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <div style={{ fontSize: 11, color: "#4ade80", letterSpacing: 2, marginBottom: 12 }}>CUADRO DEL TORNEO</div>

      {campeonId && (
        <div style={{ textAlign: "center", fontSize: 16, color: "#fbbf24", fontWeight: 900, marginBottom: 14 }}>
          🏆 Campeón: {nombreDe(campeonId)}{campeonId === userId ? " (vos)" : ""}
        </div>
      )}

      <div style={{ overflowX: "auto", paddingBottom: 6 }}>
        <div style={{ position: "relative", width: totalW, height: totalH, margin: "0 auto" }}>
          <svg width={totalW} height={totalH} style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none" }}>
            {conectores}
          </svg>

          {rondas.map((r, i) => (
            <div key={`t-${i}`} style={{
              position: "absolute", top: 0, left: izqX(i), width: CARD_W, height: TITLE_H - 6,
              fontSize: 10, color: "#4ade80", letterSpacing: 2, textTransform: "uppercase", textAlign: "center",
            }}>
              {tituloRonda(i, rondas.length)}
            </div>
          ))}

          {rondas.map((r, i) => r.duelos.map((d, j) => {
            const duelo = { ...DUELO_VACIO, ...d };
            const enJuego = !!duelo.codigo_partida && !duelo.ganador;
            return (
              <div key={`d-${i}-${j}`} style={{
                position: "absolute", left: izqX(i), top: centroY(i, j) - CARD_H / 2,
                width: CARD_W, height: CARD_H, boxSizing: "border-box",
                display: "flex", flexDirection: "column",
                background: "rgba(0,0,0,0.5)",
                border: `1px solid ${enJuego ? "#4ade80" : "#2d6a4f"}`,
                borderRadius: 8, overflow: "visible",
                boxShadow: enJuego ? "0 0 8px rgba(74,222,128,0.35)" : "none",
              }}>
                {enJuego && (
                  <div style={{ position: "absolute", top: -8, right: 6, fontSize: 9, fontWeight: 700, color: "#4ade80", background: "#0a2414", border: "1px solid #4ade80", borderRadius: 4, padding: "0 5px", lineHeight: "14px" }}>
                    En juego
                  </div>
                )}
                <FilaJugador id={duelo.jugador1} duelo={duelo} arriba
                  nombre={duelo.jugador1 ? nombreDe(duelo.jugador1) : ""} avatar={perfiles[duelo.jugador1]?.avatar} esYo={duelo.jugador1 === userId} />
                <FilaJugador id={duelo.jugador2} duelo={duelo}
                  nombre={duelo.jugador2 ? nombreDe(duelo.jugador2) : ""} avatar={perfiles[duelo.jugador2]?.avatar} esYo={duelo.jugador2 === userId} />
              </div>
            );
          }))}
        </div>
      </div>
    </div>
  );
}
