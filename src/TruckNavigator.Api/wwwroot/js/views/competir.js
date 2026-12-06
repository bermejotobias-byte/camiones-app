/**
 * Competir (spec 2026-10-24-lo-social-parte-2 §4): la liga de la semana, los rankings y tus duelos,
 * de la Trivia y de ¿DÓNDE ESTOY?. La ruta es `competir/<trivia|donde>/<liga|ranking|duelos>`; de
 * fábrica, `trivia/liga`.
 *
 * El marcado es de competir/pantallas.js; acá están los pedidos y los toques, todos por
 * `data-accion` sobre el anfitrión. Cambiar de juego o de pestaña NO vuelve a pedir lo que ya
 * llegó (un ranking por juego y período, una liga por juego, una lista de duelos) ni cambia la
 * ruta de la app: sólo se reescribe el hash, para que volver atrás o recargar caigan donde estabas.
 *
 * - **Las lecturas no piden sesión**: el invitado ve los rankings y la tarjeta de la liga. Los
 *   duelos sí (AD-51): DUELOS le muestra la hoja de cuenta, sin pedir nada y sin 401.
 * - **Cada pestaña falla sola**: si el ranking no llegó, la liga sigue a la vista, con su REINTENTAR.
 * - **Lo que llega tarde se descarta**: una respuesta de otro juego, de otro período o de una vista
 *   que ya no está no pisa lo que se mira.
 *
 * Las dependencias que tocan la pantalla de afuera llegan en `deps` para probarla sin navegador.
 */

import { api } from '../api.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { state } from '../store.js';
import { toastError } from '../ui.js';
import { relojDelServidor } from '../juegos/trivia/reglas.js';
import { abrirAlVolver } from '../juegos/trivia/eleccion.js';
import { pantallaCompetir, hojaDeAmigos } from '../competir/pantallas.js';
import { hojaEnviado } from '../competir/duelo.js';
import { mostrarCierres } from '../competir/cierre.js';
import { juegoDe, pestanaDe, mensajeDeDesafio, PERIODOS } from '../competir/reglas.js';

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  // Sólo "sin alias" si el perfil ya llegó y no lo trae: un perfil que todavía no cargó no es una cuenta sin alias.
  sinAlias: () => Boolean(state.profile) && !state.profile.alias,
  // El hash cambia sin remontar la vista: `go()` volvería a pedir todo.
  reemplazarRuta: (ruta) => {
    try {
      globalThis.history?.replaceState?.(null, '', `#${ruta}`);
    } catch {
      // Sin historial (una prueba, o una cáscara rara) la ruta queda como estaba.
    }
  }
};

