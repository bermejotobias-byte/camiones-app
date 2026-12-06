/**
 * Un lector de QR mínimo, para que el test del QR no le crea a la biblioteca que lo dibuja.
 *
 * Lee una matriz `boolean[][]` (`true` es oscuro, fila por fila) con las reglas de la norma
 * (ISO/IEC 18004): el formato de los dos lados, la máscara, el recorrido en zigzag de los datos,
 * los bloques entrelazados y el modo byte. Además comprueba que el Reed-Solomon de cada bloque dé
 * síndromes en cero: sin eso, un lector de verdad no corrige nada y el centro tapado lo rompe.
 *
 * Alcanza para lo que dibuja la hoja de compartir: corrección alta (H), versiones 1 a 10 y un solo
 * segmento en modo byte. No corrige errores: si algo está mal, falla, que es lo que se quiere.
 *
 * No es un archivo de tests (no termina en `.test.mjs`): lo importa social-compartir.
 */

/** Los bloques de la corrección alta, por versión: [cantidad, total, datos, …]. Norma, tabla 9. */
const BLOQUES_H = [
  null,
  [1, 26, 9], [1, 44, 16], [2, 35, 13], [4, 25, 9], [2, 33, 11, 2, 34, 12],
  [4, 43, 15], [4, 39, 13, 1, 40, 14], [4, 40, 14, 2, 41, 15], [4, 36, 12, 4, 37, 13], [6, 43, 15, 2, 44, 16]
];

/** Los centros de los patrones de alineación, por versión. Norma, anexo E. */
const ALINEACION = [
  null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
];

/** Las ocho máscaras, con `i` la fila y `j` la columna. */
const MASCARAS = [
  (i, j) => (i + j) % 2 === 0,
  (i) => i % 2 === 0,
  (i, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0
];

/** Los dos bits del nivel en la información de formato. */
const NIVELES = { L: 1, M: 0, Q: 3, H: 2 };

/** Los 15 bits de formato de un nivel y una máscara: BCH(15,5) y la máscara fija 0x5412. */
export function bitsDeFormato(nivel, mascara) {
  const datos = (NIVELES[nivel] << 3) | mascara;
  let resto = datos << 10;

  for (let b = 14; b >= 10; b--) {
    if (resto & (1 << b)) resto ^= 0x537 << (b - 10);
  }

  return ((datos << 10) | resto) ^ 0x5412;
}

/** Las dos copias del formato: junto al buscador de arriba a la izquierda, y repartida en los otros dos. */
function leerFormatos(m, n) {
  let primera = 0;
  let segunda = 0;

  for (let i = 0; i < 15; i++) {
    const [r1, c1] = i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i];
    const [r2, c2] = i < 8 ? [8, n - 1 - i] : [n - 15 + i, 8];

    if (m[r1][c1]) primera |= 1 << i;
    if (m[r2][c2]) segunda |= 1 << i;
  }

  return [primera, segunda];
}

/** Qué módulos son de función (buscadores, separadores, formato, tiempo, alineación, versión). */
function modulosDeFuncion(n, version) {
  const f = Array.from({ length: n }, () => Array(n).fill(false));
  const marcar = (r0, c0, alto, ancho) => {
    for (let r = r0; r < r0 + alto; r++) {
      for (let c = c0; c < c0 + ancho; c++) {
        if (r >= 0 && c >= 0 && r < n && c < n) f[r][c] = true;
      }
    }
  };

  // Los tres buscadores con su separador y el formato; el de abajo incluye el módulo oscuro.
  marcar(0, 0, 9, 9);
  marcar(0, n - 8, 9, 8);
  marcar(n - 8, 0, 8, 9);

  for (let i = 0; i < n; i++) {
    f[6][i] = true;
    f[i][6] = true;
  }

  const pos = ALINEACION[version];
  const ultimo = pos.at(-1);

  for (const r of pos) {
    for (const c of pos) {
      // Los tres que caerían sobre un buscador no existen.
      if ((r === 6 && c === 6) || (r === 6 && c === ultimo) || (r === ultimo && c === 6)) continue;
      marcar(r - 2, c - 2, 5, 5);
    }
  }

  if (version >= 7) {
    marcar(0, n - 11, 6, 3);
    marcar(n - 11, 0, 3, 6);
  }

  return f;
}

/* --- GF(256) con el polinomio 0x11d, para los síndromes ----------------------------------------- */

const EXP = new Array(512);
const LOG = new Array(256);

{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}

const por = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Si el bloque (datos y corrección) es una palabra válida: c(α^i) = 0 para cada i de la corrección. */
function sindromesEnCero(palabras, correccion) {
  for (let i = 0; i < correccion; i++) {
    let s = 0;
    for (const p of palabras) s = por(s, EXP[i]) ^ p;
    if (s !== 0) return false;
  }
  return true;
}

