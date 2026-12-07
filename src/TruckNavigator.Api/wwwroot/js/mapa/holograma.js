/**
 * El mapa en 3D (AD-67, aprobado en el boceto del 14/11/2026): los lugares como
 * gotas holográficas que nacen del piso, los gálibos y los radares como globos de
 * aviso con la señal adentro, y el camión del viaje con su caja, su cabina y sus
 * ruedas. Todo en UNA capa `custom` de MapLibre dibujada con three.js
 * (vendor/three, MIT), que comparte el contexto WebGL del mapa.
 *
 * Lo que se decide —colores, qué gálibo va, escala, inclinación, cuáles se ven—
 * está en holograma-reglas.js, con tests. Acá sólo se dibuja, y por eso nada de
 * esto corre en node.
 *
 * Si three.js no carga o WebGL falla, no pasa nada visible: las señales y los
 * pines planos de siempre se esconden recién cuando la capa 3D quedó andando.
 */

import {
  colorDelLugar, globoDeGalibo, seriesDeGalibos, COLOR_DE_AVISO, metrosPorPixel, escalaMinima, inclinacion,
  ZOOM_LEJOS, ZOOM_MINIMO, tamanoDeSena, MAXIMO_SENAS, elegirVisibles, distanciaALaRuta
} from './holograma-reglas.js';
import { partesDelTrazo } from './piezas.js';
import { calcomaniaDeCategoria } from './valorar.js';

const CAPA = 'holograma';
const RUTA_THREE = new URL('../../vendor/three/three.module.min.js', import.meta.url).href;

/** El camión nunca mide menos que esto en pantalla, y los hologramas tampoco. */
const CAMION_MINIMO_PX = 72;
const RADIO_MINIMO_PX = { cerca: 14, lejos: 16 };
/** El tamaño de los hologramas, en metros por unidad de su forma. */
const TAMANO = 5;
const ESCALA_CAMION = 3.2;
/** Cada cuánto se redibuja para animar: 25 cuadros por segundo alcanzan para un brillo. */
const CUADRO_MS = 40;
/** Cuánto tarda el camión en ir de una posición a la siguiente (el GPS da una por segundo). */
const VIAJE_DEL_CAMION_MS = 900;
/** Lejos del origen local los float32 pierden precisión: se recentra cada tanto. */
const RECENTRAR_M = 5000;

const ANILLO = { verificado: '#eaf1f5', comunidad: '#35b8e8', sin: '#5d6f7c', elegido: '#35b8e8' };

let THREE = null;
let cargandoThree = null;

const estado = {
  lugares: [],
  elegido: null,
  altoCamion: null,
  ruta: null,
  rutaVersion: 0,
  desde: 0,
  camion: null,
  avisosDe: null,
  activo: new WeakSet()
};

/** La escena se arma una vez y sirve para cualquier mapa: los renderers se rehacen con cada estilo. */
let escena = null;
let piezas = null;
const items = new Map();

const quieto = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function esDeDia() {
  const tema = document.documentElement.getAttribute('data-theme');
  if (tema) return tema === 'light';
  return globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
}

async function cargarThree() {
  if (THREE) return THREE;
  cargandoThree ??= import(RUTA_THREE).then((modulo) => (THREE = modulo));
  return cargandoThree;
}

/* ---------------------------------------------------------------------------
   Lo que piden map.js y layers.js
--------------------------------------------------------------------------- */

/** Si este mapa ya dibuja en 3D (y entonces los pines y señales planos están escondidos). */
export const hologramaActivo = (map) => Boolean(map && estado.activo.has(map) && map.getLayer(CAPA));

/** Los lugares del mapa, con el de la ficha abierta destacado. */
export function hologramaLugares(pois, elegido = null) {
  estado.lugares = pois ?? [];
  estado.elegido = elegido;
  rehacerLugares();
}

/** El alto del camión elegido: decide qué gálibo es un globo y de qué color. */
export function hologramaAltoCamion(metros) {
  estado.altoCamion = Number.isFinite(metros) ? metros : null;
  estado.avisosDe = null;
}

/** La ruta dibujada (para mostrar de lejos sólo lo que está sobre ella), o null. */
export function hologramaRuta(coordenadas) {
  estado.ruta = coordenadas?.length > 1 ? coordenadas : null;
  estado.rutaVersion++;
  estado.desde = 0;
}

/** Por qué punto de la ruta va el camión: lo de atrás deja de contar como "sobre la ruta". */
export function hologramaTrayecto(indice) {
  const antes = Math.floor(estado.desde / 25);
  estado.desde = Math.max(0, indice | 0);
  if (Math.floor(estado.desde / 25) !== antes) estado.rutaVersion++;
}

/** El camión del viaje en esta posición y con este rumbo; null lo saca. */
export function hologramaCamion(coords, rumbo = 0) {
  if (!coords) {
    estado.camion = null;
    return;
  }
  const hacia = [coords.lng, coords.lat];
  const ahora = performance.now();
  const anterior = estado.camion;
  estado.camion = {
    desde: anterior ? posicionDelCamion(ahora) : hacia,
    hacia,
    rumboDesde: anterior ? rumboDelCamion(ahora) : rumbo,
    rumboHacia: rumbo,
    t0: ahora
  };
}

/**
 * Qué holograma hay bajo el dedo, con la misma forma que devuelve
 * `queryRenderedFeatures` de la capa plana que reemplaza: así el toque abre la
 * ficha o dice el aviso igual que siempre (navigate.js no se entera).
 */
export function tocarHolograma(map, punto) {
  if (!hologramaActivo(map) || !piezas?.matriz) return null;

  const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight;
  const enPantalla = (v) => {
    const p = v.clone().applyMatrix4(piezas.matriz);
    return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H };
  };

  let mejor = null;
  for (const item of items.values()) {
    if (!item.g || item.vis < 0.5) continue;
    item.g.updateMatrixWorld(true);
    const forma = piezas.formas[item.tipo];
    const centro = enPantalla(item.cuerpo.localToWorld(new THREE.Vector3(0, forma.caraY, 0)));
    const arriba = enPantalla(item.cuerpo.localToWorld(new THREE.Vector3(0, forma.caraY + 1.2, 0)));
    const radio = Math.max(22, Math.hypot(arriba.x - centro.x, arriba.y - centro.y) * 1.15);
    const d = Math.hypot(punto.x - centro.x, punto.y - centro.y);
    if (d < radio && (!mejor || d < mejor.d)) mejor = { d, item };
  }
  return mejor ? mejor.item.feature : null;
}

