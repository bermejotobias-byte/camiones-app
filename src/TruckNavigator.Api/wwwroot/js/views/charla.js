/**
 * La conversación (spec 2026-10-26-lo-social-parte-3-chat §4, §6, §8 y §10): el hilo con sus
 * burbujas, el casillero, la hoja de mandar, grabar un audio, MI UBICACIÓN y ARMAR RUTA, y el ⋮
 * con Ver perfil, Bloquear y Reportar. La ruta es `charla/<id>`.
 *
 * El marcado es de chat/pantallas.js; acá están los pedidos y los toques.
 *
 * - **El casillero se dibuja una vez y no se toca nunca más** (la trampa de la trivia): una
 *   redibujada cierra el teclado de Android y pierde lo escrito. El hilo crece agregando nodos al
 *   final (o al principio al ir hacia atrás), nunca reescribiendo el anfitrión; las hojas van en
 *   su capa, la cabeza se reemplaza sola cuando llega.
 * - **Lo nuevo se pide cada 3 s desde el último número**, con el freno de red: con el servidor
 *   caído, 2 s, 5 s, 15 s, 60 s. Con la vista desmontada o la app en segundo plano no se pide
 *   nada. Un aviso de FCM con esta charla abierta pide en el acto (`avisoDeChat`).
 * - **Un mensaje no se manda dos veces**: lleva un id del teléfono; si la red no está, la burbuja
 *   queda con el relojito y se reintenta sola, con el mismo id, con el mismo freno.
 * - **Lo que viene del otro se escapa** (lo hacen las pantallas), y los archivos se bajan con la
 *   sesión y se muestran con `URL.createObjectURL`: una <img src> no lleva el Authorization.
 *
 * Los puentes de la cáscara (grabar, la foto, el sonido) son los de platform.js, con su respaldo de
 * navegador; `deps` los reemplaza en las pruebas.
 */

import { api } from '../api.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { chatAbierta, elegirFoto, getPosition, grabarAudio, sonarChat } from '../platform.js';
import { dejarDestinoPendiente, setState, state, tomarBorrador } from '../store.js';
import { askConfirm, toastError, toastOk } from '../ui.js';
import { t } from '../i18n.js';
import { frenoDeRed, esFalloDeRed } from '../mapa/reportes.js';
import { relojDelServidor } from '../juegos/trivia/reglas.js';
import { hojaDeReporte } from '../social/pantallas.js';
import {
  anteriores, burbuja, cabezaDeConversacion, fotoEntera, grabando, hilo, hojaDeMandar, menuDeCharla,
  pantallaDeCharla
} from '../chat/pantallas.js';
import { diaDe, duracion, horaDeBurbuja, mensajeDeRechazo, nuevoIdDelTelefono, tilde } from '../chat/reglas.js';

/** Cada cuánto se pide lo nuevo con la conversación a la vista (spec §8: el objetivo es 3 s). */
export const INTERVALO_DE_LA_CHARLA_MS = 3_000;

/** Correrse más que esto a la izquierda con el micrófono apretado cancela el audio. */
export const DESLIZAR_PARA_CANCELAR_PX = 80;

/** Lo mínimo y lo máximo de un audio (Domain/Chat/Chat.cs: AudioMinimoMs y AudioMaximoMs). */
export const AUDIO_MINIMO_MS = 1_000;
export const AUDIO_MAXIMO_MS = 120_000;

/**
 * Cada cuántas consultas se vuelve a mirar lo tuyo sin leer, para pasar de ✓ a ✓✓ con la charla a la
 * vista: la de cada 3 s pide sólo lo nuevo, y una de cada cinco (15 s) pide desde tu primer mensaje
 * sin leer. Sólo mientras haya alguno.
 */
export const CONSULTAS_POR_REPASO_DE_TILDES = 5;

/** Lo que se espera a la dirección de una ubicación antes de mandarla sin ella. */
const ESPERA_DE_LA_ETIQUETA_MS = 3_000;

/* --- quién está a la vista: lo usa el aviso de FCM ----------------------------------------------- */

let charlaAbierta = null;   // { id, pedirYa }
let bandejaAbierta = null;  // { pedirYa }

