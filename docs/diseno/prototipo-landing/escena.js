/**
 * El fondo 3D de la landing: Buenos Aires como un juego de mesa.
 *
 * Un tablero de acrilico con la forma real de la Ciudad, iluminado por el canto. Encima, la Red de
 * Transito Pesado en neon, los lugares de la app como pines y los camiones como piezas que la
 * recorren; algunos van de un lugar a otro por una ruta que se enciende delante de ellos.
 *
 * Datos reales (`datos.json`, de `preparar-datos.mjs`): el contorno, la Red y los lugares.
 * Decorado: las manzanas, la grilla y las luces del fondo.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FONDO = 0x030712;
const CENTRO = new THREE.Vector3(8, 0, -4);
const MICROCENTRO = { x: 55, z: -18 };

const SUELTOS = 32;          // camiones que pasean por la Red
const CON_RUTA = 6;          // camiones que van de un lugar a otro
const CAMIONES = SUELTOS + CON_RUTA;
const TAMANIO = 3.4;

/** El color de cada tipo de lugar. Los mismos de la leyenda de la portada. */
export const COLOR_DE_LUGAR = {
  estacion: 0xffa726,
  gomeria: 0x28e0ff,
  taller: 0xa97bf0,
  parador: 0xff4f9a
};

const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
const azar = (() => {
  let s = 20261112;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
})();
const entre = (a, b) => a + (b - a) * azar();
const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const ARRIBA = new THREE.Vector3(0, 1, 0);

// --- geometria de apoyo ------------------------------------------------------------------------

/**
 * Una cinta plana a lo largo de cada tramo (las lineas de WebGL miden un pixel). Con `conU`, cada
 * vertice lleva cuanto camino va recorrido: es lo que deja encender una ruta por partes.
 */
function cinta(tramos, ancho, y, conU = false) {
  const pos = [];
  const us = [];
  const m = ancho / 2;

  for (const p of tramos) {
    let andado = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      let ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
      let dx = bx - ax, dz = bz - az;
      const largo = Math.hypot(dx, dz);
      if (largo < 1e-4) continue;
      dx /= largo; dz /= largo;
      // Un poco mas larga en cada punta: tapa la cuña que queda en las curvas.
      ax -= dx * m; az -= dz * m; bx += dx * m; bz += dz * m;
      const nx = -dz * m, nz = dx * m;
      pos.push(
        ax + nx, y, az + nz, ax - nx, y, az - nz, bx + nx, y, bz + nz,
        bx + nx, y, bz + nz, ax - nx, y, az - nz, bx - nx, y, bz - nz
      );
      if (conU) us.push(andado, andado, andado + largo, andado + largo, andado, andado + largo);
      andado += largo;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (conU) geo.setAttribute('u', new THREE.Float32BufferAttribute(us, 1));
  return geo;
}

const dentroDe = (borde) => (x, z) => {
  let adentro = false;
  for (let i = 0, j = borde.length - 1; i < borde.length; j = i++) {
    const [xi, zi] = borde[i], [xj, zj] = borde[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) adentro = !adentro;
  }
  return adentro;
};

function texturaDeHalo() {
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 128;
  const c = lienzo.getContext('2d');
  const degrade = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  degrade.addColorStop(0, 'rgba(255,255,255,1)');
  degrade.addColorStop(0.3, 'rgba(255,255,255,0.42)');
  degrade.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = degrade;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(lienzo);
}

// --- el tablero --------------------------------------------------------------------------------

/**
 * Tres placas de acrilico con la forma de la Ciudad, apiladas. La de arriba es el tablero; el canto
 * de cada una brilla, como el acrilico iluminado por el borde.
 */
function tablero(escena, borde, halo) {
  const forma = new THREE.Shape(borde.map(([x, z]) => new THREE.Vector2(x, -z)));
  const cx = borde.reduce((s, p) => s + p[0], 0) / borde.length;
  const cz = borde.reduce((s, p) => s + p[1], 0) / borde.length;

  const placa = (escala, techo, grosor, tapa, canto) => {
    const geo = new THREE.ExtrudeGeometry(forma, { depth: grosor, bevelEnabled: false, curveSegments: 1 })
      .rotateX(-Math.PI / 2)
      .translate(0, -grosor, 0);
    const malla = new THREE.Mesh(geo, [tapa, canto]);
    malla.scale.set(escala, 1, escala);
    malla.position.set(cx - cx * escala, techo, cz - cz * escala);
    escena.add(malla);
  };

  placa(1.085, -6.4, 1, new THREE.MeshBasicMaterial({ color: 0x0a1030, transparent: true, opacity: 0.42 }),
    new THREE.MeshBasicMaterial({ color: hdr(0x7a4dff, 0.55), transparent: true, opacity: 0.7, toneMapped: false }));
  placa(1.04, -3.4, 1.2, new THREE.MeshBasicMaterial({ color: 0x08173a, transparent: true, opacity: 0.6 }),
    new THREE.MeshBasicMaterial({ color: hdr(0x2a6cff, 0.7), transparent: true, opacity: 0.85, toneMapped: false }));
  placa(1, 0, 2.4,
    new THREE.MeshPhysicalMaterial({
      color: 0x040a1c, roughness: 0.45, metalness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.16
    }),
    new THREE.MeshBasicMaterial({ color: hdr(0x2f8dff, 1.2), toneMapped: false }));

  // El filo de luz sobre el borde del tablero.
  const anillo = [...borde, borde[0]].flat();
  escena.add(new THREE.Mesh(cinta([anillo], 0.75, 0.035),
    new THREE.MeshBasicMaterial({ color: hdr(0x8fe0ff, 1.35), side: THREE.DoubleSide, toneMapped: false })));

  // La mesa: la luz del tablero cayendo sobre ella.
  const mesa = new THREE.Mesh(
    new THREE.PlaneGeometry(470, 470).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: halo, color: hdr(0x1f5fff, 0.2), transparent: true, depthWrite: false, toneMapped: false
    })
  );
  mesa.position.set(cx, -14, cz);
  escena.add(mesa);
}

