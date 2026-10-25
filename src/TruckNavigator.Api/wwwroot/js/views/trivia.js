/**
 * La Trivia del camionero (spec 2026-10-07 y su v2, 2026-10-15): la partida, el final y
 * "sin ruedas". No hay inicio: la tarjeta de Juegos elige la dificultad y las categorías y
 * entra, y esta vista arranca la partida con esa elección. Sin ella (atrás del navegador,
 * recargar) no arranca nunca: vuelve a Juegos.
 *
 * El servidor manda: esta vista pide la pregunta, muestra el reloj, manda lo escrito o la
 * opción tocada y dibuja lo que vuelve. Toda pregunta se escribe primero y llega sin opciones;
 * se piden aparte. Pistas y opciones se excluyen (16/10/2026). La correcta recién llega con el
 * resultado.
 *
 * El casillero no se redibuja mientras se escribe: la pista cambia sólo su lugar y su botón,
 * y una redibujada entera devuelve el foco al casillero. Si no, el teclado de Android se
 * cierra y se pierde lo escrito.
 */

import { api } from '../api.js';
import { rutaA } from '../enrutar.js';
import { vibrate, VIBRACION } from '../platform.js';
import { toastError, askConfirm } from '../ui.js';
import {
  relojDelServidor, segundosQueQuedan, fraccionQueQueda, totalDe, faltaTexto, despuesDe, categoriaDe
} from '../juegos/trivia/reglas.js';
import {
  pantallaSinRuedas, pantallaSinConexion, pantallaPartida, pantallaFin, metaMasCerca,
  globoDePista, globoSinPista, botonDePista
} from '../juegos/trivia/pantallas.js';
import { tomarEleccion, abrirAlVolver } from '../juegos/trivia/eleccion.js';
import { avisoDeLiga } from '../competir/pantallas.js';

const CARGANDO = '<div class="tv-cargando" aria-busy="true"></div>';

