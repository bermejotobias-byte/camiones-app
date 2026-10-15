/**
 * La Trivia del camionero (spec 2026-10-07-trivia-del-camionero): el inicio, la
 * partida, el final y "sin ruedas", en una vista con cuatro pantallas.
 *
 * El servidor manda: esta vista pide la pregunta, muestra el reloj, manda la opción
 * tocada y dibuja lo que vuelve. La correcta recién llega con el resultado. El reloj
 * de la pantalla no decide nada: si llega a cero manda -1, y el servidor mide solo.
 *
 * El zócalo se ve en el inicio y en "sin ruedas" y se esconde en la partida y el
 * final, por el evento pantalla-completa, como en los otros juegos. Un solo click en
 * el contenedor atiende todo: el marcado se reemplaza entero y los botones con él.
 */

import { api } from '../api.js';
import { vibrate, VIBRACION } from '../platform.js';
import { toastError, askConfirm } from '../ui.js';
import { relojDelServidor, segundosQueQuedan, fraccionQueQueda, faltaTexto, despuesDe } from '../juegos/trivia/reglas.js';
import {
  pantallaInicio, pantallaSinRuedas, pantallaSinConexion, pantallaPartida, pantallaFin, metaMasCerca
} from '../juegos/trivia/pantallas.js';

