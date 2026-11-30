// Ejecutar con: node src/trucoReglas.test.js
"use strict";

const { resolverGanadorMano, calcularFalta, valorTruco, valorEnvido, resolverEnvido } = require("./trucoReglas");

let passed = 0;
let failed = 0;

function test(desc, bazas, manoEs, esperado) {
  const resultado = resolverGanadorMano(bazas, manoEs);
  const ok = resultado === esperado;
  if (ok) {
    passed++;
    console.log(`PASS  ${desc}`);
  } else {
    failed++;
    console.log(`FAIL  ${desc}`);
    console.log(`      esperado=${JSON.stringify(esperado)}  obtenido=${JSON.stringify(resultado)}`);
  }
}

// ─── 1 baza: siempre null ────────────────────────────────────────────
console.log("\n── 1 baza (siempre null) ──");
// Con 1 baza es imposible cerrar la mano.
test("1ª=A     → null", ["A"],     "A", null);
test("1ª=B     → null", ["B"],     "A", null);
test("1ª=parda → null", ["parda"], "A", null);

// ─── 2 bazas: cierres tempranos + casos que pasan a 3ª ───────────────
console.log("\n── 2 bazas ──");
// Regla 1: 2 ganadas reales → cierra.
test("A, A     → A   (Regla 1: 2 ganadas reales)", ["A","A"], "A", "A");
test("B, B     → B   (Regla 1: 2 ganadas reales)", ["B","B"], "A", "B");
// Regla 2: gana 1ª + parda 2ª → cierra a favor del ganador de 1ª.
test("A, parda → A   (Regla 2: gana 1ª + parda 2ª → cierra)", ["A","parda"], "A", "A");
test("B, parda → B   (Regla 2: gana 1ª + parda 2ª → cierra)", ["B","parda"], "A", "B");
// Regla 3: parda 1ª + gana 2ª → cierra a favor del ganador de 2ª.
test("parda, A → A   (Regla 3: parda 1ª + gana 2ª → cierra)", ["parda","A"], "A", "A");
test("parda, B → B   (Regla 3: parda 1ª + gana 2ª → cierra)", ["parda","B"], "A", "B");
// Regla 4: 1-1 → null, decide la 3ª.
test("A, B     → null (Regla 4: 1-1, decide la 3ª)", ["A","B"], "A", null);
test("B, A     → null (Regla 4: 1-1, decide la 3ª)", ["B","A"], "A", null);
// Regla 5: parda + parda → null, decide la 3ª.
test("parda,parda → null (Regla 5: doble parda, decide la 3ª)", ["parda","parda"], "A", null);

// ─── 3 bazas: b1=A (9 casos) ─────────────────────────────────────────
console.log("\n── 3 bazas, 1ª=A ──");
// Regla 1: algún bando acumula 2 ganadas reales.
test("A, A, A     → A (Regla 1: 3 ganadas)",            ["A","A","A"],      "A", "A");
test("A, A, B     → A (Regla 1: 2 ganadas en 1ª+2ª)",  ["A","A","B"],      "A", "A");
test("A, A, parda → A (Regla 1: 2 ganadas en 1ª+2ª)",  ["A","A","parda"],  "A", "A");
test("A, B, A     → A (Regla 1: 2 ganadas en 1ª+3ª)",  ["A","B","A"],      "A", "A");
test("A, B, B     → B (Regla 1: 2 ganadas en 2ª+3ª)",  ["A","B","B"],      "A", "B");
// Regla 8 (principio general): 1-1 tras 2 bazas + parda 3ª → gana 1ª baza real.
test("A, B, parda → A (Regla 8: 1-1 + parda 3ª → gana 1ª baza real = A)", ["A","B","parda"], "A", "A");
// Regla 2 cierra en 2ª: aunque se pase 3ª baza, la función devuelve A.
test("A, parda, A → A (Regla 2 cierra en 2ª; también Regla 1)",        ["A","parda","A"],      "A", "A");
test("A, parda, B → A (Regla 2 cierra en 2ª; 3ª no debería jugarse)",  ["A","parda","B"],      "A", "A");
test("A, parda,parda→A (Regla 2 cierra en 2ª)",                        ["A","parda","parda"],  "A", "A");