export function competirView(host, { go, puede = () => ({ perfil: true }), args = [], deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const conCuenta = puede().perfil;

  host.className = 'competir';

  let juego = juegoDe(args[0]).id;
  let pestana = pestanaDe(args[1]);
  let periodo = 'semana';
  // El invitado no tiene duelos: la ruta cae en la liga, que es lo que puede ver.
  if (pestana === 'duelos' && !conCuenta) pestana = 'liga';

  const ligas = {};               // juego → VistaDeLiga | null (no llegó) | undefined (cargando)
  const rankings = {};            // `${juego}:${periodo}` → TablaDeRanking | null | undefined
  let duelos;                     // ListaDeDuelos | null | undefined
  let reloj = () => Date.now();
  let hoja = null;                // null | { amigos, enviando, sinFotos }
  let enviado = null;             // null | DueloVista: Desafío enviado
  let vivo = true;

  const claveDeRanking = () => `${juego}:${periodo}`;

  /** Cada respuesta trae la hora del servidor: el "cierra en" y el "vence en" cuentan contra ella. */
  const sincronizar = (respuesta) => {
    if (respuesta?.ahora) reloj = relojDelServidor(respuesta.ahora);
  };

  function dibujar() {
    if (!vivo) return;

    const scroll = host.querySelector?.('.cp-scroll')?.scrollTop ?? 0;

    host.innerHTML = pantallaCompetir({
      juego,
      pestana,
      liga: ligas[juego],
      ranking: rankings[claveDeRanking()],
      periodo,
      duelos,
      puede,
      sinAlias: conCuenta && d.sinAlias(),
      ahoraMs: reloj()
    }) + (hoja ? hojaDeAmigos({ juego, ...hoja }) : '') + (enviado ? hojaEnviado(enviado) : '');

    const nodo = host.querySelector?.('.cp-scroll');
    if (nodo && scroll) nodo.scrollTop = scroll;
  }

  /* -------------------------------------------------------------- pedidos */

  async function cargarLiga(cual = juego) {
    if (ligas[cual] !== undefined) return;
    try {
      const r = await api.liga(cual);
      sincronizar(r);
      ligas[cual] = r;
    } catch {
      ligas[cual] = null;
    }
    dibujar();
  }

  async function cargarRanking() {
    const clave = claveDeRanking();
    if (rankings[clave] !== undefined) return;
    const pedido = { juego, periodo };
    try {
      const r = await api.ranking(pedido.juego, pedido.periodo);
      sincronizar(r);
      rankings[`${pedido.juego}:${pedido.periodo}`] = r;
    } catch {
      rankings[`${pedido.juego}:${pedido.periodo}`] = null;
    }
    dibujar();
  }

  async function cargarDuelos() {
    if (!conCuenta) return;
    try {
      const r = await api.duelos();
      sincronizar(r);
      duelos = r;
    } catch {
      duelos = null;
    }
    dibujar();
  }

  /** Lo que falta de la pestaña que se mira. */
  function cargarLoQueFalta() {
    if (pestana === 'liga') cargarLiga();
    else if (pestana === 'ranking') cargarRanking();
  }

  /* -------------------------------------------------------------- navegar */

  function cambiarRuta() {
    d.reemplazarRuta(rutaA('competir', juego, pestana));
  }

  function elegirJuego(id) {
    if (!vivo || id === juego || juegoDe(id).id !== id) return;
    juego = id;
    hoja = null;
    cambiarRuta();
    dibujar();
    cargarLoQueFalta();
  }

  async function elegirPestana(id) {
    if (pestanaDe(id) !== id || id === pestana) return;

    // El invitado no tiene duelos: el mono le dice por qué, antes de pedir nada (AD-51).
    if (id === 'duelos' && !conCuenta) {
      if (await d.hojaDeCuenta('duelos')) go('cuenta-nueva');
      return;
    }

    pestana = id;
    cambiarRuta();
    dibujar();
    cargarLoQueFalta();
  }

  function elegirPeriodo(id) {
    if (!PERIODOS.includes(id) || id === periodo) return;
    periodo = id;
    dibujar();
    cargarRanking();
  }

  function reintentar() {
    if (pestana === 'liga') ligas[juego] = undefined;
    else if (pestana === 'ranking') rankings[claveDeRanking()] = undefined;
    else duelos = undefined;
    dibujar();

    if (pestana === 'duelos') cargarDuelos();
    else cargarLoQueFalta();
  }

  function jugar() {
    if (juego === 'trivia') {
      // La trivia arranca con la elección de la tarjeta de Juegos (dificultad y categorías):
      // se vuelve a Juegos con su tarjeta abierta, donde está JUGAR.
      abrirAlVolver('trivia');
      go('juegos');
    } else {
      go('donde');
    }
  }

  /* -------------------------------------------------------------- desafiar */

  async function abrirHojaDeAmigos() {
    if (!conCuenta) return;

    // Sin alias no hay amigos ni duelos: se dice antes de abrir una lista que va a estar vacía.
    if (d.sinAlias()) {
      d.avisar('Elegí tu alias en tu perfil para desafiar.');
      return;
    }

    hoja = { amigos: null, enviando: null, sinFotos: new Set() };
    dibujar();
    await cargarAmigos();
  }

  async function cargarAmigos() {
    const abierta = hoja;
    try {
      const amigos = await api.socialAmigos();
      if (hoja === abierta && vivo) hoja = { ...hoja, amigos };
    } catch {
      if (hoja === abierta && vivo) hoja = { ...hoja, amigos: false };
    }
    dibujar();
  }

  async function desafiarA(alias) {
    if (!hoja || hoja.enviando || !alias) return;

    const juegoDelDesafio = juego;
    hoja = { ...hoja, enviando: alias };
    dibujar();

    try {
      const nuevo = await api.desafiar(alias, juegoDelDesafio);
      if (!vivo) return;
      hoja = null;
      // Desafío enviado: la confirmación del lienzo, que dice dónde lo va a ver el otro.
      enviado = nuevo;
      duelos = undefined;
      dibujar();
      await cargarDuelos();
      return;
    } catch (error) {
      if (!vivo) return;
      const motivo = error?.problem?.motivo;

      if (motivo === 'ya-hay-uno' && error.problem.existente) {
        // Ya tienen uno abierto: DESAFIAR lleva a ese duelo (spec §7).
        hoja = null;
        go(rutaA('duelo', error.problem.existente));
        return;
      }

      const sinFotos = motivo === 'sin-fotos' ? new Set([...hoja.sinFotos, alias]) : hoja.sinFotos;
      hoja = { ...hoja, enviando: null, sinFotos };
      if (motivo !== 'sin-fotos') d.avisar(mensajeDeDesafio(error, alias));
    }

    dibujar();
  }

  /* -------------------------------------------------------------- los toques */

  const ACCIONES = {
    volver: () => { abrirAlVolver(juego); go('juegos'); },
    juego: (b) => elegirJuego(b.dataset.juego),
    pestana: (b) => elegirPestana(b.dataset.pestana),
    periodo: (b) => elegirPeriodo(b.dataset.periodo),
    reintentar,
    abrir: (b) => b.dataset.alias && go(rutaA('camionero', b.dataset.alias)),
    jugar,
    'elegir-alias': () => go('perfil'),
    duelo: (b) => b.dataset.id && go(rutaA('duelo', b.dataset.id)),
    desafiar: abrirHojaDeAmigos,
    'desafiar-a': (b) => desafiarA(b.dataset.alias),
    'cerrar-hoja': () => { hoja = null; dibujar(); },
    'cerrar-enviado': () => { enviado = null; dibujar(); },
    'buscar-amigos': () => go('amigos'),
    'reintentar-amigos': () => { hoja = { ...hoja, amigos: null }; dibujar(); cargarAmigos(); }
  };

  const alTocar = (event) => {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    ACCIONES[boton.dataset.accion]?.(boton);
  };

  host.addEventListener('click', alTocar);

  dibujar();
  cargarLoQueFalta();
  // Los duelos se piden siempre (con cuenta): la burbuja de DUELOS cuenta los que esperan.
  cargarDuelos();
  // El cierre de la semana: la primera vez que se entra acá después de ganar (RECIBIR PREMIO lo marca visto).
  mostrarCierres({ puede });

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
