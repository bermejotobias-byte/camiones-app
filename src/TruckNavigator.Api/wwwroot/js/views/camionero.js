/**
 * El perfil de otro camionero y sus logros: `#camionero/<alias>` y `#camionero/<alias>/logros`
 * (spec 2026-10-23-lo-social-parte-1 §4).
 *
 * El perfil es público: lo ve cualquiera, también el invitado, sin pedir cuenta. Lo que pide
 * cuenta es SEGUIR y REPORTAR, y eso se le dice al invitado antes de pedir nada (AD-51).
 *
 * El marcado es de social/pantallas.js; acá está el estado y los toques, todos por
 * `data-accion` sobre el anfitrión. Las dependencias que tocan la pantalla de afuera (la hoja de
 * cuenta, los avisos, volver) llegan en `deps` para poder probarla sin navegador.
 */

import { api } from '../api.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { state } from '../store.js';
import { toastError, toastOk } from '../ui.js';
import { montarPase } from '../social/pase.js';
import { crearSeguir } from '../social/seguir.js';
import { abrirHojaDeCompartir } from '../social/compartir.js';
import {
  cargando, fallo, hojaDeReporte, logrosAjenos, perfilAjeno, LARGO_DEL_REPORTE
} from '../social/pantallas.js';
import {
  hojaDeDesafiar, hojaEnviado, vosYEl, botonDeDesafiar, pistaDeDesafiar
} from '../competir/duelo.js';
import { mensajeDeDesafio } from '../competir/reglas.js';

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  avisarOk: toastOk,
  volver: () => history.back(),
  compartir: (perfil) => abrirHojaDeCompartir(perfil),
  miAlias: () => state.profile?.alias ?? null,
  reducirMovimiento: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
};

