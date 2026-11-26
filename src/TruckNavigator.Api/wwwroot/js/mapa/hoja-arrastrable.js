/**
 * La hoja que sube y se arrastra, como la ficha de Google Maps (spec
 * 2026-10-29-valorar-lugares §4, boceto 1): tocar un pin la sube hasta la mitad; agarrada de la
 * manija o de la cabeza se abre entera hacia arriba y se cierra hacia abajo. Al soltar va al
 * estado mas cercano segun donde quedo y hacia donde iba el dedo: una sacudida rapida cuenta
 * aunque haya recorrido poco.
 *
 * La regla de soltar es pura (`estadoAlSoltar`, probada en tests/web/hoja-arrastrable.test.mjs).
 * El resto toca el nodo de la hoja —sus estilos y sus eventos— pero no sabe que hay adentro: quien
 * la monta le dice las alturas y de que se entera.
 *
 * Tres estados con su altura en px: `cerrada` (0, fuera de la pantalla), `medio` y `entera`. Entre
 * `medio` y `entera` cambia el ALTO de la hoja; entre `cerrada` y `medio` se DESLIZA —el alto queda
 * en el de `medio`—, asi no se aplasta el contenido al cerrarla. Es lo que hace el boceto.
 */

/** La animacion del boceto aprobado: arranca rapido y frena suave. */
export const DURACION_MS = 380;
export const CURVA = 'cubic-bezier(.2, 0, 0, 1)';

/** A partir de cuantos px/ms el dedo "sacude" y manda el sentido por sobre la posicion. */
export const UMBRAL_DE_SACUDIDA = 0.5;

/** Lo que baja el techo de la hoja entera: queda el aire de arriba que tenia la ficha de siempre. */
const MARGEN_SUPERIOR = 70;

/** Mas viejo que esto, un movimiento ya no cuenta para saber con que velocidad se solto. */
const VENTANA_DE_VELOCIDAD_MS = 120;

/** Una altura a menos de esto de un estado es "estar en el estado". */
const TOLERANCIA_PX = 1;

const ORDEN = ['cerrada', 'medio', 'entera'];

/**
 * A que estado va la hoja al soltarla.
 *
 * `velocidad` en px/ms con el signo del dedo: POSITIVA si iba hacia arriba (la hoja crece). Con
 * `|velocidad|` de 0,5 o mas va al SIGUIENTE estado en ese sentido contando desde donde esta; si no,
 * al mas cercano.
 *
 * @param {{altura: number, velocidad: number, alturas: {cerrada: number, medio: number, entera: number}}} p
 * @returns {'cerrada' | 'medio' | 'entera'}
 */
export function estadoAlSoltar({ altura, velocidad, alturas }) {
  const estados = ORDEN.map((nombre) => [nombre, alturas[nombre]]);

  if (Math.abs(velocidad) >= UMBRAL_DE_SACUDIDA) {
    if (velocidad > 0) return (estados.find(([, h]) => h > altura + TOLERANCIA_PX) ?? estados.at(-1))[0];
    return ([...estados].reverse().find(([, h]) => h < altura - TOLERANCIA_PX) ?? estados[0])[0];
  }

  return estados.reduce((mejor, e) => (Math.abs(e[1] - altura) < Math.abs(mejor[1] - altura) ? e : mejor))[0];
}

/**
 * Las alturas de una hoja de ficha, medidas en el documento: `medio` llega hasta el final del
 * bloque `.gps-ficha-medio` (con el relleno de abajo), `entera` hasta el final del contenido sin
 * pasar del techo. La ficha tiene siempre las dos partes dibujadas, asi que arrastrar solo revela.
 */
