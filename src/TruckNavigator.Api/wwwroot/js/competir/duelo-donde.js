/**
 * Jugar el duelo de ¿DÓNDE ESTOY? (spec 2026-10-24-lo-social-parte-2 §7): las 5 fotos del duelo, una
 * por una, con las mismas pantallas del día —el visor 360, el mapa de la provincia, la ruta y el
 * pin, sin reloj— pero con el progreso del duelo (FOTO n DE 5, EXP DEL DUELO) y al final el resultado
 * del duelo en lugar del final del día.
 *
 * El servidor manda: da la foto n sólo si contestaste la n-1 (la n+1 es 404 hasta entonces), pega el
 * pin a la ruta más cercana, decide y paga una vez. Antes de contestar no viaja ni la ruta ni el
 * lugar (AD-59). La imagen se baja con la sesión y Pannellum recibe un blob; los 15 MB del mapa de
 * cada provincia se piden a la base del backend (`juegos/donde/datos.js`).
 *
 * Lo que ya costó tiempo en el día y vale acá:
 *  - El mapa vive DEBAJO de lo que se dibuja encima (`[data-encima]`): elegir una ruta, el aviso o el
 *    resultado cambian sólo eso, y MapLibre no pierde su contenedor.
 *  - Salir no pierde nada: no hay reloj ni ruedas. La cruz espera al pedido que viaja y sale.
 *
 * Es un controlador sin estado compartido: la vista del duelo lo arma, le pasa lo que tiene que
 * avisar y lo suelta con `destruir()`. Las piezas pesadas (visor, mapa, imagen) son `deps`, para
 * probarlo sin navegador; por omisión son las de verdad.
 */

import { isNative, vibrate } from '../platform.js';
import { escapeHtml as e } from '../ui.js';
import { cargarImagen, crearVisor } from '../juegos/donde/visor.js';
import { crearMapa, mostrarResultado, margenDelResultado } from '../juegos/donde/mapa.js';
import { mapaDe, recuadroDe } from '../juegos/donde/datos.js';
import { pantallaFoto, chromeDelMapa, hojaResultado, tiraDeLaBrujula, AYUDA_MS } from '../juegos/donde/pantallas.js';
import { despuesDe } from '../juegos/trivia/reglas.js';

const CARGANDO = '<div class="dd-cargando" aria-busy="true"></div>';

/** El código del 400 cuando el pin no quedó sobre ninguna ruta (DondeRechazo.Lejos). */
const LEJOS_DE_TODA_RUTA = 'lejos';

const porDefecto = {
  cargarImagen, crearVisor, crearMapa, mostrarResultado, margenDelResultado, mapaDe, recuadroDe,
  vibrar: vibrate,
  // Los enlaces de afuera sólo en el navegador: la cáscara Android no maneja urls externas.
  enlaces: !isNative
};

/**
 * - `api`: el cliente (`dueloFoto`, `dueloContestar`, `dueloResultado`).
 * - `alTerminar()`: contestaste las cinco; la vista pide el duelo de nuevo y muestra lo que corresponda.
 * - `alCerrado()`: el servidor dijo que esa foto no se puede (duelo cerrado, fuera de orden): se vuelve a pedir el duelo.
 * - `alSalir()`: la cruz, después de esperar al pedido que viaja.
 */
