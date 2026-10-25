/**
 * Un duelo (spec 2026-10-24-lo-social-parte-2 §7): `#duelo/<id>`. Según en qué está, muestra:
 *
 *  - **abierto y sin terminar**: *Te desafiaron* con JUGAR EL DUELO y RECHAZAR (o, si desafiaste
 *    vos, JUGAR y CANCELAR); si ya empezó, SEGUIR EL DUELO;
 *  - **terminaste y el otro no**: *Esperando a <alias>*, con lo tuyo y lo que falta para que venza;
 *  - **terminado**: el resultado, pregunta por pregunta o foto por foto, con REVANCHA y LISTO;
 *  - **rechazado, cancelado o vencido sin jugar**: lo dice, y vuelve;
 *  - **jugando**: la pantalla de la partida de la trivia (competir/duelo-trivia.js) o el visor y el
 *    mapa de ¿DÓNDE ESTOY? (competir/duelo-donde.js), sobre este mismo anfitrión.
 *
 * Es de las pantallas que piden cuenta (AD-51): el invitado no llega (app.js lo frena con el motivo
 * `duelos`) y, por si llegara, esta vista tampoco pide nada. El resultado del otro no se muestra
 * hasta que terminaste el tuyo; eso lo decide el servidor, acá no se calcula.
 *
 * El marcado es de competir/duelo.js; acá están los pedidos y los toques. Las dependencias que tocan
 * la pantalla de afuera llegan en `deps` para probarla sin navegador.
 */

import { api } from '../api.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { askConfirm, toastError, toastOk } from '../ui.js';
import { relojDelServidor } from '../juegos/trivia/reglas.js';
import {
  pantallaRecibido, pantallaEsperando, pantallaResultado, pantallaSinDuelo, cargandoElDuelo, falloDelDuelo
} from '../competir/duelo.js';
import { jugarTrivia } from '../competir/duelo-trivia.js';
import { jugarFotos } from '../competir/duelo-donde.js';
import { mensajeDeDesafio } from '../competir/reglas.js';

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  avisarOk: toastOk,
  confirmar: askConfirm,
  jugarTrivia,
  jugarFotos,
  reducirMovimiento: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  completa: (activa) => globalThis.document?.dispatchEvent?.(new CustomEvent('pantalla-completa', { detail: { activa } }))
};