/**
 * Pone la capa en este mapa, si se puede. Idempotente: al cambiar de estilo la
 * capa se pierde y map.js la vuelve a instalar en cada 'style.load'.
 * Devuelve si quedó andando.
 */
export async function instalarHolograma(map, { ocultarPlanos } = {}) {
  if (!map) return false;

  try {
    await cargarThree();
  } catch (error) {
    console.warn(`El mapa sigue en plano: no se pudo cargar three.js (${error.message})`);
    return false;
  }

  // Se espera al estilo con un sondeo y no con 'idle': el destello de la Red
  // repinta cada latido y el mapa no queda quieto nunca (medido: la capa no se
  // instalaba en 15 s).
  for (let i = 0; !map.isStyleLoaded(); i++) {
    if (i > 150) return false;
    await new Promise((listo) => setTimeout(listo, 200));
  }
  if (map.getLayer(CAPA)) return true;

  try {
    escena ??= armarEscena();
    map.addLayer(capa(map, () => {
      estado.activo.add(map);
      ocultarPlanos?.(true);
    }, () => {
      estado.activo.delete(map);
      ocultarPlanos?.(false);
    }));
    return true;
  } catch (error) {
    console.error(`El mapa sigue en plano: no se pudo instalar la capa 3D (${error.message})`);
    return false;
  }
}

/* ---------------------------------------------------------------------------
   La capa
--------------------------------------------------------------------------- */

function capa(map, alAndar, alFallar) {
  let renderer = null;
  let espera = null;
  let dia = null;

  return {
    id: CAPA,
    type: 'custom',
    renderingMode: '3d',

    onAdd(_map, gl) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        dia = null;
        alAndar();
      } catch (error) {
        console.error(`El mapa sigue en plano: WebGL no acepto la capa 3D (${error.message})`);
        renderer = null;
        alFallar();
      }
    },

    onRemove() {
      clearTimeout(espera);
      espera = null;
      estado.activo.delete(map);
      for (const item of items.values()) desarmar(item);
      renderer?.dispose();
      renderer = null;
    },

    render(_gl, args) {
      if (!renderer) return;
      const matriz = args?.defaultProjectionData?.mainMatrix ?? args;

      const hoyEsDeDia = esDeDia();
      if (hoyEsDeDia !== dia) {
        dia = hoyEsDeDia;
        aplicarTema(renderer, dia);
      }

      const animar = dibujar(map, renderer, matriz);

      // Se redibuja a 25 cuadros mientras haya algo que se mueva; quieto, sólo
      // cuando el mapa lo pide (y sin movimiento si el teléfono pide menos).
      if (animar && !espera) {
        espera = setTimeout(() => {
          espera = null;
          if (map.getLayer(CAPA)) map.triggerRepaint();
        }, CUADRO_MS);
      }
    }
  };
}

function aplicarTema(renderer, dia) {
  renderer.toneMappingExposure = dia ? 1.0 : 1.2;
  piezas.cielo.intensity = dia ? 1.5 : 1.1;
  piezas.cielo.color.set(dia ? 0xffffff : 0xcfe0ff);
  piezas.cielo.groundColor.set(dia ? 0xa9b6c4 : 0x16202c);
  piezas.sol.intensity = dia ? 2.8 : 2.0;
  piezas.contra.intensity = dia ? 0.6 : 1.6;

  // un cielo de estudio para que el cromo, el vidrio y el espejo tengan qué reflejar
  const pm = new THREE.PMREMGenerator(renderer);
  const cielo = new THREE.Scene();
  cielo.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    map: lienzo(16, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, dia ? '#ffffff' : '#9fdcff');
      gr.addColorStop(0.45, dia ? '#dfe8f0' : '#2a3b52');
      gr.addColorStop(0.55, dia ? '#9aa8b6' : '#24384c');
      gr.addColorStop(1, dia ? '#6b7886' : '#152230');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    })
  })));
  escena.environment?.dispose();
  escena.environment = pm.fromScene(cielo, 0.02).texture;
  escena.environmentIntensity = dia ? 0.9 : 0.7;
  pm.dispose();
}

/* ---------------------------------------------------------------------------
   Cada cuadro
--------------------------------------------------------------------------- */

let origen = null;

const merc = (lngLat) => maplibregl.MercatorCoordinate.fromLngLat(lngLat, 0);

function local(lngLat) {
  const m = merc(lngLat);
  return [(m.x - origen.x) / origen.s, (m.y - origen.y) / origen.s];
}

function recentrar(map) {
  const centro = map.getCenter();
  const m = merc([centro.lng, centro.lat]);
  if (origen) {
    const lejos = Math.hypot(m.x - origen.x, m.y - origen.y) / origen.s;
    if (lejos < RECENTRAR_M) return;
  }
  origen = { x: m.x, y: m.y, s: m.meterInMercatorCoordinateUnits() };
  piezas.transformacion = new THREE.Matrix4().makeTranslation(origen.x, origen.y, 0)
    .scale(new THREE.Vector3(origen.s, -origen.s, origen.s))
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2));
  for (const item of items.values()) if (item.g) ubicar(item);
}

function ubicar(item) {
  const [x, z] = local(item.lngLat);
  item.g.position.set(x, 0, z);
}

function posicionDelCamion(ahora) {
  const c = estado.camion;
  const f = Math.min(1, (ahora - c.t0) / VIAJE_DEL_CAMION_MS);
  return [c.desde[0] + (c.hacia[0] - c.desde[0]) * f, c.desde[1] + (c.hacia[1] - c.desde[1]) * f];
}

function rumboDelCamion(ahora) {
  const c = estado.camion;
  const f = Math.min(1, (ahora - c.t0) / VIAJE_DEL_CAMION_MS);
  const delta = ((c.rumboHacia - c.rumboDesde + 540) % 360) - 180;
  return c.rumboDesde + delta * f;
}

