/**
 * Encontrar amigos (spec 2026-10-23-lo-social-parte-1 §8): `#amigos` es Encontrá a tus amigos y
 * `#amigos/buscar` es Buscar por nombre o usuario.
 *
 * - **Las sugerencias** vienen del servidor con su motivo; la cruz las descarta para siempre.
 * - **Buscar** pide con 300 ms de pausa al escribir y nunca con menos de 2 letras. *Buscaste
 *   hace poco* son las últimas 5 búsquedas, guardadas en el teléfono (`tn.social.recientes`).
 *   Mientras se escribe sólo se redibuja lo de abajo del campo: redibujar el campo cierra el
 *   teclado de Android.
 * - **Invitar desde tus contactos** no cruza la agenda (spec §8, opción c): elige UN contacto con
 *   el selector del sistema (AD-42) y ofrece INVITAR POR WHATSAPP, si el número tiene forma de
 *   celular, y OTRA APP. Cancelar el selector no hace nada.
 *
 * Es pública, como el perfil de otro: el invitado busca y abre perfiles. Lo que es de una cuenta
 * (las sugerencias, seguir, mandar tu perfil) se lo dice antes de pedir nada (AD-51).
 *
 * El marcado es de social/pantallas.js; acá están el estado y los toques. Lo que toca afuera de la
 * pantalla llega en `deps`, para probarla sin navegador.
 */

import { api, isSignedIn } from '../api.js';
import { t } from '../i18n.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { mascota } from '../mascota.js';
import { abrirAfuera, canPickContact, compartirTexto, pickContact } from '../platform.js';
import { state } from '../store.js';
import { toastError, toastOk } from '../ui.js';
import { abrirHojaDeCompartir, enlaceDelPerfil } from '../social/compartir.js';
import { crearSeguir } from '../social/seguir.js';
import { enlaceDeWhatsApp, mensajeDeInvitacion, numeroParaWhatsApp } from '../social/whatsapp.js';
import { buscarAmigos, cuerpoDeBusqueda, encontraAmigos, hojaDeInvitar } from '../social/pantallas.js';

/** Dónde se guardan las últimas búsquedas, en el teléfono y no en el servidor (spec §8). */
export const CLAVE_DE_RECIENTES = 'tn.social.recientes';

/** Cuántas búsquedas recientes se guardan. */
export const RECIENTES = 5;

/** La pausa al escribir antes de buscar. */
export const PAUSA_DE_BUSQUEDA_MS = 300;

/** Lo mínimo para buscar, igual que `Social.MinimoParaBuscar` del dominio. */
export const MINIMO_PARA_BUSCAR = 2;

/** Lo escrito como lo va a buscar el servidor: sin espacios a los costados ni la @ de adelante. */
const limpiar = (texto) => String(texto ?? '').trim().replace(/^@+/, '').trim();

/** Las búsquedas guardadas. Un localStorage que tira o que tiene basura da una lista vacía. */
export function leerRecientes() {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE_DE_RECIENTES) ?? '[]');
    return Array.isArray(lista) ? lista.filter((x) => typeof x === 'string' && x.trim()).slice(0, RECIENTES) : [];
  } catch {
    return [];
  }
}

/** Suma una búsqueda adelante, sin repetir (sin importar mayúsculas), y guarda las 5 últimas. */
export function sumarReciente(texto) {
  const nuevo = String(texto ?? '').trim();
  if (limpiar(nuevo).length < MINIMO_PARA_BUSCAR) return leerRecientes();

  const lista = [nuevo, ...leerRecientes().filter((r) => r.toLowerCase() !== nuevo.toLowerCase())].slice(0, RECIENTES);

  try {
    localStorage.setItem(CLAVE_DE_RECIENTES, JSON.stringify(lista));
  } catch {
    // Sin dónde guardar (modo privado, sin lugar) se busca igual; sólo no se recuerda.
  }

  return lista;
}

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  avisarOk: toastOk,
  volver: () => history.back(),
  yo: () => (isSignedIn() ? state.profile?.alias ?? null : null),
  compartir: (perfil) => abrirHojaDeCompartir(perfil),
  elegirContacto: pickContact,
  puedeElegirContacto: canPickContact,
  abrirAfuera,
  compartirTexto
};

