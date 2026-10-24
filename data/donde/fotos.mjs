/**
 * ¿DÓNDE ESTOY?: las fotos del banco, desde Panoramax. Tres comandos:
 *
 *   buscar <codigo> [oeste,sur,este,norte] --salida <carpeta> [--max N] [--por-celda N]
 *       Pide a la API pública de Panoramax (/api/search, sin token) las fotos del
 *       rectángulo —el de la provincia si no se da uno—, en celdas de 0,1° que tocan
 *       alguna ruta, con 1 s de pausa entre pedidos. Se queda con las 360
 *       equirectangulares a menos de 15 m de una ruta del GeoJSON de esa provincia
 *       (el mismo que dibuja el teléfono), una cada 300 m como mucho, y escribe
 *       <carpeta>/candidatas-<codigo>.json: id, punto, ruta más cercana y las del
 *       tramo, autor, licencia, fecha, la url `sd` (2048 × 1024) y el enlace.
 *
 *   revisar <candidatas.json...> --salida <carpeta>
 *       Escribe <carpeta>/revision.html: una página suelta con cada candidata en
 *       Pannellum (desde la `sd`), su ruta, y un casillero de aprobar con la ruta, el
 *       lugar, el parador y la vista (rumbo, cabeceo y cabeceo mínimo). Abajo arma
 *       aprobadas.json.
 *
 *   importar <aprobadas.json> <dia1> [dia2...] [--banco <json>] [--imagenes <carpeta>]
 *       Baja la `sd` de cada aprobada, le saca todos los segmentos APP1 a APP15 y
 *       COM (EXIF con el GPS, XMP, ICC, IPTC, comentarios; deja APP0 JFIF), la guarda
 *       como dNN.jpg con el número siguiente y agrega la entrada al banco. Las cinco
 *       primeras van al primer día con orden 1 a 5, las cinco siguientes al segundo.
 *
 *   importar <aprobadas.json> --duelo [--banco <json>] [--imagenes <carpeta>]
 *       Lo mismo, pero las aprobadas entran como fotos de duelo (lo social, parte 2): sin día
 *       ni orden y con "duelo": true, para que salgan sólo en los duelos de ¿DÓNDE ESTOY? y
 *       nunca en la partida del día. Mismo dNN.jpg siguiente, mismo borrado de metadatos.
 *
 * Las candidatas y la página van a una carpeta de trabajo (el scratchpad), NUNCA al
 * repositorio: llevan el id de Panoramax, y con él la API devuelve la posición. Lo
 * único que entra al repo es lo que escribe `importar`: el banco
 * (src/TruckNavigator.Infrastructure/Data/donde-fotos.json) y las imágenes
 * (src/TruckNavigator.Infrastructure/Data/donde/), fuera de wwwroot.
 *
 * User-Agent `TruckNavigator-dev/1.0`, sin mail ni datos personales.
 * Fuente: Panoramax, cada foto con su licencia (CC BY-SA 4.0 casi todas). Ver
 * docs/data-sources.md.
 */

import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { normalizarRef, normalizarUnRef } from './mapa.mjs';

export { normalizarRef, normalizarUnRef };

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../..');
const MAPA = join(RAIZ, 'src/TruckNavigator.Api/wwwroot/data/donde');
const BANCO = join(RAIZ, 'src/TruckNavigator.Infrastructure/Data/donde-fotos.json');
const IMAGENES = join(RAIZ, 'src/TruckNavigator.Infrastructure/Data/donde');

const API = 'https://api.panoramax.xyz/api';
const VISOR = 'https://api.panoramax.xyz/#focus=pic&pic=';
const AGENTE = 'TruckNavigator-dev/1.0';
const PANNELLUM = 'https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build';

/** A cuánto de una ruta tiene que estar una candidata: el banco después exige menos de 30. */
export const TOLERANCIA_CANDIDATA_M = 15;
/** Una candidata cada tantos metros: una secuencia saca una foto cada 3 a 5 m. */
export const SEPARACION_M = 300;
/** Las que entran al banco: CC BY-SA o más libre (spec §6), como las nombra Panoramax. */
export const LICENCIAS = ['CC-BY-SA-4.0', 'CC-BY-4.0', 'CC0'];