/** La cuadricula del tablero, recortada a su forma. */
function cuadricula(escena, borde, paso = 7.5) {
  const pos = [];
  const cortes = (fijo, eje) => {
    const lista = [];
    for (let i = 0, j = borde.length - 1; i < borde.length; j = i++) {
      const a = borde[i], b = borde[j];
      const a0 = a[eje], b0 = b[eje], a1 = a[1 - eje], b1 = b[1 - eje];
      if ((a0 > fijo) !== (b0 > fijo)) lista.push(a1 + ((fijo - a0) * (b1 - a1)) / (b0 - a0));
    }
    return lista.sort((p, q) => p - q);
  };

  for (let v = -105; v <= 105; v += paso) {
    const enZ = cortes(v, 1);
    for (let i = 0; i + 1 < enZ.length; i += 2) pos.push(enZ[i], 0.02, v, enZ[i + 1], 0.02, v);
    const enX = cortes(v, 0);
    for (let i = 0; i + 1 < enX.length; i += 2) pos.push(v, 0.02, enX[i], v, 0.02, enX[i + 1]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  escena.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0x2a6fd6, transparent: true, opacity: 0.2, depthWrite: false
  })));
}

function calles(escena, red) {
  const comunes = red.filter((t) => !t.a).map((t) => t.p);
  const autopistas = red.filter((t) => t.a).map((t) => t.p);
  const capa = (tramos, ancho, y, color, opciones = {}) => {
    const malla = new THREE.Mesh(cinta(tramos, ancho, y), new THREE.MeshBasicMaterial({
      color, side: THREE.DoubleSide, toneMapped: false, ...opciones
    }));
    malla.renderOrder = y * 100;
    escena.add(malla);
  };
  const suma = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

  capa(comunes, 1.5, 0.04, hdr(0x0f5ae0, 0.15), suma);
  capa(comunes, 0.55, 0.06, hdr(0x2f9dff, 1.3));
  capa(autopistas, 2.3, 0.045, hdr(0x168cff, 0.24), suma);
  capa(autopistas, 0.85, 0.07, hdr(0x7fdcff, 1.45));
}

