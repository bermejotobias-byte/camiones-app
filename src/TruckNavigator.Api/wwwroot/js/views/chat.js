/**
 * Charlas, la bandeja del chat (spec 2026-10-26-lo-social-parte-3-chat §4, §7 y §8): las
 * invitaciones que te mandaron con ACEPTAR y AHORA NO, tus charlas con su último mensaje y sus no
 * leídos, y las que esperás. La ruta es `chat`.
 *
 * El marcado es de chat/pantallas.js; acá están los pedidos y los toques, por `data-accion`.
 *
 * - **El invitado no pide nada** (AD-51): ve la cabeza, el mono y la hoja de cuenta.
 * - **La cabeza con la lupa se dibuja una vez**; lo que se redibuja es el cuerpo (`#ch-cuerpo`), así
 *   que escribir en la lupa no cierra el teclado. La lupa filtra lo que ya llegó, sin pedir.
 * - **Se vuelve a pedir cada 5 s, con el freno de red** (CLAUDE.md, la trampa del `idle`): con el
 *   servidor caído, a los 2 s, 5 s, 15 s y 60 s; en cuanto vuelve, cada 5 s otra vez. Con la vista
 *   desmontada o la app en segundo plano no se pide nada.
 * - **La primera vez que se abre** se ofrece habilitar las notificaciones, con el mono (spec §7).
 *   Si se niega, la bandeja lo dice con un botón para habilitarlas.
 *
 * Las dependencias de afuera (los puentes de la cáscara, el reloj, el almacenamiento) llegan en
 * `deps` para probarla sin navegador.
 */

import { api } from '../api.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { pedirPermisoDeAvisos } from '../platform.js';
import { setState } from '../store.js';
import { toastError } from '../ui.js';
import { frenoDeRed } from '../mapa/reportes.js';
import { relojDelServidor } from '../juegos/trivia/reglas.js';
import { bandeja, bandejaDelInvitado, cuerpoDeBandeja, hojaDePermiso } from '../chat/pantallas.js';
import { mensajeDeRechazo } from '../chat/reglas.js';
import { escucharLaBandeja } from './charla.js';

/** Cada cuánto se vuelve a pedir la bandeja con la pantalla a la vista. */
export const INTERVALO_DE_LA_BANDEJA_MS = 5_000;

/** Las marcas del permiso de notificaciones: si ya se preguntó, y qué contestó el teléfono. */
export const MARCA_PREGUNTADO = 'tn.chat.permisoPreguntado';
export const MARCA_PERMISO = 'tn.chat.permisoAvisos';

const leer = (clave) => {
  try {
    return globalThis.localStorage?.getItem(clave) ?? null;
  } catch {
    return null;
  }
};

const guardar = (clave, valor) => {
  try {
    globalThis.localStorage?.setItem(clave, valor);
  } catch {
    // Sin almacenamiento (una ventana privada) se vuelve a preguntar la próxima vez: no rompe nada.
  }
};

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  // El puente de la cáscara (`TN_permisoAvisos`); en el navegador, 'si'.
  pedirPermisoDeAvisos,
  ahora: () => Date.now(),
  poner: (f, ms) => setTimeout(f, ms),
  sacar: (t) => clearTimeout(t),
  oculta: () => globalThis.document?.hidden === true,
  leer,
  guardar
};

