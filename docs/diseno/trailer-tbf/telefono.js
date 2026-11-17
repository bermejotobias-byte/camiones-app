/**
 * El teléfono del tráiler: reproduce una toma capturada con captura.js.
 *
 * Es un iframe con el CSS de la app, del tamaño de la pantalla capturada. La
 * interfaz se reconstruye con las instantáneas del HTML real, y en el hueco del
 * lienzo va el video del mapa (o del juego).
 *
 * Las instantáneas no se pegan enteras: se FUNDEN con lo que ya está (`fundir`).
 * Un nodo que no cambió queda donde estaba, así las animaciones de la app no
 * vuelven a correr en cada cuadro, y uno nuevo entra con su animación de verdad.
 */

const DOCUMENTO = `<!doctype html>
<html lang="es" data-theme="dark">
<head>
<meta charset="utf-8">
<base href="/">
<link rel="stylesheet" href="vendor/maplibre-gl.css">
<link rel="stylesheet" href="app.css">
<style>
  html, body { overflow: hidden; }
  /* Nadie toca este teléfono: es una grabación. */
  body { pointer-events: none; user-select: none; }
  [data-medio] { display: block; width: 100%; height: 100%; object-fit: cover; }
  /* Un juego a pantalla completa: su lienzo ocupa todo el teléfono, sin la interfaz alrededor. */
  [data-medio].lleno { position: fixed; inset: 0; z-index: 99; object-fit: contain; background: #000; }
</style>
</head>
<body></body>
</html>`;

/** Los atributos de `origen` pasan a `destino`; los que sobran se van. */
function copiarAtributos(destino, origen) {
  for (const a of [...destino.attributes]) if (!origen.hasAttribute(a.name)) destino.removeAttribute(a.name);
  for (const a of [...origen.attributes]) if (destino.getAttribute(a.name) !== a.value) destino.setAttribute(a.name, a.value);
}

/** Un lienzo capturado como imagen vuelve como <img> con las clases del lienzo. */
function imagenDe(doc, lienzo) {
  const img = doc.createElement('img');
  for (const a of [...lienzo.attributes]) if (a.name !== 'data-imagen') img.setAttribute(a.name, a.value);
  img.dataset.de = lienzo.dataset.imagen.length + ':' + lienzo.dataset.imagen.slice(-24);
  img.src = lienzo.dataset.imagen;
  return img;
}

const huella = (lienzo) => lienzo.dataset.imagen.length + ':' + lienzo.dataset.imagen.slice(-24);

/**
 * Funde el árbol `origen` (la instantánea) dentro de `destino` (lo que se ve).
 *
 * @param {Element} destino
 * @param {Element} origen
 * @param {{doc: Document, medio: Element|null}} ctx `medio` es el video o la imagen que va en el hueco
 */
export function fundir(destino, origen, ctx) {
  const hijos = [...origen.childNodes];

  for (let i = 0; i < hijos.length; i++) {
    const o = hijos[i];
    const d = destino.childNodes[i];
    const nuevo = encajar(d, o, ctx);
    if (nuevo === d) continue;
    if (d) destino.replaceChild(nuevo, d);
    else destino.appendChild(nuevo);
  }
  while (destino.childNodes.length > hijos.length) destino.lastChild.remove();
}

/** Devuelve el nodo que tiene que quedar en ese lugar: el mismo `d` puesto al día, o uno nuevo. */
function encajar(d, o, ctx) {
  if (o.nodeType !== 1) {
    if (d && d.nodeType === o.nodeType) {
      if (d.nodeValue !== o.nodeValue) d.nodeValue = o.nodeValue;
      return d;
    }
    return ctx.doc.importNode(o, true);
  }

  // El hueco del lienzo grabado: ahí va el medio, y no se toca.
  if (o.dataset.medio) {
    if (!ctx.medio) return d?.dataset?.hueco ? d : hueco(ctx.doc, o);
    if (d !== ctx.medio) {
      for (const a of ['class', 'style']) if (o.hasAttribute(a)) ctx.medio.setAttribute(a, o.getAttribute(a));
      ctx.medio.dataset.medio = '1';
    }
    return ctx.medio;
  }

  // Otro lienzo, capturado como imagen.
  if (o.tagName === 'CANVAS' && o.dataset.imagen) {
    if (d?.tagName === 'IMG' && d.dataset.de === huella(o)) return d;
    return imagenDe(ctx.doc, o);
  }

  if (d && d.nodeType === 1 && d.tagName === o.tagName && d.id === o.id && !d.dataset.medio && !d.dataset.de) {
    copiarAtributos(d, o);
    fundir(d, o, ctx);
    return d;
  }

  // Un subárbol nuevo se importa entero (así entra con su animación de la app) y después se le
  // arreglan el hueco y los lienzos de adentro.
  const importado = ctx.doc.importNode(o, true);
  for (const nodo of importado.querySelectorAll('[data-medio], canvas[data-imagen]')) {
    if (!nodo.dataset.medio) {
      nodo.replaceWith(imagenDe(ctx.doc, nodo));
      continue;
    }
    if (ctx.medio) {
      for (const a of ['class', 'style']) if (nodo.hasAttribute(a)) ctx.medio.setAttribute(a, nodo.getAttribute(a));
      ctx.medio.dataset.medio = '1';
    }
    nodo.replaceWith(ctx.medio ?? hueco(ctx.doc, nodo));
  }
  return importado;
}