/** Para saber si un punto cae sobre una calle: los puntos de la Red, cada medio unidad, en celdas. */
function indiceDeCalles(red) {
  const celdas = new Map();
  const poner = (x, z) => {
    const k = `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
    (celdas.get(k) ?? celdas.set(k, []).get(k)).push(x, z);
  };

  for (const { p } of red) {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const largo = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      const pasos = Math.max(1, Math.ceil(largo / 0.6));
      for (let s = 0; s <= pasos; s++) {
        poner(p[i] + ((p[i + 2] - p[i]) * s) / pasos, p[i + 1] + ((p[i + 3] - p[i + 1]) * s) / pasos);
      }
    }
  }

  return (x, z, radio) => {
    for (let cx = Math.floor((x - radio) / 2); cx <= Math.floor((x + radio) / 2); cx++) {
      for (let cz = Math.floor((z - radio) / 2); cz <= Math.floor((z + radio) / 2); cz++) {
        const lista = celdas.get(`${cx},${cz}`);
        if (!lista) continue;
        for (let i = 0; i < lista.length; i += 2) {
          if (Math.hypot(lista[i] - x, lista[i + 1] - z) < radio) return true;
        }
      }
    }
    return false;
  };
}

/**
 * Las manzanas: fichas bajas de vidrio oscuro entre las calles, mas altas hacia el Microcentro.
 * Algunas estan encendidas. Decorado, no dato.
 */
function manzanas(escena, adentro, hayCalle, lugares) {
  const caja = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const apagadas = new THREE.InstancedMesh(caja, new THREE.MeshPhysicalMaterial({
    color: 0x10295a, roughness: 0.38, metalness: 0.45, clearcoat: 0.5, envMapIntensity: 0.7,
    emissive: 0x061a40, emissiveIntensity: 0.9
  }), 5200);
  const encendidas = new THREE.InstancedMesh(caja, new THREE.MeshBasicMaterial({ toneMapped: false }), 420);
  const LUCES = [0x1f8fff, 0x1f8fff, 0x28c8ff, 0x7a5cff];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const e = new THREE.Vector3();
  let nApagadas = 0, nEncendidas = 0;

  for (let intento = 0; intento < 40000 && nApagadas < 5200; intento++) {
    const x = entre(-84, 84);
    const z = entre(-104, 96);
    if (!adentro(x, z)) continue;

    const ancho = entre(1.1, 2.7);
    const fondo = entre(1.1, 2.7);
    if (hayCalle(x, z, Math.max(ancho, fondo) * 0.62 + 1.25)) continue;
    if (lugares.some((l) => Math.hypot(l.x - x, l.z - z) < 4.5)) continue;

    const alCentro = Math.hypot(x - MICROCENTRO.x, z - MICROCENTRO.z);
    const alto = 0.3 + azar() ** 2 * 1.5 + azar() * 6.5 * Math.exp(-(alCentro * alCentro) / (2 * 17 * 17));

    q.setFromAxisAngle(ARRIBA, azar() < 0.5 ? 0 : 0.42);
    m.compose(p.set(x, 0, z), q, e.set(ancho, alto, fondo));

    if (azar() < 0.035 && nEncendidas < 420) {
      encendidas.setColorAt(nEncendidas, hdr(LUCES[Math.floor(azar() * LUCES.length)], entre(0.45, 0.8)));
      encendidas.setMatrixAt(nEncendidas++, m);
    } else {
      apagadas.setMatrixAt(nApagadas++, m);
    }
  }

  apagadas.count = nApagadas;
  encendidas.count = nEncendidas;
  escena.add(apagadas, encendidas);
}

// --- el grafo de la Red ------------------------------------------------------------------------

function grafo(red) {
  const ids = new Map();
  const xs = [], zs = [], vecinos = [];
  const nodo = (x, z) => {
    const k = `${x},${z}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = xs.length;
      ids.set(k, id); xs.push(x); zs.push(z); vecinos.push([]);
    }
    return id;
  };

  for (const { p } of red) {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const a = nodo(p[i], p[i + 1]);
      const b = nodo(p[i + 2], p[i + 3]);
      if (a === b) continue;
      if (!vecinos[a].includes(b)) vecinos[a].push(b);
      if (!vecinos[b].includes(a)) vecinos[b].push(a);
    }
  }

  const masCercano = (x, z) => {
    let mejor = 0, d = Infinity;
    for (let i = 0; i < xs.length; i++) {
      const di = (xs[i] - x) ** 2 + (zs[i] - z) ** 2;
      if (di < d) { d = di; mejor = i; }
    }
    return mejor;
  };

  /** El camino mas corto por la Red (Dijkstra con monticulo), como lista de nodos, o null. */
  const camino = (desde, hasta) => {
    const n = xs.length;
    const dist = new Float32Array(n).fill(Infinity);
    const previo = new Int32Array(n).fill(-1);
    const monton = [[0, desde]];
    dist[desde] = 0;

    while (monton.length) {
      // Sacar el minimo.
      const [d, u] = monton[0];
      const ultimo = monton.pop();
      if (monton.length) {
        monton[0] = ultimo;
        for (let i = 0; ;) {
          const l = 2 * i + 1, r = l + 1;
          let menor = i;
          if (l < monton.length && monton[l][0] < monton[menor][0]) menor = l;
          if (r < monton.length && monton[r][0] < monton[menor][0]) menor = r;
          if (menor === i) break;
          [monton[i], monton[menor]] = [monton[menor], monton[i]];
          i = menor;
        }
      }
      if (u === hasta) break;
      if (d > dist[u]) continue;

      for (const v of vecinos[u]) {
        const nd = d + Math.hypot(xs[v] - xs[u], zs[v] - zs[u]);
        if (nd < dist[v]) {
          dist[v] = nd; previo[v] = u;
          monton.push([nd, v]);
          for (let i = monton.length - 1; i > 0;) {
            const padre = (i - 1) >> 1;
            if (monton[padre][0] <= monton[i][0]) break;
            [monton[i], monton[padre]] = [monton[padre], monton[i]];
            i = padre;
          }
        }
      }
    }

    if (dist[hasta] === Infinity) return null;
    const nodos = [];
    for (let u = hasta; u !== -1; u = previo[u]) nodos.push(u);
    return nodos.reverse();
  };

  return { xs, zs, vecinos, masCercano, camino };
}

// --- los camiones ------------------------------------------------------------------------------

