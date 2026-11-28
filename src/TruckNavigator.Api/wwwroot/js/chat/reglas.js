/**
 * Las reglas del chat en la web (spec 2026-10-26-lo-social-parte-3-chat §4 y §6): la lupa de la
 * bandeja, la hora de cada fila y de cada burbuja, los separadores de día, la vista previa, el
 * globo, las tildes, la distancia y el texto de cada rechazo.
 *
 * Todo es puro y el reloj se recibe de afuera (`ahoraMs`, que la vista saca de la hora del
 * servidor): así se prueba sin esperar y el teléfono con la hora corrida no dice "Ayer" de hoy.
 *
 * El día es el de Buenos Aires, como el de ¿DÓNDE ESTOY?: un mensaje de las 23:59 es de ayer
 * aunque en Greenwich ya sea mañana. La Argentina no cambia de hora desde 2009, así que el
 * corrimiento es fijo.
 *
 * Los textos salen en el idioma de la app (`t()` al dibujar; los catálogos con `clave()`). Lo que
 * escribe la gente —el texto de un mensaje— no se traduce.
 */

import { t, clave } from '../i18n.js';

/** Buenos Aires, UTC−3 todo el año. */
const CORRIMIENTO_MS = -3 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

const DIAS = [clave('Dom'), clave('Lun'), clave('Mar'), clave('Mié'), clave('Jue'), clave('Vie'), clave('Sáb')];
const MESES = [
  clave('enero'), clave('febrero'), clave('marzo'), clave('abril'), clave('mayo'), clave('junio'),
  clave('julio'), clave('agosto'), clave('septiembre'), clave('octubre'), clave('noviembre'), clave('diciembre')
];

const dos = (n) => String(n).padStart(2, '0');

/** El instante en ms, o null si no se puede leer. */
const instante = (at) => {
  if (at === null || at === undefined || at === '') return null;
  const ms = typeof at === 'number' ? at : Date.parse(at);
  return Number.isFinite(ms) ? ms : null;
};

/** La fecha de Buenos Aires de un instante, como un Date en UTC para leerla con getUTC*. */
const enBuenosAires = (ms) => new Date(ms + CORRIMIENTO_MS);

/** El número de día de Buenos Aires: dos instantes del mismo día dan el mismo número. */
export function diaDe(at) {
  const ms = instante(at);
  return ms === null ? null : Math.floor((ms + CORRIMIENTO_MS) / DIA_MS);
}

/* --- la lupa ------------------------------------------------------------------------------------ */

/** La misma normalización que la búsqueda de lo social (Domain/Social/Busqueda.Normalizar). */
export const normalizar = (texto) => String(texto ?? '')
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/\p{Mn}/gu, '')
  .normalize('NFC');

/** La lupa de la bandeja: las charlas cuyo alias contiene lo escrito, sin tildes ni mayúsculas. */
export function filtrar(charlas, texto) {
  const buscado = normalizar(texto);
  const lista = charlas ?? [];
  if (!buscado) return lista;
  return lista.filter((c) => normalizar(c.alias).includes(buscado));
}

/* --- la hora ------------------------------------------------------------------------------------- */

/** "14:30" de hoy, "Ayer", el día de la semana hasta seis días atrás, y después "12/10". */
export function horaCorta(at, ahoraMs = Date.now()) {
  const ms = instante(at);
  if (ms === null) return '';

  const dias = diaDe(ahoraMs) - diaDe(ms);
  const fecha = enBuenosAires(ms);

  if (dias <= 0) return `${dos(fecha.getUTCHours())}:${dos(fecha.getUTCMinutes())}`;
  if (dias === 1) return t('Ayer');
  if (dias < 7) return t(DIAS[fecha.getUTCDay()]);
  return `${dos(fecha.getUTCDate())}/${dos(fecha.getUTCMonth() + 1)}`;
}

/** La hora de una burbuja: siempre "14:30", porque el día ya lo dice el separador. */
export function horaDeBurbuja(at) {
  const ms = instante(at);
  if (ms === null) return '';
  const fecha = enBuenosAires(ms);
  return `${dos(fecha.getUTCHours())}:${dos(fecha.getUTCMinutes())}`;
}

/** El separador de día del hilo: HOY, AYER o "12 DE OCTUBRE" (con el año si no es este). */
export function separadorDeDia(at, ahoraMs = Date.now()) {
  const ms = instante(at);
  if (ms === null) return '';

  const dias = diaDe(ahoraMs) - diaDe(ms);
  if (dias <= 0) return t('HOY');
  if (dias === 1) return t('AYER');

  const fecha = enBuenosAires(ms);
  const valores = { dia: fecha.getUTCDate(), mes: t(MESES[fecha.getUTCMonth()]), anio: fecha.getUTCFullYear() };
  const esteAnio = fecha.getUTCFullYear() === enBuenosAires(ahoraMs).getUTCFullYear();
  return (esteAnio ? t('{dia} de {mes}', valores) : t('{dia} de {mes} de {anio}', valores)).toUpperCase();
}