export function camioneroView(host, { go, puede, args = [], deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const alias = args[0] ?? '';
  const enLogros = args[1] === 'logros';

  host.className = 'screen social-pantalla';

  let perfil = null;
  let estado = 'cargando';      // cargando | listo | no-existe | sin-red
  let hoja = null;              // null | { elegido, texto, enviando }

  // Los duelos (parte 2): son entre amigos, así que sólo se piden si lo son.
  let duelos = null;            // ListaDeDuelos: para saber si ya hay un duelo abierto con él
  let comparacion = { estado: 'cargando', datos: null, periodo: 'semana' };   // Vos y él
  let pidioDuelos = false;
  let desafiar = null;          // null | { elegido, enviando, sinFotos } : la hoja de elegir juego
  let enviado = null;           // null | DueloVista : Desafío enviado
  let soltarPase = () => {};
  let vivo = true;

  const seguir = crearSeguir({
    puede,
    pedirCuenta: d.hojaDeCuenta,
    avisar: d.avisar,
    irACuenta: () => go('cuenta-nueva'),
    alCambiar: () => dibujar(),
    alSeguir: (_, ahora) => {
      perfil = {
        ...perfil,
        loSeguis: ahora,
        sonAmigos: ahora || perfil.teSigue,
        seguidores: Math.max(0, perfil.seguidores + (ahora ? 1 : -1))
      };
      // Seguir los hace amigos: ya se pueden desafiar y compararse.
      cargarDuelos();
    }
  });

  function dibujar() {
    if (!vivo) return;

    // El pase se redibuja con el resto: si estaba dado vuelta, sigue dado vuelta.
    const dorso = host.querySelector?.('.pase')?.classList.contains('es-dorso') ?? false;
    soltarPase();

    if (estado === 'cargando') {
      host.innerHTML = cargando();
    } else if (estado === 'no-existe') {
      host.innerHTML = fallo(`No encontramos a @${alias}.`, { reintentar: false });
    } else if (estado === 'sin-red') {
      host.innerHTML = fallo('No se pudo traer el perfil. Revisá la conexión.');
    } else if (enLogros) {
      host.innerHTML = logrosAjenos(perfil);
    } else {
      host.innerHTML = perfilAjeno(perfil, {
        puedeSeguir: !perfil.esVos,
        enviando: seguir.enviando.has(perfil.alias),
        desafio: {
          boton: botonDeDesafiar(),
          pista: pistaDeDesafiar(),
          seccion: vosYEl({ alias: perfil.alias, nombre: perfil.nombreAMostrar, yo: d.miAlias(), ...comparacion })
        }
      })
        + (hoja ? hojaDeReporte({ alias: perfil.alias, ...hoja }) : '')
        + (desafiar ? hojaDeDesafiar({ alias: perfil.alias, nombre: perfil.nombreAMostrar, abiertos: abiertos(), ...desafiar }) : '')
        + (enviado ? hojaEnviado(enviado) : '');

      const nodo = host.querySelector?.('.pase');
      if (nodo && dorso) nodo.classList.add('es-dorso');
      soltarPase = montarPase(nodo, { reducirMovimiento: d.reducirMovimiento() });
    }
  }

  async function cargar() {
    estado = 'cargando';
    dibujar();

    try {
      perfil = await api.socialPerfil(alias);
      estado = 'listo';
    } catch (error) {
      estado = error?.status === 404 ? 'no-existe' : 'sin-red';
    }

    dibujar();
    if (estado === 'listo') cargarDuelos();
  }

  /** Los duelos abiertos con él y Vos y él: sólo entre amigos, y sólo con cuenta (el invitado no tiene duelos). */
  function cargarDuelos() {
    if (!vivo || !perfil || perfil.esVos || !perfil.sonAmigos || !puede().perfil || pidioDuelos) return;
    pidioDuelos = true;
    cargarComparacion();
    api.duelos()
      .then((lista) => { duelos = lista; dibujar(); })
      .catch(() => { pidioDuelos = false; });
  }

  function cargarComparacion() {
    const deEste = perfil.alias;
    comparacion = { ...comparacion, estado: 'cargando' };
    dibujar();
    api.vosYEl(deEste)
      .then((datos) => {
        if (!vivo || perfil?.alias !== deEste) return;
        comparacion = { ...comparacion, estado: 'listo', datos };
        dibujar();
      })
      .catch(() => {
        if (!vivo || perfil?.alias !== deEste) return;
        comparacion = { ...comparacion, estado: 'sin-red' };
        dibujar();
      });
  }

  /** Los duelos abiertos entre los dos, uno por juego: con uno, el botón de la hoja dice VER EL DUELO. */
  function abiertos() {
    const todos = [...(duelos?.paraJugar ?? []), ...(duelos?.esperando ?? [])];
    const de = (juego) => todos.find((x) => x.estado === 'abierto' && x.juego === juego && x.rival.alias === perfil.alias) ?? null;
    return { trivia: de('trivia'), donde: de('donde') };
  }

  async function abrirDesafio() {
    // El botón sólo está con amigos, o sea con cuenta; si igual llegara un invitado, se le explica.
    if (!puede().perfil) {
      if (await d.hojaDeCuenta('duelos')) go('cuenta-nueva');
      return;
    }

    desafiar = { elegido: null, enviando: false, sinFotos: new Set() };
    dibujar();
  }

  async function enviarDesafio() {
    if (!desafiar?.elegido || desafiar.enviando) return;

    const juego = desafiar.elegido;
    const aEste = perfil.alias;
    desafiar = { ...desafiar, enviando: true };
    dibujar();

    try {
      const nuevo = await api.desafiar(aEste, juego);
      if (!vivo) return;
      desafiar = null;
      enviado = nuevo;
      // Para que "Ver el duelo" ya lo encuentre.
      api.duelos().then((lista) => { duelos = lista; dibujar(); }).catch(() => {});
    } catch (error) {
      if (!vivo) return;
      const motivo = error?.problem?.motivo;

      // Con uno abierto del par, DESAFIAR lleva a ese duelo (spec §7).
      if (motivo === 'ya-hay-uno' && error.problem.existente) {
        desafiar = null;
        go(rutaA('duelo', error.problem.existente));
        return;
      }

      // Sin fotos nuevas el juego queda apagado y el mono lo explica; el resto se dice con un aviso.
      const sinFotos = motivo === 'sin-fotos' ? new Set([...desafiar.sinFotos, juego]) : desafiar.sinFotos;
      desafiar = { ...desafiar, enviando: false, sinFotos, elegido: motivo === 'sin-fotos' ? null : desafiar.elegido };
      if (motivo !== 'sin-fotos') d.avisar(mensajeDeDesafio(error, aEste));
    }

    dibujar();
  }

  async function reportar() {
    if (!puede().perfil) {
      if (await d.hojaDeCuenta('reportar-camionero')) go('cuenta-nueva');
      return;
    }

    hoja = { elegido: null, texto: '', enviando: false };
    dibujar();
  }

  async function enviarReporte() {
    if (!hoja?.elegido || hoja.enviando) return;

    hoja = { ...hoja, enviando: true };
    dibujar();

    try {
      const texto = hoja.elegido === 'Otro' ? hoja.texto.trim().slice(0, LARGO_DEL_REPORTE) : null;
      await api.socialReportar(perfil.alias, hoja.elegido, texto);
      hoja = null;
      d.avisarOk('Listo, quedó reportado. Gracias por avisar.');
    } catch (error) {
      if (error?.problem?.codigo === 'repetido') {
        hoja = null;
        d.avisar('Ya lo reportaste por esto');
      } else {
        hoja = { ...hoja, enviando: false };
        d.avisar(error?.message || 'No se pudo mandar el reporte.');
      }
    }

    dibujar();
  }

  const ACCIONES = {
    volver: () => d.volver(),
    reintentar: () => cargar(),
    seguir: () => seguir.alternar(perfil?.alias, false),
    dejar: () => seguir.alternar(perfil?.alias, true),
    siguiendo: () => go(rutaA('seguidos', perfil.alias, 'siguiendo')),
    seguidores: () => go(rutaA('seguidos', perfil.alias, 'seguidores')),
    logros: () => go(rutaA('camionero', perfil.alias, 'logros')),
    reportar,
    motivo: (boton) => { hoja = { ...hoja, elegido: boton.dataset.motivo }; dibujar(); },
    'enviar-reporte': enviarReporte,
    'cerrar-hoja': () => { hoja = null; dibujar(); },

    // Compartir el perfil de otro comparte el suyo, con su alias (spec §8). Es público: el
    // invitado también puede.
    compartir: () => perfil && d.compartir(perfil),

    // Los duelos (parte 2): DESAFIAR abre la hoja de elegir juego; con uno abierto, VER EL DUELO lo abre.
    desafiar: abrirDesafio,
    'elegir-juego': (boton) => {
      if (!desafiar || desafiar.enviando) return;
      desafiar = { ...desafiar, elegido: boton.dataset.juego };
      dibujar();
    },
    'enviar-desafio': enviarDesafio,
    'ver-duelo': (boton) => boton.dataset.id && go(rutaA('duelo', boton.dataset.id)),
    'cerrar-desafiar': () => { desafiar = null; dibujar(); },
    'cerrar-enviado': () => { enviado = null; dibujar(); },
    'vsel-periodo': (boton) => {
      comparacion = { ...comparacion, periodo: boton.dataset.periodo === 'siempre' ? 'siempre' : 'semana' };
      dibujar();
    },
    'vsel-reintentar': () => cargarComparacion()
  };

  const alTocar = (event) => {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    ACCIONES[boton.dataset.accion]?.(boton);
  };

  // Lo escrito en el motivo "Otro" se guarda sin redibujar: redibujar cierra el teclado.
  const alEscribir = (event) => {
    if (hoja && event.target?.id === 'so-reporte-texto') hoja.texto = event.target.value ?? '';
  };

  host.addEventListener('click', alTocar);
  host.addEventListener('input', alEscribir);

  cargar();

  return () => {
    vivo = false;
    soltarPase();
    host.removeEventListener('click', alTocar);
    host.removeEventListener('input', alEscribir);
  };
}