const pintar = (geo, r, g, b) => {
  const n = geo.attributes.position.count;
  const colores = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colores.set([r, g, b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  return geo.index ? geo.toNonIndexed() : geo;
};
const bloque = (ancho, alto, largo, x, y, z, color) =>
  pintar(new THREE.BoxGeometry(ancho, alto, largo).translate(x, y, z), ...color);
const rueda = (z) => pintar(
  new THREE.CylinderGeometry(0.105, 0.105, 0.5, 14).rotateZ(Math.PI / 2).translate(0, 0.105, z), 0.02, 0.025, 0.035
);

/**
 * Un camion con semi, de cabina frontal como los de aca, mirando a +z. El color de cada camion tiñe
 * la cabina (blanca en el modelo); el semi queda gris perla.
 */
function piezasDelCamion() {
  const NEGRO = [0.03, 0.035, 0.05];
  const cuerpo = mergeGeometries([
    bloque(0.46, 0.54, 1.52, 0, 0.47, -0.36, [0.78, 0.82, 0.9]),      // el semi
    bloque(0.44, 0.4, 0.4, 0, 0.4, 0.7, [1, 1, 1]),                   // la cabina
    bloque(0.44, 0.07, 0.3, 0, 0.635, 0.65, [1, 1, 1]),               // el techo
    bloque(0.42, 0.1, 0.2, 0, 0.72, 0.56, [1, 1, 1]),                 // el deflector
    bloque(0.46, 0.07, 0.03, 0, 0.2, 0.905, NEGRO),                   // el paragolpes
    bloque(0.05, 0.07, 0.03, 0.26, 0.5, 0.86, NEGRO),                 // espejos
    bloque(0.05, 0.07, 0.03, -0.26, 0.5, 0.86, NEGRO),
    bloque(0.3, 0.08, 2.08, 0, 0.17, -0.1, NEGRO),                    // el chasis
    bloque(0.36, 0.1, 0.34, 0, 0.19, -0.84, NEGRO),                   // el tren trasero
    rueda(0.72), rueda(0.3), rueda(-0.72), rueda(-0.96)
  ]);

  const luces = mergeGeometries([
    bloque(0.09, 0.055, 0.02, 0.15, 0.27, 0.912, [2.4, 2.25, 1.9]),   // faros
    bloque(0.09, 0.055, 0.02, -0.15, 0.27, 0.912, [2.4, 2.25, 1.9]),
    bloque(0.38, 0.16, 0.015, 0, 0.49, 0.905, [0.12, 0.6, 0.95]),     // parabrisas
    bloque(0.09, 0.07, 0.02, 0.17, 0.32, -1.125, [1.9, 0.08, 0.12]),  // traseras
    bloque(0.09, 0.07, 0.02, -0.17, 0.32, -1.125, [1.9, 0.08, 0.12]),
    ...[-0.13, 0, 0.13].map((x) => bloque(0.04, 0.03, 0.04, x, 0.685, 0.79, [1.9, 0.9, 0.1]))
  ]);

  // Los filos del semi: los tiñe el color de cada camion.
  const filos = mergeGeometries([
    ...[-1, 1].flatMap((lado) => [
      bloque(0.024, 0.024, 1.52, lado * 0.233, 0.745, -0.36, [1, 1, 1]),
      bloque(0.024, 0.024, 1.52, lado * 0.233, 0.2, -0.36, [1, 1, 1])
    ]),
    bloque(0.46, 0.024, 0.024, 0, 0.745, -1.12, [1, 1, 1])
  ]);

  return { cuerpo, luces, filos };
}

function texturaDelHaz() {
  const lienzo = document.createElement('canvas');
  lienzo.width = 64; lienzo.height = 128;
  const c = lienzo.getContext('2d');
  const degrade = c.createLinearGradient(0, 128, 0, 0);
  degrade.addColorStop(0, 'rgba(255,255,255,0.95)');
  degrade.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  degrade.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = degrade;
  c.beginPath();
  c.moveTo(22, 128); c.lineTo(42, 128); c.lineTo(64, 0); c.lineTo(0, 0);
  c.fill();
  return new THREE.CanvasTexture(lienzo);
}

/** La ruta que se enciende delante de un camion: una cinta que late y se apaga a medida que se anda. */
function materialDeRuta() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uT: { value: 0 },
      uCabeza: { value: 0 },
      uLargo: { value: 1 },
      uColor: { value: hdr(0xbff4ff, 1.5) }
    },
    vertexShader: /* glsl */`
      attribute float u;
      varying float vU;
      void main() {
        vU = u;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uT, uCabeza, uLargo;
      uniform vec3 uColor;
      varying float vU;
      void main() {
        if (vU < uCabeza) discard;
        float onda = 0.5 + 0.5 * sin(vU * 0.55 - uT * 5.0);
        float brillo = 0.5 + 0.5 * onda * onda;
        // Mas viva cerca del camion: la luz corre hacia adelante.
        brillo *= 1.0 + 0.9 * exp(-(vU - uCabeza) * 0.08);
        gl_FragColor = vec4(uColor * brillo, 1.0);
      }`,
    side: THREE.DoubleSide,
    toneMapped: false
  });
}