/**
 * Lee la matriz. Devuelve el texto y lo que hace falta para medir el centro tapado:
 * `bloqueDeCelda(r, c)` dice a qué bloque y a qué palabra pertenece un módulo de datos.
 *
 * Tira un error con el motivo si la matriz no es un QR válido para este lector.
 */
export function leerQr(m) {
  const n = m.length;
  const version = (n - 17) / 4;

  if (!Number.isInteger(version) || version < 1 || version > 10) throw new Error(`tamaño ${n}: no es una versión de 1 a 10`);
  if (m.some((fila) => fila.length !== n)) throw new Error('la matriz no es cuadrada');

  // El formato: las dos copias iguales y una combinación válida.
  const [primera, segunda] = leerFormatos(m, n);
  if (primera !== segunda) throw new Error('las dos copias del formato no coinciden');

  let nivel = null;
  let mascara = -1;
  for (const candidato of Object.keys(NIVELES)) {
    for (let k = 0; k < 8; k++) {
      if (bitsDeFormato(candidato, k) === primera) [nivel, mascara] = [candidato, k];
    }
  }
  if (nivel === null) throw new Error('el formato no corresponde a ningún nivel y máscara');
  if (nivel !== 'H') throw new Error(`corrección ${nivel}: este lector sólo lee la alta (H)`);

  // Los bits de datos, en zigzag de a dos columnas desde abajo a la derecha, sin la columna 6.
  const funcion = modulosDeFuncion(n, version);
  const enMascara = MASCARAS[mascara];
  const bits = [];
  const celdas = [];
  let subiendo = true;

  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c = 5;
    for (let k = 0; k < n; k++) {
      const r = subiendo ? n - 1 - k : k;
      for (const cc of [c, c - 1]) {
        if (funcion[r][cc]) continue;
        bits.push(m[r][cc] !== enMascara(r, cc));
        celdas.push([r, cc]);
      }
    }
    subiendo = !subiendo;
  }

  // Los bloques entrelazados: primero la palabra i de datos de cada bloque, después la corrección.
  const grupos = BLOQUES_H[version];
  const bloques = [];
  for (let g = 0; g < grupos.length; g += 3) {
    for (let k = 0; k < grupos[g]; k++) bloques.push({ total: grupos[g + 1], datos: grupos[g + 2], palabras: [], indices: [] });
  }

  const total = bloques.reduce((s, b) => s + b.total, 0);
  const palabras = [];
  for (let p = 0; p < total; p++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | (bits[p * 8 + b] ? 1 : 0);
    palabras.push(byte);
  }

  let p = 0;
  const masDatos = Math.max(...bloques.map((b) => b.datos));
  for (let i = 0; i < masDatos; i++) {
    for (const b of bloques) if (i < b.datos) { b.palabras.push(palabras[p]); b.indices.push(p++); }
  }
  const correccion = bloques[0].total - bloques[0].datos;
  for (let i = 0; i < correccion; i++) {
    for (const b of bloques) { b.palabras.push(palabras[p]); b.indices.push(p++); }
  }

  bloques.forEach((b, i) => {
    if (!sindromesEnCero(b.palabras, correccion)) throw new Error(`el Reed-Solomon del bloque ${i} no da cero`);
  });

  // Los datos: modo byte (0100), la cantidad (8 bits hasta la 9, 16 desde la 10) y los bytes.
  const datos = bloques.flatMap((b) => b.palabras.slice(0, b.datos));
  const flujo = datos.flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1));
  let cursor = 0;
  const leer = (largo) => {
    let v = 0;
    for (let i = 0; i < largo; i++) v = (v << 1) | flujo[cursor++];
    return v;
  };

  const modo = leer(4);
  if (modo !== 0b0100) throw new Error(`modo ${modo.toString(2)}: este lector sólo lee el modo byte`);

  const cantidad = leer(version <= 9 ? 8 : 16);
  const bytes = Uint8Array.from({ length: cantidad }, () => leer(8));
  const fin = cursor + 4 <= flujo.length ? leer(4) : 0;
  if (fin !== 0) throw new Error('después de los datos no viene el terminador');

  const texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

  // A qué bloque y palabra va cada módulo de datos (los bits de resto no son de nadie).
  const dueño = new Map();
  bloques.forEach((b, i) => b.indices.forEach((indice) => dueño.set(indice, i)));
  const porCelda = new Map();
  celdas.forEach(([r, c], bit) => {
    const palabra = Math.floor(bit / 8);
    if (palabra < total) porCelda.set(`${r},${c}`, { bloque: dueño.get(palabra), palabra });
  });

  return {
    texto,
    nivel,
    mascara,
    version,
    correccionPorBloque: correccion,
    bloques: bloques.length,
    bloqueDeCelda: (r, c) => porCelda.get(`${r},${c}`) ?? null
  };
}
