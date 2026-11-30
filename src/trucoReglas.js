/**
 * Resuelve quién ganó la mano de truco argentino a partir de los resultados de las bazas.
 *
 * @param {Array<"A"|"B"|"parda">} bazas
 *   1 a 3 resultados de bazas jugadas en orden. "parda" = empate de baza.
 * @param {"A"|"B"} manoEs
 *   Quién es mano en esta ronda (ventaja en pardas totales).
 * @returns {"A"|"B"|null}
 *   Ganador de la mano, o null si todavía no se puede determinar y falta jugar más bazas.
 */
function resolverGanadorMano(bazas, manoEs) {
  const winsA = bazas.filter(b => b === "A").length;
  const winsB = bazas.filter(b => b === "B").length;
  const n = bazas.length;

  // Regla 1: dos bazas reales ganadas → ese bando gana la mano.
  if (winsA >= 2) return "A";
  if (winsB >= 2) return "B";

  // Con una sola baza nunca se puede cerrar.
  if (n === 1) return null;

  const b1 = bazas[0];
  const b2 = bazas[1];

  // Regla 2: gana 1ª + parda 2ª → gana el de la 1ª (cierre, no se juega la 3ª).
  if (b1 !== "parda" && b2 === "parda") return b1;

  // Regla 3: parda 1ª + gana 2ª → gana el de la 2ª (cierre, no se juega la 3ª).
  if (b1 === "parda" && b2 !== "parda") return b2;

  // Con 2 bazas quedan exactamente dos casos: 1-1 (bazas opuestas) y parda+parda.
  // Ambos necesitan la 3ª baza para decidir.
  if (n === 2) return null;

  // Con 3 bazas: al llegar aquí el marcador tras las 2 primeras es 1-1 o 0-0.
  // Ninguno llegó a 2 ganadas reales.
  // Regla general: gana el primero que tuvo una baza real; si ninguna fue real, gana el mano.
  const primeraReal = bazas.find(b => b !== "parda");
  return primeraReal !== undefined ? primeraReal : manoEs;
}

/**
 * Calcula cuánto vale un Falta Envido: siempre lo que le falta al puntero
 * (el jugador que va ganando la partida) para llegar al objetivo total.
 *
 * @param {number} puntosObjetivo - puntos para ganar la partida (15 o 30)
 * @param {number} puntosA - puntaje actual de un jugador
 * @param {number} puntosB - puntaje actual del otro jugador
 * @returns {number} puntos en juego si se quiere el Falta Envido
 */
function calcularFalta(puntosObjetivo, puntosA, puntosB) {
  const puntero = Math.max(puntosA, puntosB);
  return Math.max(1, puntosObjetivo - puntero);
}

// Jerarquía del truco: mayor valor = carta más fuerte. Copia textual de la versión del 1vs1.
function valorTruco(c) {
  if (c.num === 1  && c.palo === 'espada') return 13;
  if (c.num === 1  && c.palo === 'basto')  return 12;
  if (c.num === 7  && c.palo === 'espada') return 11;
  if (c.num === 7  && c.palo === 'oro')    return 10;
  if (c.num === 3)  return 9;
  if (c.num === 2)  return 8;
  if (c.num === 1)  return 7;  // copa u oro
  if (c.num === 12) return 6;
  if (c.num === 11) return 5;
  if (c.num === 10) return 4;
  if (c.num === 7)  return 3;  // basto o copa
  if (c.num === 6)  return 2;
  if (c.num === 5)  return 1;
  return 0; // 4
}

function valorEnvido(mano) {
  const g = {};
  for (const c of mano) {
    const v = c.num <= 7 ? c.num : 0;
    (g[c.palo] = g[c.palo] || []).push(v);
  }
  let max = 0;
  for (const nums of Object.values(g)) {
    const s = [...nums].sort((a, b) => b - a);
    const v = s.length >= 2 ? s[0] + s[1] + 20 : s[0];
    if (v > max) max = v;
  }
  return max;
}

/**
 * Resuelve el envido entre las dos manos originales.
 * En caso de empate gana el mano (regla del truco argentino).
 *
 * @param {Array} manoOriginalJ1 - las 3 cartas repartidas al jugador 1
 * @param {Array} manoOriginalJ2 - las 3 cartas repartidas al jugador 2
 * @param {boolean} manoEsJ1 - true si el jugador 1 es mano en esta ronda
 * @returns {{puntosJ1:number, puntosJ2:number, ganador:"j1"|"j2"}}
 */
function resolverEnvido(manoOriginalJ1, manoOriginalJ2, manoEsJ1) {
  const puntosJ1 = valorEnvido(manoOriginalJ1);
  const puntosJ2 = valorEnvido(manoOriginalJ2);
  const ganador = puntosJ1 > puntosJ2 ? "j1" : puntosJ2 > puntosJ1 ? "j2" : (manoEsJ1 ? "j1" : "j2");
  return { puntosJ1, puntosJ2, ganador };
}

module.exports = { resolverGanadorMano, calcularFalta, valorTruco, valorEnvido, resolverEnvido };