function camiones(escena, red, lugares, halo) {
  const g = grafo(red);
  const { xs, zs, vecinos } = g;
  const nodos = [...xs.keys()].filter((i) => vecinos[i].length);
  for (const lugar of lugares) lugar.nodo = g.masCercano(lugar.x, lugar.z);

  const { cuerpo, luces, filos } = piezasDelCamion();
  const mallas = {
    charco: new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.5, 3.3).rotateX(-Math.PI / 2).translate(0, 0.02, -0.1),
      new THREE.MeshBasicMaterial({
        map: halo, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      }),
      CAMIONES
    ),
    haz: new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.4, 2.6).rotateX(-Math.PI / 2).translate(0, 0.03, 2.2),
      new THREE.MeshBasicMaterial({
        map: texturaDelHaz(), color: hdr(0xcfeaff, 0.5), transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      }),
      CAMIONES
    ),
    cuerpo: new THREE.InstancedMesh(cuerpo, new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, envMapIntensity: 1.1
    }), CAMIONES),
    luces: new THREE.InstancedMesh(luces, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), CAMIONES),
    filos: new THREE.InstancedMesh(filos, new THREE.MeshBasicMaterial({ toneMapped: false }), CAMIONES)
  };
  Object.values(mallas).forEach((malla) => { malla.frustumCulled = false; escena.add(malla); });

  const CABINAS = [0xf4f7ff, 0x2f9dff, 0xa97bf0, 0xff5068, 0xffad2e, 0x25d3c8];
  const FILOS = [0x28e0ff, 0x4f9dff, 0xa97bf0, 0xff4f9a, 0x28e0ff];
  const flota = [];

  const elegir = (desde, por) => {
    const opciones = vecinos[por].filter((n) => n !== desde);
    if (!opciones.length) return desde;
    if (opciones.length === 1) return opciones[0];
    // Sigue derecho casi siempre: asi recorre las avenidas en vez de dar vueltas a la manzana.
    const dx = xs[por] - xs[desde], dz = zs[por] - zs[desde];
    let mejor = opciones[0], mejorCos = -2;
    for (const n of opciones) {
      const ex = xs[n] - xs[por], ez = zs[n] - zs[por];
      const cos = (dx * ex + dz * ez) / ((Math.hypot(dx, dz) || 1) * (Math.hypot(ex, ez) || 1));
      if (cos > mejorCos) { mejorCos = cos; mejor = n; }
    }
    return azar() < 0.85 ? mejor : opciones[Math.floor(azar() * opciones.length)];
  };

  /** Una ruta de un lugar a otro lejano: sus nodos, lo andado en cada uno y la cinta que la dibuja. */
  const trazar = (camion) => {
    for (let intento = 0; intento < 12; intento++) {
      const destino = lugares[Math.floor(azar() * lugares.length)];
      if (destino === camion.lugar) continue;
      if (Math.hypot(destino.x - xs[camion.a], destino.z - zs[camion.a]) < 55) continue;
      const pasos = g.camino(camion.a, destino.nodo);
      if (!pasos || pasos.length < 12) continue;

      const acum = [0];
      const puntos = [xs[pasos[0]], zs[pasos[0]]];
      for (let i = 1; i < pasos.length; i++) {
        acum.push(acum[i - 1] + Math.hypot(xs[pasos[i]] - xs[pasos[i - 1]], zs[pasos[i]] - zs[pasos[i - 1]]));
        puntos.push(xs[pasos[i]], zs[pasos[i]]);
      }

      camion.malla.geometry.dispose();
      camion.malla.geometry = cinta([puntos], 1.25, 0.1, true);
      camion.malla.material.uniforms.uLargo.value = acum.at(-1);
      camion.malla.visible = true;
      Object.assign(camion, { pasos, acum, s: 0, i: 0, lugar: destino, pausa: 0 });
      return;
    }
    camion.malla.visible = false;
    camion.pasos = null;
  };

  for (let i = 0; i < CAMIONES; i++) {
    const a = nodos[Math.floor(azar() * nodos.length)];
    const camion = { a, b: vecinos[a][0], t: azar(), x: xs[a], z: zs[a], rumbo: 0, velocidad: entre(4.5, 7.5) };
    camion.rumbo = Math.atan2(xs[camion.b] - xs[a], zs[camion.b] - zs[a]);

    if (i >= SUELTOS) {
      camion.velocidad = entre(9, 11.5);
      camion.malla = new THREE.Mesh(new THREE.BufferGeometry(), materialDeRuta());
      camion.malla.frustumCulled = false;
      camion.malla.renderOrder = 20;
      escena.add(camion.malla);
      const salida = lugares[(i * 5) % lugares.length];
      camion.a = salida.nodo;
      camion.lugar = salida;
      trazar(camion);
    }

    flota.push(camion);
    const filo = FILOS[i % FILOS.length];
    mallas.cuerpo.setColorAt(i, new THREE.Color(CABINAS[i % CABINAS.length]));
    mallas.filos.setColorAt(i, hdr(i >= SUELTOS ? 0xd8fbff : filo, i >= SUELTOS ? 1.7 : 1.25));
    mallas.charco.setColorAt(i, hdr(i >= SUELTOS ? 0x7fe6ff : filo, i >= SUELTOS ? 0.7 : 0.4));
  }
  for (const malla of [mallas.cuerpo, mallas.filos, mallas.charco]) malla.instanceColor.needsUpdate = true;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const escala = new THREE.Vector3(TAMANIO, TAMANIO, TAMANIO);

  const pasear = (camion, dt) => {
    let resto = camion.velocidad * dt;
    // Un tramo de OSM puede medir menos que lo que se avanza en un cuadro: se consumen varios.
    for (let vuelta = 0; vuelta < 12 && resto > 0; vuelta++) {
      const largo = Math.hypot(xs[camion.b] - xs[camion.a], zs[camion.b] - zs[camion.a]) || 1e-3;
      const falta = (1 - camion.t) * largo;
      if (resto < falta) { camion.t += resto / largo; break; }
      resto -= falta;
      const sigue = elegir(camion.a, camion.b);
      camion.a = camion.b; camion.b = sigue; camion.t = 0;
    }
    camion.x = xs[camion.a] + (xs[camion.b] - xs[camion.a]) * camion.t;
    camion.z = zs[camion.a] + (zs[camion.b] - zs[camion.a]) * camion.t;
    return Math.atan2(xs[camion.b] - xs[camion.a], zs[camion.b] - zs[camion.a]);
  };

  const seguirRuta = (camion, dt, t) => {
    if (!camion.pasos) { trazar(camion); return camion.rumbo; }
    const { pasos, acum } = camion;
    const largo = acum.at(-1);

    if (camion.s >= largo) {
      // Llego: un respiro en el lugar y sale para otro.
      camion.pausa += dt;
      if (camion.pausa > 1.6) { camion.a = pasos.at(-1); trazar(camion); }
      return camion.rumbo;
    }

    // Arranca y frena con suavidad.
    const freno = Math.min(1, (largo - camion.s) / 9 + 0.12, camion.s / 6 + 0.2);
    camion.s = Math.min(largo, camion.s + camion.velocidad * freno * dt);
    while (camion.i < pasos.length - 2 && acum[camion.i + 1] < camion.s) camion.i++;

    const a = pasos[camion.i], b = pasos[camion.i + 1];
    const k = (camion.s - acum[camion.i]) / ((acum[camion.i + 1] - acum[camion.i]) || 1);
    camion.x = xs[a] + (xs[b] - xs[a]) * k;
    camion.z = zs[a] + (zs[b] - zs[a]) * k;
    camion.malla.material.uniforms.uCabeza.value = camion.s;
    camion.malla.material.uniforms.uT.value = t;
    return Math.atan2(xs[b] - xs[a], zs[b] - zs[a]);
  };

  return function avanzar(dt, t) {
    flota.forEach((camion, i) => {
      const destino = i < SUELTOS ? pasear(camion, dt) : seguirRuta(camion, dt, t);
      let giro = destino - camion.rumbo;
      giro = Math.atan2(Math.sin(giro), Math.cos(giro));
      camion.rumbo += giro * (1 - Math.exp(-dt * 6));

      q.setFromAxisAngle(ARRIBA, camion.rumbo);
      m.compose(p.set(camion.x, 0.11, camion.z), q, escala);
      for (const malla of Object.values(mallas)) malla.setMatrixAt(i, m);
    });
    for (const malla of Object.values(mallas)) malla.instanceMatrix.needsUpdate = true;
  };
}