function hueco(doc, o) {
  const div = doc.createElement('div');
  for (const a of ['class', 'style']) if (o.hasAttribute(a)) div.setAttribute(a, o.getAttribute(a));
  div.dataset.hueco = '1';
  return div;
}

/**
 * Crea el teléfono dentro de `contenedor`.
 *
 * @returns {Promise<{poner: Function, alTiempo: Function, pausar: Function, andar: Function, marco: HTMLIFrameElement}>}
 */
export async function crearTelefono(contenedor, { ancho = 412, alto = 892 } = {}) {
  const marco = document.createElement('iframe');
  marco.className = 'tel-pantalla';
  marco.width = ancho;
  marco.height = alto;
  marco.setAttribute('tabindex', '-1');
  marco.srcdoc = DOCUMENTO;
  contenedor.append(marco);
  await new Promise((r) => marco.addEventListener('load', r, { once: true }));
  const doc = marco.contentDocument;

  let toma = null;       // los datos de tomas/<id>.json
  let medio = null;      // <video> o <img> del hueco
  let puesto = -1;       // índice del último cuadro fundido
  let plantilla = null;
  let esLleno = false;

  function fundirCuadro(i) {
    const cuadro = toma.cuadros[i];
    plantilla ??= doc.createElement('template');
    plantilla.innerHTML = cuadro.html;
    doc.documentElement.className = cuadro.raiz?.clase ?? '';
    doc.body.className = cuadro.cuerpo ?? '';
    fundir(doc.body, plantilla.content, { doc, medio });
    medio?.classList.toggle('lleno', esLleno);   // fundir le copia las clases del lienzo
    for (const n of doc.body.querySelectorAll('[data-scroll-top]')) n.scrollTop = Number(n.dataset.scrollTop);
    for (const n of doc.body.querySelectorAll('[data-scroll-left]')) n.scrollLeft = Number(n.dataset.scrollLeft);
    puesto = i;
  }

  return {
    marco,

    /** Carga una toma. Rechaza si el video no se puede reproducir (el reproductor la saltea). */
    async poner(datos, { lleno = false } = {}) {
      toma = datos;
      puesto = -1;
      doc.body.replaceChildren();
      medio = null;
      if (datos.video) {
        const video = doc.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.src = `tomas/${datos.video}`;
        await new Promise((ok, no) => {
          video.addEventListener('loadeddata', ok, { once: true });
          video.addEventListener('error', () => no(new Error(`no carga ${datos.video}`)), { once: true });
        });
        medio = video;
      } else if (datos.imagen) {
        const img = doc.createElement('img');
        img.src = `tomas/${datos.imagen}`;
        await img.decode();
        medio = img;
      }
      medio?.classList.toggle('lleno', lleno);
      esLleno = lleno;
      fundirCuadro(0);
    },

    /** Lleva el teléfono a ese instante de la toma (ms desde su principio). */
    alTiempo(ms, andando, ritmo = 1) {
      if (!toma) return;
      let i = puesto < 0 ? 0 : puesto;
      if (toma.cuadros[i].t > ms) i = 0;
      while (i + 1 < toma.cuadros.length && toma.cuadros[i + 1].t <= ms) i++;
      if (i !== puesto) fundirCuadro(i);

      if (medio?.tagName === 'VIDEO') {
        const quiere = ms / 1000;
        if (medio.playbackRate !== ritmo) medio.playbackRate = ritmo;
        if (Math.abs(medio.currentTime - quiere) > 0.35 * ritmo) medio.currentTime = quiere;
        if (andando && medio.paused) medio.play().catch(() => {});
        if (!andando && !medio.paused) medio.pause();
      }
    },

    /** Los toques que están "sonando" en ese instante, para dibujarlos encima. */
    toquesEn(ms, ventana = 700) {
      return (toma?.toques ?? [])
        .map((q) => ({ ...q, ventana: q.dura ? q.dura + 250 : ventana }))
        .filter((q) => ms >= q.t && ms < q.t + q.ventana)
        .map((q) => {
          const avance = (ms - q.t) / q.ventana;
          // Un arrastre: el dedo viaja de `y` a `hasta` y no se desvanece hasta soltar.
          if (q.dura) return { ...q, y: q.y + (q.hasta - q.y) * Math.min(1, (ms - q.t) / q.dura), avance: Math.max(0, (ms - q.t - q.dura) / 250), dedo: true };
          return { ...q, avance };
        });
    }
  };
}
