/**
 * La página del tráiler: dibuja lo que el reproductor (reproductor.js) decide.
 */

import { ACTOS, TOMAS } from './guion.js';
import { lineaDeTiempo, tomaEn, capitulos, soloCorto, alFallarMedio, reloj } from './reproductor.js';
import { crearTelefono } from './telefono.js';
import { crearMusica } from './musica.js';

const $ = (id) => document.getElementById(id);
const escenario = $('escenario');
const esCorto = new URLSearchParams(location.search).has('corto');

let linea = lineaDeTiempo(esCorto ? soloCorto(TOMAS) : TOMAS);
const total = () => linea[linea.length - 1]?.hasta ?? 0;
const tituloDeActo = Object.fromEntries(ACTOS.map((a) => [a.id, a.titulo]));

const r = reloj();
const telefono = await crearTelefono($('tel'));
const cajaDeVideo = Object.assign(document.createElement('div'), { className: 'tel-video-caja' });
$('tel').append(cajaDeVideo, $('toques'));

// Un video por archivo, cargado antes de arrancar: cambiar de toma es sólo buscar el segundo, sin
// esperar la red (si no, el reloj se frena en cada cambio y el tráiler se alarga).
const videos = new Map();
for (const t of TOMAS) if (t.medio.tipo === 'video' && !videos.has(t.medio.src)) {
  const v = Object.assign(document.createElement('video'), { className: 'tel-video', muted: true, playsInline: true, preload: 'auto' });
  v.src = t.medio.src;
  cajaDeVideo.append(v);
  videos.set(t.medio.src, v);
}
await Promise.all([...videos.values()].map((v) => v.readyState >= 2 ? null : new Promise((ok) => { v.onloadeddata = ok; v.onerror = ok; })));
let video = videos.values().next().value ?? document.createElement('video');

async function buscar(v, segundos) {
  if (Math.abs(v.currentTime - segundos) < 0.04) return;
  v.currentTime = segundos;
  await new Promise((ok) => { v.onseeked = ok; });
}

/** Pone el video de la toma en su segundo de arranque, y deja listo el de la toma que sigue. */
async function ponerVideo(medio) {
  const v = videos.get(medio.src);
  if (video !== v) { video.pause(); video.classList.remove('activo'); }
  video = v;
  v.pause();
  await buscar(v, medio.desde / 1000);
  v.classList.add('activo');
  const i = linea.findIndex((x) => x.medio === medio);
  const sigue = linea.slice(i + 1).find((x) => x.medio.tipo === 'video');
  if (sigue && videos.get(sigue.medio.src) !== v) buscar(videos.get(sigue.medio.src), sigue.medio.desde / 1000);
}

/* ---- Escala ------------------------------------------------------------- */

function escalar() {
  escenario.style.setProperty('--escala', Math.min(innerWidth / 1920, innerHeight / 1080));
}
addEventListener('resize', escalar);
escalar();

/* ---- Datos de las capturas ---------------------------------------------- */

const capturas = new Map();
function captura(toma) {
  if (!capturas.has(toma.id)) {
    capturas.set(toma.id, fetch(toma.medio.src).then((x) => {
      if (!x.ok) throw new Error(`no está ${toma.medio.src}`);
      return x.json();
    }));
  }
  return capturas.get(toma.id);
}

/* ---- Pie e índice ------------------------------------------------------- */

function armarPie() {
  const caps = capitulos(linea, ACTOS);
  $('pie').replaceChildren(...caps.map((c, i) => {
    const hasta = caps[i + 1]?.desde ?? total();
    const tramo = document.createElement('div');
    tramo.className = 'tramo';
    tramo.style.flex = `${hasta - c.desde} 1 0`;
    tramo.dataset.desde = c.desde;
    tramo.dataset.hasta = hasta;
    tramo.append(document.createElement('i'));
    return tramo;
  }));
  $('indice').replaceChildren(...caps.map((c) => {
    const b = document.createElement('button');
    const s = Math.round(c.desde / 1000);
    b.innerHTML = `${c.titulo}<span>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>`;
    b.onclick = () => { saltar(c.desde); escenario.classList.remove('con-indice'); andar(); };
    return b;
  }));
}

function pintarPie(t) {
  for (const tramo of $('pie').children) {
    const d = Number(tramo.dataset.desde);
    const h = Number(tramo.dataset.hasta);
    tramo.firstChild.style.width = `${Math.max(0, Math.min(1, (t - d) / (h - d))) * 100}%`;
  }
}

/* ---- Cambiar de toma ---------------------------------------------------- */

let actual = null;      // id de la toma que se ve
let ritmo = 1;          // cuánto se acelera la captura que se ve
let cargando = false;