const CELDA_GRADOS = 0.1;
const CELDA_INDICE = 0.01;
const POR_CELDA = 500;
const MAXIMO = 200;
const PAUSA_MS = 1000;
const INTENTOS = 3;
const RADIO = 6371008.8;   // el de DondeMapa: la misma distancia que mide el banco
const RAD = Math.PI / 180;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- JPEG

const esApp = (m) => m >= 0xE1 && m <= 0xEF;
const sinLargo = (m) => m === 0x01 || (m >= 0xD0 && m <= 0xD7);

/**
 * El JPEG sin metadatos: fuera APP1 a APP15 (EXIF, XMP, ICC, IPTC…) y COM; queda APP0
 * (JFIF) y todo lo demás, con los datos de la imagen byte a byte. Recorre también lo
 * que viene después de cada barrido, por si es un JPEG progresivo.
 */
export function quitarMetadatos(buffer) {
  const b = Buffer.from(buffer);
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) throw new Error('No es un JPEG: falta el SOI.');
  const partes = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xFF) throw new Error(`JPEG roto: se esperaba un marcador en el byte ${i}.`);
    const m = b[i + 1];
    if (m === 0xFF) { i++; continue; }                        // relleno
    if (m === 0xD9) { partes.push(b.subarray(i, i + 2)); break; }
    if (sinLargo(m)) { partes.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > b.length) throw new Error('JPEG cortado.');
    const fin = i + 2 + b.readUInt16BE(i + 2);
    if (fin > b.length) throw new Error('JPEG cortado.');
    if (!esApp(m) && m !== 0xFE) partes.push(b.subarray(i, fin));
    i = fin;
    if (m === 0xDA) {
      // Los datos del barrido: hasta el próximo marcador que no sea un 0xFF escapado ni un reinicio.
      let j = i;
      while (j + 1 < b.length && !(b[j] === 0xFF && b[j + 1] !== 0x00 && !(b[j + 1] >= 0xD0 && b[j + 1] <= 0xD7))) j++;
      if (j + 1 >= b.length) j = b.length;
      partes.push(b.subarray(i, j));
      i = j;
    }
  }
  return Buffer.concat(partes);
}

/** { ancho, alto } del SOF, o null si no es un JPEG. */
export function dimensionesJpeg(buffer) {
  const b = Buffer.from(buffer);
  if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xFF) {
    const m = b[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (sinLargo(m)) { i += 2; continue; }
    if (m === 0xDA || m === 0xD9) break;
    if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) {
      return { alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
    }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

// ---------------------------------------------------------------- rutas y distancias

/** Los tramos de las rutas del GeoJSON, repartidos en celdas de 0,01° para buscar rápido. */
export function indiceDeRutas(rutas) {
  const celdas = new Map();
  for (const f of rutas) {
    if (f.properties?.tipo && f.properties.tipo !== 'ruta') continue;
    const lineas = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const ruta = { ref: f.properties.ref, refs: f.properties.refs ?? [] };
    for (const linea of lineas) {
      for (let k = 0; k + 1 < linea.length; k++) {
        const [a, c] = [linea[k], linea[k + 1]];
        const seg = { a, b: c, ruta };
        for (let x = Math.floor(Math.min(a[0], c[0]) / CELDA_INDICE); x <= Math.floor(Math.max(a[0], c[0]) / CELDA_INDICE); x++) {
          for (let y = Math.floor(Math.min(a[1], c[1]) / CELDA_INDICE); y <= Math.floor(Math.max(a[1], c[1]) / CELDA_INDICE); y++) {
            const clave = `${x},${y}`;
            if (!celdas.has(clave)) celdas.set(clave, []);
            celdas.get(clave).push(seg);
          }
        }
      }
    }
  }
  return celdas;
}

/**
 * La ruta más cercana a [lon, lat] y a cuántos metros, con la proyección de DondeMapa
 * (equirectangular con el coseno de la latitud del punto). Mira la celda del punto y
 * las ocho de alrededor: alcanza para todo lo que está a menos de ~1 km.
 */
export function rutaMasCercana(indice, [lon, lat]) {
  const ky = RADIO * RAD;
  const kx = ky * Math.cos(lat * RAD);
  const cx = Math.floor(lon / CELDA_INDICE);
  const cy = Math.floor(lat / CELDA_INDICE);
  let mejor = null;
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (const { a, b, ruta } of indice.get(`${x},${y}`) ?? []) {
        const ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky;
        const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
        const largo2 = dx * dx + dy * dy;
        const u = largo2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / largo2));
        const d = Math.hypot(ax + u * dx, ay + u * dy);
        if (!mejor || d < mejor.distancia) mejor = { ...ruta, distancia: d };
      }
    }
  }
  return mejor;
}

