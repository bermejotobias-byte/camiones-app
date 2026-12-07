/**
 * "Necesito saber quien sos": lo que ve un invitado al tocar algo que pide
 * cuenta.
 *
 * Es UNA hoja con el motivo como parametro, y no un cartel generico: decirle
 * "necesitas una cuenta" cinco veces seguidas le enseña a ignorar el cartel, y
 * la sexta —la que importaba— tampoco la lee.
 *
 * Ninguna accion bloqueada devuelve un 401 ni un error: el mono lo dice ANTES.
 * Un 401 es la app fallando; esto es la app explicando.
 */

import { askChoice } from './ui.js';
import { t, clave } from './i18n.js';

export const MOTIVOS = {
  reportar: {
    titulo: clave('Para reportar necesito saber quién sos'),
    texto: clave('Tu reporte lleva tu alias y suma EXP, y para eso hace falta una cuenta.')
  },

  votar: {
    titulo: clave('Confirmar un reporte pide tu cuenta'),
    texto: clave('Decir si algo sigue ahí mueve la confiabilidad de lo que reportó otro, así que no puede ser anónimo.')
  },

  // Valorar un lugar (spec 2026-10-29): la mano y los iconos de la ficha. El voto cuenta para el sello de
  // la comunidad y paga EXP, asi que lleva el nombre de alguien.
  valorar: {
    titulo: clave('Para valorar un lugar necesitás una cuenta'),
    texto: clave('Tu mano y lo que marcás cuentan para otros camioneros con un camión como el tuyo, y eso lleva tu alias.')
  },

  lugar: {
    titulo: clave('Guardar Casa y Depósito pide cuenta'),
    texto: clave('Tus lugares viven en el servidor para que sigan ahí cuando cambies de teléfono.')
  },

  contacto: {
    titulo: clave('Los contactos de emergencia van en tu cuenta'),
    texto: clave('Un contacto de emergencia que se pierde al reinstalar es un contacto que no está el día que hace falta.')
  },

  perfil: {
    titulo: clave('Tu perfil arranca con la cuenta'),
    texto: clave('Ahí viven tu nivel, tus viajes y tus camiones.')
  },

  juegos: {
    titulo: clave('Los juegos van con tu cuenta'),
    texto: clave('Lo que ganes ahí suma EXP y empuja tu nivel, así que necesita saber de quién es.')
  },

  // Lo social (spec 2026-10-23-lo-social-parte-1 §10): el invitado ve perfiles, busca y abre
  // enlaces, pero no sigue ni reporta. El servidor no conoce su sesión.
  seguir: {
    titulo: clave('Para seguir camioneros necesitás una cuenta'),
    texto: clave('Los que seguís quedan en tu cuenta, y con ellos se arman tus amigos en la app.')
  },

  'reportar-camionero': {
    titulo: clave('Para reportar a un camionero necesitás una cuenta'),
    texto: clave('El reporte queda a tu nombre: así no se puede usar para molestar a nadie.')
  },

  // Lo social, parte 2 (spec 2026-10-24 §10): el invitado ve los rankings y la tarjeta de la liga, pero un
  // duelo es contra un amigo y el resultado queda a tu nombre. El servidor no conoce su sesion.
  duelos: {
    titulo: clave('Los duelos van con tu cuenta'),
    texto: clave('Un duelo se juega contra un amigo y el resultado queda a tu nombre, así que necesita una cuenta.')
  },

  // El chat de a dos (spec 2026-10-26-lo-social-parte-3-chat §11): el invitado ve la hoja del mono
  // al tocar CHAT, CONVERSAR o una conversacion, sin pedir nada. El servidor no conoce su sesion.
  chat: {
    titulo: clave('Para escribirle a otros camioneros necesitás una cuenta'),
    texto: clave('Cada charla es entre dos personas con alias, así que necesitás el tuyo para que te respondan.')
  },

  vencido: {
    titulo: clave('Se terminó tu día de prueba'),
    texto: clave('Creá tu cuenta y seguí manejando conmigo: desde ahí los kilómetros empiezan a sumar.'),
    soloCuenta: true
  }
};

/**
 * El texto de un motivo, en el idioma de la app. Uno que no existe cae en el del perfil, no en
 * nada. `MOTIVOS` guarda el español, que es la clave: se traduce acá, al mostrarlo.
 */
export function textoDeCuenta(motivo) {
  const elegido = MOTIVOS[motivo] ?? MOTIVOS.perfil;

  return { soloCuenta: false, ...elegido, titulo: t(elegido.titulo), texto: t(elegido.texto) };
}

/**
 * Muestra la hoja y resuelve si hay que ir a crear la cuenta.
 *
 * Se apoya en askChoice y no en confirm(): adentro del WebView de Android los
 * dialogos del navegador NO se dibujan y el boton parece no responder (AD-28).
 */
export async function hojaDeCuenta(motivo) {
  const dice = textoDeCuenta(motivo);

  const opciones = [{ id: 'crear', label: t('Crear mi cuenta'), kind: 'primary' }];

  if (!dice.soloCuenta) {
    opciones.push({ id: 'luego', label: t('Ahora no') });
  }

  const elegido = await askChoice({ title: dice.titulo, message: dice.texto, options: opciones });

  return elegido === 'crear';
}
