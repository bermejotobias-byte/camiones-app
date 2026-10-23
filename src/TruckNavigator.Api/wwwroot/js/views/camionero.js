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
import { toastError, toastOk } from '../ui.js';
import { montarPase } from '../social/pase.js';
import { crearSeguir } from '../social/seguir.js';
import { abrirHojaDeCompartir } from '../social/compartir.js';
import {
  cargando, fallo, hojaDeReporte, logrosAjenos, perfilAjeno, LARGO_DEL_REPORTE
} from '../social/pantallas.js';

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  avisarOk: toastOk,
  volver: () => history.back(),
  compartir: (perfil) => abrirHojaDeCompartir(perfil),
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
      host.innerHTML = perfilAjeno(perfil, { puedeSeguir: !perfil.esVos, enviando: seguir.enviando.has(perfil.alias) })
        + (hoja ? hojaDeReporte({ alias: perfil.alias, ...hoja }) : '');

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
    compartir: () => perfil && d.compartir(perfil)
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