const es360 = (f) => f.properties?.['pers:interior_orientation']?.field_of_view === 360;

/**
 * De los items de /api/search, las candidatas: 360, con `sd`, a menos de
 * TOLERANCIA_CANDIDATA_M de una ruta. `refs` son las otras rutas que comparten
 * algún tramo con esa ruta, en cualquier lado (no las de este punto): una pista para mirar
 * en OSM, nunca una ruta para declarar.
 */
export function candidatasDe(items, rutas, codigo, indice = indiceDeRutas(rutas)) {
  const salida = [];
  for (const f of items) {
    if (!es360(f) || !f.assets?.sd?.href || f.geometry?.type !== 'Point') continue;
    const [lon, lat] = f.geometry.coordinates;
    const cerca = rutaMasCercana(indice, [lon, lat]);
    if (!cerca || !(cerca.distancia < TOLERANCIA_CANDIDATA_M)) continue;
    const productor = (f.providers ?? []).find((p) => (p.roles ?? []).includes('producer'));
    salida.push({
      id: f.id,
      provincia: codigo,
      punto: { lat, lon },
      ruta: cerca.ref,
      refs: cerca.refs,
      distancia: Math.round(cerca.distancia * 10) / 10,
      autor: productor?.name ?? f.properties['geovisio:producer'] ?? '',
      licencia: f.properties.license ?? '',
      fecha: f.properties.datetime ?? '',
      sd: f.assets.sd.href,
      thumb: f.assets.thumb?.href ?? null,
      enlace: VISOR + f.id,
      azimut: f.properties['view:azimuth'] ?? null
    });
  }
  return salida;
}

const metros = (p, q) => {
  const kx = RADIO * RAD * Math.cos(p.lat * RAD);
  return Math.hypot((q.lon - p.lon) * kx, (q.lat - p.lat) * RADIO * RAD);
};

/** Deja una candidata cada `separacion` metros, en el orden en que vinieron. */
export function ralear(candidatas, separacion = SEPARACION_M) {
  const quedan = [];
  for (const c of candidatas) {
    if (quedan.every((q) => metros(q.punto, c.punto) >= separacion)) quedan.push(c);
  }
  return quedan;
}

// ---------------------------------------------------------------- el banco

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Dónde va cada aprobada: las cinco primeras al primer día, orden 1 a 5; y así. */
export function asignarDias(cuantas, dias) {
  for (const d of dias) if (!FECHA.test(d)) throw new Error(`"${d}" no es una fecha (va 2026-10-20).`);
  if (cuantas > dias.length * 5) {
    throw new Error(`Son ${cuantas} fotos para ${dias.length} día(s): van 5 por día.`);
  }
  return Array.from({ length: cuantas }, (_, i) => ({ dia: dias[Math.floor(i / 5)], orden: (i % 5) + 1 }));
}

/**
 * Dónde va cada aprobada al importar: con días, las cinco primeras al primero (asignarDias);
 * con `duelo`, todas como fotos de duelo, que no son de ningún día. Las dos cosas juntas, o
 * ninguna, cortan: una foto de duelo con día saldría también en la partida del día.
 */
export function lugaresDeImportacion(cuantas, dias, duelo) {
  if (duelo) {
    if (dias.length) throw new Error('--duelo no lleva días: una foto de duelo no es de ningún día.');
    return Array.from({ length: cuantas }, () => ({ duelo: true }));
  }
  if (!dias.length) throw new Error('Falta al menos un día (2026-10-20) o --duelo.');
  return asignarDias(cuantas, dias);
}

const numero = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * La entrada del banco para una aprobada, en el formato que lee DondeBanco.Leer
 * (tests/fixtures/donde-banco-entrada.json). Corta si falta algo que el banco exige.
 */