export function medirAlturas(nodo) {
  const padre = nodo.offsetParent ?? nodo.parentElement;
  const disponible = Math.max(0, (padre?.clientHeight ?? globalThis.innerHeight ?? 700) - MARGEN_SUPERIOR);
  const abajo = Number.parseFloat(globalThis.getComputedStyle?.(nodo)?.paddingBottom) || 0;

  const fin = (el) => (el ? el.offsetTop + el.offsetHeight : 0);
  const contenido = fin(nodo.lastElementChild) + abajo;
  const entera = Math.max(0, Math.min(contenido || disponible, disponible));

  const mitad = fin(nodo.querySelector('.gps-ficha-medio')) + abajo;
  // Ni mas de la entera ni mas de seis de cada diez de la pantalla: a medias tiene que dejar ver el mapa.
  const medio = Math.min(mitad || entera / 2, entera, Math.round(disponible * 0.62));

  return { cerrada: 0, medio, entera };
}

const menosMovimiento = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;

/**
 * Monta el arrastre sobre una hoja. Los eventos van en la hoja y se reparten por
 * delegacion —la ficha se vuelve a dibujar con `innerHTML` y sus hijos cambian—, y solo cuentan
 * si nacen en la manija o en la cabeza, y no en un boton (la cruz es de ella).
 *
 * @param {HTMLElement} nodo
 * @param {object}   [o]
 * @param {Function|object} [o.alturas]    `{cerrada, medio, entera}` o una funcion del nodo; por defecto `medirAlturas`
 * @param {Function} [o.alCambiar]         se llama con el estado al llegar a el (`cerrada`, al terminar de cerrarse)
 * @param {Function} [o.alCerrando]        se llama al EMPEZAR a cerrarse, antes de la animacion (el pin vuelve a su tamano ya)
 * @param {Function} [o.programar]         `(fn, ms)`; por defecto `setTimeout`. Se inyecta en los tests
 * @param {Function} [o.reducirMovimiento] `() => boolean`; por defecto `prefers-reduced-motion`
 * @returns {{abrir: Function, cerrar: Function, soltar: Function, reajustar: Function, desmontar: Function, estado: Function}}
 */
