/**
 * El visor 360 de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §3): Pannellum 2.5.6
 * vendorizado en `vendor/pannellum/`, sin paso de compilación.
 *
 * Dos cosas que no se ven hasta jugar:
 *  - La imagen PIDE CUENTA (Bearer) y Pannellum la carga por url, sin cabeceras. Por eso se baja
 *    acá con la sesión, contra la base del backend (en la app Android la web corre en otro origen
 *    que la API), y a Pannellum se le da un blob url que `destruir()` libera.
 *  - `minPitch` sale del banco: más abajo de eso se ve el auto de la cámara.
 *
 * Con *reducir movimiento* nada se mueve solo: Pannellum no anima nada si no se lo pedís
 * (autoRotate 0), y la inercia al soltar se apaga con friction 1. Arrastrar sigue andando.
 */

import { currentSession, currentApiBase } from '../../api.js';

/** La imagen no se pudo bajar. `status` 0 es que no se contactó al servidor. */
export class ErrorDeImagen extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ErrorDeImagen';
    this.status = status;
  }
}

/**
 * Baja la imagen con la sesión y devuelve un blob url.
 *
 * Todo lo que falla rechaza con `ErrorDeImagen` y no deja ningún blob: una respuesta que no es
 * buena (`status` el del servidor), no poder contactarlo o un corte a mitad del cuerpo (`status` 0).
 * Con `signal` se puede cancelar (la pantalla se cierra mientras se espera): si se aborta antes de
 * crear el blob url rechaza con `status` 0 y no se crea nada. Una vez devuelto el blob url, liberarlo
 * (`URL.revokeObjectURL`) es responsabilidad del llamador, o de `destruir()` del visor que lo recibe.
 */
export async function cargarImagen(url, {
  fetchFn = globalThis.fetch.bind(globalThis),
  sesion = currentSession(),
  base = currentApiBase(),
  signal
} = {}) {
  const cancelada = () => new ErrorDeImagen('Se cancelo la descarga de la foto.', 0);
  const headers = {};
  if (sesion?.accessToken) headers.Authorization = `Bearer ${sesion.accessToken}`;

  if (signal?.aborted) throw cancelada();

  let respuesta;

  try {
    respuesta = await fetchFn(base + url, signal ? { headers, signal } : { headers });
  } catch {
    throw new ErrorDeImagen('No se pudo contactar al servidor. Fijate si tenes conexion.', 0);
  }

  if (!respuesta.ok) {
    throw new ErrorDeImagen(`No se pudo bajar la foto (${respuesta.status}).`, respuesta.status);
  }

  let cuerpo;

  try {
    cuerpo = await respuesta.blob();
  } catch {
    throw new ErrorDeImagen('Se corto la descarga de la foto. Fijate si tenes conexion.', 0);
  }

  if (signal?.aborted) throw cancelada();

  return URL.createObjectURL(cuerpo);
}

/** Lo que se le pasa a `pannellum.viewer`, sin la imagen (la agrega `crearVisor`). */
export function configuracionDelVisor(vista, { reducirMovimiento = false } = {}) {
  const config = {
    type: 'equirectangular',
    autoLoad: true,
    yaw: vista.yaw,
    pitch: vista.pitch,
    minPitch: vista.minPitch,
    minHfov: 50,
    maxHfov: 100,
    hfov: 90,
    showControls: false,
    compass: false,
    autoRotate: 0,
    // El rumbo (desde el norte) del centro de la panoramica: de ahi sale el norte verdadero.
    northOffset: vista.azimut
  };

  // Sin inercia: el visor se frena apenas se suelta.
  if (reducirMovimiento) config.friction = 1;

  return config;
}

/**
 * El rumbo verdadero (grados enteros, 0..359, desde el norte, horario) hacia donde mira el visor:
 * el yaw de Pannellum es relativo al centro de la foto, y el azimut es el rumbo de ese centro.
 */
export function rumboVerdadero(yaw, azimut) {
  return Math.round((((yaw + azimut) % 360) + 360) % 360) % 360;
}

/**
 * Monta el visor sobre `contenedor` con la imagen ya bajada (`urlImagen` es el blob url de
 * `cargarImagen`). `alRumbo(grados)` se llama al girar con el rumbo verdadero (yaw + azimut, 0..359) para la brújula; Pannellum no
 * tiene un evento por cuadro, así que se mira el rumbo en cada cuadro y sólo se avisa si cambió.
 * Las dependencias del final son para probarlo sin navegador.
 */
export function crearVisor(contenedor, urlImagen, vista, {
  alRumbo = () => {},
  reducirMovimiento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  pannellum = globalThis.pannellum,
  raf = globalThis.requestAnimationFrame?.bind(globalThis),
  cancelRaf = globalThis.cancelAnimationFrame?.bind(globalThis),
  liberar = (url) => URL.revokeObjectURL(url)
} = {}) {
  let visor;

  try {
    visor = pannellum.viewer(contenedor, {
      ...configuracionDelVisor(vista, { reducirMovimiento }),
      panorama: urlImagen
    });
  } catch (error) {
    // Nadie va a llamar destruir() de un visor que no existe: el blob se libera aca.
    liberar(urlImagen);
    throw error;
  }

  let vivo = true;
  let latido = 0;
  let ultimo = null;

  const mirar = () => {
    if (!vivo) return;

    const rumbo = rumboVerdadero(visor.getYaw(), vista.azimut);

    if (rumbo !== ultimo) {
      ultimo = rumbo;
      alRumbo(rumbo);
    }

    latido = raf(mirar);
  };

  latido = raf(mirar);

  return {
    visor,

    destruir() {
      if (!vivo) return;

      vivo = false;
      cancelRaf(latido);
      visor.destroy();
      liberar(urlImagen);
    }
  };
}