// ─── 3 bazas: b1=B (9 casos) ─────────────────────────────────────────
console.log("\n── 3 bazas, 1ª=B ──");
test("B, A, A     → A (Regla 1: 2 ganadas en 2ª+3ª)",  ["B","A","A"],      "A", "A");
test("B, A, B     → B (Regla 1: 2 ganadas en 1ª+3ª)",  ["B","A","B"],      "A", "B");
// Regla 8: 1-1 + parda 3ª → gana 1ª baza real = B.
test("B, A, parda → B (Regla 8: 1-1 + parda 3ª → gana 1ª baza real = B)", ["B","A","parda"], "A", "B");
test("B, B, A     → B (Regla 1: 2 ganadas en 1ª+2ª)",  ["B","B","A"],      "A", "B");
test("B, B, B     → B (Regla 1: 3 ganadas)",            ["B","B","B"],      "A", "B");
test("B, B, parda → B (Regla 1: 2 ganadas en 1ª+2ª)",  ["B","B","parda"],  "A", "B");
// Regla 2 cierra en 2ª.
test("B, parda, A → B (Regla 2 cierra en 2ª)",                         ["B","parda","A"],      "A", "B");
test("B, parda, B → B (Regla 2 cierra en 2ª; también Regla 1)",        ["B","parda","B"],      "A", "B");
test("B, parda,parda→B (Regla 2 cierra en 2ª)",                        ["B","parda","parda"],  "A", "B");

// ─── 3 bazas: b1=parda (9 casos) ─────────────────────────────────────
console.log("\n── 3 bazas, 1ª=parda ──");
test("parda, A, A     → A (Regla 1: 2 ganadas)",                ["parda","A","A"],      "A", "A");
// Regla 3 cierra en 2ª: aunque haya 3ª baza, la función devuelve el ganador de 2ª.
test("parda, A, B     → A (Regla 3 cierra en 2ª; 3ª no debería jugarse)", ["parda","A","B"],      "A", "A");
test("parda, A, parda → A (Regla 3 cierra en 2ª)",                        ["parda","A","parda"],  "A", "A");
test("parda, B, A     → B (Regla 3 cierra en 2ª)",                        ["parda","B","A"],      "A", "B");
test("parda, B, B     → B (Regla 1: 2 ganadas; también Regla 3)",         ["parda","B","B"],      "A", "B");
test("parda, B, parda → B (Regla 3 cierra en 2ª)",                        ["parda","B","parda"],  "A", "B");
// parda+parda → decide la 3ª (Regla 5/7/8).
test("parda,parda, A  → A (parda+parda → 3ª decide: A gana la 3ª)",  ["parda","parda","A"],      "A", "A");
test("parda,parda, B  → B (parda+parda → 3ª decide: B gana la 3ª)",  ["parda","parda","B"],      "A", "B");
// Regla 6: las 3 bazas son pardas → gana el mano.
test("parda,parda,parda → manoEs=A (Regla 6: 3 pardas → gana el mano)", ["parda","parda","parda"], "A", "A");

// ─── Extra: manoEs=B con 3 pardas ────────────────────────────────────
console.log("\n── Extra: manoEs=B ──");
test("parda,parda,parda con manoEs=B → B (Regla 6)", ["parda","parda","parda"], "B", "B");


// ─── Helpers genéricos para las funciones nuevas ─────────────────────
function check(desc, obtenido, esperado) {
  const ok = JSON.stringify(obtenido) === JSON.stringify(esperado);
  if (ok) {
    passed++;
    console.log(`PASS  ${desc}`);
  } else {
    failed++;
    console.log(`FAIL  ${desc}`);
    console.log(`      esperado=${JSON.stringify(esperado)}  obtenido=${JSON.stringify(obtenido)}`);
  }
}
const C = (num, palo) => ({ num, palo });