/** Dibuja un cuadro. Devuelve si hay algo animándose (para pedir el próximo). */
function dibujar(map, renderer, matriz) {
  recentrar(map);
  rehacerAvisosSiCambiaron();

  const t = performance.now() / 1000;
  const sinMovimiento = quieto();
  const zoom = map.getZoom();
  const pitch = map.getPitch();
  const giro = -map.getBearing() * Math.PI / 180;
  const alza = -(90 - pitch) * Math.PI / 180;
  const lat = map.getCenter().lat;
  const mpp = metrosPorPixel(zoom, lat);
  const lejos = zoom < ZOOM_LEJOS;
  const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight;

  // --- el camión
  let yo = { x: W / 2, y: H / 2 };
  const camion = piezas.camion;
  if (estado.camion) {
    const ahora = performance.now();
    const donde = posicionDelCamion(ahora);
    const [x, z] = local(donde);
    camion.visible = true;
    camion.position.set(x, 0, z);
    camion.rotation.y = -rumboDelCamion(ahora) * Math.PI / 180;
    camion.scale.setScalar(ESCALA_CAMION * escalaMinima(mpp, 17.4 * ESCALA_CAMION, CAMION_MINIMO_PX));
    camion.traverse((o) => { if (o.userData.mira) o.rotation.set(0, giro - camion.rotation.y, 0); });
    yo = map.project(donde);
  } else {
    camion.visible = false;
  }

  // --- qué hologramas se ven
  const visibles = new Set();
  const candidatos = [];
  {
    const caja = map.getBounds();
    const margen = 0.002;
    for (const item of items.values()) {
      if (!item.encendido()) continue;
      const [lng, lat2] = item.lngLat;
      if (lng < caja.getWest() - margen || lng > caja.getEast() + margen || lat2 < caja.getSouth() - margen || lat2 > caja.getNorth() + margen) continue;
      const s = map.project(item.lngLat);
      if (s.x < -40 || s.x > W + 40 || s.y < -40 || s.y > H + 40) continue;
      candidatos.push({ id: item.clave, item, x: s.x, y: s.y, prioridad: item.prioridad, tipo: item.tipo, elegido: item.elegido, aRuta: lejos ? aLaRuta(item) : null });
    }
  }
  if (zoom >= ZOOM_MINIMO) {
    const tamanoPx = 2.6 * TAMANO * 1.05 / mpp;
    const sep = Math.max(lejos ? 58 : 40, tamanoPx);
    for (const v of elegirVisibles(candidatos, { yo, camion: Boolean(estado.camion), lejos, sep })) visibles.add(v.id);
  }

  // --- lo que no es holograma queda como destello, a cualquier zoom
  const senasAnimadas = dibujarSenas(candidatos, visibles, zoom, t, sinMovimiento, map.getPixelRatio?.() ?? globalThis.devicePixelRatio ?? 1);

  // --- cada holograma
  let animando = (Boolean(estado.camion) && !sinMovimiento) || senasAnimadas;
  const radio = lejos ? RADIO_MINIMO_PX.lejos : RADIO_MINIMO_PX.cerca;
  const factorInclinacion = inclinacion(pitch);
  for (const item of items.values()) {
    const meta = visibles.has(item.clave) ? 1 : 0;
    if (!item.g && !meta) continue;
    if (!item.g) armar(item);

    item.vis = sinMovimiento ? meta : item.vis + (meta - item.vis) * 0.18;
    if (Math.abs(meta - item.vis) > 0.01) animando = true;
    if (!meta && item.vis < 0.01) {
      desarmar(item);
      continue;
    }

    const pop = 1 - (1 - item.vis) ** 3;
    const E = item.E;
    const fp = escalaMinima(mpp, E, radio) * (item.elegido ? 1.3 : 1);
    item.g.scale.setScalar(fp * pop);
    const flota = sinMovimiento ? 0 : Math.sin(t * 1.4 + item.fase) * 0.06;
    item.cuerpo.position.y = (item.alto + flota) * E;
    item.cuerpo.rotation.set(alza * factorInclinacion, giro + 0.22, 0);
    const onda = sinMovimiento ? 0.5 : (t * 0.6 + item.fase) % 1;
    item.anillo.scale.setScalar(0.9 + onda * 0.35);
    item.anillo.material.opacity = 0.9 * (1 - onda);
    if (!sinMovimiento) item.lineas.material.map.offset.y = -t * 0.25;
    if (!sinMovimiento) animando = true;
  }

  piezas.matriz = new THREE.Matrix4().fromArray(matriz).multiply(piezas.transformacion);
  piezas.camara.projectionMatrix = piezas.matriz;
  renderer.resetState();
  renderer.render(escena, piezas.camara);
  return animando;
}

/** Llena los destellos con lo que esta a la vista y no es holograma. Devuelve si laten. */
function dibujarSenas(candidatos, visibles, zoom, t, sinMovimiento, pixeles) {
  const senas = piezas.senas;
  const pos = senas.geometry.attributes.position;
  const col = senas.geometry.attributes.color;
  const color = piezas.colorDeSena;
  let n = 0;
  for (const c of candidatos) {
    if (n >= MAXIMO_SENAS) break;
    if (visibles.has(c.id)) continue;
    const [x, z] = local(c.item.lngLat);
    pos.setXYZ(n, x, 0.5, z);
    color.set(c.item.color);
    col.setXYZ(n, color.r, color.g, color.b);
    n++;
  }
  senas.geometry.setDrawRange(0, n);
  pos.needsUpdate = true;
  col.needsUpdate = true;
  senas.visible = n > 0;
  const latido = sinMovimiento ? 1 : 0.85 + 0.15 * Math.sin(t * 2.4);
  senas.material.size = tamanoDeSena(zoom) * latido * pixeles;
  return n > 0 && !sinMovimiento;
}

/** Metros a la ruta, de lo que queda por andar; null sin ruta. Se calcula a pedido y se guarda. */
function aLaRuta(item) {
  if (!estado.ruta) return null;
  if (item.rutaVersion !== estado.rutaVersion) {
    item.rutaVersion = estado.rutaVersion;
    item.aRuta = distanciaALaRuta(item.lngLat, estado.ruta.slice(Math.max(0, estado.desde - 2)));
  }
  return item.aRuta;
}

/* ---------------------------------------------------------------------------
   Qué hay para proyectar
--------------------------------------------------------------------------- */

/** El grupo de capas visibles que manda sobre cada aviso (lo prende o apaga la hoja de capas). */
let grupoVisible = () => true;
export const usarGruposVisibles = (fn) => { grupoVisible = fn; };

/** Los datasets de gálibos y radares (los mismos del motor de avisos). */
let datasetDe = () => null;
export const usarDatasets = (fn) => { datasetDe = fn; };