// --- los pines ---------------------------------------------------------------------------------

function formaDelPin() {
  const forma = new THREE.Shape();
  forma.moveTo(0, 0);
  forma.bezierCurveTo(0.1, 0.5, 0.62, 0.85, 0.62, 1.5);
  forma.absarc(0, 1.5, 0.62, 0, Math.PI, false);
  forma.bezierCurveTo(-0.62, 0.85, -0.1, 0.5, 0, 0);
  const hueco = new THREE.Path();
  hueco.absarc(0, 1.5, 0.3, 0, Math.PI * 2, true);
  forma.holes.push(hueco);

  return new THREE.ExtrudeGeometry(forma, {
    depth: 0.2, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 4, curveSegments: 32
  }).translate(0, 0, -0.1);
}

/** Lugares repartidos por toda la Ciudad, sin que dos queden pegados y con todos los tipos presentes. */
function elegirLugares(pois, adentro) {
  const elegidos = [];
  const candidatos = pois.filter((p) => adentro(p.x, p.z));
  const porTipo = {};
  for (const p of candidatos.sort(() => azar() - 0.5)) (porTipo[p.c] ??= []).push(p);
  const tipos = Object.keys(porTipo);

  // De a uno por tipo: si no, las estaciones (que son mayoria) se quedan con todo el tablero.
  for (let vuelta = 0; elegidos.length < 30 && vuelta < 400; vuelta++) {
    const cola = porTipo[tipos[vuelta % tipos.length]];
    while (cola.length) {
      const poi = cola.shift();
      if (elegidos.some((e) => Math.hypot(e.x - poi.x, e.z - poi.z) < 15)) continue;
      elegidos.push({ ...poi });
      break;
    }
  }
  return elegidos;
}

