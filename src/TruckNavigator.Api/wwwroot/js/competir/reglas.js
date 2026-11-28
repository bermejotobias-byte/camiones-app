/**
 * Las reglas de Competir que la pantalla necesita para dibujar (spec 2026-10-24-lo-social-parte-2
 * §5, §6 y §7). Acá no se decide nada: el que cuenta la EXP, arma los grupos y fija el vencimiento
 * es el servidor (Domain/Competir). Esto sólo pone en palabras lo que el servidor ya dijo.
 *
 * Es puro: recibe los datos tal como llegan de la API, en camelCase, y la hora como número. Sirve a
 * las pantallas de Competir (competir/pantallas.js), al duelo (competir/duelo.js) y al aviso del
 * final de cada partida.
 *
 * **El idioma** (spec 2026-11-26-portugues, "Lo que NO entra"): lo que se juega —la liga, el ranking,
 * los duelos y el aviso del final de la partida— queda en español, y va marcado con `no-traducir`. Lo
 * que vive fuera de una partida se traduce: el puesto en la tarjeta de Juegos (`textoDeLaLiga`), el
 * motivo de un desafío que no salió desde el perfil (`mensajeDeDesafio`), la regla de cada juego en la
 * hoja de desafiar (`JUEGOS_PARA_DESAFIAR`) y lo que se comparte del cierre (`mensajeDelCierre`).
 */

import { t, localeIntl } from '../i18n.js';

const numero = (n) => Number(n ?? 0).toLocaleString('es-AR');

/* no-traducir:desde */
/** Los dos juegos que compiten, con su color del lienzo y los nombres que usa cada pantalla. */
export const JUEGOS = {
  trivia: {
    id: 'trivia',
    nombre: 'TRIVIA DEL CAMIONERO',
    boton: 'TRIVIA',
    liga: 'Liga de la Trivia',
    corto: 'la Trivia',
    color: '#a97bf0',
    tinta: '#c9a8ff',
    ruta: 'trivia'
  },
  donde: {
    id: 'donde',
    nombre: '¿DÓNDE ESTOY?',
    boton: '¿DÓNDE ESTOY?',
    liga: 'Liga de ¿Dónde estoy?',
    corto: '¿Dónde estoy?',
    color: '#35b8e8',
    tinta: '#8fdcf7',
    ruta: 'donde'
  }
};

/** Un juego por su id; cualquier otra cosa cae en la Trivia (la ruta de fábrica). */
export const juegoDe = (id) => JUEGOS[id] ?? JUEGOS.trivia;

export const PESTANAS = ['liga', 'ranking', 'duelos'];
export const PERIODOS = ['dia', 'semana', 'mes', 'anio'];

export const pestanaDe = (id) => (PESTANAS.includes(id) ? id : 'liga');

/** "5.º": el ordinal que usa toda la app. */
export const ordinal = (n) => `${n}.º`;

const MS_MINUTO = 60_000;
const MS_HORA = 3_600_000;
const MS_DIA = 86_400_000;

/**
 * Lo que falta para un instante, en la unidad que se lee de reojo: `"2 d 6 h"`, `"6 h 10 min"`,
 * `"45 min"`, `"menos de 1 min"`. Los restos se truncan, y una unidad en cero no se escribe
 * (`"2 d"`, `"6 h"`).
 */
export function faltaParaElCierre(cierraAtIso, ahoraMs) {
  const ms = Date.parse(cierraAtIso) - ahoraMs;
  if (!Number.isFinite(ms) || ms < MS_MINUTO) return 'menos de 1 min';

  const dias = Math.floor(ms / MS_DIA);
  const horas = Math.floor((ms % MS_DIA) / MS_HORA);
  const minutos = Math.floor((ms % MS_HORA) / MS_MINUTO);

  if (dias >= 1) return horas ? `${dias} d ${horas} h` : `${dias} d`;
  if (horas >= 1) return minutos ? `${horas} h ${minutos} min` : `${horas} h`;
  return `${minutos} min`;
}

/**
 * El "Vence en 41 h" de un duelo: horas enteras mientras queda una hora o más, minutos después.
 * Un duelo vencido no dice un número negativo.
 */
export function venceEn(venceAtIso, ahoraMs) {
  const ms = Date.parse(venceAtIso) - ahoraMs;
  if (!Number.isFinite(ms) || ms < MS_MINUTO) return 'menos de 1 min';

  const horas = Math.floor(ms / MS_HORA);
  return horas >= 1 ? `${horas} h` : `${Math.floor(ms / MS_MINUTO)} min`;
}

