/**
 * Jugar el duelo de la Trivia (spec 2026-10-24-lo-social-parte-2 §7): las 10 preguntas del duelo,
 * una por una, con la misma pantalla de una partida —el reloj de 30 segundos, el casillero para
 * escribir, las opciones a pedido— pero **sin ruedas, sin racha y sin pistas** (el cupo de pistas
 * es diario: uno podría llegar con tres y el otro con ninguna).
 *
 * El servidor manda, como en una partida: da la pregunta, mide el tiempo, decide y paga. La correcta
 * viaja recién con el resultado (AD-57) y las opciones recién cuando se piden (AD-58). Una pregunta
 * se contesta UNA vez (token de concurrencia del lado del servidor); de este lado, mientras un pedido
 * viaja ninguno otro sale.
 *
 * Dos cosas que ya costaron tiempo en la trivia de siempre y valen acá:
 *  - **El casillero no se redibuja mientras se escribe**: una redibujada cierra el teclado de Android
 *    y pierde lo escrito. Lo escrito se guarda sin redibujar y sólo se prende o apaga ENVIAR.
 *  - **La cruz espera al pedido que está viajando.** No manda nada propio —un duelo no se termina—,
 *    pero salir con una respuesta en vuelo la dejaría sin confirmar en pantalla: se espera a que
 *    vuelva (bien o mal) y recién después se sale.
 *
 * Es un controlador sin estado compartido: la vista del duelo lo arma sobre el anfitrión, le pasa lo
 * que tiene que avisar (`alTerminar`, `alSalir`, `alCerrado`) y lo suelta con `destruir()`.
 */

import { vibrate, VIBRACION } from '../platform.js';
import {
  relojDelServidor, segundosQueQuedan, fraccionQueQueda, totalDe, despuesDe, categoriaDe
} from '../juegos/trivia/reglas.js';
import { pantallaPartida } from '../juegos/trivia/pantallas.js';

const CARGANDO = '<div class="tv-cargando" aria-busy="true"></div>';

/**
 * - `api`: el cliente (`dueloSiguiente`, `dueloResponder`, `dueloEscribir`, `dueloOpciones`, `trivia`).
 * - `alTerminar()`: contestaste las diez; la vista pide el duelo de nuevo y muestra lo que corresponda.
 * - `alCerrado()`: el servidor dijo que el duelo ya no está abierto (rechazado, cancelado, vencido).
 * - `alSalir()`: la cruz, después de confirmar y de esperar al pedido que viaja.
 * - `confirmar(opciones)`: el diálogo de la app (`askConfirm`); resuelve verdadero o falso.
 */