export function jugarFotos(host, { duelo, api, alTerminar, alSalir, alCerrado, deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const total = duelo.total;

  let vivo = true;
  let pantalla = 'cargando';      // cargando | falla | foto | mapa | resultado
  const fotos = Array.from({ length: total }, (_, i) => ({ orden: i + 1, contestada: false, acerto: null }));
  let expDelDuelo = 0;
  let foto = null;                // la foto en pantalla
  let visor = null;
  let control = null;             // el mapa de la provincia, una vez armado
  let armandoMapa = false;
  let pegado = null;              // { ref, punto, px }: la ruta elegida y el pin pegado
  let resultado = null;
  let aviso = null;
  let enviando = false;
  let enVuelo = null;             // el pedido que viaja, para encadenarle la salida
  let descarga = null;            // el AbortController de la imagen que está bajando
  let ayuda = null;               // el temporizador que esconde "Arrastrá para mirar alrededor"
  let turno = 0;                  // uno por foto: descarta lo que llega tarde
  let falla = null;               // { texto, reintentar }

  /** Guarda el pedido que viaja y lo suelta cuando termina, bien o mal. */
  function enviar(pedido) {
    enVuelo = pedido;
    pedido.then(() => {}, () => {}).then(() => { if (enVuelo === pedido) enVuelo = null; });
    return pedido;
  }

  const pendiente = () => fotos.find((f) => !f.contestada)?.orden ?? null;

  /* -------------------------------------------------------------- dibujar */

  function dibujar() {
    if (!vivo) return;
    if (pantalla === 'cargando') host.innerHTML = CARGANDO;
    else if (pantalla === 'falla') {
      host.innerHTML = `
        <div class="dd-falla">
          <p class="dd-falla-texto">${e(falla.texto)}</p>
          <button type="button" class="dd-btn dd-celeste" data-accion="reintentar">REINTENTAR</button>
          <button type="button" class="dd-btn dd-borde" data-accion="salir">VOLVER AL DUELO</button>
        </div>`;
    }
  }

  /** La foto y, debajo de lo de encima, el lugar del mapa. Una vez por foto. */
  function marco() {
    host.innerHTML = `
      <div class="dd-capa dd-capa-foto">${pantallaFoto({ foto, estado: { fotos, expHoy: expDelDuelo }, etiquetaExp: 'EXP DEL DUELO' })}</div>
      <div class="dd-capa dd-capa-mapa es-oculta">
        <div class="dd-mapa" data-mapa></div>
        <div class="dd-encima" data-encima></div>
      </div>`;
  }

  function mostrarCapas() {
    host.querySelector('.dd-capa-mapa')?.classList.toggle('es-oculta', pantalla !== 'mapa' && pantalla !== 'resultado');
    // El latido del visor (un requestAnimationFrame) sólo corre con la foto a la vista.
    if (pantalla === 'foto') visor?.reanudar();
    else visor?.pausar();
  }

  /** Lo de encima del mapa: la elección con CONFIRMAR, o el resultado. */
  function dibujarEncima() {
    const lugar = host.querySelector('[data-encima]');
    if (!lugar) return;
    if (pantalla === 'resultado') {
      lugar.innerHTML = `
        <div class="dd-vidrio dd-resultado-foto">FOTO ${resultado.orden} DE ${total}</div>
        ${hojaResultado(resultado, { ultima: !pendiente(), enlaces: d.enlaces, textoUltima: 'VER EL RESULTADO' })}`;
      return;
    }
    lugar.innerHTML = chromeDelMapa({ elegida: pegado?.ref ?? null })
      + (aviso ? `<div class="dd-aviso" role="status">${e(aviso)}</div>` : '');
    if (enviando) {
      const boton = lugar.querySelector('[data-accion="confirmar"]');
      if (boton) boton.disabled = true;
    }
  }

  function mostrarFalla(texto, reintentar) {
    falla = { texto, reintentar };
    pantalla = 'falla';
    dibujar();
  }

  /* -------------------------------------------------------------- la foto */

  function esconderAyuda() {
    cancelarAyuda();
    host.querySelector('.dd-ayuda')?.classList.add('es-apagada');
  }

  function programarAyuda() {
    cancelarAyuda();
    ayuda = setTimeout(esconderAyuda, AYUDA_MS);
  }

  function cancelarAyuda() {
    if (ayuda === null) return;
    clearTimeout(ayuda);
    ayuda = null;
  }

  /** Suelta la foto en pantalla: la descarga, el visor y el mapa. */
  function soltarFoto() {
    cancelarAyuda();
    descarga?.abort();
    descarga = null;
    visor?.destruir();
    visor = null;
    control?.destruir();
    control = null;
    armandoMapa = false;
    foto = null;
    pegado = null;
    resultado = null;
    aviso = null;
  }

  /**
   * Arranca el duelo en la foto que sigue. Si ya empezó, se pregunta cuáles están contestadas: la que
   * da 404 en `resultado` es la que sigue. Con las cinco contestadas, es el final.
   */
  async function iniciar() {
    const mio = ++turno;
    let orden = 1;

    if (duelo.vos.empezo) {
      for (; orden <= total; orden++) {
        let r;
        try {
          r = await enviar(api.dueloResultado(duelo.id, orden));
        } catch (error) {
          if (!vivo || mio !== turno) return;
          if (error?.status === 404) break;
          mostrarFalla('No se pudo cargar el duelo. Revisá la conexión.', iniciar);
          return;
        }
        if (!vivo || mio !== turno) return;
        fotos[orden - 1] = { orden, contestada: true, acerto: r.acerto };
        expDelDuelo += r.exp ?? 0;
      }
    }

    if (orden > total) {
      alTerminar();
      return;
    }
    abrirFoto(orden);
  }

  async function abrirFoto(orden) {
    const mio = ++turno;
    soltarFoto();
    pantalla = 'cargando';
    dibujar();

    let nueva;
    let blob;
    try {
      nueva = await enviar(api.dueloFoto(duelo.id, orden));
      if (!vivo || mio !== turno) return;
      // El mapa de la provincia se adelanta: al tocar ¿QUÉ RUTA ES? ya está.
      d.mapaDe(nueva.provincia).catch(() => {});
      descarga = new AbortController();
      blob = await d.cargarImagen(nueva.imagen, { signal: descarga.signal });
    } catch (error) {
      if (!vivo || mio !== turno) return;
      descarga = null;
      // Un 404 es que el servidor no la da (el duelo se cerró, o no es la que sigue): se vuelve a pedir el duelo.
      if (error?.status === 404) alCerrado();
      else mostrarFalla('No llegó la foto. Revisá la conexión.', () => abrirFoto(orden));
      return;
    }
    descarga = null;
    if (!vivo || mio !== turno) {
      URL.revokeObjectURL(blob);
      return;
    }

    foto = nueva;
    pantalla = 'foto';
    marco();
    const tira = host.querySelector('[data-tira]');
    programarAyuda();
    let avisos = 0;
    try {
      visor = d.crearVisor(host.querySelector('[data-visor]'), blob, foto.vista, {
        alRumbo: (grados) => {
          if (tira) tira.innerHTML = tiraDeLaBrujula(grados);
          // El primer aviso es el rumbo de partida; los que siguen son un giro del usuario.
          if (avisos++ > 0) esconderAyuda();
        }
      });
    } catch (error) {
      // crearVisor ya liberó el blob.
      console.warn('[Duelo] visor:', error);
      mostrarFalla('No se pudo mostrar la foto.', () => abrirFoto(orden));
    }
  }

  /* -------------------------------------------------------------- el mapa */

  async function abrirMapa() {
    if (!foto || pantalla !== 'foto') return;
    pantalla = 'mapa';
    aviso = null;
    mostrarCapas();
    dibujarEncima();
    if (control || armandoMapa) return;

    armandoMapa = true;
    const deEstaFoto = foto;
    try {
      const [geojson, bbox] = await Promise.all([d.mapaDe(deEstaFoto.provincia), d.recuadroDe(deEstaFoto.provincia)]);
      if (!vivo || foto !== deEstaFoto) return;
      control = d.crearMapa(host.querySelector('[data-mapa]'), geojson, { alTocar: elegir, bbox, vibrar: d.vibrar, enlaces: d.enlaces });
      if (pegado) control.fijar(pegado);
    } catch (error) {
      if (!vivo || foto !== deEstaFoto) return;
      console.warn('[Duelo] mapa:', error);
      // Volver a la foto y tocar ¿QUÉ RUTA ES? lo vuelve a pedir.
      aviso = 'No llegó el mapa. Revisá la conexión.';
      if (pantalla === 'mapa') dibujarEncima();
    } finally {
      if (foto === deEstaFoto) armandoMapa = false;
    }
  }

  function elegir(nuevo) {
    if (pantalla !== 'mapa' || enviando) return;
    pegado = nuevo;
    aviso = null;
    dibujarEncima();
  }

  function volverAFoto() {
    if (pantalla !== 'mapa' || enviando) return;
    pantalla = 'foto';
    mostrarCapas();
  }

  async function confirmar() {
    if (enviando || !pegado || pantalla !== 'mapa') return;
    enviando = true;
    // Lo que se ve es lo que se manda: mientras viaja, el mapa no acepta toques.
    control?.pausar();
    aviso = null;
    dibujarEncima();
    const deEstaFoto = foto;
    const { punto } = pegado;
    let encuadre = null;

    try {
      const r = await enviar(api.dueloContestar(duelo.id, foto.orden, punto.lat, punto.lon));
      if (!vivo || foto !== deEstaFoto) return;
      resultado = r;
      fotos[r.orden - 1] = { orden: r.orden, contestada: true, acerto: r.acerto };
      expDelDuelo += r.exp ?? 0;
      pantalla = 'resultado';
      encuadre = { rutas: r.rutas, pin: r.pinPegado, foto: r.punto };
    } catch (error) {
      if (!vivo || foto !== deEstaFoto) return;
      const codigo = error?.problem?.codigo;
      if (error?.status === 400 && codigo === LEJOS_DE_TODA_RUTA) {
        // El mapa sigue abierto: que toque de nuevo, esta vez sobre una ruta.
        aviso = 'Tocá sobre una ruta.';
        pegado = null;
        control?.fijar(null);
      } else if (error?.status === 400 || error?.status === 404) {
        // El servidor no la toma (el duelo se cerró, o ya no es la que sigue): manda lo que diga él.
        alCerrado();
        return;
      } else {
        aviso = 'La respuesta no llegó. Revisá la conexión.';
        // CONFIRMAR reintenta el mismo pin: que el mapa muestre ese.
        control?.fijar(pegado);
      }
    } finally {
      enviando = false;
      control?.reanudar();
    }
    if (!vivo || foto !== deEstaFoto) return;
    mostrarCapas();
    dibujarEncima();
    // Con la hoja ya dibujada se mide qué tapan ella y el chip de arriba (el safe-top, un parador).
    if (encuadre && control) d.mostrarResultado(control, { ...encuadre, margen: margenMedido() });
  }

  /** El padding del encuadre del resultado, con lo que miden el mapa, el chip y la hoja. */
  function margenMedido() {
    const rect = (selector) => host.querySelector(selector)?.getBoundingClientRect?.() ?? null;
    return d.margenDelResultado({ contenedor: rect('[data-mapa]'), chip: rect('.dd-resultado-foto'), hoja: rect('.dd-hoja') });
  }

  function siguiente() {
    if (pantalla !== 'resultado') return;
    const orden = pendiente();
    if (orden) abrirFoto(orden);
    else alTerminar();
  }

  /** La cruz: sin reloj ni ruedas no se pierde nada; con un pedido viajando se espera a que vuelva. */
  async function salir() {
    await despuesDe(enVuelo, () => null);
    if (vivo) alSalir();
  }

  /* -------------------------------------------------------------- los toques */

  function alTocar(ev) {
    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const accion = boton.dataset.accion;
    if (accion === 'salir') salir();
    else if (accion === 'mapa') abrirMapa();
    else if (accion === 'foto') volverAFoto();
    else if (accion === 'zoom-mas') control?.zoomMas();
    else if (accion === 'zoom-menos') control?.zoomMenos();
    else if (accion === 'confirmar') confirmar();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'reintentar') falla?.reintentar();
  }

  host.addEventListener('click', alTocar);
  dibujar();
  iniciar();

  return {
    /** Suelta el controlador: ni el visor, ni el mapa, ni la descarga, ni un temporizador quedan vivos. */
    destruir() {
      vivo = false;
      turno++;
      host.removeEventListener('click', alTocar);
      soltarFoto();
    }
  };
}