/**
 * El globo del mono de la liga (spec §6), según `globo.tipo` del servidor. `faltan` es lo que te
 * falta para pasar al de arriba (podio), para entrar al podio (afuera) o lo que le sacás al
 * segundo (primero). Bajar de puesto no se dice acá: se ve en la tabla.
 */
export function textoDelGlobo(globo, juegoCorto) {
  const faltan = numero(globo?.faltan);

  switch (globo?.tipo) {
    case 'primero':
      return {
        titulo: '¡Vas primero!',
        texto: globo.alias ? `${globo.alias} está a ${faltan} EXP` : 'Todavía sos el único en la liga'
      };
    case 'podio':
      return {
        titulo: `¡Estás ${ordinal(globo.puesto)}, en el podio!`,
        texto: `Te faltan ${faltan} EXP para pasar a ${globo.alias}`
      };
    case 'afuera':
      return {
        titulo: `Estás ${ordinal(globo.puesto)}`,
        texto: `Te faltan ${faltan} EXP para entrar al podio`
      };
    default:
      return {
        titulo: `Todavía no jugaste ${juegoCorto} esta semana`,
        texto: 'Jugá una partida y entrás a la liga de esta semana'
      };
  }
}

/* no-traducir:hasta */

/** El puesto que tenés en la liga de la semana, o `null` si todavía no entraste (o no hay sesión). */
export function puestoEnLiga(liga) {
  if (!liga?.entraste) return null;
  return liga.globo?.puesto ?? liga.filas?.find((f) => f.soyYo)?.puesto ?? null;
}

/** Lo que dice el enlace RANKING de la tarjeta de un juego en Juegos. */
export function textoDeLaLiga(liga) {
  if (!liga) return t('Mirá tu liga');
  const puesto = puestoEnLiga(liga);
  return puesto ? t('Vas {puesto} en tu liga', { puesto: ordinal(puesto) }) : t('Todavía no entraste a la liga');
}

/* no-traducir:desde */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Qué mide cada período del ranking, con el mes y el año de Buenos Aires (UTC-3, sin horario de verano). */
export function textoDelPeriodo(periodo, ahoraIso) {
  const base = 'Contra todos los camioneros';
  const ms = Date.parse(ahoraIso);
  const local = new Date((Number.isFinite(ms) ? ms : Date.now()) - 3 * MS_HORA);

  switch (periodo) {
    case 'dia': return `${base} · hoy, hasta las 0 h`;
    case 'mes': return `${base} · ${MESES[local.getUTCMonth()]}`;
    case 'anio': return `${base} · ${local.getUTCFullYear()}`;
    default: return `${base} · de lunes a domingo`;
  }
}

/** "4 – 2" (ganados y perdidos del par), con los empates a continuación sólo si los hubo. */
export function textoDelHistorial(historial) {
  const h = historial ?? {};
  const base = `${numero(h.ganados)} – ${numero(h.perdidos)}`;
  const e = Number(h.empates ?? 0);
  return e > 0 ? `${base} · ${e} ${e === 1 ? 'empate' : 'empates'}` : base;
}

/** Cuántas preguntas o fotos tiene un duelo, dicho como se dice. */
export const contenidoDelDuelo = (duelo) =>
  (duelo.juego === 'donde' ? `${duelo.total} fotos` : `${duelo.total} preguntas`);

/**
 * El resultado de un duelo terminado, para el chip de la lista y el título del resultado.
 * `resultado` es el que manda el servidor desde TU lado: "gano", "perdio" o "empate".
 */
export const CHIP_DE_RESULTADO = {
  gano: { texto: 'Ganaste', fondo: '#0f2a1f', tinta: '#43c98b' },
  perdio: { texto: 'Perdiste', fondo: '#2f1614', tinta: '#f0736a' },
  empate: { texto: 'Empate', fondo: 'rgba(255,255,255,.08)', tinta: '#a8bcc7' }
};

/* no-traducir:hasta */

/**
 * El texto de un desafío que el servidor no tomó (`motivo` del problema). `ya-hay-uno` no es un
 * fallo: la vista abre el duelo que ya está (`problem.existente`) y esto sólo explica por qué.
 */
export function mensajeDeDesafio(error, alias = '') {
  switch (error?.problem?.motivo) {
    case 'sin-alias': return t('Elegí tu alias en tu perfil para desafiar.');
    case 'a-uno-mismo': return t('No te podés desafiar a vos mismo.');
    case 'ya-hay-uno': return t('Ya tienen un duelo abierto en este juego.');
    case 'tope': return t('Ya tenés 10 desafíos esperando respuesta. Esperá a que jueguen o cancelá alguno.');
    case 'sin-fotos': return alias
      ? t('Todavía no hay fotos nuevas para un duelo con {alias}.', { alias })
      : t('Todavía no hay fotos nuevas para un duelo con tu amigo.');
    case 'sin-camionero': return alias
      ? t('No encontramos a {alias}.', { alias: `@${alias}` })
      : t('No encontramos a ese camionero.');
    default: return error?.status === 0
      ? t('No se pudo mandar el desafío. Revisá la conexión.')
      : t('No se pudo mandar el desafío. Probá de nuevo.');
  }
}