export function chatView(host, { go, puede = () => ({ perfil: true }), deps = {} }) {
  const d = { ...porDefecto, ...deps };
  host.className = 'chat';

  /** Los toques, por `data-accion`, contra la tabla que corresponda. */
  const tocando = (acciones) => (event) => {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    acciones[boton.dataset.accion]?.(boton);
  };

  // El invitado: la cabeza y el mono, y la hoja de cuenta. Ni un pedido (AD-51).
  if (!puede().perfil) {
    host.innerHTML = bandejaDelInvitado();
    const pedirCuenta = async () => { if (await d.hojaDeCuenta('chat')) go('cuenta-nueva'); };
    const alTocarComoInvitado = tocando({ volver: () => go('mapa'), 'crear-cuenta': pedirCuenta });
    host.addEventListener('click', alTocarComoInvitado);
    pedirCuenta();
    return () => host.removeEventListener('click', alTocarComoInvitado);
  }

  let datos;                      // BandejaDeChat | null (no llegó) | undefined (cargando)
  let reloj = () => d.ahora();
  let filtro = '';
  let sinPermiso = d.leer(MARCA_PERMISO) === 'no';
  let vivo = true;
  let turno = null;               // el próximo pedido programado
  let pidiendo = false;
  const contestando = new Set();  // las invitaciones con ACEPTAR o AHORA NO viajando
  const freno = frenoDeRed();

  // La capa de la hoja de permiso va aparte del cuerpo: redibujar la bandeja no la cierra.
  host.innerHTML = bandeja({ datos, ahoraMs: reloj(), sinPermiso }) + '<div class="ch-capa" id="ch-capa-permiso"></div>';

  /**
   * Redibuja SOLO el cuerpo: la lupa y su campo quedan como estaban. Y sólo si cambió: la consulta
   * de cada 5 s casi siempre trae lo mismo, y reemplazar un botón bajo el dedo se come el toque.
   */
  let dibujado = null;
  function dibujarCuerpo() {
    if (!vivo) return;
    const cuerpo = host.querySelector('#ch-cuerpo');
    const html = cuerpoDeBandeja({ datos, ahoraMs: reloj(), sinPermiso, filtro });
    if (!cuerpo || html === dibujado) return;
    cuerpo.innerHTML = html;
    dibujado = html;
  }

  /* -------------------------------------------------------------- pedir, con freno */

  function programar(ms) {
    if (!vivo) return;
    if (turno !== null) d.sacar(turno);
    turno = d.poner(() => { turno = null; pedir(); }, ms);
  }

  async function pedir() {
    if (!vivo || pidiendo) return;

    // En segundo plano no se pide: se vuelve a mirar en el próximo turno.
    if (d.oculta() || !freno.permite(d.ahora())) {
      programar(INTERVALO_DE_LA_BANDEJA_MS);
      return;
    }

    pidiendo = true;
    let espera = INTERVALO_DE_LA_BANDEJA_MS;

    try {
      const r = await api.chat();
      if (!vivo) return;
      freno.exito(null, d.ahora());
      if (r?.ahora) reloj = relojDelServidor(r.ahora);
      datos = r;
      setState({ chatNoLeidos: totalDe(r) });
    } catch (error) {
      if (!vivo) return;
      const frenada = freno.fallo(error, d.ahora());
      if (frenada > 0) espera = frenada;
      if (datos === undefined) datos = null;
    } finally {
      pidiendo = false;
    }

    dibujarCuerpo();
    programar(espera);
  }

  /** Lo que se pide en el acto (un aviso que llegó con la bandeja abierta, REINTENTAR). */
  function pedirYa() {
    if (turno !== null) { d.sacar(turno); turno = null; }
    pedir();
  }

  /* -------------------------------------------------------------- las invitaciones */

  async function aceptar(id) {
    if (!id || contestando.has(id)) return;
    contestando.add(id);
    try {
      await api.chatAceptar(id);
      if (vivo) go(rutaA('charla', id));
    } catch (error) {
      if (vivo) d.avisar(mensajeDeRechazo(error));
    } finally {
      contestando.delete(id);
    }
  }

  async function ahoraNo(id) {
    if (!id || contestando.has(id)) return;
    contestando.add(id);
    try {
      await api.chatAhoraNo(id);
      if (!vivo) return;
      // La fila se va: para el que invitó sigue "Esperando", y a vos no te vuelve a aparecer.
      if (datos) datos = { ...datos, recibidas: (datos.recibidas ?? []).filter((i) => i.charlaId !== id) };
      dibujarCuerpo();
    } catch (error) {
      if (vivo) d.avisar(mensajeDeRechazo(error));
    } finally {
      contestando.delete(id);
    }
  }

  /* -------------------------------------------------------------- el permiso de notificaciones */

  function mostrarPermiso() {
    const capa = host.querySelector('#ch-capa-permiso');
    if (capa) capa.innerHTML = hojaDePermiso();
  }

  function cerrarPermiso() {
    const capa = host.querySelector('#ch-capa-permiso');
    if (capa) capa.innerHTML = '';
  }

  async function habilitar() {
    cerrarPermiso();
    const respuesta = await d.pedirPermisoDeAvisos();
    if (!vivo) return;
    sinPermiso = respuesta !== 'si';
    d.guardar(MARCA_PERMISO, sinPermiso ? 'no' : 'si');
    dibujarCuerpo();
  }

  function ahoraNoAlPermiso() {
    cerrarPermiso();
    sinPermiso = true;
    d.guardar(MARCA_PERMISO, 'no');
    dibujarCuerpo();
  }

  /* -------------------------------------------------------------- los toques */

  function lupa() {
    const campo = host.querySelector('.ch-buscar');
    if (!campo) return;
    const abrir = campo.hidden !== false;
    campo.hidden = !abrir;
    if (abrir) host.querySelector('#ch-buscar')?.focus?.();
    else if (filtro) { filtro = ''; const input = host.querySelector('#ch-buscar'); if (input) input.value = ''; dibujarCuerpo(); }
  }

  const ACCIONES = {
    volver: () => go('mapa'),
    lupa,
    abrir: (b) => b.dataset.id && go(rutaA('charla', b.dataset.id)),
    aceptar: (b) => aceptar(b.dataset.id),
    'ahora-no': (b) => ahoraNo(b.dataset.id),
    'buscar-camioneros': () => go(rutaA('amigos', 'buscar')),
    reintentar: () => { datos = undefined; dibujarCuerpo(); pedirYa(); },
    'habilitar-avisos': habilitar,
    'permiso-si': habilitar,
    'permiso-no': ahoraNoAlPermiso,
    'cerrar-hoja': ahoraNoAlPermiso
  };

  /** La lupa: filtra lo que ya llegó, sin pedir, y sin tocar el campo donde se escribe. */
  const alEscribir = (event) => {
    if (event.target?.id !== 'ch-buscar') return;
    filtro = event.target.value ?? '';
    dibujarCuerpo();
  };

  const alTocar = tocando(ACCIONES);
  host.addEventListener('click', alTocar);
  host.addEventListener('input', alEscribir);

  // Un aviso de FCM con la bandeja a la vista la vuelve a pedir en el acto (spec §8).
  const soltarAvisos = escucharLaBandeja({ pedirYa });

  // La primera vez que se abre CHAT, el mono ofrece las notificaciones (spec §7).
  if (d.leer(MARCA_PREGUNTADO) === null) {
    d.guardar(MARCA_PREGUNTADO, '1');
    mostrarPermiso();
  }

  pedir();

  return () => {
    vivo = false;
    if (turno !== null) d.sacar(turno);
    turno = null;
    soltarAvisos();
    host.removeEventListener('click', alTocar);
    host.removeEventListener('input', alEscribir);
  };
}

/** El número del globo de CHAT según la bandeja: los no leídos de cada charla más las invitaciones. */
export function totalDe(bandejaDeChat) {
  if (!bandejaDeChat) return null;
  const mensajes = (bandejaDeChat.charlas ?? []).reduce((suma, c) => suma + (Number(c.noLeidos) || 0), 0);
  return mensajes + (bandejaDeChat.recibidas ?? []).length;
}