function rehacerLugares() {
  for (const [clave, item] of items) if (item.tipo === 'pin') { desarmar(item); items.delete(clave); }
  for (const [i, poi] of estado.lugares.entries()) {
    const calcomania = calcomaniaDeCategoria(poi.category);
    const elegido = estado.elegido !== null && poi.id === estado.elegido;
    const estadoPin = elegido ? 'elegido' : estadoDelPin(poi);
    const votos = (poi.community?.suitable ?? 0) + (poi.community?.notSuitable ?? 0);
    const contador = estadoPin === 'comunidad' && votos > 0 ? votos : null;
    agregar({
      clave: `pin-${poi.id}`, tipo: 'pin', lngLat: [poi.longitude, poi.latitude], color: colorDelLugar(calcomania),
      prioridad: 1, elegido, fase: i * 0.77, opacidad: estadoPin === 'sin' ? 0.55 : 0.8,
      cara: () => caraPin(calcomania, colorDelLugar(calcomania), ANILLO[estadoPin], contador),
      feature: { layer: { id: 'lugar-pin' }, properties: { id: poi.id, nombre: poi.name } },
      encendido: () => true
    });
  }
}

/** El mismo criterio que la capa plana de lugares (lugares.js). */
function estadoDelPin(poi) {
  if (poi.verificationLevel === 'Confirmed') return 'verificado';
  const votos = (poi.community?.suitable ?? 0) + (poi.community?.notSuitable ?? 0);
  if (poi.community?.contributed || votos > 0) return 'comunidad';
  return 'sin';
}

function rehacerAvisosSiCambiaron() {
  const alturas = datasetDe('alturas');
  const radares = datasetDe('radares');
  const firma = `${estado.altoCamion}|${alturas?.features?.length ?? 0}|${radares?.features?.length ?? 0}`;
  if (estado.avisosDe === firma) return;
  estado.avisosDe = firma;

  for (const [clave, item] of items) if (item.tipo === 'globo') { desarmar(item); items.delete(clave); }

  // Los gálibos con su globo, y de cada serie de verdes sólo las puntas: el medio
  // lo cubre la estela, la línea de energía que dibuja layers.js (trazosDeSeries).
  const galibos = [];
  for (const [i, f] of (alturas?.features ?? []).entries()) {
    const globo = globoDeGalibo(f.properties?.metres, estado.altoCamion);
    if (globo && f.geometry?.type === 'Point') galibos.push({ i, f, globo, lngLat: f.geometry.coordinates, estado: globo.estado });
  }
  const series = seriesDeGalibos(galibos);
  for (const [k, { i, f, globo }] of galibos.entries()) {
    if (series[k] === 'estela') continue;
    const metros = Number.parseFloat(f.properties.metres);
    agregar({
      clave: `galibo-${i}`, tipo: 'globo', lngLat: f.geometry.coordinates, color: globo.color, prioridad: globo.prioridad,
      elegido: false, fase: i * 0.61, opacidad: 0.8,
      cara: () => caraGalibo(metros), caraGrande: true,
      feature: { layer: { id: 'altura-senal' }, properties: { ...f.properties } },
      encendido: () => grupoVisible('galibo')
    });
  }
  for (const [i, f] of (radares?.features ?? []).entries()) {
    if (f.geometry?.type !== 'Point') continue;
    agregar({
      clave: `radar-${i}`, tipo: 'globo', lngLat: f.geometry.coordinates, color: COLOR_DE_AVISO.radar, prioridad: 2,
      elegido: false, fase: i * 0.53, opacidad: 0.8,
      cara: () => caraRadar(),
      feature: { layer: { id: 'radar-punto' }, properties: { ...f.properties } },
      encendido: () => grupoVisible('radar')
    });
  }
}

function agregar(datos) {
  items.set(datos.clave, {
    ...datos, g: null, cuerpo: null, anillo: null, lineas: null, vis: 0, rutaVersion: -1, aRuta: null,
    E: TAMANO * (datos.tipo === 'globo' ? 1.05 : 1), alto: datos.tipo === 'globo' ? 1.1 : 0.75
  });
}

/* ---------------------------------------------------------------------------
   El dibujo de cada holograma: espejado, translúcido, con líneas de barrido,
   flotando sobre un emisor chico en el piso que lo proyecta.
--------------------------------------------------------------------------- */

function armar(item) {
  const F = piezas.formas[item.tipo];
  const color = new THREE.Color(item.color);
  const g = new THREE.Group();
  const cuerpo = new THREE.Group();
  cuerpo.scale.setScalar(item.E);
  cuerpo.rotation.order = 'YXZ';
  g.add(cuerpo);

  const descartar = [];
  const material = (m) => { descartar.push(m); return m; };

  cuerpo.add(new THREE.Mesh(F.geo, material(new THREE.MeshStandardMaterial({
    color, metalness: 0.85, roughness: 0.1, emissive: color, emissiveIntensity: 0.42, envMapIntensity: 1.6,
    transparent: true, opacity: item.opacidad, toneMapped: false
  }))));
  const barrido = piezas.barrido.clone();
  barrido.needsUpdate = true;
  const lineas = new THREE.Mesh(F.geo, material(new THREE.MeshBasicMaterial({
    map: barrido, color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  })));
  lineas.scale.setScalar(1.012);
  cuerpo.add(lineas);

  const cara = item.cara();
  for (const lado of [1, -1]) {
    const ico = new THREE.Mesh(item.caraGrande ? F.caraGrande : F.cara, material(new THREE.MeshBasicMaterial({ map: cara, transparent: true, toneMapped: false })));
    ico.position.set(0, F.caraY, lado * 0.37);
    if (lado < 0) ico.rotation.y = Math.PI;
    cuerpo.add(ico);
  }

  const neon = plano(5, 5.5, resplandor(item.color, item.tipo), { aditivo: true }, descartar);
  neon.position.set(0, 1.6, -0.2);
  cuerpo.add(neon);
  const brillo = plano(1.5, 1.5, piezas.reflejo, { opacidad: 0.7 }, descartar);
  brillo.position.set(F.brillo[0], F.brillo[1], 0.4);
  cuerpo.add(brillo);

  const halo = piso(item.E * 1.5, piezas.haloPiso, { aditivo: true, color, opacidad: 0.8 }, descartar);
  halo.position.y = 0.04;
  g.add(halo);
  const anillo = piso(item.E * 1.1, piezas.anilloPiso, { aditivo: true, color, opacidad: 0.9 }, descartar);
  anillo.position.y = 0.05;
  g.add(anillo);
  const haz = new THREE.Mesh(piezas.haz, material(new THREE.MeshBasicMaterial({
    map: piezas.proyeccion, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8,
    side: THREE.DoubleSide, toneMapped: false
  })));
  haz.scale.set(item.E, item.alto * item.E, item.E);
  haz.position.y = item.alto * item.E / 2;
  g.add(haz);

  Object.assign(item, { g, cuerpo, anillo, lineas, descartar, barrido });
  ubicar(item);
  escena.add(g);
}