/* --- la fila de la bandeja ------------------------------------------------------------------------ */

/** "0:14": la duración de un audio. */
export function duracion(ms) {
  const segundos = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return `${Math.floor(segundos / 60)}:${dos(segundos % 60)}`;
}

/** El último mensaje de una charla en un renglón, con "Vos: " si es tuyo. */
export function vistaPrevia(ultimo) {
  if (!ultimo) return '';

  const cuerpo = {
    texto: () => String(ultimo.texto ?? '').replace(/\s+/g, ' ').trim(),
    audio: () => t('Audio · {duracion}', { duracion: duracion(ultimo.duracionMs) }),
    foto: () => t('Foto'),
    ubicacion: () => t('Ubicación')
  }[ultimo.tipo]?.() ?? '';

  return ultimo.esTuyo ? t('Vos: {cuerpo}', { cuerpo }) : cuerpo;
}

/** El número del globo: nada en cero, el número hasta 9 y "9+" desde 10. */
export function globo(n) {
  const cuantos = Math.trunc(Number(n) || 0);
  if (cuantos <= 0) return '';
  return cuantos > 9 ? '9+' : String(cuantos);
}

/* --- la burbuja ------------------------------------------------------------------------------------- */

/** ✓ si llegó al servidor, ✓✓ si el otro lo leyó; en lo del otro, nada. */
export function tilde(mensaje) {
  if (!mensaje?.esTuyo) return '';
  return mensaje.leido ? '✓✓' : '✓';
}

/** "a 4,2 km de vos", o "a 800 m de vos" bajo el kilómetro. */
export function distancia(km) {
  const valor = Number(km);
  if (km === null || km === undefined || !Number.isFinite(valor) || valor < 0) return '';

  const metros = Math.round((valor * 1000) / 10) * 10;
  if (metros < 1000) return t('a {metros} m de vos', { metros });

  const kms = metros / 1000;
  const escrito = kms < 10 ? (Math.round(kms * 10) / 10).toString().replace('.', ',') : String(Math.round(kms));
  return t('a {km} km de vos', { km: escrito });
}

/** Los kilómetros entre dos puntos `{ lat, lng }`, sobre la tierra. Null si falta uno. */
export function kmEntre(a, b) {
  if (!a || !b || ![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite)) return null;

  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/* --- los rechazos ------------------------------------------------------------------------------------ */

// Las claves son los códigos que manda el servidor (`motivo`, `detalle`): quedan como códigos, y lo
// que se lee se traduce al mostrarlo.
const POR_MOTIVO = {
  'sin-alias': clave('Elegí tu alias en tu perfil para conversar.'),
  'sin-camionero': clave('No hay ningún camionero con ese alias.'),
  'a-uno-mismo': clave('No podés conversar con vos mismo.'),
  tope: clave('Ya tenés 20 invitaciones sin contestar. Esperá a que te respondan.'),
  // Un solo motivo para una invitación sin contestar y una con AHORA NO: el que invita no los distingue.
  'ya-invitaste': clave('Ya lo invitaste. Si no te contesta, podés volver a invitarlo pasados 7 días.'),
  'no-existe': clave('Esa charla ya no está.'),
  'no-se-puede': clave('No podés escribirle a alguien que bloqueaste.')
};

const POR_DETALLE = {
  vacio: clave('El mensaje está vacío.'),
  largo: clave('Es demasiado largo para mandarlo.'),
  corto: clave('El audio es muy corto: mantené apretado el micrófono.'),
  fuera: clave('Esa ubicación no se puede mandar.'),
  formato: clave('Ese archivo no se puede mandar.'),
  pesado: clave('El archivo pesa demasiado para mandarlo.')
};

/** El texto de un rechazo del chat, por su `motivo` (y su `detalle` si es inválido). */
export function mensajeDeRechazo(error) {
  if (error?.status === 0) return t('No hay conexión. Fijate la señal y probá de nuevo.');

  const motivo = error?.problem?.motivo;
  if (motivo === 'invalido') {
    const detalle = POR_DETALLE[error.problem.detalle];
    return detalle ? t(detalle) : t('Ese mensaje no se puede mandar.');
  }
  if (Object.hasOwn(POR_MOTIVO, motivo ?? '')) return t(POR_MOTIVO[motivo]);

  return error?.message || t('Algo salió mal. Probá de nuevo.');
}

/** El id que genera el teléfono para que un reintento no se guarde dos veces (spec §6). */
export const nuevoIdDelTelefono = () => globalThis.crypto.randomUUID();