/** La bandeja se anota mientras está a la vista; devuelve cómo soltarse. */
export function escucharLaBandeja(vista) {
  bandejaAbierta = vista;
  return () => { if (bandejaAbierta === vista) bandejaAbierta = null; };
}

/**
 * El aviso que la cáscara recibe por FCM con la app abierta (`window.TN_avisoDeChat`, lo cuelga
 * app.js). Con la conversación de esa charla a la vista, pide lo nuevo en el acto y no suena; en
 * cualquier otra pantalla sube el globo de CHAT y suena el sonido del chat (spec §7 y §8).
 */
export function avisoDeChat(aviso, { sonar = sonarChat } = {}) {
  if (aviso?.charla && charlaAbierta && charlaAbierta.id === String(aviso.charla)) {
    charlaAbierta.pedirYa();
    return;
  }

  setState({ chatNoLeidos: (Number(state.chatNoLeidos) || 0) + 1 });
  bandejaAbierta?.pedirYa();
  sonar();
}

/* --- la vista ----------------------------------------------------------------------------------- */

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  avisarBien: toastOk,
  confirmar: askConfirm,
  getPosition,
  borrador: tomarBorrador,
  // Los puentes de la cáscara (platform.js); cancelar resuelve null y sólo un fallo rechaza.
  grabarAudio,
  elegirFoto,
  // Avisarle a la cáscara que esta charla está a la vista: borra su notificación.
  chatAbierta,
  // Volver a primer plano (`visibilitychange` a visible). Devuelve cómo soltarlo.
  alVolver: (f) => {
    const doc = globalThis.document;
    const oyente = () => { if (doc?.hidden !== true) f(); };
    doc?.addEventListener?.('visibilitychange', oyente);
    return () => doc?.removeEventListener?.('visibilitychange', oyente);
  },
  ahora: () => Date.now(),
  poner: (f, ms) => setTimeout(f, ms),
  sacar: (t) => clearTimeout(t),
  oculta: () => globalThis.document?.hidden === true,
  crearUrl: (blob) => globalThis.URL?.createObjectURL?.(blob) ?? '',
  soltarUrl: (url) => { try { globalThis.URL?.revokeObjectURL?.(url); } catch { /* ya no está */ } },
  crearAudio: (url) => new globalThis.Audio(url)
};