function pines(escena, lugares, halo) {
  const geo = formaDelPin();
  const punto = new THREE.SphereGeometry(0.19, 20, 14);
  const disco = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const aro = new THREE.RingGeometry(0.9, 1, 56).rotateX(-Math.PI / 2);
  const lista = [];

  lugares.forEach((lugar, i) => {
    const color = COLOR_DE_LUGAR[lugar.c];
    const grupo = new THREE.Group();
    grupo.position.set(lugar.x, 0, lugar.z);

    const pin = new THREE.Group();
    pin.rotation.order = 'YXZ';
    pin.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity: 0.8, roughness: 0.18, metalness: 0,
      clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1
    })));
    const centro = new THREE.Mesh(punto, new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 1.5), toneMapped: false }));
    centro.position.y = 1.5;
    pin.add(centro);
    grupo.add(pin);

    const charco = new THREE.Mesh(disco, new THREE.MeshBasicMaterial({
      map: halo, color: hdr(color, 0.8), transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    }));
    charco.scale.setScalar(13);
    charco.position.y = 0.09;
    grupo.add(charco);

    const onda = new THREE.Mesh(aro, new THREE.MeshBasicMaterial({
      color: hdr(color, 1.15), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      toneMapped: false, side: THREE.DoubleSide
    }));
    onda.position.y = 0.1;
    grupo.add(onda);

    escena.add(grupo);
    lista.push({ grupo, pin, onda, charco, fase: azar() * 6.28, nace: 1.1 + i * 0.07 });
  });

  const rebote = (k) => {
    const c = 1.70158 * 1.3;
    return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
  };

  return function animar(t, camara) {
    for (const { grupo, pin, onda, charco, fase, nace } of lista) {
      // Cae sobre el tablero al empezar, con rebote.
      const k = quieto ? 1 : THREE.MathUtils.clamp((t - nace) / 0.8, 0, 1);
      const crece = k <= 0 ? 0.0001 : rebote(k);
      pin.scale.setScalar(4.2 * crece);
      pin.position.y = 1 + (1 - k) * 22 + Math.sin(t * 1.5 + fase) * 0.4 * k;
      pin.rotation.y = Math.atan2(camara.position.x - grupo.position.x, camara.position.z - grupo.position.z);
      pin.rotation.x = -0.38;
      charco.material.opacity = k;

      const pulso = ((t * 0.4 + fase) % 1 + 1) % 1;
      onda.scale.setScalar(1.5 + pulso * 7);
      onda.material.opacity = k * (1 - pulso) ** 1.6;
    }
  };
}

// --- el aire -----------------------------------------------------------------------------------