export function triviaView(host, { go }) {
  host.className = 'trivia';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pantalla = 'cargando';      // cargando | sin-conexion | inicio | sin-ruedas | partida | fin
  let estado = null;              // TriviaEstadoVista
  let tabla = null;               // TriviaTabla de la semana, para el podio chico
  let pistas = [];                // /api/progress/tracks
  let ruedas = [];
  let proxima = null;             // ms de la próxima rueda, para recargar cuando vuelve
  let partidaId = null;
  let pregunta = null;
  let racha = 0;
  let resultado = null;
  let elegida = null;
  let fin = null;
  let aviso = null;
  let reintentar = null;
  let enviando = false;
  let enVuelo = null;             // el pedido de la partida que está viajando, para encadenarle la salida
  let congelado = { segundos: 0, fraccion: 0 };   // el reloj de cuando se respondió
  let ahora = () => Date.now();
  let vivo = true;

  /** Anota el pedido mientras viaja: si la vista se desmonta, la salida espera a que vuelva. */
  function enviar(pedido) {
    enVuelo = pedido;
    pedido.then(() => {}, () => {}).then(() => { if (enVuelo === pedido) enVuelo = null; });
    return pedido;
  }

  const completa = (activa) =>
    document.dispatchEvent(new CustomEvent('pantalla-completa', { detail: { activa } }));

  function dibujar() {
    if (!vivo) return;
    const t = ahora();
    completa(pantalla === 'partida' || pantalla === 'fin');

    if (pantalla === 'cargando') host.innerHTML = '<div class="tv-cargando" aria-busy="true"></div>';
    else if (pantalla === 'sin-conexion') host.innerHTML = pantallaSinConexion();
    else if (pantalla === 'inicio') host.innerHTML = pantallaInicio({ estado, tabla, meta: metaMasCerca(pistas), ahoraMs: t });
    else if (pantalla === 'sin-ruedas') host.innerHTML = pantallaSinRuedas({ ruedas, ahoraMs: t });
    else if (pantalla === 'partida') {
      host.innerHTML = pantallaPartida({
        pregunta, ruedas, racha, resultado, elegida, aviso, enviando, ahoraMs: t,
        segundos: resultado ? congelado.segundos : segundosQueQuedan(pregunta.venceAt, t),
        fraccion: resultado ? congelado.fraccion : fraccionQueQueda(pregunta.venceAt, t)
      });
    } else host.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: t });
  }

  async function cargarInicio() {
    try {
      const [e, t, p] = await Promise.all([
        api.trivia(),
        api.triviaRanking('semana').catch(() => null),
        api.progressTracks().catch(() => [])
      ]);
      if (!vivo) return;
      estado = e;
      tabla = t;
      pistas = p;
      ruedas = e.ruedas;
      ahora = relojDelServidor(e.ahora);
      proxima = e.proximaRuedaAt ? Date.parse(e.proximaRuedaAt) : null;
      pantalla = e.infladas > 0 ? 'inicio' : 'sin-ruedas';
    } catch {
      if (!vivo) return;
      pantalla = 'sin-conexion';
    }
    dibujar();
  }

  async function jugar() {
    if (enviando) return;
    enviando = true;
    try {
      const r = await enviar(api.triviaEmpezar());
      if (!vivo) return;
      ahora = relojDelServidor(r.ahora);
      ruedas = r.ruedas;
      if (!r.partidaId) {
        proxima = r.proximaRuedaAt ? Date.parse(r.proximaRuedaAt) : null;
        pantalla = 'sin-ruedas';
      } else {
        partidaId = r.partidaId;
        racha = 0;
        fin = null;
        mostrar(r.pregunta);
      }
    } catch {
      toastError('No se pudo empezar la partida. Revisá la conexión y probá de nuevo.');
    } finally {
      enviando = false;
      dibujar();
    }
  }

  function mostrar(p) {
    pregunta = p;
    resultado = null;
    elegida = null;
    aviso = null;
    ahora = relojDelServidor(p.ahora);
    pantalla = 'partida';
  }

  async function responder(opcion) {
    if (enviando || resultado || !pregunta) return;
    enviando = true;
    elegida = opcion >= 0 ? opcion : null;
    aviso = null;
    congelado = { segundos: segundosQueQuedan(pregunta.venceAt, ahora()), fraccion: fraccionQueQueda(pregunta.venceAt, ahora()) };
    dibujar();

    try {
      const r = await enviar(api.triviaResponder(pregunta.id, opcion));
      if (!vivo || pantalla !== 'partida') return;   // la partida ya terminó: la respuesta se descarta
      ahora = relojDelServidor(r.ahora);
      resultado = r;
      ruedas = r.ruedas;
      racha = r.racha;
      fin = r.fin;
      vibrate(r.correcta ? VIBRACION.acierto : VIBRACION.pinchazo);
    } catch {
      // La pregunta no se cuenta mientras tanto: el reintento manda la misma opción, y
      // el servidor decide si llegó a tiempo (spec §7).
      elegida = null;
      aviso = 'La respuesta no llegó. Revisá la conexión.';
      reintentar = () => responder(opcion);
    } finally {
      enviando = false;
      dibujar();
    }
  }

  async function siguiente() {
    if (enviando || !partidaId) return;
    enviando = true;
    try {
      const r = await enviar(api.triviaSiguiente(partidaId));
      if (!vivo || pantalla !== 'partida') return;   // ya se pasó al final o se salió: no se pisa
      if (r.fin) {
        fin = r.fin;
        verFin();
      } else {
        mostrar(r.pregunta);
      }
    } catch {
      aviso = 'No llegó la pregunta que sigue. Revisá la conexión.';
      reintentar = () => { aviso = null; siguiente(); };
    } finally {
      enviando = false;
      dibujar();
    }
  }

  async function salir() {
    // Con un pedido de la partida viajando no se sale: si volviera después de terminar,
    // mostrar() pondría una pregunta nueva sobre una partida cerrada.
    if (enviando) return;
    if (!partidaId) return go('juegos');

    // Con una pregunta en pantalla, salir cuenta como tiempo agotado: se avisa antes.
    if (pregunta && !resultado) {
      const seguro = await askConfirm({
        title: '¿Terminar la partida?',
        message: 'La pregunta que está en pantalla cuenta como no respondida y pincha una rueda.',
        confirmLabel: 'TERMINAR',
        cancelLabel: 'SEGUIR JUGANDO'
      });
      // Con el diálogo abierto el reloj pudo llegar a cero y mandar -1: si la partida ya no es esta, no se sigue.
      if (!seguro || !vivo || enviando || pantalla !== 'partida') return;
    }

    enviando = true;
    try {
      fin = await enviar(api.triviaTerminar(partidaId));
      if (!vivo) return;
      ruedas = fin.ruedas;
      verFin();
    } catch {
      toastError('No se pudo terminar la partida. Revisá la conexión.');
    } finally {
      enviando = false;
      dibujar();
    }
  }

  /** El final. Las metas se vuelven a pedir: la partida pudo haber completado un escalón. */
  function verFin() {
    pantalla = 'fin';
    pregunta = null;
    resultado = null;
    if (fin?.ruedas) ruedas = fin.ruedas;
    if (fin?.ahora) ahora = relojDelServidor(fin.ahora);
    dibujar();
    api.progressTracks()
      .then((p) => { if (vivo && pantalla === 'fin') { pistas = p; actualizarMeta(); } })
      .catch(() => {});
  }

  /**
   * Cuando llegan las metas se cambia SOLO su tarjeta: redibujar el final entero haría que
   * el confeti caiga de nuevo y que el scroll vuelva arriba si el usuario ya estaba leyendo.
   */
  function actualizarMeta() {
    const molde = document.createElement('template');
    molde.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: ahora() });
    const nueva = molde.content.querySelector('.tv-meta-fin');
    const actual = host.querySelector('.tv-meta-fin');
    if (actual && nueva) actual.replaceWith(nueva);
    else if (actual) actual.remove();
    else if (nueva) host.querySelector('.tv-fin-botones')?.before(nueva);
  }

  async function alTocar(ev) {
    const opcion = ev.target.closest('[data-opcion]');
    if (opcion && !opcion.disabled) return responder(Number(opcion.dataset.opcion));

    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const accion = boton.dataset.accion;
    if (accion === 'volver') go('juegos');
    else if (accion === 'jugar') jugar();
    else if (accion === 'ranking') go('trivia-ranking');
    else if (accion === 'metas') go('trivia-metas');
    else if (accion === 'recargar') { pantalla = 'cargando'; dibujar(); cargarInicio(); }
    else if (accion === 'inicio') { pantalla = 'cargando'; dibujar(); cargarInicio(); }
    else if (accion === 'salir') salir();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'reintentar') reintentar?.();
    else if (accion === 'fin') verFin();
  }

  /** Cuatro veces por segundo: el reloj de la pregunta y los relojes de las ruedas. */
  function latido() {
    const t = ahora();

    if (pantalla === 'partida' && pregunta && !resultado) {
      const reloj = host.querySelector('.tv-reloj');
      if (reloj) reloj.textContent = `${segundosQueQuedan(pregunta.venceAt, t)}”`;
      const barra = host.querySelector('.tv-tiempo i');
      if (barra) barra.style.width = `${Math.round(fraccionQueQueda(pregunta.venceAt, t) * 100)}%`;

      // Se acabó el tiempo: se avisa con -1. Si una respuesta no llegó, no se pisa:
      // el reintento manda la opción que se tocó y el servidor decide si llegó a tiempo.
      if (segundosQueQuedan(pregunta.venceAt, t) === 0 && !enviando && !aviso) responder(-1);
    }

    for (const nodo of host.querySelectorAll('[data-falta]')) {
      nodo.textContent = faltaTexto(Date.parse(nodo.dataset.falta) - t);
    }

    // Una rueda que volvió mientras se mira el inicio o "sin ruedas": se vuelve a pedir.
    if ((pantalla === 'inicio' || pantalla === 'sin-ruedas') && proxima && t >= proxima && !enviando) {
      proxima = null;
      cargarInicio();
    }
  }

  host.addEventListener('click', alTocar);
  const reloj = setInterval(latido, 250);

  dibujar();
  cargarInicio();

  return () => {
    vivo = false;
    clearInterval(reloj);
    host.removeEventListener('click', alTocar);
    // Con una respuesta o un SIGUIENTE viajando, la cruz espera a que vuelva (bien o mal):
    // en paralelo, el servidor podía pagar y pinchar la misma pregunta.
    if (partidaId && pantalla === 'partida' && !fin) {
      const id = partidaId;
      Promise.resolve(despuesDe(enVuelo, () => api.triviaTerminar(id))).catch(() => {});
    }
    completa(false);
  };
}