export function charlaView(host, { go, puede = () => ({ perfil: true }), args = [], deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const id = String(args[0] ?? '');
  host.className = 'chat';

  // El invitado no tiene charlas: el servidor no conoce su sesión. Ni un pedido (AD-51).
  if (!puede().perfil || !id) {
    if (!puede().perfil) d.hojaDeCuenta('chat').then((crear) => go(crear ? 'cuenta-nueva' : 'mapa'));
    else go('chat');
    return () => {};
  }

  let charla = null;                 // la ConversacionVista que llegó (alias, nivel)
  let reloj = () => d.ahora();
  let vivo = true;
  let ultimoNumero = null;           // el número más alto que se ve
  let primerNumero = null;           // el más bajo
  let ultimoAt = null;               // la hora del último con número
  let primerAt = null;
  let ultimoDibujadoAt = null;       // la del último dibujado al final (con número o viajando), para el separador
  let hayAnteriores = false;
  let cargandoAnteriores = false;
  let turno = null;                  // la próxima consulta de lo nuevo
  let pidiendo = false;
  let posicion = null;               // tu GPS, para el "a N km de vos" de una ubicación
  let hojaDeReportar = null;         // { elegido, texto, enviando } con la hoja de reportar abierta
  let consultas = 0;                 // las consultas de lo nuevo, para el repaso de las tildes

  const vistos = new Set();          // los números ya dibujados: lo que llega dos veces no se repite
  const mensajes = new Map();        // número → MensajeVista
  const urls = new Map();            // número → la url bajada del audio o la foto
  const pendientes = new Map();      // id del teléfono → { cuerpo, archivo }
  const frenoDeLectura = frenoDeRed();
  const frenoDeEnvio = frenoDeRed();
  let turnoDeEnvio = null;
  let enviando = false;

  host.innerHTML = pantallaDeCharla({ borrador: d.borrador(id) });

  const nodo = (selector) => host.querySelector(selector);
  const hiloNodo = () => nodo('#ch-hilo');
  const lista = () => nodo('#ch-mensajes');
  const campo = () => nodo('#ch-texto');
  const capa = () => nodo('#ch-capa');

  /* -------------------------------------------------------------- dibujar sin redibujar */

  const alFinal = () => {
    const h = hiloNodo();
    if (h) h.scrollTop = h.scrollHeight;
  };

  const cercaDelFinal = () => {
    const h = hiloNodo();
    return !h || (h.scrollHeight ?? 0) - (h.scrollTop ?? 0) - (h.clientHeight ?? 0) < 120;
  };

  function dibujarAnteriores() {
    const n = nodo('#ch-anteriores');
    if (n) n.innerHTML = anteriores({ hay: hayAnteriores, cargando: cargandoAnteriores });
  }

  const opciones = () => ({ posicion, archivoUrl: (m) => urls.get(m.numero) ?? null });

  function anotar(lote) {
    for (const m of lote) {
      vistos.add(m.numero);
      mensajes.set(m.numero, m);
      if (ultimoNumero === null || m.numero > ultimoNumero) { ultimoNumero = m.numero; ultimoAt = m.at; }
      if (primerNumero === null || m.numero < primerNumero) { primerNumero = m.numero; primerAt = m.at; }
    }
  }

  /** Dibuja al final del hilo, con el separador sólo si cambió el día. */
  function dibujarAlFinal(lote, archivoUrl) {
    const html = hilo(lote, reloj(), { ...opciones(), ...(archivoUrl ? { archivoUrl } : {}), diaAnterior: ultimoDibujadoAt });
    lista()?.insertAdjacentHTML('beforeend', html);
    ultimoDibujadoAt = lote.at(-1).at;
  }

  /** Lo nuevo va al final, como llega (lo que está viajando queda en su lugar, con su hora). */
  function agregarAlFinal(lote) {
    const nuevos = lote.filter((m) => !vistos.has(m.numero));
    if (!nuevos.length) return [];

    const pegado = cercaDelFinal();
    dibujarAlFinal(nuevos);
    anotar(nuevos);
    bajarArchivos(nuevos);
    if (pegado) alFinal();
    return nuevos;
  }

  /** Lo más viejo va al principio, y el scroll se queda donde estaba el dedo. */
  function agregarAlPrincipio(lote) {
    const viejos = lote.filter((m) => !vistos.has(m.numero));
    if (!viejos.length) return;

    const h = hiloNodo();
    const antes = h?.scrollHeight ?? 0;
    const arriba = h?.scrollTop ?? 0;

    // Si lo viejo termina el mismo día con que empezaba el hilo, el separador de arriba sobra.
    if (primerAt !== null && diaDe(viejos.at(-1).at) === diaDe(primerAt)) {
      lista()?.querySelector('.ch-dia')?.remove();
    }

    lista()?.insertAdjacentHTML('afterbegin', hilo(viejos, reloj(), opciones()));
    anotar(viejos);
    bajarArchivos(viejos);

    if (h) h.scrollTop = arriba + ((h.scrollHeight ?? 0) - antes);
  }

  /* -------------------------------------------------------------- leer */

  async function abrir() {
    try {
      const conversacion = await api.chatConversacion(id);
      if (!vivo) return;
      recibir(conversacion);
      charla = conversacion;
      const cabeza = nodo('.ch-conv-cabeza');
      if (cabeza) cabeza.outerHTML = cabezaDeConversacion(conversacion);
      hayAnteriores = Boolean(conversacion.hayAnteriores);
      dibujarAnteriores();
      agregarAlFinal(conversacion.mensajes ?? []);
      alFinal();
      marcarLeido();
      ubicarmeSiHaceFalta();
      frenoDeLectura.exito(null, d.ahora());
      programar(INTERVALO_DE_LA_CHARLA_MS);
    } catch (error) {
      if (!vivo) return;
      if (error?.status === 404) {
        d.avisar(mensajeDeRechazo(error));
        go('chat');
        return;
      }
      programar(frenoDeLectura.fallo(error, d.ahora()) || INTERVALO_DE_LA_CHARLA_MS, abrir);
    }
  }

  /** Cada respuesta trae la hora del servidor: los separadores cuentan contra ella. */
  function recibir(respuesta) {
    if (respuesta?.ahora) reloj = relojDelServidor(respuesta.ahora);
  }

  function programar(ms, que = pedirLoNuevo) {
    if (!vivo) return;
    if (turno !== null) d.sacar(turno);
    turno = d.poner(() => { turno = null; que(); }, ms);
  }

  async function pedirLoNuevo() {
    if (!vivo || pidiendo) return;

    if (d.oculta() || !frenoDeLectura.permite(d.ahora())) {
      programar(INTERVALO_DE_LA_CHARLA_MS);
      return;
    }

    pidiendo = true;
    let espera = INTERVALO_DE_LA_CHARLA_MS;

    try {
      consultas += 1;
      const r = await api.chatConversacion(id, { desde: desdeDondePedir() });
      if (!vivo) return;
      frenoDeLectura.exito(null, d.ahora());
      recibir(r);
      ponerTildes(r?.mensajes ?? []);
      const nuevos = agregarAlFinal(r?.mensajes ?? []);
      if (nuevos.some((m) => !m.esTuyo)) marcarLeido();
    } catch (error) {
      if (!vivo) return;
      const frenada = frenoDeLectura.fallo(error, d.ahora());
      if (frenada > 0) espera = frenada;
    } finally {
      pidiendo = false;
    }

    programar(espera);
  }

  /** Desde el último número; una de cada cinco, desde tu primer mensaje que el otro no leyó. */
  function desdeDondePedir() {
    const desde = ultimoNumero ?? 0;
    if (consultas % CONSULTAS_POR_REPASO_DE_TILDES !== 0) return desde;
    const sinLeer = [...mensajes.values()].filter((m) => m.esTuyo && !m.leido).map((m) => m.numero);
    return sinLeer.length ? Math.min(desde, Math.min(...sinLeer) - 1) : desde;
  }

  /** Lo tuyo que el otro ya leyó pasa a ✓✓: cambia la hora de la burbuja, nada más. */
  function ponerTildes(lote) {
    for (const m of lote) {
      const antes = mensajes.get(m.numero);
      if (!antes || !m.esTuyo || !m.leido || antes.leido) continue;
      mensajes.set(m.numero, { ...antes, leido: true });
      const hora = lista()?.querySelector(`[data-numero="${m.numero}"] .ch-msj-hora`);
      if (hora) hora.textContent = [horaDeBurbuja(m.at), tilde(m)].filter(Boolean).join(' ');
    }
  }

  /**
   * El "a N km de vos" de una ubicación del otro: si hay alguna, se pide el GPS una vez, en
   * silencio, y se redibujan sólo esas burbujas.
   */
  async function ubicarmeSiHaceFalta() {
    const ubicaciones = [...mensajes.values()].filter((m) => m.tipo === 'ubicacion' && !m.esTuyo);
    if (!ubicaciones.length || posicion) return;

    try {
      const punto = await d.getPosition();
      if (!vivo || !Number.isFinite(punto?.lat) || !Number.isFinite(punto?.lng)) return;
      posicion = { lat: punto.lat, lng: punto.lng };
    } catch {
      return; // sin GPS no se dice la distancia
    }

    for (const m of ubicaciones) {
      const burbujaVieja = lista()?.querySelector(`[data-numero="${m.numero}"]`);
      if (burbujaVieja) burbujaVieja.outerHTML = burbuja(m, { ahoraMs: reloj(), ...opciones() });
    }
  }

  /** Lo que se pide en el acto: un aviso de FCM de esta charla. */
  function pedirYa() {
    if (charla === null) return; // todavía abriendo: la primera página ya trae lo último
    if (turno !== null) { d.sacar(turno); turno = null; }
    pedirLoNuevo();
  }

  /** Leído hasta el último que se ve, y el globo de CHAT al día. */
  async function marcarLeido() {
    if (ultimoNumero === null) return;
    try {
      await api.chatLeido(id, ultimoNumero);
      const globo = await api.chatNoLeidos();
      if (vivo && globo) setState({ chatNoLeidos: globo.total });
    } catch {
      // Se vuelve a marcar con lo próximo que llegue.
    }
  }

  async function verAnteriores() {
    if (!hayAnteriores || cargandoAnteriores || primerNumero === null) return;
    cargandoAnteriores = true;
    dibujarAnteriores();

    try {
      const r = await api.chatConversacion(id, { antes: primerNumero });
      if (!vivo) return;
      recibir(r);
      hayAnteriores = Boolean(r?.hayAnteriores);
      agregarAlPrincipio(r?.mensajes ?? []);
    } catch (error) {
      if (vivo && !esFalloDeRed(error)) d.avisar(mensajeDeRechazo(error));
    } finally {
      cargandoAnteriores = false;
      if (vivo) dibujarAnteriores();
    }
  }

  /* -------------------------------------------------------------- los archivos */

  async function urlDe(numero) {
    if (urls.has(numero)) return urls.get(numero);
    const m = mensajes.get(numero);
    if (!m?.archivo) return null;
    const blob = await api.chatArchivo(id, m.archivo);
    if (!vivo || !blob) return null;
    const url = d.crearUrl(blob);
    urls.set(numero, url);
    return url;
  }

  /** Las fotos se bajan solas, de a una por burbuja, y se ponen en su lugar sin redibujar nada más. */
  function bajarArchivos(lote) {
    for (const m of lote) {
      if (m.tipo !== 'foto' || !m.archivo || urls.has(m.numero)) continue;
      urlDe(m.numero).then((url) => {
        const lugar = url && lista()?.querySelector(`[data-numero="${m.numero}"] .ch-foto-img`);
        if (lugar) lugar.innerHTML = `<img src="${String(url).replace(/"/g, '&quot;')}" alt="${t('Foto')}">`;
      }).catch(() => { /* queda el lugar vacío; se vuelve a intentar al tocarla */ });
    }
  }

  let sonando = null; // { numero, audio, boton }

  function pararElAudio() {
    if (!sonando) return;
    try { sonando.audio.pause(); } catch { /* ya paró */ }
    sonando.boton?.classList?.remove('es-sonando');
    sonando = null;
  }

  /** Uno por vez: arrancar otro para el anterior. */
  async function reproducir(boton) {
    const numero = Number(boton.dataset.numero);
    if (sonando?.numero === numero) { pararElAudio(); return; }
    pararElAudio();

    let url;
    try {
      url = await urlDe(numero);
    } catch (error) {
      d.avisar(mensajeDeRechazo(error));
      return;
    }

    if (!url || !vivo) return;
    const audio = d.crearAudio(url);
    sonando = { numero, audio, boton };
    boton.classList?.add('es-sonando');
    audio.addEventListener?.('ended', () => { if (sonando?.audio === audio) pararElAudio(); });
    try { await audio.play(); } catch { pararElAudio(); }
  }

  async function verFoto(boton) {
    let url;
    try {
      url = await urlDe(Number(boton.dataset.numero));
    } catch (error) {
      d.avisar(mensajeDeRechazo(error));
      return;
    }
    if (url && vivo && capa()) capa().innerHTML = fotoEntera(url);
  }

  /* -------------------------------------------------------------- mandar */

  /** Dibuja lo que se manda con el relojito, ya, y lo manda. */
  function mandar(cuerpo, archivo = null, vista = {}) {
    const idDelTelefono = nuevoIdDelTelefono();
    const local = {
      numero: null, esTuyo: true, leido: false, at: new Date(reloj()).toISOString(),
      texto: null, duracionMs: null, latitud: null, longitud: null, precision: null, etiqueta: null, archivo: null,
      ...cuerpo, ...vista, pendiente: true, idDelTelefono
    };

    pendientes.set(idDelTelefono, { cuerpo: { ...cuerpo, idDelTelefono }, archivo, local });
    dibujarAlFinal([local], () => vista.urlLocal ?? null);
    alFinal();
    enviarPendientes();
  }

  /** Manda lo que está con relojito, en orden, con el mismo id. Para en la primera falla de red. */
  async function enviarPendientes() {
    if (enviando || !vivo) return;
    enviando = true;

    try {
      for (const [idDelTelefono, p] of pendientes) {
        if (!vivo) return;
        let mensaje;

        try {
          mensaje = p.archivo
            ? await api.chatMandarArchivo(id, { idDelTelefono, tipo: p.cuerpo.tipo, duracionMs: p.cuerpo.duracionMs, blob: p.archivo })
            : await api.chatMandar(id, p.cuerpo);
        } catch (error) {
          if (!vivo) return;
          const espera = frenoDeEnvio.fallo(error, d.ahora());
          if (espera > 0) {
            // Sin red: queda con el relojito y se vuelve a probar sola, con el mismo id.
            if (turnoDeEnvio !== null) d.sacar(turnoDeEnvio);
            turnoDeEnvio = d.poner(() => { turnoDeEnvio = null; enviarPendientes(); }, espera);
            return;
          }

          // El servidor dijo que no: la burbuja se va, y lo escrito vuelve al campo si estaba vacío.
          pendientes.delete(idDelTelefono);
          quitarPendiente(idDelTelefono);
          if (p.cuerpo.tipo === 'texto' && campo() && !campo().value) { campo().value = p.cuerpo.texto; alEscribirTexto(); }
          d.avisar(mensajeDeRechazo(error));
          continue;
        }

        frenoDeEnvio.exito(null, d.ahora());
        pendientes.delete(idDelTelefono);
        confirmar(idDelTelefono, mensaje, p);
      }
    } finally {
      enviando = false;
    }
  }

  function quitarPendiente(idDelTelefono) {
    lista()?.querySelector(`[data-id-telefono="${idDelTelefono}"]`)?.remove();
  }

  /** El servidor lo guardó: la burbuja pendiente pasa a ser la de verdad (o se va, si ya llegó). */
  function confirmar(idDelTelefono, mensaje, p) {
    const pendiente = lista()?.querySelector(`[data-id-telefono="${idDelTelefono}"]`);
    if (!mensaje || vistos.has(mensaje.numero)) {
      pendiente?.remove();
      return;
    }

    if (p.local.urlLocal) urls.set(mensaje.numero, p.local.urlLocal);
    anotar([mensaje]);
    const html = burbuja(mensaje, { ahoraMs: reloj(), ...opciones(), archivoUrl: urls.get(mensaje.numero) ?? null });
    if (pendiente) pendiente.outerHTML = html;
    else dibujarAlFinal([mensaje]);
  }

  /** ENVIAR: lo escrito sale ya, el campo queda vacío y con el foco. Un doble toque no manda dos. */
  function enviarTexto() {
    const c = campo();
    const texto = String(c?.value ?? '').trim();
    if (!texto) return;
    c.value = '';
    alEscribirTexto();
    c.focus?.();
    mandar({ tipo: 'texto', texto });
  }

  /** MI UBICACIÓN: la posición de ahora, con su precisión y, si el geocoding contesta a tiempo, la calle. */
  async function mandarUbicacion() {
    cerrarCapa();
    let punto;

    try {
      punto = await d.getPosition();
    } catch {
      if (vivo) d.avisar(t('No hay señal de GPS: no se mandó tu ubicación.'));
      return;
    }

    if (!vivo || !Number.isFinite(punto?.lat) || !Number.isFinite(punto?.lng)) {
      if (vivo) d.avisar(t('No hay señal de GPS: no se mandó tu ubicación.'));
      return;
    }

    posicion = { lat: punto.lat, lng: punto.lng };
    const precision = punto.precision ?? punto.accuracy ?? null;
    let etiqueta = null;

    try {
      const lugar = await Promise.race([
        api.reverseGeocode(punto.lat, punto.lng),
        new Promise((resolver) => d.poner(() => resolver(null), ESPERA_DE_LA_ETIQUETA_MS))
      ]);
      etiqueta = lugar?.label ? String(lugar.label).slice(0, 120) : null;
    } catch {
      // Sin la calle se manda igual: la etiqueta es un extra, no una condición.
    }

    if (!vivo) return;
    mandar({ tipo: 'ubicacion', latitud: punto.lat, longitud: punto.lng, precision: Number.isFinite(precision) ? precision : null, etiqueta });
  }

  async function mandarFoto(origen) {
    cerrarCapa();
    let foto;
    try {
      foto = await d.elegirFoto(origen);
    } catch (error) {
      // Un fallo con motivo (sin permiso de la cámara, no se pudo leer) se dice; cancelar resuelve null.
      if (vivo) d.avisar(mensajeDeRechazo(error));
      return;
    }
    if (!vivo || !foto?.blob) return;
    const urlLocal = d.crearUrl(foto.blob);
    mandar({ tipo: 'foto' }, foto.blob, { urlLocal });
  }

  /* -------------------------------------------------------------- grabar un audio */

  let grabacion = null; // { control, desdeX, inicio, reloj, tope }

  function dibujarGrabando(segundos) {
    const n = nodo('#ch-grabando');
    if (!n) return;
    const tiempo = n.querySelector('.ch-tiempo');
    if (tiempo) tiempo.textContent = duracion(segundos * 1000);
    else n.innerHTML = grabando(segundos);
  }

  function limpiarGrabacion() {
    if (!grabacion) return;
    d.sacar(grabacion.reloj);
    d.sacar(grabacion.tope);
    grabacion = null;
    const n = nodo('#ch-grabando');
    if (n) n.innerHTML = '';
  }

  function empezarAGrabar(event) {
    if (grabacion) return;
    pararElAudio();
    const control = d.grabarAudio();
    if (!control) return;

    grabacion = { control, desdeX: Number(event.clientX) || 0, inicio: d.ahora(), reloj: null, tope: null };
    dibujarGrabando(0);

    const latir = () => {
      if (!grabacion) return;
      dibujarGrabando(Math.floor((d.ahora() - grabacion.inicio) / 1000));
      grabacion.reloj = d.poner(latir, 1000);
    };
    grabacion.reloj = d.poner(latir, 1000);

    // A los dos minutos se manda solo.
    grabacion.tope = d.poner(() => terminarDeGrabar(), AUDIO_MAXIMO_MS);
  }

  function cancelarGrabacion() {
    if (!grabacion) return;
    try { grabacion.control.cancelar?.(); } catch { /* ya cortó */ }
    limpiarGrabacion();
  }

  async function terminarDeGrabar() {
    if (!grabacion) return;
    const { control, inicio } = grabacion;
    limpiarGrabacion();

    let audio;
    try {
      audio = await control.detener();
    } catch (error) {
      if (vivo) d.avisar(mensajeDeRechazo(error));
      return;
    }

    if (!vivo || !audio?.blob) return;
    const ms = Number(audio.duracionMs ?? d.ahora() - inicio);

    // Un toque sin querer no se manda.
    if (!(ms >= AUDIO_MINIMO_MS)) return;
    mandar({ tipo: 'audio', duracionMs: Math.min(ms, AUDIO_MAXIMO_MS) }, audio.blob);
  }

  const alApretar = (event) => {
    if (event.target?.closest?.('[data-accion]')?.dataset?.accion !== 'mic') return;
    event.preventDefault?.();
    empezarAGrabar(event);
  };

  const alMover = (event) => {
    if (grabacion && grabacion.desdeX - (Number(event.clientX) || 0) > DESLIZAR_PARA_CANCELAR_PX) cancelarGrabacion();
  };

  const alSoltar = () => { if (grabacion) terminarDeGrabar(); };

  /* -------------------------------------------------------------- el ⋮ */

  function cerrarCapa() {
    hojaDeReportar = null;
    if (capa()) capa().innerHTML = '';
  }

  function abrirMenu() {
    if (charla && capa()) capa().innerHTML = menuDeCharla(charla.alias);
  }

  async function bloquear() {
    if (!charla) return;
    cerrarCapa();
    const si = await d.confirmar({
      title: t('¿Bloquear a {alias}?', { alias: charla.alias }),
      message: t('No te va a poder escribir, ni invitar, ni desafiar. No se le avisa nada.'),
      confirmLabel: t('Bloquear'),
      danger: true
    });
    if (!si || !vivo) return;

    try {
      await api.bloquear(charla.alias);
      if (vivo) go('chat');
    } catch (error) {
      if (vivo) d.avisar(mensajeDeRechazo(error));
    }
  }

  function dibujarReporte() {
    if (capa() && hojaDeReportar) capa().innerHTML = hojaDeReporte({ alias: charla?.alias ?? '', ...hojaDeReportar });
  }

  async function enviarReporte() {
    if (!hojaDeReportar?.elegido || hojaDeReportar.enviando || !charla) return;
    const texto = nodo('#so-reporte-texto')?.value ?? hojaDeReportar.texto;
    hojaDeReportar = { ...hojaDeReportar, texto, enviando: true };
    dibujarReporte();

    try {
      await api.socialReportar(charla.alias, hojaDeReportar.elegido, texto);
      if (!vivo) return;
      cerrarCapa();
      d.avisarBien(t('Gracias: el reporte quedó guardado.'));
    } catch (error) {
      if (!vivo) return;
      hojaDeReportar = { ...hojaDeReportar, enviando: false };
      dibujarReporte();
      d.avisar(error?.status === 409 ? t('Ya lo reportaste por ese motivo.') : mensajeDeRechazo(error));
    }
  }

  /* -------------------------------------------------------------- los toques */

  /** Con texto escrito el micrófono pasa a ser ENVIAR: cambia una clase, nada se redibuja. */
  function alEscribirTexto() {
    const escribir = nodo('.ch-escribir');
    const hay = Boolean(String(campo()?.value ?? '').trim());
    escribir?.classList?.toggle('con-texto', hay);
  }

  const alEscribir = (event) => {
    if (event.target?.id === 'ch-texto') alEscribirTexto();
    else if (event.target?.id === 'so-reporte-texto' && hojaDeReportar) hojaDeReportar.texto = event.target.value;
  };

  /** Arriba de todo del hilo se piden los anteriores. */
  const alScrollear = (event) => {
    if (event.target?.id === 'ch-hilo' && (event.target.scrollTop ?? 1) < 40) verAnteriores();
  };

  const ACCIONES = {
    volver: () => go('chat'),
    menu: abrirMenu,
    'ver-perfil': () => charla && go(rutaA('camionero', charla.alias)),
    bloquear,
    reportar: () => { hojaDeReportar = { elegido: null, texto: '', enviando: false }; dibujarReporte(); },
    motivo: (b) => { hojaDeReportar = { ...hojaDeReportar, elegido: b.dataset.motivo }; dibujarReporte(); },
    'enviar-reporte': enviarReporte,
    'cerrar-hoja': cerrarCapa,
    'cerrar-foto': cerrarCapa,
    mas: () => { if (capa()) capa().innerHTML = hojaDeMandar(); },
    camara: () => mandarFoto('camara'),
    galeria: () => mandarFoto('galeria'),
    ubicacion: mandarUbicacion,
    enviar: enviarTexto,
    anteriores: verAnteriores,
    reproducir,
    'ver-foto': verFoto,
    'armar-ruta': (b) => {
      dejarDestinoPendiente({ lat: Number(b.dataset.lat), lng: Number(b.dataset.lng), label: b.dataset.label });
      go('mapa');
    }
  };

  const alTocar = (event) => {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    ACCIONES[boton.dataset.accion]?.(boton);
  };

  const ESCUCHAS = [
    ['click', alTocar], ['input', alEscribir], ['scroll', alScrollear],
    ['pointerdown', alApretar], ['pointermove', alMover], ['pointerup', alSoltar], ['pointercancel', cancelarGrabacion]
  ];
  for (const [tipo, f] of ESCUCHAS) host.addEventListener(tipo, f, tipo === 'scroll' ? true : undefined);

  const yo = { id, pedirYa };
  charlaAbierta = yo;

  abrir();

  // Abrir la conversación borra su notificación (spec §7): al montar y al volver a la app con ella a la vista.
  d.chatAbierta(id);
  const soltarAlVolver = d.alVolver(() => { if (vivo) d.chatAbierta(id); });

  return () => {
    vivo = false;
    soltarAlVolver?.();
    if (charlaAbierta === yo) charlaAbierta = null;
    if (turno !== null) d.sacar(turno);
    if (turnoDeEnvio !== null) d.sacar(turnoDeEnvio);
    cancelarGrabacion();
    pararElAudio();
    for (const url of urls.values()) d.soltarUrl(url);
    for (const p of pendientes.values()) if (p.local.urlLocal) d.soltarUrl(p.local.urlLocal);
    for (const [tipo, f] of ESCUCHAS) host.removeEventListener(tipo, f, tipo === 'scroll' ? true : undefined);
  };
}