export function entradaDelBanco(aprobada, { codigo, dia, orden, archivo, duelo = false }) {
  const quien = aprobada.id ?? codigo;
  if (duelo && (dia !== undefined || orden !== undefined)) {
    throw new Error(`${quien}: una foto de duelo no lleva día ni orden.`);
  }
  const rutas = (aprobada.rutas ?? []).map((r) => normalizarUnRef(String(r)));
  if (!rutas.length || rutas.some((r) => !r)) {
    throw new Error(`${quien}: las rutas ${JSON.stringify(aprobada.rutas)} no son del formato (RN 9, RP E53).`);
  }
  if (!LICENCIAS.includes(aprobada.licencia)) {
    throw new Error(`${quien}: la licencia "${aprobada.licencia}" no entra (van ${LICENCIAS.join(', ')}).`);
  }
  const lugar = String(aprobada.lugar ?? '').trim();
  if (!lugar) throw new Error(`${quien}: falta el lugar (lo que se lee en el resultado).`);
  if (!String(aprobada.autor ?? '').trim() || !String(aprobada.enlace ?? '').trim()) {
    throw new Error(`${quien}: falta el autor o el enlace.`);
  }
  const v = aprobada.vista ?? {};
  if (![v.yaw, v.pitch, v.minPitch].every(numero)) {
    throw new Error(`${quien}: la vista necesita yaw, pitch y minPitch.`);
  }
  // El rumbo del centro de la panoramica (view:azimuth de Panoramax): sin el la brujula del juego no apunta al norte.
  if (!numero(aprobada.azimut)) {
    throw new Error(`${quien}: falta el azimut de la foto (view:azimuth de Panoramax); sin el la brujula del juego miente.`);
  }
  const azimut = ((aprobada.azimut % 360) + 360) % 360;
  const parador = String(aprobada.parador ?? '').trim();
  return {
    codigo,
    // Una foto de duelo no es de ningún día: va marcada y sin día ni orden (DondeBanco la valida así).
    ...(duelo ? { duelo: true } : { dia, orden }),
    provincia: aprobada.provincia,
    rutas: [...new Set(rutas)],
    punto: { lat: aprobada.punto.lat, lon: aprobada.punto.lon },
    lugar,
    parador: parador || null,
    archivo,
    vista: { yaw: v.yaw, pitch: v.pitch, minPitch: v.minPitch, azimut },
    credito: {
      autor: aprobada.autor.trim(),
      licencia: aprobada.licencia,
      enlace: aprobada.enlace.trim(),
      fuente: 'Panoramax',
      idEnFuente: aprobada.id
    }
  };
}

/** El número que sigue a los dNN.jpg y DNN del banco. */
export function numeroSiguiente(fotos) {
  const usados = fotos.flatMap((f) => [/^D(\d+)$/.exec(f.codigo)?.[1], /^d(\d+)\.jpg$/.exec(f.archivo)?.[1]])
    .filter(Boolean).map(Number);
  return usados.length ? Math.max(...usados) + 1 : 1;
}