function desarmar(item) {
  if (!item.g) return;
  escena.remove(item.g);
  for (const m of item.descartar) m.dispose();
  item.barrido?.dispose();
  Object.assign(item, { g: null, cuerpo: null, anillo: null, lineas: null, descartar: null, barrido: null, vis: 0 });
}

function plano(w, h, map, { aditivo = false, opacidad = 1, color = 0xffffff } = {}, descartar = null) {
  const m = new THREE.MeshBasicMaterial({
    map, color, transparent: true, depthWrite: false, opacity: opacidad, toneMapped: false,
    blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide
  });
  descartar?.push(m);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

function piso(lado, map, opciones, descartar) {
  const p = plano(lado, lado, map, opciones, descartar);
  p.rotation.x = -Math.PI / 2;
  return p;
}

function lienzo(w, h, pintar) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  pintar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const radial = (paradas, n = 256) => lienzo(n, n, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (const [o, c] of paradas) gr.addColorStop(o, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
});

/**
 * El destello, sobrio (pedido del usuario, 15/11/2026): un núcleo chico y nítido,
 * y alrededor un aro fino de vidrio con apenas un velo adentro, como las piezas
 * del GPS. Fue un degradé que se esfumaba hasta el borde —de lejos, una masa de
 * pelotas difusas— y después un disco lleno con contorno oscuro —agresivo—. Todo
 * se dibuja en blanco y toma el color de cada punto, porque el color multiplica.
 */
const disco = (n = 64) => lienzo(n, n, (g, w) => {
  const NUCLEO = 0.2;
  const c = w / 2;
  g.beginPath();
  g.arc(c, c, w * 0.4, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.1)';
  g.fill();
  g.lineWidth = w * 0.045;
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.stroke();
  g.beginPath();
  g.arc(c, c, w * NUCLEO, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
});

const resplandores = new Map();

/** El contorno de neón de la forma, con su brillo. Uno por color y forma. */
function resplandor(hex, tipo) {
  const clave = hex + tipo;
  if (!resplandores.has(clave)) {
    const forma = piezas.formas[tipo].forma;
    const contorno = (g) => {
      const u = 51.2, cy = 1.4;
      g.beginPath();
      forma.getPoints(24).forEach((p, i) => {
        const X = 128 + p.x * 1.1 * u, Y = 141 - (cy + (p.y - cy) * 1.1 - 1.6) * u;
        if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
      });
      g.closePath();
    };
    resplandores.set(clave, lienzo(256, 282, (g) => {
      g.strokeStyle = hex;
      g.lineJoin = 'round';
      for (const [blur, ancho, alfa] of [[30, 14, 0.5], [16, 8, 0.7], [6, 4, 0.9]]) {
        g.shadowColor = hex; g.shadowBlur = blur; g.lineWidth = ancho; g.globalAlpha = alfa;
        contorno(g); g.stroke();
      }
      g.globalAlpha = 1; g.shadowBlur = 4; g.shadowColor = '#ffffff'; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.95)';
      contorno(g); g.stroke();
    }));
  }
  return resplandores.get(clave);
}

/* ---------------------------------------------------------------------------
   Las caras: el trazo del lugar en un disco blanco, la señal de altura máxima,
   el radar. Se dibujan una vez por combinación y se reusan.
--------------------------------------------------------------------------- */

const caras = new Map();
const cara = (clave, w, h, pintar) => {
  if (!caras.has(clave)) caras.set(clave, lienzo(w, h, pintar));
  return caras.get(clave);
};

/**
 * Un trazo de piezas.js dibujado en el lienzo de una cara. Un glifo relleno va en
 * `relleno` (por omisión su color al 72 %) y, si se pide, con un contorno de
 * `contorno` px alrededor (boceto aprobado del 15/11/2026).
 */
function trazo(g, nombre, hex, x0, y0, tam, { relleno = null, contorno = 0 } = {}) {
  const partes = partesDelTrazo(nombre);
  if (!partes) return;
  g.save();
  g.translate(x0, y0);
  g.scale(tam / 24, tam / 24);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (partes.glifo) {
    // El glifo relleno, en su caja (256 o 24) llevada a la de 24.
    // Los paquetes dejan aire adentro de su caja: se agranda un 20 % alrededor del centro.
    g.translate(12, 12); g.scale(1.2, 1.2); g.translate(-12, -12);
    g.scale(partes.escala, partes.escala);
    const figura = new Path2D(partes.glifo);
    if (contorno) {
      // El ancho va en píxeles del lienzo: se deshace la escala acumulada.
      g.strokeStyle = CONTORNO_DEL_GLIFO;
      g.lineWidth = contorno / ((tam / 24) * 1.2 * partes.escala);
      g.stroke(figura);
    }
    g.fillStyle = relleno ?? new THREE.Color(hex).multiplyScalar(0.72).getStyle();
    g.fill(figura);
    g.restore();
    return;
  }
  g.strokeStyle = new THREE.Color(hex).multiplyScalar(0.75).getStyle();
  g.lineWidth = 2.4;
  if (partes.relleno) { g.globalAlpha = 0.2; g.fillStyle = hex; g.fill(new Path2D(partes.relleno)); g.globalAlpha = 1; }
  for (const d of partes.lineas) g.stroke(new Path2D(d));
  g.restore();
}

/** El contorno fino del glifo de los lugares: el mismo azul casi negro del mapa. */
const CONTORNO_DEL_GLIFO = '#0d1722';

/**
 * El disco del lugar: el anillo dice de dónde sale el dato (AD-46) y el globito, cuántos votos.
 * Adentro, un aro fino del color del lugar y el glifo grande en su color pleno con un contorno
 * oscuro fino; la P de la playa va sin contorno, que la ensuciaba (boceto del 15/11/2026).
 */
const caraPin = (nombre, hex, anillo, contador) => cara(`p|${nombre}|${anillo}|${contador}`, 256, 256, (g, w) => {
  g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
  g.lineWidth = 12; g.strokeStyle = anillo; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5; g.strokeStyle = hex; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 19, 0, Math.PI * 2); g.stroke();
  trazo(g, nombre, hex, 40, 40, 176, { relleno: hex, contorno: nombre === 'playa' ? 0 : 10 });
  if (contador !== null) {
    g.beginPath(); g.arc(200, 56, 46, 0, Math.PI * 2); g.fillStyle = '#35b8e8'; g.fill();
    g.lineWidth = 8; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 52px Inter, system-ui, sans-serif'; g.fillText(String(contador), 200, 58);
  }
});

