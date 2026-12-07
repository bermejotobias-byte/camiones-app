/**
 * La herramienta de captura del tráiler. Se carga DENTRO de la app de
 * demostración (http://localhost:5081) desde el servidor del tráiler:
 *
 *   const cap = await import('http://127.0.0.1:5192/captura.js?v=' + Date.now());
 *
 * Una toma son dos cosas sincronizadas:
 *  - el lienzo que se mueve (el mapa o un juego), grabado como video;
 *  - la interfaz de alrededor, guardada como instantáneas del HTML real cada vez
 *    que cambia. El tráiler las reproduce encima del video con el app.css de la app.
 *
 * Además reemplaza la ubicación del navegador para simular un viaje: es la app
 * creyendo que el GPS se mueve, no una maqueta.
 */

const SERVIDOR = 'http://127.0.0.1:5192';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function guardar(nombre, cuerpo) {
  const r = await fetch(`${SERVIDOR}/guardar?n=${encodeURIComponent(nombre)}`, { method: 'POST', body: cuerpo });
  if (!r.ok) throw new Error(`no se guardó ${nombre}: ${r.status}`);
  return (await r.json()).bytes;
}

/* ---------------------------------------------------------------------------
   La instantánea del HTML
--------------------------------------------------------------------------- */

/**
 * El HTML del body, listo para dibujarse en otro documento:
 *  - el lienzo grabado se reemplaza por un hueco (`<i data-medio>`) donde el
 *    tráiler pone el video o la imagen fija;
 *  - los demás lienzos se vuelven imágenes;
 *  - lo escrito en los campos y el scroll de cada caja viajan como atributos.
 *
 * @param {HTMLCanvasElement|null} lienzo el que se graba aparte
 */
export function instantanea(lienzo = null) {
  const original = [document.body, ...document.body.querySelectorAll('*')];
  const copia = document.body.cloneNode(true);
  const clones = [copia, ...copia.querySelectorAll('*')];

  original.forEach((nodo, i) => {
    const clon = clones[i];
    if (nodo === lienzo) {
      clon.dataset.medio = '1';
      return;
    }
    if (nodo.tagName === 'CANVAS') {
      try { clon.dataset.imagen = nodo.toDataURL('image/png'); } catch { /* un lienzo ajeno: queda vacío */ }
      return;
    }
    if (nodo.tagName === 'INPUT' || nodo.tagName === 'TEXTAREA') {
      if (nodo.type === 'checkbox' || nodo.type === 'radio') clon.toggleAttribute('checked', nodo.checked);
      else if (nodo.type !== 'password') clon.setAttribute('value', nodo.value);
      if (nodo.tagName === 'TEXTAREA') clon.textContent = nodo.value;
    }
    if (nodo.scrollTop > 0) clon.dataset.scrollTop = String(nodo.scrollTop);
    if (nodo.scrollLeft > 0) clon.dataset.scrollLeft = String(nodo.scrollLeft);
  });

  copia.querySelectorAll('script').forEach((s) => s.remove());

  return {
    html: copia.innerHTML,
    cuerpo: document.body.className,
    raiz: { clase: document.documentElement.className, tema: document.documentElement.dataset.theme ?? '' }
  };
}

/** Una imagen fija del mapa, tomada en el momento en que se dibuja (si no, sale negra). */
export function fotoDelMapa(map = window.tnMap) {
  return new Promise((resolve) => {
    map.once('render', () => map.getCanvas().toBlob(resolve, 'image/webp', 0.92));
    map.triggerRepaint();
  });
}

/* ---------------------------------------------------------------------------
   Grabar una toma
--------------------------------------------------------------------------- */

/**
 * Empieza a grabar. Devuelve el control para marcar toques y para terminar.
 *
 * @param {string} id el nombre de la toma: escribe tomas/<id>.webm y tomas/<id>.json
 * @param {{lienzo?: HTMLCanvasElement|null, cuadrosPorSegundo?: number, cadaMs?: number}} [opciones]
 *   `lienzo` nulo: una toma sin video (pantallas quietas), sólo instantáneas.
 */