// ---------------------------------------------------------------- la página de revisión

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Una página HTML suelta: cada candidata con su miniatura, su ruta, el visor y el casillero. */
export function paginaDeRevision(candidatas) {
  const datos = JSON.stringify(candidatas).replace(/</g, '\\u003c');
  const filas = candidatas.map((c, i) => `
<li class="candidata" data-id="${escapar(c.id)}" data-i="${i}">
  ${c.thumb ? `<img src="${escapar(c.thumb)}" alt="" loading="lazy">` : ''}
  <div class="info">
    <b>${escapar(c.ruta)}</b>${c.refs?.length ? ` <span class="refs">(otras rutas del trazado, mirar en OSM: ${escapar(c.refs.join(', '))})</span>` : ''}
    · ${escapar(c.provincia)} · a ${escapar(c.distancia)} m · ${escapar(String(c.fecha).slice(0, 10))}<br>
    ${escapar(c.autor)} · ${escapar(c.licencia)} · <a href="${escapar(c.enlace)}" target="_blank" rel="noopener">Panoramax</a>
    <div class="campos">
      <button type="button" data-ver>Ver en 360</button>
      <label><input type="checkbox" data-aprobar${c.aprobar ? ' checked' : ''}> Aprobar</label>
      <label>Rutas <input data-rutas value="${escapar((c.rutas ?? [c.ruta]).join(', '))}"></label>
      <label>Lugar <input data-lugar size="32" value="${escapar(c.lugar)}"></label>
      <label>Parador <input data-parador size="18" value="${escapar(c.parador)}"></label>
      <label>Rumbo <input data-yaw type="number" step="1" value="${escapar(c.vista?.yaw ?? 0)}"></label>
      <label>Cabeceo <input data-pitch type="number" step="1" value="${escapar(c.vista?.pitch ?? 0)}"></label>
      <label>Mínimo <input data-minpitch type="number" step="1" value="${escapar(c.vista?.minPitch ?? -30)}"></label>
      <button type="button" data-vista>Usar esta vista</button>
      <button type="button" data-minimo>Mínimo = cabeceo actual</button>
    </div>
  </div>
</li>`).join('');

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Candidatas de ¿DÓNDE ESTOY?</title>
<link rel="stylesheet" href="${PANNELLUM}/pannellum.css">
<script src="${PANNELLUM}/pannellum.js"></script>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; margin: 0; background: #0a1015; color: #e6eef3; }
  header { padding: 12px 16px; }
  #visor { position: sticky; top: 0; height: 45vh; background: #000; z-index: 1; }
  ol { list-style: none; margin: 0; padding: 0 16px 120px; }
  .candidata { display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid #1a2f3d; }
  .candidata.activa { background: #13232e; }
  .candidata img { width: 200px; height: 100px; object-fit: cover; }
  .campos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
  input { background: #13232e; color: inherit; border: 1px solid #2a6f94; }
  input[type=number] { width: 4.5em; }
  a { color: #35b8e8; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; background: #0a1015; padding: 8px 16px; border-top: 1px solid #2a6f94; }
  textarea { width: 100%; height: 6em; }
</style>
</head>
<body>
<header>
  <b>${candidatas.length} candidatas.</b> Mirá cada una: que se vea la ruta, de día, con paisaje que diga algo,
  sin el número de la ruta legible en un cartel o un mojón. La vista arranca donde la dejes con
  «Usar esta vista» y no baja del mínimo (el capó).
</header>
<div id="visor"></div>
<ol>${filas}
</ol>
<footer>
  <button type="button" id="armar">Armar aprobadas.json</button> <a id="bajar" hidden download="aprobadas.json">Bajar</a>
  <textarea id="salida" readonly hidden></textarea>
</footer>
<script type="application/json" id="datos">${datos}</script>
<script>
  const candidatas = JSON.parse(document.getElementById('datos').textContent);
  let visor = null, activa = null;
  const fila = (el) => el.closest('.candidata');
  const num = (li, campo) => Number(li.querySelector('[data-' + campo + ']').value);
  function ver(li) {
    const c = candidatas[li.dataset.i];
    if (visor) visor.destroy();
    document.querySelectorAll('.activa').forEach((x) => x.classList.remove('activa'));
    li.classList.add('activa');
    activa = li;
    visor = pannellum.viewer('visor', {
      type: 'equirectangular', panorama: c.sd, autoLoad: true, hfov: 90,
      yaw: num(li, 'yaw'), pitch: num(li, 'pitch'), minPitch: num(li, 'minpitch')
    });
  }
  document.addEventListener('click', (e) => {
    const li = fila(e.target);
    if (!li) return;
    if (e.target.matches('[data-ver]')) ver(li);
    if (e.target.matches('[data-vista]') && visor && activa === li) {
      li.querySelector('[data-yaw]').value = Math.round(visor.getYaw());
      li.querySelector('[data-pitch]').value = Math.round(visor.getPitch());
    }
    if (e.target.matches('[data-minimo]') && visor && activa === li) {
      li.querySelector('[data-minpitch]').value = Math.round(visor.getPitch());
    }
  });
  document.getElementById('armar').addEventListener('click', () => {
    const aprobadas = [...document.querySelectorAll('.candidata')]
      .filter((li) => li.querySelector('[data-aprobar]').checked)
      .map((li) => ({
        ...candidatas[li.dataset.i],
        rutas: li.querySelector('[data-rutas]').value.split(',').map((r) => r.trim()).filter(Boolean),
        lugar: li.querySelector('[data-lugar]').value.trim(),
        parador: li.querySelector('[data-parador]').value.trim() || null,
        vista: { yaw: num(li, 'yaw'), pitch: num(li, 'pitch'), minPitch: num(li, 'minpitch') }
      }));
    const texto = JSON.stringify(aprobadas, null, 2);
    const salida = document.getElementById('salida');
    salida.value = texto;
    salida.hidden = false;
    const bajar = document.getElementById('bajar');
    bajar.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    bajar.hidden = false;
    bajar.textContent = 'Bajar (' + aprobadas.length + ')';
  });
</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------- red

async function pedir(url, tipo = 'json') {
  let ultimo;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      const respuesta = await fetch(url, { headers: { 'User-Agent': AGENTE } });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      return tipo === 'json' ? await respuesta.json() : Buffer.from(await respuesta.arrayBuffer());
    } catch (error) {
      ultimo = error;
      console.warn(`  ${url}: intento ${intento} de ${INTENTOS} falló (${error.message})`);
      if (intento < INTENTOS) await espera(PAUSA_MS * 5 * intento);
    }
  }
  throw ultimo;
}

// ---------------------------------------------------------------- comandos

/** Las opciones que no llevan valor: `--duelo` no se come el argumento que sigue. */
const BANDERAS = new Set(['duelo']);

export function opciones(args) {
  const sueltos = [];
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--')) sueltos.push(args[i]);
    else if (BANDERAS.has(args[i].slice(2))) opts[args[i].slice(2)] = true;
    else opts[args[i].slice(2)] = args[++i];
  }
  return { sueltos, opts };
}

function leerJson(ruta) {
  return JSON.parse(readFileSync(ruta, 'utf8'));
}

async function buscar(codigo, bboxTexto, opts) {
  if (!opts.salida) throw new Error('Falta --salida <carpeta> (el scratchpad, no el repo).');
  const provincias = leerJson(join(MAPA, 'provincias.json'));
  const provincia = provincias.find((p) => p.codigo === codigo);
  if (!provincia) throw new Error(`${codigo} no está en provincias.json.`);
  const bbox = bboxTexto ? bboxTexto.split(',').map(Number) : provincia.bbox;
  if (bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n))) throw new Error('El rectángulo va oeste,sur,este,norte.');

  const rutas = leerJson(join(MAPA, `${codigo}.geojson`)).features.filter((f) => f.properties.tipo === 'ruta');
  const indice = indiceDeRutas(rutas);

  // Sólo las celdas de 0,1° por las que pasa alguna ruta (cada una son 10 × 10 del índice).
  const razon = Math.round(CELDA_GRADOS / CELDA_INDICE);
  const conRuta = new Set();
  for (const clave of indice.keys()) {
    const [x, y] = clave.split(',').map(Number);
    conRuta.add(`${Math.floor(x / razon)},${Math.floor(y / razon)}`);
  }
  const r = (n) => Math.round(n * 1e6) / 1e6;
  const desde = (n) => Math.floor(n / CELDA_GRADOS + 1e-9);
  const hasta = (n) => Math.ceil(n / CELDA_GRADOS - 1e-9);
  const celdas = [];
  for (let x = desde(bbox[0]); x < hasta(bbox[2]); x++) {
    for (let y = desde(bbox[1]); y < hasta(bbox[3]); y++) {
      if (!conRuta.has(`${x},${y}`)) continue;
      celdas.push([
        r(Math.max(bbox[0], x * CELDA_GRADOS)), r(Math.max(bbox[1], y * CELDA_GRADOS)),
        r(Math.min(bbox[2], (x + 1) * CELDA_GRADOS)), r(Math.min(bbox[3], (y + 1) * CELDA_GRADOS))
      ]);
    }
  }

  const maximo = Number(opts.max ?? MAXIMO);
  const porCelda = Number(opts['por-celda'] ?? POR_CELDA);
  console.log(`${codigo}: ${celdas.length} celdas con ruta en [${bbox.join(', ')}]`);

  const vistos = new Set();
  let candidatas = [];
  for (const [i, celda] of celdas.entries()) {
    const json = await pedir(`${API}/search?bbox=${celda.join(',')}&limit=${porCelda}`);
    const nuevos = (json.features ?? []).filter((f) => !vistos.has(f.id));
    nuevos.forEach((f) => vistos.add(f.id));
    candidatas = ralear(candidatas.concat(candidatasDe(nuevos, rutas, codigo, indice)));
    console.log(`  celda ${i + 1}/${celdas.length}: ${nuevos.length} fotos, ${candidatas.length} candidatas`);
    if (candidatas.length >= maximo) break;
    if (i + 1 < celdas.length) await espera(PAUSA_MS);
  }

  mkdirSync(opts.salida, { recursive: true });
  const archivo = join(opts.salida, `candidatas-${codigo}.json`);
  writeFileSync(archivo, JSON.stringify(candidatas.slice(0, maximo), null, 2) + '\n');
  console.log(`${archivo}: ${Math.min(candidatas.length, maximo)} candidatas`);
}