export function dueloView(host, { go, puede = () => ({ perfil: true }), args = [], deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const id = args[0] ?? '';

  host.className = 'competir';

  // Sin cuenta no hay duelos: el mono lo dice y no se pide nada (app.js ya lo frena antes; esto es por las dudas).
  if (!puede().perfil) {
    host.innerHTML = '';
    d.hojaDeCuenta('duelos').then((crear) => go(crear ? 'cuenta-nueva' : 'competir/trivia/liga'));
    return () => {};
  }

  let vivo = true;
  let duelo = null;               // el DueloVista tal como lo ve este camionero
  let detalle = null;             // pregunta por pregunta o foto por foto, cuando terminó
  let pantalla = 'cargando';      // cargando | fallo | sin-duelo | recibido | esperando | resultado | jugando
  let reloj = () => Date.now();
  let jugador = null;             // el controlador de la partida, mientras se juega
  let trabajando = false;         // un pedido de rechazar, cancelar o revancha viajando
  let escuchando = false;
  let turno = 0;

  const volver = () => go(rutaA('competir', duelo?.juego ?? 'trivia', 'duelos'));

  /* -------------------------------------------------------------- dibujar */

  function dibujar() {
    if (!vivo) return;
    host.className = 'competir';
    d.completa(false);

    if (pantalla === 'cargando') host.innerHTML = cargandoElDuelo();
    else if (pantalla === 'fallo') host.innerHTML = falloDelDuelo('No se pudo traer el duelo. Revisá la conexión.');
    else if (pantalla === 'sin-duelo') host.innerHTML = pantallaSinDuelo(duelo);
    else if (pantalla === 'recibido') host.innerHTML = pantallaRecibido(duelo, { ahoraMs: reloj(), enviando: trabajando });
    else if (pantalla === 'esperando') host.innerHTML = pantallaEsperando(duelo, { ahoraMs: reloj() });
    else if (pantalla === 'resultado') host.innerHTML = pantallaResultado(duelo, detalle, { quieto: d.reducirMovimiento() });
  }

  function escuchar() {
    if (escuchando) return;
    escuchando = true;
    host.addEventListener('click', alTocar);
  }

  function dejarDeEscuchar() {
    if (!escuchando) return;
    escuchando = false;
    host.removeEventListener('click', alTocar);
  }

  function soltarJugador() {
    jugador?.destruir();
    jugador = null;
  }

  /* -------------------------------------------------------------- cargar */

  /** Pide el duelo y muestra lo que corresponda a cómo está. Es también el "volver a mirar" del final de la partida. */
  async function cargar() {
    const mio = ++turno;
    soltarJugador();
    escuchar();
    pantalla = 'cargando';
    dibujar();

    try {
      duelo = await api.duelo(id);
    } catch (error) {
      if (!vivo || mio !== turno) return;
      duelo = null;
      pantalla = error?.status === 404 ? 'sin-duelo' : 'fallo';
      dibujar();
      return;
    }
    if (!vivo || mio !== turno) return;

    reloj = relojDelServidor(duelo.ahora);
    detalle = null;

    if (duelo.estado === 'abierto') {
      pantalla = duelo.vos.termino ? 'esperando' : 'recibido';
    } else if (duelo.estado === 'terminado') {
      try {
        detalle = await api.dueloDetalle(id);
      } catch {
        if (!vivo || mio !== turno) return;
        pantalla = 'fallo';
        dibujar();
        return;
      }
      if (!vivo || mio !== turno) return;
      pantalla = 'resultado';
    } else {
      // Rechazado, cancelado o vencido sin jugar: ya no hay nada que jugar ni que comparar.
      pantalla = 'sin-duelo';
    }

    dibujar();
  }

  /* -------------------------------------------------------------- jugar */

  function jugar() {
    if (trabajando || !duelo || duelo.estado !== 'abierto' || duelo.vos.termino || jugador) return;

    dejarDeEscuchar();
    pantalla = 'jugando';
    d.completa(true);

    const comun = {
      duelo,
      api,
      alTerminar: () => cargar(),
      alCerrado: () => cargar(),
      // La cruz: el duelo sigue abierto, se vuelve a la lista (adonde se juega más tarde).
      alSalir: () => { soltarJugador(); volver(); }
    };

    if (duelo.juego === 'donde') {
      host.className = 'donde';
      jugador = d.jugarFotos(host, comun);
    } else {
      host.className = 'trivia';
      jugador = d.jugarTrivia(host, { ...comun, confirmar: d.confirmar });
    }
  }

  /* -------------------------------------------------------------- cerrar, rechazar, cancelar, revancha */

  /** Rechazar y cancelar: piden confirmar (el botón está pegado a JUGAR) y no se pueden repetir. */
  async function cerrarDuelo(cual) {
    if (trabajando || !duelo) return;

    const alias = duelo.rival.alias;
    const rechazar = cual === 'rechazar';
    const seguro = await d.confirmar(rechazar
      ? { title: '¿Rechazar el duelo?', message: `${alias} va a ver que lo rechazaste.`, confirmLabel: 'RECHAZAR', cancelLabel: 'VOLVER' }
      : { title: '¿Cancelar el duelo?', message: `Desaparece de la lista de ${alias}.`, confirmLabel: 'CANCELAR EL DUELO', cancelLabel: 'VOLVER' });
    if (!seguro || !vivo || trabajando) return;

    trabajando = true;
    dibujar();

    try {
      await (rechazar ? api.rechazarDuelo(id) : api.cancelarDuelo(id));
      if (!vivo) return;
      trabajando = false;
      volver();
      return;
    } catch (error) {
      if (!vivo) return;
      trabajando = false;
      if (error?.status === 0) d.avisar('No llegó el pedido. Revisá la conexión.');
      else d.avisar(rechazar ? 'Este duelo ya no se puede rechazar.' : 'Este duelo ya no se puede cancelar.');
    }

    // El servidor contestó: lo que se ve puede estar viejo. Se vuelve a mirar (salvo que no haya red).
    if (vivo) cargar();
  }

  /** REVANCHA: un duelo nuevo en el mismo juego contra el mismo amigo, y se abre. */
  async function revancha() {
    if (trabajando || !duelo) return;
    trabajando = true;

    const alias = duelo.rival.alias;
    try {
      const nuevo = await api.desafiar(alias, duelo.juego);
      if (!vivo) return;
      trabajando = false;
      go(rutaA('duelo', nuevo.id));
      return;
    } catch (error) {
      if (!vivo) return;
      trabajando = false;
      // Con uno abierto del par, la revancha es ese duelo (spec §7).
      if (error?.problem?.motivo === 'ya-hay-uno' && error.problem.existente) {
        go(rutaA('duelo', error.problem.existente));
        return;
      }
      d.avisar(mensajeDeDesafio(error, alias));
    }
  }

  /* -------------------------------------------------------------- los toques */

  const ACCIONES = {
    volver,
    jugar,
    rechazar: () => cerrarDuelo('rechazar'),
    cancelar: () => cerrarDuelo('cancelar'),
    revancha,
    reintentar: cargar
  };

  function alTocar(event) {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    ACCIONES[boton.dataset.accion]?.();
  }

  escuchar();
  cargar();

  return () => {
    vivo = false;
    turno++;
    soltarJugador();
    dejarDeEscuchar();
    d.completa(false);
  };
}