// ─── calcularFalta ───────────────────────────────────────────────────
console.log("\n── calcularFalta ──");
check("objetivo 30, 0-0 → 30", calcularFalta(30, 0, 0), 30);
check("objetivo 15, 0-0 → 15", calcularFalta(15, 0, 0), 15);
check("objetivo 30, puntero propio (12-5) → 18", calcularFalta(30, 12, 5), 18);
check("objetivo 30, puntero rival (5-12) → 18", calcularFalta(30, 5, 12), 18);
check("objetivo 15, puntero propio (10-3) → 5", calcularFalta(15, 10, 3), 5);
check("objetivo 15, puntero rival (3-10) → 5", calcularFalta(15, 3, 10), 5);
check("objetivo 30, 20-20 → 10", calcularFalta(30, 20, 20), 10);
check("mínimo 1: puntero en el objetivo (15-15 de 15) → 1", calcularFalta(15, 15, 3), 1);
check("mínimo 1: puntero pasado del objetivo → 1", calcularFalta(15, 17, 3), 1);
check("mínimo 1: puntero a 1 del objetivo (29 de 30) → 1", calcularFalta(30, 4, 29), 1);

// ─── valorTruco: orden completo de la jerarquía ──────────────────────
console.log("\n── valorTruco: jerarquía ──");
// Grupos de mayor a menor; dentro de cada grupo todos valen lo mismo.
const GRUPOS = [
  ["1 de espada",            [C(1,"espada")]],
  ["1 de basto",             [C(1,"basto")]],
  ["7 de espada",            [C(7,"espada")]],
  ["7 de oro",               [C(7,"oro")]],
  ["treses",                 [C(3,"espada"), C(3,"basto"), C(3,"copa"), C(3,"oro")]],
  ["doses",                  [C(2,"espada"), C(2,"basto"), C(2,"copa"), C(2,"oro")]],
  ["anchos falsos (copa/oro)", [C(1,"copa"), C(1,"oro")]],
  ["doces",                  [C(12,"espada"), C(12,"basto"), C(12,"copa"), C(12,"oro")]],
  ["onces",                  [C(11,"espada"), C(11,"basto"), C(11,"copa"), C(11,"oro")]],
  ["dieces",                 [C(10,"espada"), C(10,"basto"), C(10,"copa"), C(10,"oro")]],
  ["sietes falsos (copa/basto)", [C(7,"copa"), C(7,"basto")]],
  ["seises",                 [C(6,"espada"), C(6,"basto"), C(6,"copa"), C(6,"oro")]],
  ["cincos",                 [C(5,"espada"), C(5,"basto"), C(5,"copa"), C(5,"oro")]],
  ["cuatros",                [C(4,"espada"), C(4,"basto"), C(4,"copa"), C(4,"oro")]],
];
GRUPOS.forEach(([nombre, cartas]) => {
  const vals = cartas.map(valorTruco);
  check(`empate dentro de "${nombre}"`, new Set(vals).size, 1);
});
for (let i = 0; i < GRUPOS.length - 1; i++) {
  const [nA, cA] = GRUPOS[i], [nB, cB] = GRUPOS[i + 1];
  check(`${nA} > ${nB}`, valorTruco(cA[0]) > valorTruco(cB[0]), true);
}
check("las 40 cartas dan exactamente 14 valores distintos", (() => {
  const palos = ["espada","basto","copa","oro"], nums = [1,2,3,4,5,6,7,10,11,12];
  const s = new Set();
  palos.forEach(p => nums.forEach(n => s.add(valorTruco(C(n, p)))));
  return s.size;
})(), 14);