function revisar(archivos, opts) {
  if (!opts.salida) throw new Error('Falta --salida <carpeta> (el scratchpad, no el repo).');
  if (!archivos.length) throw new Error('Falta al menos un candidatas-<codigo>.json.');
  const candidatas = archivos.flatMap((a) => leerJson(a));
  mkdirSync(opts.salida, { recursive: true });
  const pagina = join(opts.salida, 'revision.html');
  writeFileSync(pagina, paginaDeRevision(candidatas));
  console.log(`${pagina}: ${candidatas.length} candidatas`);
}

async function importar(archivo, dias, opts) {
  const aprobadas = leerJson(archivo);
  const rutaBanco = opts.banco ?? BANCO;
  const carpeta = opts.imagenes ?? IMAGENES;
  const banco = existsSync(rutaBanco) ? leerJson(rutaBanco) : { fotos: [] };
  const lugares = lugaresDeImportacion(aprobadas.length, dias, Boolean(opts.duelo));

  for (const { dia, orden } of lugares) {
    if (dia !== undefined && banco.fotos.some((f) => f.dia === dia && f.orden === orden)) {
      throw new Error(`El banco ya tiene la foto ${orden} del ${dia}.`);
    }
  }

  // Primero se arman todas las entradas: si una está mal, no se baja nada.
  let n = numeroSiguiente(banco.fotos);
  const entradas = aprobadas.map((a, i) => {
    const archivoJpg = `d${String(n).padStart(2, '0')}.jpg`;
    const entrada = entradaDelBanco(a, { codigo: `D${n}`, ...lugares[i], archivo: archivoJpg });
    if (!a.sd) throw new Error(`${a.id}: falta la url sd.`);
    n++;
    return { entrada, sd: a.sd };
  });

  mkdirSync(carpeta, { recursive: true });
  for (const { entrada, sd } of entradas) {
    const limpia = quitarMetadatos(await pedir(sd, 'binario'));
    const medida = dimensionesJpeg(limpia);
    if (!medida || medida.ancho !== 2 * medida.alto) {
      throw new Error(`${entrada.credito.idEnFuente}: la sd mide ${medida?.ancho} x ${medida?.alto}, no es 2:1.`);
    }
    writeFileSync(join(carpeta, entrada.archivo), limpia);
    banco.fotos.push(entrada);
    const donde = entrada.duelo ? 'de duelo' : `${entrada.dia} n.º ${entrada.orden}`;
    console.log(`  ${entrada.archivo} (${entrada.codigo}, ${donde}): ${limpia.length} bytes`);
    await espera(PAUSA_MS);
  }

  writeFileSync(rutaBanco, JSON.stringify(banco, null, 2) + '\n');
  console.log(`${rutaBanco}: ${banco.fotos.length} fotos`);
}