function aire(escena, halo) {
  // Las luces desenfocadas del fondo, alrededor de la mesa.
  const lejos = 90;
  const posLejos = new Float32Array(lejos * 3);
  const colLejos = new Float32Array(lejos * 3);
  const TONOS = [0x1f6fff, 0x1f6fff, 0x28c8ff, 0x7a5cff, 0xff4f9a, 0xffa726];
  for (let i = 0; i < lejos; i++) {
    const angulo = azar() * Math.PI * 2;
    const radio = entre(250, 520);
    posLejos.set([CENTRO.x + Math.cos(angulo) * radio, entre(-30, 130), CENTRO.z + Math.sin(angulo) * radio], i * 3);
    hdr(TONOS[Math.floor(azar() * TONOS.length)], entre(0.25, 0.7)).toArray(colLejos, i * 3);
  }
  const geoLejos = new THREE.BufferGeometry();
  geoLejos.setAttribute('position', new THREE.BufferAttribute(posLejos, 3));
  geoLejos.setAttribute('color', new THREE.BufferAttribute(colLejos, 3));
  escena.add(new THREE.Points(geoLejos, new THREE.PointsMaterial({
    map: halo, size: 34, vertexColors: true, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  })));

  // El polvo que sube sobre el tablero.
  const n = 420;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([entre(-95, 110), entre(1, 46), entre(-110, 100)], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  escena.add(new THREE.Points(geo, new THREE.PointsMaterial({
    map: halo, color: hdr(0x6fbfff, 0.9), size: 1.1, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  })));

  return (dt) => {
    for (let i = 0; i < n; i++) {
      pos[i * 3 + 1] += dt * 0.9;
      if (pos[i * 3 + 1] > 46) pos[i * 3 + 1] = 1;
    }
    geo.attributes.position.needsUpdate = true;
  };
}

// --- la escena ---------------------------------------------------------------------------------

/**
 * @param {HTMLCanvasElement} lienzo
 * @param {{aLaDerecha?: boolean}} opciones  `aLaDerecha` corre el tablero para dejarle lugar al titular.
 */
export async function montarEscena(lienzo, { aLaDerecha = false, desde = 0 } = {}) {
  const { red, pois, borde } = await (await fetch('./datos.json')).json();

  const render = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, powerPreference: 'high-performance' });
  render.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  render.toneMapping = THREE.NoToneMapping;

  const escena = new THREE.Scene();
  escena.background = new THREE.Color(FONDO);
  const pmrem = new THREE.PMREMGenerator(render);
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  escena.add(new THREE.HemisphereLight(0x9fc8ff, 0x05070f, 0.7));
  const principal = new THREE.DirectionalLight(0xd6e8ff, 1.5);
  principal.position.set(-90, 160, 70);
  escena.add(principal);
  const contra = new THREE.DirectionalLight(0x8a5cff, 0.9);
  contra.position.set(120, 60, -140);
  escena.add(contra);

  const camara = new THREE.PerspectiveCamera(27, 1, 5, 2400);
  const adentro = dentroDe(borde);
  const lugares = elegirLugares(pois, adentro);
  const halo = texturaDeHalo();

  tablero(escena, borde, halo);
  cuadricula(escena, borde);
  calles(escena, red);
  manzanas(escena, adentro, indiceDeCalles(red), lugares);
  const avanzar = camiones(escena, red, lugares, halo);
  const animarPines = pines(escena, lugares, halo);
  const flotar = aire(escena, halo);

  const compositor = new EffectComposer(render, new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4
  }));
  compositor.addPass(new RenderPass(escena, camara));
  // El desenfoque de miniatura: nitido en el centro del tablero, blando en los bordes.
  const foco = new BokehPass(escena, camara, { focus: 300, aperture: 0.000011, maxblur: 0.002 });
  compositor.addPass(foco);
  compositor.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.6, 0.85));
  compositor.addPass(new OutputPass());

  let ancho = 0, alto = 0, distancia = 300;
  const medir = () => {
    const caja = lienzo.parentElement.getBoundingClientRect();
    if (caja.width === ancho && caja.height === alto) return;
    ancho = caja.width; alto = caja.height;
    render.setSize(ancho, alto, false);
    compositor.setSize(ancho, alto);
    camara.aspect = ancho / alto;

    const ancha = aLaDerecha && ancho > 900;
    if (ancha) camara.setViewOffset(ancho, alto, -ancho * 0.17, -alto * 0.02, ancho, alto);
    else camara.clearViewOffset();
    camara.updateProjectionMatrix();

    // Que el tablero entre: a lo ancho (con su aire) o a lo alto, lo que mande.
    const medioAlto = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
    const porAncho = (ancha ? 140 : 114) / (medioAlto * camara.aspect);
    const porAlto = 72 / medioAlto;
    distancia = Math.max(porAncho, porAlto);
  };

  const puntero = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', (e) => {
    puntero.x = e.clientX / innerWidth - 0.5;
    puntero.y = e.clientY / innerHeight - 0.5;
  });

  const mira = new THREE.Vector3();
  const reloj = new THREE.Clock();
  let t = quieto ? 10 : desde;
  for (let i = 0; i < desde * 20; i++) avanzar(0.05, i * 0.05);

  const cuadro = () => {
    // El reloj de la entrada no se frena aunque el navegador reparta pocos cuadros; el de los camiones si.
    const pasado = Math.min(reloj.getDelta(), 1);
    const dt = Math.min(pasado, 0.05);
    t += pasado;
    medir();

    puntero.sx += (puntero.x - puntero.sx) * 0.04;
    puntero.sy += (puntero.y - puntero.sy) * 0.04;

    // La entrada: la camara baja desde arriba hasta la mirada de quien esta sentado a la mesa.
    const k = quieto ? 1 : 1 - (1 - Math.min(t / 3.2, 1)) ** 3;
    const angulo = 0.5 + Math.sin(t * 0.05) * 0.16 + puntero.sx * 0.1 - (1 - k) * 0.5;
    const elevacion = THREE.MathUtils.degToRad(74 - 34 * k + puntero.sy * 3);
    const d = distancia * (1.3 - 0.3 * k);
    camara.position.set(
      CENTRO.x + Math.sin(angulo) * Math.cos(elevacion) * d,
      Math.sin(elevacion) * d,
      CENTRO.z + Math.cos(angulo) * Math.cos(elevacion) * d
    );
    camara.lookAt(mira.copy(CENTRO));
    foco.uniforms.focus.value = d;

    avanzar(dt, t);
    animarPines(t, camara);
    flotar(dt);
    compositor.render();
  };

  // Con "reducir movimiento" queda la foto: un cuadro con los camiones ya repartidos.
  if (quieto) {
    medir();
    for (let i = 0; i < 200; i++) avanzar(0.05, t);
    cuadro();
    addEventListener('resize', cuadro);
  } else {
    render.setAnimationLoop(cuadro);
    document.addEventListener('visibilitychange', () => render.setAnimationLoop(document.hidden ? null : cuadro));
  }

  return { lugares: lugares.length, camiones: CAMIONES };
}