export function jugarTrivia(host, { duelo, api, alTerminar, alSalir, alCerrado, confirmar }) {
  let vivo = true;
  let categorias = [];
  let pregunta = null;
  let resultado = null;
  let elegida = null;
  let texto = '';
  let aviso = null;
  let reintentar = null;
  let enviando = false;
  let enVuelo = null;             // el pedido que está viajando, para encadenarle la salida
  let congelado = { segundos: 0, fraccion: 0 };
  let ahora = () => Date.now();

  /** Guarda el pedido que viaja y lo suelta cuando termina, bien o mal. */
  function enviar(pedido) {
    enVuelo = pedido;
    pedido.then(() => {}, () => {}).then(() => { if (enVuelo === pedido) enVuelo = null; });
    return pedido;
  }

  const cerrada = (error) => error?.problem?.motivo === 'cerrada' || error?.status === 404;

  function dibujar() {
    if (!vivo) return;
    if (!pregunta) {
      host.innerHTML = CARGANDO;
      return;
    }

    const t = ahora();
    const escribiendo = globalThis.document?.activeElement?.id === 'tv-texto';

    host.innerHTML = pantallaPartida({
      pregunta,
      categoria: categoriaDe(categorias, pregunta.categoria),
      resultado,
      elegida,
      texto,
      aviso,
      enviando,
      ahoraMs: t,
      duelo: true,
      segundos: resultado ? congelado.segundos : segundosQueQuedan(pregunta.venceAt, t),
      fraccion: resultado ? congelado.fraccion : fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta))
    });

    // Una redibujada no le saca el teclado a quien estaba escribiendo.
    const campo = host.querySelector?.('#tv-texto');
    if (campo && escribiendo && !campo.disabled) {
      campo.focus?.();
      campo.setSelectionRange?.(texto.length, texto.length);
    }
  }

  function mostrar(p) {
    pregunta = p;
    resultado = null;
    elegida = null;
    aviso = null;
    texto = '';
    ahora = relojDelServidor(p.ahora);
  }

  function congelar() {
    const t = ahora();
    congelado = {
      segundos: segundosQueQuedan(pregunta.venceAt, t),
      fraccion: fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta))
    };
  }

  /* -------------------------------------------------------------- pedidos */

  /** Pide la pregunta que sigue; sin ninguna (204) es que ya contestaste las diez. */
  async function siguiente() {
    if (enviando) return;
    enviando = true;
    try {
      const p = await enviar(api.dueloSiguiente(duelo.id));
      if (!vivo) return;
      if (p === null) {
        alTerminar();
        return;
      }
      mostrar(p);
    } catch (error) {
      if (!vivo) return;
      if (cerrada(error)) {
        alCerrado();
        return;
      }
      aviso = 'No llegó la pregunta que sigue. Revisá la conexión.';
      reintentar = () => { aviso = null; siguiente(); };
    } finally {
      enviando = false;
      dibujar();
    }
  }

  /** Manda la respuesta (tocada, escrita o -1 por tiempo) y dibuja lo que vuelve. */
  async function contestar(pedido, opcion = null) {
    if (enviando || resultado || !pregunta) return;
    enviando = true;
    elegida = opcion !== null && opcion >= 0 ? opcion : null;
    aviso = null;
    congelar();
    dibujar();

    try {
      const r = await enviar(pedido());
      if (!vivo) return;
      ahora = relojDelServidor(r.ahora);
      // La pantalla de la partida lee `fin` (último botón) y `racha`: un duelo cierra con `terminaste` y no tiene racha.
      resultado = { ...r, fin: Boolean(r.terminaste), racha: 0 };
      vibrate(r.correcta ? VIBRACION.acierto : VIBRACION.pinchazo);
    } catch (error) {
      if (!vivo) return;
      elegida = null;
      if (cerrada(error)) {
        alCerrado();
        return;
      }
      if (error?.status === 400) {
        // El servidor no la tomó así (se pidieron las opciones en el medio): se vuelve a pedir como está.
        aviso = 'Esa respuesta no se pudo mandar así.';
        reintentar = () => { aviso = null; siguiente(); };
      } else {
        // La pregunta no se cuenta mientras tanto: el reintento manda lo mismo y el servidor decide si llegó a tiempo.
        aviso = 'La respuesta no llegó. Revisá la conexión.';
        reintentar = () => contestar(pedido, opcion);
      }
    } finally {
      enviando = false;
      dibujar();
    }
  }

  const responder = (opcion) => contestar(() => api.dueloResponder(pregunta.id, opcion), opcion);

  function escribir() {
    if (!texto.trim() || !pregunta) return;
    const id = pregunta.id;
    const lo = texto;
    contestar(() => api.dueloEscribir(id, lo));
  }

  async function pedirOpciones() {
    if (enviando || resultado || !pregunta || pregunta.opciones) return;
    enviando = true;
    aviso = null;
    dibujar();

    try {
      const r = await enviar(api.dueloOpciones(pregunta.id));
      if (!vivo) return;
      pregunta = { ...pregunta, opciones: r.opciones, venceAt: r.venceAt };
      ahora = relojDelServidor(r.ahora);
    } catch (error) {
      if (!vivo) return;
      if (error?.problem?.motivo === 'cerrada') {
        // El servidor contestó: la pregunta ya se cerró. Culpar a la red mandaría a revisar una conexión que está bien.
        aviso = 'Se terminó el tiempo de esta pregunta.';
        reintentar = () => { aviso = null; siguiente(); };
      } else if (error?.status === 404) {
        alCerrado();
        return;
      } else {
        aviso = 'No llegaron las opciones. Revisá la conexión.';
        reintentar = pedirOpciones;
      }
    } finally {
      enviando = false;
      dibujar();
    }
  }

  /**
   * La cruz. Con una pregunta en pantalla avisa que sigue corriendo; con un pedido viajando espera a
   * que vuelva. No manda nada propio: un duelo no se termina saliendo.
   */
  async function salir() {
    // Con la respuesta ya en camino no hay nada que avisar: la pregunta se está contestando.
    if (pregunta && !resultado && !enviando) {
      const seguro = await confirmar({
        title: '¿Salir del duelo?',
        message: 'La pregunta que está en pantalla sigue corriendo: si no la contestás a tiempo, vale cero. Podés volver y seguir con las que faltan.',
        confirmLabel: 'SALIR',
        cancelLabel: 'SEGUIR JUGANDO'
      });
      if (!seguro || !vivo) return;
    }

    await despuesDe(enVuelo, () => null);
    if (vivo) alSalir();
  }

  /* -------------------------------------------------------------- los toques */

  function alTocar(ev) {
    const opcion = ev.target.closest('[data-opcion]');
    if (opcion && !opcion.disabled) return responder(Number(opcion.dataset.opcion));

    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return undefined;

    const accion = boton.dataset.accion;
    if (accion === 'salir') salir();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'reintentar') reintentar?.();
    else if (accion === 'fin') alTerminar();
    else if (accion === 'enviar') escribir();
    else if (accion === 'opciones') pedirOpciones();
    return undefined;
  }

  /** Lo escrito se guarda sin redibujar: sólo se prende o se apaga ENVIAR. */
  function alEscribir(ev) {
    if (ev.target.id !== 'tv-texto') return;
    texto = ev.target.value;
    const boton = host.querySelector?.('[data-accion="enviar"]');
    if (boton) boton.disabled = !texto.trim() || enviando || Boolean(aviso);
  }

  function alTeclear(ev) {
    if (ev.target.id === 'tv-texto' && ev.key === 'Enter') {
      ev.preventDefault();
      escribir();
    }
  }

  /** Cuatro veces por segundo: el reloj de la pregunta. Al llegar a cero se avisa con -1. */
  function latido() {
    if (!pregunta || resultado) return;
    const t = ahora();
    const reloj = host.querySelector?.('.tv-reloj');
    if (reloj) reloj.textContent = `${segundosQueQuedan(pregunta.venceAt, t)}”`;
    const barra = host.querySelector?.('.tv-tiempo i');
    if (barra) barra.style.width = `${Math.round(fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta)) * 100)}%`;

    if (segundosQueQuedan(pregunta.venceAt, t) === 0 && !enviando && !aviso) responder(-1);
  }

  host.addEventListener('click', alTocar);
  host.addEventListener('input', alEscribir);
  host.addEventListener('keydown', alTeclear);
  const reloj = setInterval(latido, 250);

  dibujar();
  // El color y el ícono de cada categoría salen del estado de la trivia; si no llega, la franja es neutra.
  api.trivia?.().then((estado) => {
    if (!vivo) return;
    categorias = estado?.categorias ?? [];
    if (pregunta) dibujar();
  }).catch(() => {});
  siguiente();

  return {
    /** Suelta el controlador: nada queda vivo ni escuchando, y lo que llegue después no se dibuja. */
    destruir() {
      vivo = false;
      clearInterval(reloj);
      host.removeEventListener('click', alTocar);
      host.removeEventListener('input', alEscribir);
      host.removeEventListener('keydown', alTeclear);
    }
  };
}