export function grabar(id, { lienzo = window.tnMap?.getCanvas() ?? null, cuadrosPorSegundo = 30, cadaMs = 120 } = {}) {
  const inicio = performance.now();
  const cuadros = [];
  const toques = [];
  let ultimo = '';
  let pendiente = null;

  const tomar = () => {
    pendiente = null;
    const foto = instantanea(lienzo);
    if (foto.html === ultimo) return;
    ultimo = foto.html;
    cuadros.push({ t: Math.round(performance.now() - inicio), ...foto });
  };
  // Como mucho una instantánea cada `cadaMs`: la banda cambia la distancia en
  // cada posición y un cuadro por mutación serían cientos.
  const observador = new MutationObserver(() => { pendiente ??= setTimeout(tomar, cadaMs); });
  observador.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  tomar();

  let grabadora = null;
  const partes = [];
  let terminoElVideo = Promise.resolve();
  if (lienzo) {
    grabadora = new MediaRecorder(lienzo.captureStream(cuadrosPorSegundo), {
      mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 10_000_000
    });
    grabadora.ondataavailable = (e) => e.data.size && partes.push(e.data);
    terminoElVideo = new Promise((r) => { grabadora.onstop = r; });
    grabadora.start(250);
  }

  return {
    /** Marca un toque en ese elemento (para dibujarlo en el tráiler) y lo toca de verdad. */
    async tocar(elemento, { antes = 450, despues = 0 } = {}) {
      const nodo = typeof elemento === 'string' ? document.querySelector(elemento) : elemento;
      if (!nodo) throw new Error(`no está ${elemento}`);
      const caja = nodo.getBoundingClientRect();
      toques.push({ t: Math.round(performance.now() - inicio), x: caja.left + caja.width / 2, y: caja.top + caja.height / 2 });
      await espera(antes);
      nodo.click();
      if (despues) await espera(despues);
    },

    /**
     * Arrastra con un dedo de mentira desde el centro de ese elemento, `dy` píxeles
     * (negativo: hacia arriba), en `ms`. Sirve para subir la ficha desde su manija.
     */
    async arrastrar(elemento, dy, ms = 420) {
      const nodo = typeof elemento === 'string' ? document.querySelector(elemento) : elemento;
      if (!nodo) throw new Error(`no está ${elemento}`);
      const caja = nodo.getBoundingClientRect();
      const x = caja.left + caja.width / 2;
      const y0 = caja.top + caja.height / 2;
      const dedo = (tipo, y) => nodo.dispatchEvent(new PointerEvent(tipo, {
        bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y
      }));
      const pasos = Math.max(6, Math.round(ms / 30));
      toques.push({ t: Math.round(performance.now() - inicio), x, y: y0, hasta: y0 + dy, dura: ms });
      dedo('pointerdown', y0);
      for (let i = 1; i <= pasos; i++) {
        await espera(ms / pasos);
        dedo('pointermove', y0 + (dy * i) / pasos);
      }
      dedo('pointerup', y0 + dy);
    },

    /** Marca un toque en un punto, sin tocar nada (cuando la acción se hace por código). */
    marcar(x, y) {
      toques.push({ t: Math.round(performance.now() - inicio), x, y });
    },

    async terminar() {
      observador.disconnect();
      clearTimeout(pendiente);
      tomar();
      const dura = Math.round(performance.now() - inicio);
      let video = null;
      if (grabadora) {
        grabadora.stop();
        await terminoElVideo;
        video = `${id}.webm`;
        await guardar(video, new Blob(partes, { type: 'video/webm' }));
      }
      const datos = { id, ancho: innerWidth, alto: innerHeight, dura, video, cuadros, toques };
      const bytes = await guardar(`${id}.json`, JSON.stringify(datos));
      return { id, dura, cuadros: cuadros.length, toques: toques.length, video, bytes };
    }
  };
}

/* ---------------------------------------------------------------------------
   Simular el GPS
--------------------------------------------------------------------------- */

const R = 6371000;
const rad = (g) => (g * Math.PI) / 180;

function metros([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function rumbo([lon1, lat1], [lon2, lat2]) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Reemplaza la ubicación del navegador por una que se maneja desde acá.
 * `ponerEn([lon, lat])` la fija; `recorrer(coordenadas, …)` la hace avanzar por
 * una línea a pasos cortos (25 m o menos: con saltos largos los avisos se pisan).
 */
export function gpsSimulado(inicial) {
  let actual = { punto: inicial, rumbo: 0, velocidad: 0 };
  const oyentes = new Map();
  let proximo = 1;
  let corriendo = false;

  const fix = () => ({
    coords: {
      latitude: actual.punto[1], longitude: actual.punto[0], accuracy: 5,
      speed: actual.velocidad, heading: actual.rumbo, altitude: null, altitudeAccuracy: null
    },
    timestamp: Date.now()
  });
  const avisar = () => { for (const f of oyentes.values()) f(fix()); };

  const geo = navigator.geolocation;
  geo.getCurrentPosition = (ok) => setTimeout(() => ok(fix()), 30);
  geo.watchPosition = (ok) => {
    const n = proximo++;
    oyentes.set(n, ok);
    setTimeout(() => ok(fix()), 30);
    return n;
  };
  geo.clearWatch = (n) => oyentes.delete(n);

  return {
    ponerEn(punto) {
      actual = { ...actual, punto };
      avisar();
    },

    parar() { corriendo = false; },

    /**
     * @param {number[][]} coordenadas la línea, en [lon, lat]
     * @param {{desdeMetros?: number, metrosPorSegundo?: number, cadaMs?: number, hastaMetros?: number}} [o]
     */
    async recorrer(coordenadas, { desdeMetros = 0, metrosPorSegundo = 14, cadaMs = 500, hastaMetros = Infinity } = {}) {
      corriendo = true;
      const paso = (metrosPorSegundo * cadaMs) / 1000;
      if (paso > 25) throw new Error(`pasos de ${paso} m: con más de 25 los avisos se pisan`);
      let andado = desdeMetros;
      while (corriendo && andado < hastaMetros) {
        let resto = andado;
        let puesto = false;
        for (let i = 0; i < coordenadas.length - 1; i++) {
          const largo = metros(coordenadas[i], coordenadas[i + 1]);
          if (resto <= largo) {
            const k = largo ? resto / largo : 0;
            const a = coordenadas[i];
            const b = coordenadas[i + 1];
            actual = {
              punto: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
              rumbo: rumbo(a, b),
              velocidad: metrosPorSegundo
            };
            puesto = true;
            break;
          }
          resto -= largo;
        }
        if (!puesto) break; // se terminó la línea
        avisar();
        await espera(cadaMs);
        andado += paso;
      }
      corriendo = false;
      return andado;
    }
  };
}

export { espera, guardar };