/**
 * La altura del gálibo, sin la señal (boceto aprobado del 15/11/2026): una placa de vidrio
 * oscuro, la flecha fina, la medida grande en Inter con dos decimales y METROS chico debajo.
 * El número se achica sólo si no entra en 184 px; nunca toca los bordes de la placa.
 */
const caraGalibo = (metros) => cara(`g|${metros}`, 256, 224, (g, w, h) => {
  const cx = w / 2, cy = h / 2;
  g.fillStyle = 'rgba(8,12,18,0.62)';
  g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 30); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2;
  g.beginPath(); g.roundRect(23, 23, w - 46, h - 46, 29); g.stroke();
  const texto = metros.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = '700 76px Inter, system-ui, sans-serif';
  const tamano = Math.min(76, 76 * 184 / g.measureText(texto).width);
  g.font = `700 ${tamano}px Inter, system-ui, sans-serif`;
  g.fillStyle = '#ffffff'; g.fillText(texto, cx, cy + 32);
  g.font = '600 22px Inter, system-ui, sans-serif'; g.letterSpacing = '6px';
  g.fillStyle = 'rgba(255,255,255,0.78)'; g.fillText('METROS', cx + 3, cy + 66);
  g.letterSpacing = '0px';
  g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(cx - 16, cy - 58); g.lineTo(cx, cy - 72); g.lineTo(cx + 16, cy - 58); g.stroke();
});

const caraRadar = () => cara('r', 256, 224, (g, w, h) => {
  const cx = w / 2, cy = h / 2;
  g.beginPath(); g.arc(cx, cy, 100, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
  trazo(g, 'radar', '#1d2733', cx - 62, cy - 74, 124);
  g.fillStyle = '#1d2733'; g.textAlign = 'center'; g.font = '800 30px Inter, system-ui, sans-serif'; g.fillText('RADAR', cx, cy + 66);
});

/* ---------------------------------------------------------------------------
   La escena: la luz, las formas compartidas y el camión
--------------------------------------------------------------------------- */

function armarEscena() {
  const e = new THREE.Scene();
  const cielo = new THREE.HemisphereLight(0xcfe0ff, 0x16202c, 1.1);
  const sol = new THREE.DirectionalLight(0xffffff, 2.0);
  sol.position.set(-45, 70, -30);
  const contra = new THREE.DirectionalLight(0x7fd6ff, 1.6);
  contra.position.set(40, 30, -70);
  e.add(cielo, sol, contra);

  // La gota del lugar y el globo del aviso, con la cola que apunta al punto.
  const gota = new THREE.Shape();
  {
    const r = 1, c = 1.9, a = Math.asin(r / c);
    gota.moveTo(0, 0); gota.lineTo(r * Math.cos(a), c - r * Math.sin(a));
    gota.absarc(0, c, r, -a, Math.PI + a, false); gota.lineTo(0, 0);
  }
  const globo = new THREE.Shape();
  {
    const w = 1.25, y0 = 0.42, y1 = 2.5, r = 0.42, t = 0.32;
    globo.moveTo(0, 0); globo.lineTo(t, y0);
    globo.lineTo(w - r, y0); globo.quadraticCurveTo(w, y0, w, y0 + r);
    globo.lineTo(w, y1 - r); globo.quadraticCurveTo(w, y1, w - r, y1);
    globo.lineTo(-w + r, y1); globo.quadraticCurveTo(-w, y1, -w, y1 - r);
    globo.lineTo(-w, y0 + r); globo.quadraticCurveTo(-w, y0, -w + r, y0);
    globo.lineTo(-t, y0); globo.lineTo(0, 0);
  }
  const extruir = (f) => {
    const g = new THREE.ExtrudeGeometry(f, { depth: 0.34, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.16, bevelSegments: 6, curveSegments: 40 });
    g.translate(0, 0, -0.17);
    return g;
  };

  const barrido = lienzo(8, 64, (g, w, h) => {
    for (let y = 0; y < h; y += 8) {
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(0, y, w, 2);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y + 2, w, 3);
    }
  });
  barrido.wrapS = barrido.wrapT = THREE.RepeatWrapping;
  barrido.repeat.set(1, 0.6);

  piezas = {
    cielo, sol, contra,
    camara: new THREE.Camera(),
    transformacion: new THREE.Matrix4(),
    matriz: null,
    formas: {
      pin: { forma: gota, geo: extruir(gota), caraY: 1.9, cara: new THREE.CircleGeometry(0.7, 48), brillo: [-0.32, 2.3] },
      globo: { forma: globo, geo: extruir(globo), caraY: 1.46, cara: new THREE.PlaneGeometry(1.86, 1.62), brillo: [-0.75, 2.2],
        // la altura del gálibo ocupa casi todo el globo: se lee de reojo
        caraGrande: new THREE.PlaneGeometry(2.08, 1.82) }
    },
    barrido,
    reflejo: lienzo(128, 128, (g) => {
      const gr = g.createRadialGradient(56, 52, 4, 64, 64, 60);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(52, 46, 30, 16, -0.6, 0, Math.PI * 2); g.fill();
    }),
    haloPiso: radial([[0, 'rgba(255,255,255,0.9)'], [0.18, 'rgba(255,255,255,0.55)'], [0.45, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]),
    anilloPiso: radial([[0, 'rgba(255,255,255,0)'], [0.6, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0.95)'], [0.82, 'rgba(255,255,255,0.15)'], [1, 'rgba(255,255,255,0)']]),
    proyeccion: lienzo(32, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0.85)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }),
    haz: new THREE.CylinderGeometry(0.05, 0.3, 1, 20, 1, true)
  };

  piezas.camion = armarCamion();
  piezas.camion.visible = false;
  e.add(piezas.camion);

  // Los destellos: un punto nítido por cada cosa que no llega a holograma, todos
  // en una sola llamada de dibujo. Encima del mapa (sin depth), debajo de los globos, y de tamaño fijo
  // en pantalla.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXIMO_SENAS * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXIMO_SENAS * 3), 3));
  geo.setDrawRange(0, 0);
  piezas.senas = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 12, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, depthTest: false,
    map: disco()
  }));
  piezas.senas.frustumCulled = false;
  // Primero que todo: los globos y las gotas lo tapan. Encima manchaba la gota (15/11/2026).
  piezas.senas.renderOrder = -1;
  piezas.colorDeSena = new THREE.Color();
  e.add(piezas.senas);
  return e;
}