// ─── valorEnvido ─────────────────────────────────────────────────────
console.log("\n── valorEnvido ──");
check("dos del mismo palo: 20 + valores (7+6 → 33)", valorEnvido([C(7,"espada"), C(6,"espada"), C(1,"oro")]), 33);
check("dos del mismo palo: 5 y 4 → 29", valorEnvido([C(5,"copa"), C(4,"copa"), C(12,"basto")]), 29);
check("dos del mismo palo con una figura: 7 y 12 → 27", valorEnvido([C(7,"basto"), C(12,"basto"), C(1,"oro")]), 27);
check("dos del mismo palo, ambas figuras: 20", valorEnvido([C(10,"oro"), C(11,"oro"), C(4,"copa")]), 20);
check("dos del mismo palo: 7 y 6 (máximo 33)", valorEnvido([C(6,"copa"), C(7,"copa"), C(2,"oro")]), 33);
check("tres del mismo palo: se toman las dos más altas (7,6,5 → 33)", valorEnvido([C(5,"oro"), C(7,"oro"), C(6,"oro")]), 33);
check("tres del mismo palo: 1,2,3 → 25", valorEnvido([C(1,"copa"), C(2,"copa"), C(3,"copa")]), 25);
check("tres del mismo palo con figura: 7,12,4 → 31", valorEnvido([C(7,"espada"), C(12,"espada"), C(4,"espada")]), 31);
check("sin palo repetido: gana la carta más alta (7)", valorEnvido([C(7,"espada"), C(4,"basto"), C(2,"oro")]), 7);
check("sin palo repetido: 3, 2, 1 → 3", valorEnvido([C(1,"espada"), C(2,"basto"), C(3,"oro")]), 3);
check("sin palo repetido, con figuras: 5, 12, 10 → 5", valorEnvido([C(5,"espada"), C(12,"basto"), C(10,"oro")]), 5);
check("solo figuras de distinto palo → 0", valorEnvido([C(10,"espada"), C(11,"basto"), C(12,"oro")]), 0);
check("solo figuras del mismo palo → 20", valorEnvido([C(10,"espada"), C(11,"espada"), C(12,"espada")]), 20);
check("par de un palo gana a una carta alta suelta (4+3 → 27 vs 7)", valorEnvido([C(4,"copa"), C(3,"copa"), C(7,"oro")]), 27);
check("dos palos con par: se toma el mejor par (5,4 de oro = 29 vs 7,1 de copa = 28)", valorEnvido([C(5,"oro"), C(4,"oro"), C(7,"copa")]), 29);

// ─── resolverEnvido ──────────────────────────────────────────────────
console.log("\n── resolverEnvido ──");
const M33 = [C(7,"espada"), C(6,"espada"), C(1,"oro")];   // 33
const M29 = [C(5,"copa"),   C(4,"copa"),   C(12,"basto")]; // 29
const M07 = [C(7,"espada"), C(4,"basto"),  C(2,"oro")];    // 7
const M29b = [C(5,"oro"),   C(4,"oro"),    C(10,"copa")];  // 29 (otro palo)
check("gana el mayor puntaje: j1 33 vs j2 29 (mano j1)", resolverEnvido(M33, M29, true),  { puntosJ1: 33, puntosJ2: 29, ganador: "j1" });
check("gana el mayor puntaje: j1 33 vs j2 29 (mano j2)", resolverEnvido(M33, M29, false), { puntosJ1: 33, puntosJ2: 29, ganador: "j1" });
check("gana el mayor puntaje: j1 29 vs j2 33 (mano j1)", resolverEnvido(M29, M33, true),  { puntosJ1: 29, puntosJ2: 33, ganador: "j2" });
check("gana el mayor puntaje: j1 29 vs j2 33 (mano j2)", resolverEnvido(M29, M33, false), { puntosJ1: 29, puntosJ2: 33, ganador: "j2" });
check("el mayor puntaje gana aunque no sea mano (j1 mano con 7 vs j2 con 33 → gana j2)", resolverEnvido(M07, M33, true), { puntosJ1: 7, puntosJ2: 33, ganador: "j2" });
check("empate 29-29, mano j1 → gana j1", resolverEnvido(M29, M29b, true),  { puntosJ1: 29, puntosJ2: 29, ganador: "j1" });
check("empate 29-29, mano j2 → gana j2", resolverEnvido(M29, M29b, false), { puntosJ1: 29, puntosJ2: 29, ganador: "j2" });
check("empate 0-0 (solo figuras), mano j2 → gana j2",
  resolverEnvido([C(10,"espada"), C(11,"basto"), C(12,"oro")], [C(10,"copa"), C(11,"oro"), C(12,"basto")], false),
  { puntosJ1: 0, puntosJ2: 0, ganador: "j2" });
check("empate 7-7 sin palo repetido, mano j1 → gana j1", resolverEnvido(M07, [C(7,"basto"), C(3,"copa"), C(1,"oro")], true),
  { puntosJ1: 7, puntosJ2: 7, ganador: "j1" });

// ─── Resumen ──────────────────────────────────────────────────────────
const total = passed + failed;
console.log(`\n${"─".repeat(52)}`);
console.log(`Total: ${total}   PASS: ${passed}   FAIL: ${failed}`);
if (failed > 0) process.exit(1);
