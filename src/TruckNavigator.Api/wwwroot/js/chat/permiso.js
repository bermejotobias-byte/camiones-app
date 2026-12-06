/**
 * El permiso de notificaciones del chat, compartido por las dos puertas por las que se ofrece (spec
 * 2026-10-26 §7): la primera vez que se abre CHAT y la primera vez que se manda una invitación desde un
 * perfil. Las dos usan la MISMA hoja del mono y la MISMA marca: si ya se preguntó por una, no se
 * vuelve a preguntar por la otra.
 */

/** Las marcas del permiso de notificaciones: si ya se preguntó, y qué contestó el teléfono. */
export const MARCA_PREGUNTADO = 'tn.chat.permisoPreguntado';
export const MARCA_PERMISO = 'tn.chat.permisoAvisos';

export const leerMarca = (clave) => {
  try {
    return globalThis.localStorage?.getItem(clave) ?? null;
  } catch {
    return null;
  }
};

export const guardarMarca = (clave, valor) => {
  try {
    globalThis.localStorage?.setItem(clave, valor);
  } catch {
    // Sin almacenamiento (una ventana privada) se vuelve a preguntar la próxima vez: no rompe nada.
  }
};