/**
 * Un rígido con caja y cabina sobre motor, como el de las referencias del
 * usuario. Medidas en metros; mira a -z (el norte local), y `rotation.y` lo gira
 * al rumbo. f es "hacia adelante" en los perfiles.
 */
function armarCamion() {
  const camion = new THREE.Group();
  const mat = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, ...extra });
  const CABINA = 0x2b8fe6;
  const pintura = mat(CABINA, { roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: CABINA, emissiveIntensity: 0.22 });
  const pinturaOsc = mat(new THREE.Color(CABINA).multiplyScalar(0.55), { roughness: 0.4, clearcoat: 0.6 });
  const blanco = mat(0xf4f6f8, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const gris = mat(0xc9d1d8, { roughness: 0.5 });
  const plastico = mat(0x2a333d, { roughness: 0.75 });
  const negro = mat(0x15191e, { roughness: 0.85 });
  const cromo = mat(0xe8eef3, { metalness: 1, roughness: 0.18 });
  const vidrio = mat(0x0a1824, { roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 });
  const celeste = mat(0x35b8e8, { emissive: 0x35b8e8, emissiveIntensity: 0.9, roughness: 0.3 });
  const ambar = mat(0xffb648, { emissive: 0xffa630, emissiveIntensity: 2 });
  const pon = (mesh, x, y, z, padre = camion) => { mesh.position.set(x, y, z); padre.add(mesh); return mesh; };

  const perfil = (puntos, ancho, bisel, material) => {
    const forma = new THREE.Shape();
    puntos.forEach(([f, y], i) => (i ? forma.lineTo(f, y) : forma.moveTo(f, y)));
    const geo = new THREE.ExtrudeGeometry(forma, { depth: ancho - 2 * bisel, bevelEnabled: true, bevelSize: bisel, bevelThickness: bisel, bevelSegments: 5, curveSegments: 12 });
    geo.translate(0, 0, -(ancho - 2 * bisel) / 2);
    geo.rotateY(Math.PI / 2);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  };
  const caja = (w, h, d, r, material) => {
    const forma = new THREE.Shape();
    const x = -w / 2 + r, y = -h / 2 + r, W = w - 2 * r, H = h - 2 * r;
    forma.moveTo(x, y); forma.lineTo(x + W, y); forma.lineTo(x + W, y + H); forma.lineTo(x, y + H); forma.lineTo(x, y);
    const geo = new THREE.ExtrudeGeometry(forma, { depth: Math.max(0.001, d - 2 * r), bevelEnabled: r > 0, bevelSize: r, bevelThickness: r, bevelSegments: 4, curveSegments: 6 });
    geo.translate(0, 0, -(d - 2 * r) / 2);
    return new THREE.Mesh(geo, material);
  };
  const planoSuelto = (w, h, map, opacidad) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, opacity: opacidad, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  }));

  const FRENTE = -8.6;
  // la cabina: costado con parabrisas inclinado y techo apenas curvo, y el deflector hasta la caja
  pon(perfil([[2.45, 0], [2.4, 1.25], [2.13, 2.35], [1.85, 2.62], [0.25, 2.66], [0, 2.5], [0, 0]], 2.5, 0.16, pintura), 0, 0.95, FRENTE + 2.45);
  pon(perfil([[1.85, 0], [1.6, 0.2], [0.65, 0.72], [0, 0.82], [0, 0]], 2.36, 0.14, pintura), 0, 3.55, FRENTE + 2.4);
  pon(caja(2.12, 1.0, 0.06, 0.03, vidrio), 0, 2.85, FRENTE - 0.02).rotation.x = -0.27;
  pon(caja(2.0, 0.08, 0.05, 0.02, plastico), 0, 3.38, FRENTE + 0.11).rotation.x = -0.27;
  for (const l of [-1, 1]) {
    pon(caja(0.04, 0.82, 1.3, 0.03, vidrio), l * 1.265, 2.88, FRENTE + 1.1);
    pon(caja(0.04, 1.35, 0.06, 0.02, negro), l * 1.265, 1.95, FRENTE + 1.9);
    pon(caja(0.05, 0.05, 0.28, 0.02, cromo), l * 1.275, 2.2, FRENTE + 1.55);
    pon(caja(0.42, 0.05, 0.05, 0.02, plastico), l * 1.45, 3.05, FRENTE + 0.45).rotation.y = l * 0.2;
    pon(caja(0.14, 0.62, 0.3, 0.06, plastico), l * 1.66, 2.9, FRENTE + 0.42);
    pon(caja(0.4, 0.9, 0.06, 0.03, negro), l * 1.0, 0.75, FRENTE + 2.6);
  }
  // la trompa: parrilla con listones, faros con brillo, paragolpes
  pon(caja(1.7, 0.95, 0.08, 0.04, plastico), 0, 1.78, FRENTE - 0.05);
  for (let i = 0; i < 5; i++) pon(caja(1.55, 0.06, 0.06, 0.02, cromo), 0, 1.42 + i * 0.18, FRENTE - 0.1);
  pon(caja(0.5, 0.12, 0.06, 0.03, celeste), 0, 2.42, FRENTE - 0.02);
  const faro = mat(0xfff6d8, { emissive: 0xfff1c0, emissiveIntensity: 3 });
  const brilloFaro = radial([[0, 'rgba(255,244,210,1)'], [0.25, 'rgba(255,236,190,0.5)'], [1, 'rgba(255,236,190,0)']], 128);
  for (const l of [-1, 1]) {
    pon(caja(0.5, 0.22, 0.08, 0.05, cromo), l * 0.92, 1.12, FRENTE + 0.02);
    pon(caja(0.42, 0.15, 0.06, 0.04, faro), l * 0.92, 1.12, FRENTE - 0.03);
    pon(planoSuelto(1.6, 1.6, brilloFaro, 0.9), l * 0.92, 1.12, FRENTE - 0.12).userData.mira = true;
    pon(caja(0.2, 0.08, 0.05, 0.02, mat(0xffb648, { emissive: 0xffa630, emissiveIntensity: 1.5 })), l * 1.12, 1.35, FRENTE + 0.02);
  }
  pon(caja(2.6, 0.36, 0.42, 0.12, plastico), 0, 0.78, FRENTE + 0.05);
  pon(caja(2.0, 0.06, 0.05, 0.02, cromo), 0, 0.92, FRENTE - 0.17);
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) pon(caja(0.12, 0.05, 0.07, 0.02, ambar), x, 3.58, FRENTE + 0.55);

  // chasis, tanques, polleras
  pon(caja(1.8, 0.3, 15.6, 0.06, negro), 0, 0.92, -0.95);
  for (const l of [-1, 1]) {
    const tanque = pon(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.6, 28), cromo), l * 1.05, 0.95, FRENTE + 3.75);
    tanque.rotation.x = Math.PI / 2;
    pon(caja(0.06, 0.5, 6.6, 0.03, gris), l * 1.24, 1.0, 0.2);
  }

  // la caja: blanca, con postes en las esquinas, nervios en el techo y portones atrás
  const CAJA = { largo: 12.4, alto: 3.0, ancho: 2.58, z: 0.5, y: 1.25 };
  const yC = CAJA.y + CAJA.alto / 2, atras = CAJA.z + CAJA.largo / 2;
  pon(caja(CAJA.ancho, CAJA.alto, CAJA.largo, 0.12, blanco), 0, yC, CAJA.z);
  for (const lx of [-1, 1]) for (const lz of [-1, 1]) pon(caja(0.1, CAJA.alto + 0.04, 0.1, 0.03, gris), lx * 1.27, yC, CAJA.z + lz * 6.17);
  for (let i = 1; i < 10; i++) pon(caja(CAJA.ancho - 0.1, 0.03, 0.06, 0.01, gris), 0, CAJA.y + CAJA.alto + 0.01, CAJA.z - 6.2 + i * 1.24);
  pon(caja(CAJA.ancho - 0.04, 0.08, CAJA.largo - 0.2, 0.03, gris), 0, CAJA.y + 0.04, CAJA.z);
  for (const lado of [-1, 1]) {
    pon(caja(0.03, 0.22, CAJA.largo - 0.6, 0.01, celeste), lado * 1.3, CAJA.y + 0.55, CAJA.z);
    pon(caja(0.03, 0.05, CAJA.largo - 0.6, 0.01, celeste), lado * 1.3, CAJA.y + 0.85, CAJA.z);
  }
  pon(caja(0.04, CAJA.alto - 0.25, 0.04, 0.01, gris), 0, yC, atras + 0.02);
  for (const l of [-1, 1]) {
    for (const y of [CAJA.y + 0.5, CAJA.y + 1.5, CAJA.y + 2.5]) pon(caja(0.08, 0.16, 0.06, 0.02, cromo), l * 0.82, y, atras + 0.04);
    pon(caja(0.04, CAJA.alto - 0.6, 0.05, 0.02, cromo), l * 0.12, yC, atras + 0.05);
  }
  const trasera = mat(0xff4a40, { emissive: 0xff3b30, emissiveIntensity: 2.4 });
  const brilloRojo = radial([[0, 'rgba(255,70,60,0.9)'], [0.3, 'rgba(255,60,50,0.35)'], [1, 'rgba(255,60,50,0)']], 128);
  pon(caja(2.5, 0.28, 0.3, 0.05, negro), 0, 1.0, atras - 0.05);
  for (const l of [-1, 1]) {
    pon(caja(0.36, 0.14, 0.05, 0.03, trasera), l * 0.95, 1.0, atras + 0.12);
    pon(planoSuelto(1.3, 1.3, brilloRojo, 0.8), l * 0.95, 1.0, atras + 0.2).userData.mira = true;
    pon(caja(0.55, 0.6, 0.03, 0.02, negro), l * 1.0, 0.55, atras - 0.35);
  }
  for (const x of [-1.15, 1.15]) pon(caja(0.1, 0.07, 0.05, 0.02, trasera), x, CAJA.y + CAJA.alto - 0.08, atras + 0.03);

  // las ruedas: cubierta redondeada, llanta cromada con tuercas
  const cubierta = new THREE.LatheGeometry([[0.3, -0.18], [0.46, -0.19], [0.52, -0.12], [0.53, 0], [0.52, 0.12], [0.46, 0.19], [0.3, 0.18]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
  const llanta = new THREE.CylinderGeometry(0.3, 0.3, 0.34, 24);
  const centro = new THREE.CylinderGeometry(0.11, 0.13, 0.4, 12);
  const tuerca = new THREE.CylinderGeometry(0.025, 0.025, 0.4, 6);
  for (const z of [FRENTE + 1.25, 4.4, 5.62]) for (const l of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(l * 1.1, 0.53, z);
    g.rotation.z = Math.PI / 2;
    camion.add(g);
    g.add(new THREE.Mesh(cubierta, negro), new THREE.Mesh(llanta, cromo), new THREE.Mesh(centro, gris));
    for (let i = 0; i < 8; i++) {
      const t = new THREE.Mesh(tuerca, gris);
      const a = i / 8 * Math.PI * 2;
      t.position.set(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
      g.add(t);
    }
  }
  for (const l of [-1, 1]) {
    const arco = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.08, 10, 24, Math.PI), pinturaOsc);
    arco.rotation.y = Math.PI / 2;
    pon(arco, l * 1.2, 0.55, FRENTE + 1.25);
  }

  // sólo la sombra de contacto: sin halo de neón en el piso (pedido del usuario)
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 18.5), new THREE.MeshBasicMaterial({
    map: radial([[0, 'rgba(0,0,0,0.85)'], [0.5, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false, opacity: 0.9, toneMapped: false
  }));
  sombra.rotation.x = -Math.PI / 2;
  pon(sombra, 0.6, 0.02, -1.0);

  return camion;
}