export function triviaView(host, { go }) {
  host.className = 'trivia';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pantalla = 'cargando';      // cargando | sin-conexion | sin-ruedas | partida | fin
  let categorias = [];            // las del banco, para la franja de cada pregunta
  let pistas = [];                // /api/progress/tracks, para la meta del final
  let ruedas = [];
  let proxima = null;             // ms de la próxima rueda, para recargar cuando vuelve
  const eleccion = tomarEleccion(); // la que mandó la tarjeta de Juegos: sin ella no hubo toque
  let partidaId = null;
  let pregunta = null;
  let racha = 0;
  let resultado = null;
  let elegida = null;
  let texto = '';                 // lo escrito en el casillero
  let pista = null;               // lo que dice el mono: { numero, texto } o { motivo }
  let fin = null;
  let vecinos = null;             // la liga de la semana (/api/juegos/trivia/liga), para los vecinos del aviso del final
  let aviso = null;
  let reintentar = null;
  let enviando = false;
  let pidiendoPista = false;
  let enVuelo = null;             // el pedido de la partida que está viajando, para encadenarle la salida
  let congelado = { segundos: 0, fraccion: 0 };
  let ahora = () => Date.now();
  let vivo = true;

  function enviar(pedido) {
    enVuelo = pedido;
    pedido.then(() => {}, () => {}).then(() => { if (enVuelo === pedido) enVuelo = null; });
    return pedido;
  }

  const completa = (activa) =>
    document.dispatchEvent(new CustomEvent('pantalla-completa', { detail: { activa } }));

  const volverAJuegos = () => {
    abrirAlVolver('trivia');
    go('juegos');
  };

  function dibujar() {
    if (!vivo) return;
    const t = ahora();
    completa(pantalla === 'partida' || pantalla === 'fin');
    const escribiendo = document.activeElement?.id === 'tv-texto';

    if (pantalla === 'cargando') host.innerHTML = CARGANDO;
    else if (pantalla === 'sin-conexion') host.innerHTML = pantallaSinConexion();
    else if (pantalla === 'sin-ruedas') host.innerHTML = pantallaSinRuedas({ ruedas, ahoraMs: t });
    else if (pantalla === 'partida') {
      host.innerHTML = pantallaPartida({
        pregunta, categoria: categoriaDe(categorias, pregunta.categoria), ruedas, racha, resultado, elegida,
        texto, pista, aviso, enviando, ahoraMs: t,
        segundos: resultado ? congelado.segundos : segundosQueQuedan(pregunta.venceAt, t),
        fraccion: resultado ? congelado.fraccion : fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta))
      });
      // Una redibujada no le saca el teclado a quien estaba escribiendo.
      const campo = host.querySelector('#tv-texto');
      if (campo && escribiendo && !campo.disabled) {
        campo.focus();
        campo.setSelectionRange(texto.length, texto.length);
      }
    } else host.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: t, vecinos });
  }

  /**
   * La pista cambia SOLO su lugar, su botón y el de OPCIONES (con una pista dada se apaga): el
   * casillero no se toca y el teclado sigue abierto.
   */
  function dibujarPista() {
    const lugar = host.querySelector('.tv-pista-lugar');
    if (lugar) lugar.innerHTML = pista ? (pista.texto ? globoDePista(pista) : globoSinPista(pista)) : '';
    for (const boton of host.querySelectorAll('[data-accion="pista"]')) {
      const molde = document.createElement('template');
      molde.innerHTML = botonDePista(pregunta, {
        chico: boton.classList.contains('es-chico'),
        vencida: ahora() >= Date.parse(pregunta.venceAt)
      });
      boton.replaceWith(molde.content.firstElementChild);
    }
    const opciones = host.querySelector('[data-accion="opciones"]');
    if (opciones) opciones.disabled = opciones.disabled || (pregunta.pistasDadas ?? []).length > 0;
  }

  async function cargar() {
    try {
      const [estado, p] = await Promise.all([api.trivia(), api.progressTracks().catch(() => [])]);
      if (!vivo) return;
      categorias = estado.categorias ?? [];
      pistas = p;
      ruedas = estado.ruedas;
      ahora = relojDelServidor(estado.ahora);
      proxima = estado.proximaRuedaAt ? Date.parse(estado.proximaRuedaAt) : null;
      if (estado.infladas > 0) {
        // Sólo se arranca con la elección de la tarjeta de Juegos: ahí hubo un toque. Sin ella
        // (atrás del navegador, recargar, un enlace) el reloj correría sin nadie mirando.
        if (eleccion) jugar();
        else volverAJuegos();
        return;
      }
      pantalla = 'sin-ruedas';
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
      const r = await enviar(api.triviaEmpezar(eleccion));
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
      if (!vivo) return;
      pantalla = 'sin-conexion';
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
    texto = '';
    const dadas = p.pistasDadas ?? [];
    pista = dadas.length ? { numero: dadas.length, texto: dadas[dadas.length - 1] } : null;
    ahora = relojDelServidor(p.ahora);
    pantalla = 'partida';
  }

  function congelar() {
    const t = ahora();
    congelado = { segundos: segundosQueQuedan(pregunta.venceAt, t), fraccion: fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta)) };
  }

  /** Manda la respuesta (tocada, escrita o -1) y dibuja lo que vuelve. */
  async function contestar(pedido, opcion = null) {
    if (enviando || resultado || !pregunta) return;
    enviando = true;
    elegida = opcion !== null && opcion >= 0 ? opcion : null;
    aviso = null;
    congelar();
    dibujar();

    try {
      const r = await enviar(pedido());
      if (!vivo || pantalla !== 'partida') return;   // la partida ya terminó: la respuesta se descarta
      ahora = relojDelServidor(r.ahora);
      resultado = r;
      ruedas = r.ruedas;
      racha = r.racha;
      fin = r.fin;
      vibrate(r.correcta ? VIBRACION.acierto : VIBRACION.pinchazo);
    } catch (error) {
      elegida = null;
      if (error?.status === 400) {
        // El servidor no la tomó así (se pidieron las opciones en el medio): se vuelve a
        // pedir la pregunta como está ahora.
        aviso = 'Esa respuesta no se pudo mandar así.';
        reintentar = () => { aviso = null; siguiente(); };
      } else {
        // La pregunta no se cuenta mientras tanto: el reintento manda lo mismo, y el
        // servidor decide si llegó a tiempo.
        aviso = 'La respuesta no llegó. Revisá la conexión.';
        reintentar = () => contestar(pedido, opcion);
      }
    } finally {
      enviando = false;
      dibujar();
    }
  }

  const responder = (opcion) => contestar(() => api.triviaResponder(pregunta.id, opcion), opcion);

  function escribir() {
    if (!texto.trim()) return;
    const id = pregunta.id;
    const lo = texto;
    contestar(() => api.triviaEscribir(id, lo));
  }

  async function pedirOpciones() {
    // Con una pista dada, o una viajando, no hay opciones: pistas y opciones se excluyen.
    if (enviando || pidiendoPista || resultado || !pregunta || (pregunta.pistasDadas ?? []).length > 0) return;
    enviando = true;
    aviso = null;
    dibujar();
    try {
      const r = await enviar(api.triviaOpciones(pregunta.id));
      if (!vivo || pantalla !== 'partida') return;
      pregunta = { ...pregunta, opciones: r.opciones, venceAt: r.venceAt };
      ahora = relojDelServidor(r.ahora);
    } catch (error) {
      // Con una pista dada (otro pedido la pidió primero) no hay opciones, y la pregunta sigue
      // abierta: se vuelve a pedir como está, sin perder lo escrito, en vez de decir que venció.
      if (error?.status === 400 && error?.problem?.motivo === 'con-pista') {
        await mostrarComoEsta();
        return;
      }
      // Otro 400 es que el servidor contestó: la pregunta ya se cerró. Culpar a la red mandaría a
      // revisar una conexión que está bien.
      const cerrada = error?.status === 400;
      aviso = cerrada ? 'Se terminó el tiempo de esta pregunta.' : 'No llegaron las opciones. Revisá la conexión.';
      reintentar = () => {
        aviso = null;
        if (cerrada) siguiente();
        else pedirOpciones();
      };
    } finally {
      enviando = false;
      dibujar();
    }
  }

  /** La pregunta en juego como la tiene el servidor (sus pistas dadas), conservando lo escrito. */
  async function mostrarComoEsta() {
    try {
      const r = await api.triviaSiguiente(partidaId);
      if (!vivo || pantalla !== 'partida' || resultado || r?.pregunta?.id !== pregunta.id) return;
      const escrito = texto;
      mostrar(r.pregunta);
      texto = escrito;
    } catch {
      // Sin red, queda como estaba: el servidor igual no da las opciones.
    }
  }

  async function pedirPista() {
    // Con las opciones a la vista, o viajando, no hay pista: pistas y opciones se excluyen.
    if (pidiendoPista || enviando || resultado || !pregunta || pregunta.opciones) return;

    // Sin pistas en la pregunta, el mono lo dice sin preguntarle al servidor.
    if (!pregunta.pistas) {
      pista = { motivo: 'no-tiene' };
      dibujarPista();
      return;
    }

    const numero = (pregunta.pistasDadas ?? []).length + 1;
    pidiendoPista = true;
    try {
      const r = await api.triviaPista(pregunta.id, numero);
      if (!vivo || pantalla !== 'partida' || resultado) return;
      const dadas = pregunta.pistasDadas ?? [];
      pregunta = { ...pregunta, pistasHoy: r.quedanHoy, pistasDadas: r.texto ? [...dadas, r.texto] : dadas };
      pista = r.texto ? { numero: r.numero, texto: r.texto } : { motivo: r.motivo };
      dibujarPista();
    } catch {
      toastError('La pista no llegó. Revisá la conexión.');
    } finally {
      pidiendoPista = false;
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
    if (!partidaId) return volverAJuegos();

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

    // Cómo vas en la liga: el final ya trae el antes y el después; la tabla (los vecinos) es otro pedido.
    if (fin?.liga) traerLaTabla();
  }

  /** La tabla de la liga para los vecinos del aviso. Si no llega, el aviso queda como está. */
  function traerLaTabla() {
    api.liga('trivia')
      .then((liga) => {
        if (!vivo || pantalla !== 'fin') return;
        vecinos = liga;
        actualizarAviso();
      })
      .catch(() => {});
  }

  /** Cuando llega la tabla se cambia SOLO el aviso: si no, el confeti cae de nuevo. */
  function actualizarAviso() {
    const nodo = host.querySelector('.cp-aviso');
    if (!nodo) return;
    nodo.outerHTML = avisoDeLiga({
      ...fin.liga, juego: 'trivia', filas: vecinos?.filas ?? null, cierraAt: vecinos?.cierraAt ?? null,
      ahoraMs: vecinos?.ahora ? Date.parse(vecinos.ahora) : ahora()
    }).trim();
  }

  /** Cuando llegan las metas se cambia SOLO su tarjeta: si no, el confeti cae de nuevo. */
  function actualizarMeta() {
    const molde = document.createElement('template');
    molde.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: ahora() });
    const nueva = molde.content.querySelector('.tv-meta-fin');
    const actual = host.querySelector('.tv-meta-fin');
    if (actual && nueva) actual.replaceWith(nueva);
    else if (actual) actual.remove();
    else if (nueva) host.querySelector('.tv-fin-botones')?.before(nueva);
  }

  function alTocar(ev) {
    const opcion = ev.target.closest('[data-opcion]');
    if (opcion && !opcion.disabled) return responder(Number(opcion.dataset.opcion));

    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const accion = boton.dataset.accion;
    if (accion === 'volver' || accion === 'inicio') volverAJuegos();
    else if (accion === 'ranking') go(rutaA('competir', 'trivia', 'ranking'));
    else if (accion === 'metas') go('trivia-metas');
    else if (accion === 'ver-liga') go(rutaA('competir', 'trivia', 'liga'));
    else if (accion === 'abrir') go(rutaA('camionero', boton.dataset.alias));
    else if (accion === 'recargar') { pantalla = 'cargando'; dibujar(); cargar(); }
    else if (accion === 'salir') salir();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'reintentar') reintentar?.();
    else if (accion === 'fin') verFin();
    else if (accion === 'enviar') escribir();
    else if (accion === 'opciones') pedirOpciones();
    else if (accion === 'pista') pedirPista();
  }

  /** Lo escrito se guarda sin redibujar: sólo se prende o se apaga ENVIAR. */
  function alEscribir(ev) {
    if (ev.target.id !== 'tv-texto') return;
    texto = ev.target.value;
    const boton = host.querySelector('[data-accion="enviar"]');
    if (boton) boton.disabled = !texto.trim() || enviando || Boolean(aviso);
  }

  function alTeclear(ev) {
    if (ev.target.id === 'tv-texto' && ev.key === 'Enter') {
      ev.preventDefault();
      escribir();
    }
  }

  /**
   * Tocar PISTA con el teclado abierto no le saca el foco al casillero: si el botón se llevara
   * el foco, Android cerraría el teclado. El click sale igual.
   */
  function alApoyar(ev) {
    if (document.activeElement?.id === 'tv-texto' && ev.target.closest('[data-accion="pista"]')) ev.preventDefault();
  }

  /** Cuatro veces por segundo: el reloj de la pregunta y los relojes de las ruedas. */
  function latido() {
    const t = ahora();

    if (pantalla === 'partida' && pregunta && !resultado) {
      const reloj = host.querySelector('.tv-reloj');
      if (reloj) reloj.textContent = `${segundosQueQuedan(pregunta.venceAt, t)}”`;
      const barra = host.querySelector('.tv-tiempo i');
      if (barra) barra.style.width = `${Math.round(fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta)) * 100)}%`;

      // Se acabó el tiempo: se avisa con -1, que vale con el casillero o con opciones.
      if (segundosQueQuedan(pregunta.venceAt, t) === 0 && !enviando && !aviso) responder(-1);
    }

    for (const nodo of host.querySelectorAll('[data-falta]')) {
      nodo.textContent = faltaTexto(Date.parse(nodo.dataset.falta) - t);
    }

    // Una rueda que volvió mientras se mira "sin ruedas": la partida NO arranca sola (el
    // reloj correría sin nadie mirando y pincharía la rueda que acaba de volver). Se vuelve
    // a Juegos con la tarjeta de la trivia abierta: ahí se ve lista y se elige jugar.
    if (pantalla === 'sin-ruedas' && proxima && t >= proxima && !enviando) {
      proxima = null;
      volverAJuegos();
    }
  }

  host.addEventListener('click', alTocar);
  host.addEventListener('input', alEscribir);
  host.addEventListener('keydown', alTeclear);
  host.addEventListener('pointerdown', alApoyar);
  const reloj = setInterval(latido, 250);

  dibujar();
  cargar();

  return () => {
    vivo = false;
    clearInterval(reloj);
    host.removeEventListener('click', alTocar);
    host.removeEventListener('input', alEscribir);
    host.removeEventListener('keydown', alTeclear);
    host.removeEventListener('pointerdown', alApoyar);
    // Con una respuesta o un SIGUIENTE viajando, la cruz espera a que vuelva (bien o mal):
    // en paralelo, el servidor podía pagar y pinchar la misma pregunta.
    if (partidaId && pantalla === 'partida' && !fin) {
      const id = partidaId;
      Promise.resolve(despuesDe(enVuelo, () => api.triviaTerminar(id))).catch(() => {});
    }
    completa(false);
  };
}