async function cambiar(toma) {
  actual = toma.id;
  const esTexto = toma.medio.tipo === 'texto';
  const lado = $('lado');

  lado.classList.add('entra');
  escenario.classList.toggle('sin-telefono', esTexto);
  $('acto').textContent = tituloDeActo[toma.acto] ?? '';
  $('titulo').textContent = esTexto ? toma.grande : toma.titulo;
  if (esTexto) $('titulo').prepend(Object.assign(document.createElement('small'), { textContent: toma.titulo.toUpperCase() }));
  escenario.classList.toggle('frase', esTexto && toma.grande.length > 6);
  $('globo').textContent = toma.globo;
  requestAnimationFrame(() => requestAnimationFrame(() => lado.classList.remove('entra')));

  const esVideo = toma.medio.tipo === 'video';
  $('tel').classList.toggle('con-video', esVideo);
  if (!esVideo) video.pause();
  if (esTexto) return;

  if (esVideo) {
    const venia = r.andando();
    cargando = true;
    r.pausar(performance.now());
    // El tramo [desde, hasta] del video entra justo en la duración de la toma.
    ritmo = (toma.medio.hasta - toma.medio.desde) / (toma.duraLarga ?? toma.dura);
    try { await ponerVideo(toma.medio); } catch (error) { console.warn(error.message); }
    cargando = false;
    if (venia) r.andar(performance.now());
    return;
  }

  // El reloj espera a que la toma esté lista: si no, arranca con el teléfono vacío.
  const venia = r.andando();
  cargando = true;
  r.pausar(performance.now());
  try {
    const datos = await captura(toma);
    // Sin `ritmo` en el guion, la captura entera entra en la duración de la toma (la del recorrido
    // completo: en el corte no se acelera más, se ve el principio).
    ritmo = toma.medio.ritmo ?? Math.max(1, (datos.dura - (toma.medio.desde ?? 0)) / (toma.duraLarga ?? toma.dura));
    await telefono.poner(datos, { lleno: toma.medio.lleno === true });
  } catch (error) {
    console.warn(`Se saltea la toma ${toma.id}: ${error.message}`);
    const desde = toma.desde;
    linea = alFallarMedio(linea, toma.id);
    armarPie();
    r.saltar(Math.min(desde, total()), performance.now());
    actual = null;
  }
  cargando = false;
  if (venia) r.andar(performance.now());
}

/* ---- El latido ---------------------------------------------------------- */

function pintarToques(toma, ms) {
  const vivos = telefono.toquesEn(ms);
  const capa = $('toques');
  while (capa.children.length > vivos.length) capa.lastChild.remove();
  while (capa.children.length < vivos.length) capa.append(Object.assign(document.createElement('div'), { className: 'toque' }));
  vivos.forEach((q, i) => {
    const n = capa.children[i];
    n.style.left = `${q.x}px`;
    n.style.top = `${q.y}px`;
    n.style.transform = `scale(${q.dedo ? 0.8 : 0.5 + q.avance * 0.9})`;
    n.style.opacity = String(1 - q.avance);
  });
}

function latido() {
  requestAnimationFrame(latido);
  if (cargando || !linea.length) return;

  const ahora = performance.now();
  let t = r.tiempo(ahora);
  if (t >= total()) {
    t = total();
    if (r.andando()) pausar();
  }

  const { toma } = tomaEn(linea, t);
  if (toma.id !== actual) {
    cambiar(toma);
    return;
  }
  if (toma.medio.tipo === 'video') {
    const objetivo = (toma.medio.desde + (t - toma.desde) * ritmo) / 1000;
    if (video.playbackRate !== ritmo) video.playbackRate = ritmo;
    if (r.andando() && video.paused) video.play().catch(() => {});
    if (!r.andando() && !video.paused) video.pause();
    if (Math.abs(video.currentTime - objetivo) > 0.4) video.currentTime = objetivo;
  }
  if (toma.medio.tipo === 'captura') {
    const ms = (toma.medio.desde ?? 0) + (t - toma.desde) * ritmo;
    telefono.alTiempo(ms, r.andando(), ritmo);
    pintarToques(toma, ms);
  }
  pintarPie(t);
}

/* ---- Controles ---------------------------------------------------------- */

function andar() {
  if (r.tiempo(performance.now()) >= total()) r.saltar(0, performance.now());
  r.andar(performance.now());
  escenario.classList.remove('en-pausa');
}
function pausar() {
  r.pausar(performance.now());
  escenario.classList.add('en-pausa');
}
function saltar(ms) {
  r.saltar(ms, performance.now());
  actual = null;
}
function vecina(delta) {
  const t = r.tiempo(performance.now());
  const i = linea.findIndex((x) => t >= x.desde && t < x.hasta);
  const destino = linea[Math.max(0, Math.min(linea.length - 1, (i < 0 ? linea.length - 1 : i) + delta))];
  saltar(destino.desde);
}

addEventListener('keydown', (e) => {
  if (e.key === ' ') { e.preventDefault(); r.andando() ? pausar() : andar(); }
  else if (e.key === 'ArrowRight') vecina(1);
  else if (e.key === 'ArrowLeft') vecina(-1);
  else if (e.key === 'Home') saltar(0);
  else if (e.key.toLowerCase() === 'i') escenario.classList.toggle('con-indice');
  else if (e.key === 'Escape') escenario.classList.remove('con-indice');
  else if (e.key.toLowerCase() === 'f') (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
});

// Para manejarlo desde afuera mientras se arma (y para los ensayos).
let musica = null;
window.trailer = {
  andar, pausar, saltar, tiempo: () => r.tiempo(performance.now()), linea: () => linea,
  // La música se crea al pedirla: un AudioContext necesita un gesto (o la grabación).
  musica: () => (musica ??= crearMusica())
};

armarPie();
andar();
latido();