/**
 * Los dos juegos que se pueden desafiar, tal como los dice la hoja *Desafiar* del lienzo
 * (Main.dc.html, `catalogo`): la etiqueta, el nombre, la regla y los dos colores. Camioncito y Cruzá,
 * Mono tienen récord, no EXP: no se desafían (spec §3).
 */
export const JUEGOS_PARA_DESAFIAR = [
  {
    // La etiqueta y el nombre son del juego (nombre propio, como el juego por dentro); la regla se traduce.
    id: 'trivia', etiqueta: /* no-traducir */ 'TRIVIA', nombre: /* no-traducir */ 'Trivia del camionero', color: '#c9a8ff', base: '#a97bf0',
    get regla() { return t('Las mismas 10 preguntas para los dos'); }
  },
  {
    id: 'donde', etiqueta: /* no-traducir */ 'GUESSR', nombre: /* no-traducir */ '¿Dónde estoy?', color: '#8fdcf7', base: '#2a6f94',
    get regla() { return t('Las mismas 5 fotos para los dos'); }
  }
];

/** El confeti del lienzo: dieciséis piezas fijas (nada al azar: se ve igual cada vez y se puede probar). */
export const CONFETI = Array.from({ length: 16 }, (_, i) => ({
  x: (i * 37) % 100,
  color: ['#ffe082', '#f7a53c', '#c9a8ff', '#8fdcf7', '#eef4f8'][i % 5],
  dur: 3 + (i % 5) * 0.6,
  delay: (i % 7) * 0.4
}));

/* no-traducir:desde */
/** Cómo termina un duelo desde tu lado: el título, la bajada y el color, para la pantalla del resultado. */
export function titularDelResultado(duelo) {
  const vos = Number(duelo.vos?.exp ?? 0);
  const el = Number(duelo.rival?.exp ?? 0);
  const alias = duelo.rival?.alias ?? '';
  const diferencia = `${Math.abs(vos - el).toLocaleString('es-AR')} EXP`;

  switch (duelo.resultado) {
    case 'gano': return { titulo: '¡Ganaste el duelo!', bajada: `Contra ${alias}, por ${diferencia}`, color: '#ffb078' };
    case 'perdio': return { titulo: 'Perdiste el duelo', bajada: `Contra ${alias}, por ${diferencia}`, color: '#f0736a' };
    default: return { titulo: '¡Empataron!', bajada: `Contra ${alias}, con ${vos.toLocaleString('es-AR')} EXP cada uno`, color: '#eaf1f5' };
  }
}

/* no-traducir:hasta */

/**
 * Cuántos camioneros hacen falta en el grupo para que haya premio al cierre (Liga.MinimoParaPremio,
 * spec §6). Un test compara este número con el de C#: si el servidor lo cambia, la web se entera.
 */
export const MINIMO_PARA_PREMIO = 5;

/** Los camioneros que se muestran junto a vos en el aviso: los cuatro primeros si estás en el podio; si no, el de arriba, vos y el de abajo. */
export function vecinosDeLiga(filas) {
  const lista = filas ?? [];
  const yo = lista.findIndex((f) => f.soyYo);
  if (yo < 0) return [];
  if (lista[yo].puesto <= 3) return lista.slice(0, 4);
  return lista.slice(Math.max(0, yo - 1), yo + 2);
}

/**
 * El texto que se comparte del cierre: el puesto, de cuántos, la liga y el enlace a tu perfil
 * (`/u/<n.º de socio>`, spec §13). No lleva el alias: el enlace ya es tu perfil.
 */
export function mensajeDelCierre(cierre, enlace) {
  const valores = { puesto: ordinal(cierre.puesto), miembros: Number(cierre.miembros ?? 0).toLocaleString(localeIntl()), enlace };
  // Una frase por juego: en portugués el artículo va pegado al nombre ("da Trivia", "do ¿Dónde estoy?").
  return juegoDe(cierre.juego).id === 'donde'
    ? t('Quedé {puesto} de {miembros} en la liga de ¿Dónde estoy? de esta semana en la app de camioneros. Mi perfil: {enlace}', valores)
    : t('Quedé {puesto} de {miembros} en la liga de la Trivia de esta semana en la app de camioneros. Mi perfil: {enlace}', valores);
}