async function main() {
  const [comando, ...resto] = process.argv.slice(2);
  const { sueltos, opts } = opciones(resto);
  if (comando === 'buscar' && sueltos[0]) return buscar(sueltos[0], sueltos[1], opts);
  if (comando === 'revisar') return revisar(sueltos, opts);
  if (comando === 'importar' && sueltos.length >= (opts.duelo ? 1 : 2)) return importar(sueltos[0], sueltos.slice(1), opts);
  console.error([
    'Uso:',
    '  node data/donde/fotos.mjs buscar <codigo> [oeste,sur,este,norte] --salida <carpeta> [--max N] [--por-celda N]',
    '  node data/donde/fotos.mjs revisar <candidatas.json...> --salida <carpeta>',
    '  node data/donde/fotos.mjs importar <aprobadas.json> <dia1> [dia2...] [--banco <json>] [--imagenes <carpeta>]',
    '  node data/donde/fotos.mjs importar <aprobadas.json> --duelo [--banco <json>] [--imagenes <carpeta>]'
  ].join('\n'));
  process.exitCode = 2;
}

// Se corre sólo si se ejecuta directo: el test importa las funciones puras sin pedirle nada a Panoramax.
const directo = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href.toLowerCase() === import.meta.url.toLowerCase();
if (directo) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