export function montarHojaArrastrable(nodo, {
  alturas = medirAlturas, alCambiar = () => {}, alCerrando = () => {}, programar = (fn, ms) => setTimeout(fn, ms), reducirMovimiento = menosMovimiento
} = {}) {
  const medidas = () => (typeof alturas === 'function' ? alturas(nodo) : alturas);
  const tiempo = (evento) => evento.timeStamp ?? performance.now();

  let estado = 'cerrada';
  let altura = 0;            // la altura que se ve ahora
  let arrancada = false;     // si ya se la dejo fuera de la pantalla para que suba
  let arrastre = null;       // { id, inicio, desde, muestras } mientras hay un dedo encima
  let turno = 0;             // invalida el cierre pendiente cuando pasa otra cosa

  const clases = () => {
    nodo.classList.add('arrastrable');
    nodo.classList.toggle('es-medio', estado === 'medio');
    nodo.classList.toggle('es-entera', estado === 'entera');
  };

  /** Pone la hoja a esta altura, con o sin transicion. */
  function poner(deseada, animar) {
    const { medio, entera } = medidas();
    const a = Math.min(Math.max(deseada, 0), entera);
    const desliza = a <= medio;

    nodo.style.transition = animar && !reducirMovimiento()
      ? /* no-traducir */ `transform ${DURACION_MS}ms ${CURVA}, height ${DURACION_MS}ms ${CURVA}`
      : 'none';
    nodo.style.height = `${desliza ? medio : a}px`;
    nodo.style.transform = `translateY(${desliza ? medio - a : 0}px)`;
    altura = a;
  }

  function llegar(destino) {
    if (destino === 'cerrada') return cerrar();

    turno++;
    poner(medidas()[destino], true);
    estado = destino;
    clases();
    alCambiar(destino);
  }

  function abrir(destino = 'medio') {
    if (!arrancada) {
      // Fuera de la pantalla y sin transicion, para que lo que viene sea una subida y no una aparicion.
      arrancada = true;
      poner(0, false);
      void nodo.offsetHeight;
    }

    llegar(destino === 'entera' ? 'entera' : 'medio');
  }

  function cerrar() {
    const mio = ++turno;
    alCerrando();
    poner(0, true);
    estado = 'cerrada';
    clases();

    if (reducirMovimiento()) { alCambiar('cerrada'); return; }

    // El cierre se avisa al terminar la animacion; si mientras tanto se abrio otra ficha, ya no vale.
    programar(() => { if (turno === mio) alCambiar('cerrada'); }, DURACION_MS);
  }

  /** La velocidad del dedo en px/ms, positiva hacia arriba, sobre lo ultimo que se movio. */
  function velocidadDelDedo() {
    const { muestras } = arrastre;
    const ultima = muestras.at(-1);
    const vieja = muestras.find((m) => m.t >= ultima.t - VENTANA_DE_VELOCIDAD_MS) ?? ultima;
    const dt = ultima.t - vieja.t;
    return dt > 0 ? (vieja.y - ultima.y) / dt : 0;
  }

  function terminar(cancelado) {
    if (!arrastre) return;

    const velocidad = cancelado ? 0 : velocidadDelDedo();
    const { id } = arrastre;
    arrastre = null;

    nodo.classList.remove('arrastrando');
    try { nodo.releasePointerCapture?.(id); } catch { /* ya no la tenia */ }

    llegar(estadoAlSoltar({ altura, velocidad, alturas: medidas() }));
  }

  function alBajar(evento) {
    const blanco = evento.target;
    if (!blanco?.closest || estado === 'cerrada' || arrastre) return;
    if (blanco.closest('[data-accion]')) return;                  // la cruz y los botones son de ellos
    if (!blanco.closest('.gps-manija, .gps-ficha-cabeza')) return; // el contenido scrollea, no arrastra

    // El mapa no tiene que enterarse: es el dedo de la hoja, no un arrastre del mapa.
    evento.stopPropagation?.();

    turno++;
    arrastre = { id: evento.pointerId, inicio: evento.clientY, desde: altura, muestras: [{ t: tiempo(evento), y: evento.clientY }] };
    // Con el dedo encima los movimientos siguen llegando a la hoja aunque salgan de ella; un puntero que ya no existe no es un error.
    try { nodo.setPointerCapture?.(evento.pointerId); } catch { /* sin captura igual funciona: los eventos burbujean */ }
    nodo.classList.add('arrastrando');
    nodo.style.transition = 'none';
  }

  function alMover(evento) {
    if (!arrastre || evento.pointerId !== arrastre.id) return;

    evento.stopPropagation?.();
    evento.preventDefault?.();

    arrastre.muestras.push({ t: tiempo(evento), y: evento.clientY });
    if (arrastre.muestras.length > 8) arrastre.muestras.shift();

    poner(arrastre.desde + (arrastre.inicio - evento.clientY), false);
  }

  const alSoltar = (evento) => { if (arrastre && evento.pointerId === arrastre.id) terminar(false); };
  const alCancelar = (evento) => { if (arrastre && evento.pointerId === arrastre.id) terminar(true); };

  nodo.addEventListener('pointerdown', alBajar);
  nodo.addEventListener('pointermove', alMover);
  nodo.addEventListener('pointerup', alSoltar);
  nodo.addEventListener('pointercancel', alCancelar);

  return {
    abrir,
    cerrar,

    /** Termina el arrastre en curso donde esta, como si se levantara el dedo. */
    soltar: () => terminar(false),

    /** Vuelve a medir y acomoda la hoja en su estado: el contenido cambio de alto. */
    reajustar: () => { if (arrancada && estado !== 'cerrada' && !arrastre) poner(medidas()[estado], false); },

    estado: () => estado,

    /** Saca los oyentes y deja el nodo como estaba, para que otra pantalla use la misma hoja. */
    desmontar() {
      turno++;
      arrastre = null;
      nodo.removeEventListener('pointerdown', alBajar);
      nodo.removeEventListener('pointermove', alMover);
      nodo.removeEventListener('pointerup', alSoltar);
      nodo.removeEventListener('pointercancel', alCancelar);

      for (const propiedad of ['height', 'transform', 'transition']) nodo.style[propiedad] = '';
      for (const clase of ['arrastrable', 'es-medio', 'es-entera', 'arrastrando']) nodo.classList.remove(clase);
    }
  };
}