export function amigosView(host, { go, puede, args = [], deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const enBuscar = args[0] === 'buscar';

  host.className = 'screen social-pantalla';

  let vivo = true;

  // Tu PerfilSocial, por el número de socio del enlace. Se pide la primera vez que hace falta.
  let miPerfil = null;

  async function traerMiPerfil() {
    const alias = d.yo();
    if (!alias) return null;
    miPerfil ??= await api.socialPerfil(alias);
    return miPerfil;
  }

  /** Lo que se manda (tu perfil) es de una cuenta: el invitado recibe la hoja antes de pedir nada. */
  async function conTuPerfil(hacer) {
    if (!puede().perfil) {
      if (await d.hojaDeCuenta('perfil')) go('cuenta-nueva');
      return;
    }

    try {
      const perfil = await traerMiPerfil();
      if (!perfil?.alias || !perfil?.numeroDeSocio) {
        d.avisar(t('Elegí tu alias en tu perfil para que te encuentren.'));
        return;
      }
      await hacer(perfil);
    } catch (error) {
      d.avisar(error?.message || t('No se pudo traer tu perfil.'));
    }
  }

  const compartir = () => conTuPerfil((perfil) => d.compartir(perfil));

  /* --- Encontrá a tus amigos ------------------------------------------------------------------ */

  let sugerencias = [];
  let estadoSugerencias = 'cargando';     // cargando | listo | sin-red | sin-cuenta
  let invitando = null;                   // null | { nombre, telefono, numero }

  const mono = () => mascota('alerta', { escala: 1.875, clase: 'so-mono' });

  function dibujarAmigos() {
    if (!vivo) return;
    host.innerHTML = encontraAmigos({
      sugerencias,
      estado: estadoSugerencias,
      conAgenda: Boolean(d.puedeElegirContacto),
      enviando: seguir.enviando,
      yo: d.yo(),
      mono: mono()
    }) + (invitando ? hojaDeInvitar({ nombre: invitando.nombre, telefono: invitando.telefono, conWhatsApp: Boolean(invitando.numero) }) : '');
  }

  async function cargarSugerencias() {
    if (!puede().perfil) {
      estadoSugerencias = 'sin-cuenta';
      dibujarAmigos();
      return;
    }

    estadoSugerencias = 'cargando';
    dibujarAmigos();

    try {
      sugerencias = await api.socialSugerencias();
      estadoSugerencias = 'listo';
    } catch {
      estadoSugerencias = 'sin-red';
    }

    dibujarAmigos();
  }

  async function descartar(alias) {
    const donde = sugerencias.findIndex((s) => s.perfil.alias === alias);
    if (donde < 0) return;

    // Se saca en el acto; si el servidor no contesta, vuelve a su lugar y se dice.
    const sacada = sugerencias[donde];
    sugerencias = sugerencias.filter((_, i) => i !== donde);
    dibujarAmigos();

    try {
      await api.socialDescartar(alias);
    } catch (error) {
      sugerencias = [...sugerencias.slice(0, donde), sacada, ...sugerencias.slice(donde)];
      d.avisar(error?.message || t('No se pudo descartar.'));
      dibujarAmigos();
    }
  }

  async function desdeContactos() {
    if (!puede().perfil) {
      if (await d.hojaDeCuenta('perfil')) go('cuenta-nueva');
      return;
    }

    let elegido;
    try {
      elegido = await d.elegirContacto();
    } catch (error) {
      d.avisar(error?.message || t('No se pudo abrir la agenda.'));
      return;
    }

    // Cancelar es una respuesta, no un error: se vuelve a la pantalla sin aviso (AD-42).
    if (!elegido) return;

    invitando = { nombre: elegido.name ?? '', telefono: elegido.phone ?? '', numero: numeroParaWhatsApp(elegido.phone) };
    dibujarAmigos();
  }

  const mensaje = (perfil) => mensajeDeInvitacion(perfil.alias, enlaceDelPerfil(perfil.numeroDeSocio));

  const invitarPorWhatsApp = () => {
    const numero = invitando?.numero;
    if (!numero) return;
    return conTuPerfil((perfil) => { d.abrirAfuera(enlaceDeWhatsApp({ numero, texto: mensaje(perfil) })); });
  };

  const invitarConOtraApp = () => conTuPerfil(async (perfil) => {
    if ((await d.compartirTexto(mensaje(perfil))) === 'copiado') d.avisarOk(t('Copiamos el mensaje para que lo pegues'));
  });

  /* --- Buscar --------------------------------------------------------------------------------- */

  let consulta = '';
  let estadoBusqueda = 'recientes';       // recientes | buscando | resultados | vacio | sin-red
  let resultados = [];
  let recientes = leerRecientes();
  let espera = null;
  let pedido = 0;

  function dibujarCuerpo() {
    if (!vivo) return;
    const cuerpo = host.querySelector?.('[data-cuerpo]');
    if (!cuerpo) return;

    cuerpo.innerHTML = cuerpoDeBusqueda({
      estado: estadoBusqueda,
      consulta: limpiar(consulta),
      recientes,
      resultados,
      enviando: seguir.enviando,
      yo: d.yo(),
      mono: mascota('alerta', { escala: 1.875, clase: 'so-mono' })
    });

    const borrar = host.querySelector?.('[data-accion="borrar"]');
    if (borrar) borrar.hidden = consulta === '';
  }

  async function buscar() {
    clearTimeout(espera);
    espera = null;

    const texto = limpiar(consulta);
    if (texto.length < MINIMO_PARA_BUSCAR) {
      estadoBusqueda = 'recientes';
      dibujarCuerpo();
      return;
    }

    const este = ++pedido;
    estadoBusqueda = 'buscando';
    dibujarCuerpo();

    try {
      const encontrados = await api.socialBuscar(texto);
      if (este !== pedido) return;          // ya se escribió otra cosa
      resultados = encontrados ?? [];
      estadoBusqueda = resultados.length ? 'resultados' : 'vacio';
    } catch {
      if (este !== pedido) return;
      estadoBusqueda = 'sin-red';
    }

    dibujarCuerpo();
  }

  /** Cada letra: lo de abajo cambia ya (sin buscar), y la búsqueda sale a los 300 ms de la última. */
  function alEscribir(valor) {
    consulta = String(valor ?? '');
    clearTimeout(espera);
    espera = null;
    pedido++;                                // lo que estaba viajando ya no importa

    if (limpiar(consulta).length < MINIMO_PARA_BUSCAR) {
      estadoBusqueda = 'recientes';
      dibujarCuerpo();
      return;
    }

    espera = setTimeout(buscar, PAUSA_DE_BUSQUEDA_MS);
  }

  function ponerEnElCampo(texto) {
    consulta = texto;
    const campo = host.querySelector?.('#so-buscar');
    if (campo) campo.value = texto;
  }

  const recordar = () => { recientes = sumarReciente(consulta); };

  function dibujarBuscar() {
    if (!vivo) return;
    host.innerHTML = buscarAmigos({ consulta });
    dibujarCuerpo();
  }

  /* --- seguir, igual en las dos ---------------------------------------------------------------- */

  const seguir = crearSeguir({
    puede,
    pedirCuenta: d.hojaDeCuenta,
    avisar: d.avisar,
    irACuenta: () => go('cuenta-nueva'),
    alCambiar: () => (enBuscar ? dibujarCuerpo() : dibujarAmigos()),
    alSeguir: (quien, ahora) => {
      const cambiar = (p) => (p.alias === quien ? { ...p, loSeguis: ahora } : p);
      resultados = resultados.map(cambiar);
      sugerencias = sugerencias.map((s) => ({ ...s, perfil: cambiar(s.perfil) }));
    }
  });

  /* --- los toques ------------------------------------------------------------------------------ */

  const ACCIONES = {
    volver: () => d.volver(),
    abrir: (boton) => {
      if (enBuscar) recordar();
      go(rutaA('camionero', boton.dataset.alias));
    },
    seguir: (boton) => seguir.alternar(boton.dataset.alias, false),
    dejar: (boton) => seguir.alternar(boton.dataset.alias, true),

    // Encontrá a tus amigos
    buscar: () => go(rutaA('amigos', 'buscar')),
    compartir,
    contactos: desdeContactos,
    descartar: (boton) => descartar(boton.dataset.alias),
    reintentar: () => cargarSugerencias(),
    'cerrar-invitar': () => { invitando = null; dibujarAmigos(); },
    'invitar-whatsapp': invitarPorWhatsApp,
    'invitar-otra': invitarConOtraApp,

    // Buscar
    borrar: () => {
      ponerEnElCampo('');
      alEscribir('');
      host.querySelector?.('#so-buscar')?.focus?.();
    },
    reciente: (boton) => {
      ponerEnElCampo(boton.dataset.texto ?? '');
      recordar();
      buscar();
    },
    'reintentar-busqueda': () => buscar(),
    invitar: compartir
  };

  const alTocar = (event) => {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    ACCIONES[boton.dataset.accion]?.(boton);
  };

  const alEscribirEnElCampo = (event) => {
    if (event.target?.id === 'so-buscar') alEscribir(event.target.value);
  };

  // Enter (la lupa del teclado) busca sin esperar, y lo buscado queda en los recientes.
  const alApretar = (event) => {
    if (event.key !== 'Enter' || event.target?.id !== 'so-buscar') return;
    event.preventDefault?.();
    consulta = String(event.target.value ?? '');
    recordar();
    buscar();
  };

  host.addEventListener('click', alTocar);
  host.addEventListener('input', alEscribirEnElCampo);
  host.addEventListener('keydown', alApretar);

  if (enBuscar) {
    dibujarBuscar();
    host.querySelector?.('#so-buscar')?.focus?.();
  } else {
    cargarSugerencias();
  }

  return () => {
    vivo = false;
    clearTimeout(espera);
    host.removeEventListener('click', alTocar);
    host.removeEventListener('input', alEscribirEnElCampo);
    host.removeEventListener('keydown', alApretar);
  };
}
