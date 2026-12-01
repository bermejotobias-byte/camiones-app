/**
 * Los datos de prueba del chat, con la forma EXACTA de lo que manda el servidor.
 *
 * No se inventan: `camposDe` lee los records de C# de `ChatContratos.cs` (`BandejaDeChat`,
 * `InvitacionVista`, `CharlaVista`, `UltimoMensaje`, `MensajeVista`, `ConversacionVista`,
 * `NoLeidos`, `AvisoDeCharla`) y chat-reglas.test.mjs compara estos objetos contra esos campos, en
 * camelCase, que es como viajan en el JSON. Si el servidor suma o cambia un campo, el test lo dice
 * antes que la pantalla (la trampa de CLAUDE.md: los datos de prueba no salen de la cabeza).
 *
 * No es un archivo de tests (no termina en `.test.mjs`): lo importan las pruebas del chat.
 */

import { readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);
const contratos = readFileSync(new URL('src/TruckNavigator.Infrastructure/Chat/ChatContratos.cs', raiz), 'utf8');

/**
 * Los campos de un record de C#, en camelCase y en orden. Sólo los del constructor: lo que va en el cuerpo
 * (`{ … }`, como `TipoDelUltimo` de `AvisoDeCharla`, con `[JsonIgnore]`) no viaja.
 */
export function camposDe(record) {
  const m = contratos.match(new RegExp(`record ${record}\\(([\\s\\S]*?)\\)\\s*[;{]`));
  if (!m) throw new Error(`no está el record ${record} en ChatContratos.cs`);
  return m[1]
    .split(',')
    .map((p) => p.replace(/\[[^\]]*\]/g, '').replace(/=[\s\S]*$/, '').trim().split(/\s+/).pop())
    .map((n) => n[0].toLowerCase() + n.slice(1));
}

/** El "ahora" de las pruebas: domingo 26/10/2026, 14:32 en Buenos Aires (17:32 UTC). */
export const AHORA = '2026-10-26T17:32:00+00:00';
export const AHORA_MS = Date.parse(AHORA);

/** Un instante a tantos minutos antes de AHORA, como lo escribe el servidor. */
export const hace = (minutos) => new Date(AHORA_MS - minutos * 60_000).toISOString().replace('Z', '+00:00');

/** Un `UltimoMensaje`. */
export const ultimoDe = (cambios = {}) => ({
  tipo: 'texto',
  esTuyo: false,
  texto: 'Trabada desde la 197',
  duracionMs: null,
  at: hace(2),
  ...cambios
});

/** Una `InvitacionVista`: lo que te mandaron. */
export const invitacionDe = (cambios = {}) => ({
  charlaId: 'c0000000-0000-0000-0000-00000000000a',
  alias: 'Gringo',
  nivel: 4,
  nivelNombre: 'Camionero',
  saludo: '¿Vos cargás en Zárate los martes?',
  at: hace(5),
  ...cambios
});

/** Una `CharlaVista`: una fila de la bandeja. */
export const charlaDe = (cambios = {}) => ({
  id: 'c0000000-0000-0000-0000-000000000001',
  alias: 'El Ruso',
  nivel: 5,
  nivelNombre: 'Rutero',
  estado: 'abierta',
  ultimo: ultimoDe(),
  noLeidos: 0,
  actividad: hace(2),
  ...cambios
});

/** Una `BandejaDeChat`. */
export const bandejaDe = ({ recibidas = [], charlas = [] } = {}) => ({ recibidas, charlas, ahora: AHORA });

/** Un `MensajeVista`. */
export const mensajeDe = (cambios = {}) => ({
  numero: 1,
  tipo: 'texto',
  esTuyo: false,
  texto: '¿Cómo está la Panamericana a la altura de Pacheco?',
  duracionMs: null,
  latitud: null,
  longitud: null,
  precision: null,
  etiqueta: null,
  archivo: null,
  at: hace(30),
  leido: false,
  ...cambios
});

/** Una `ConversacionVista`. */
export const conversacionDe = ({ mensajes = [], hayAnteriores = false, ...cambios } = {}) => ({
  id: 'c0000000-0000-0000-0000-000000000001',
  alias: 'El Ruso',
  nivel: 5,
  nivelNombre: 'Rutero',
  estado: 'abierta',
  mensajes,
  hayAnteriores,
  ahora: AHORA,
  ...cambios
});

/** Un `NoLeidos`. */
export const noLeidosDe = (mensajes = 0, invitaciones = 0) => ({ mensajes, invitaciones, total: mensajes + invitaciones });

/** Un `AvisoDeCharla`. */
export const avisoDe = (cambios = {}) => ({ tipo: 'mensaje', alias: 'El Ruso', noLeidos: 1, vista: 'Che', ...cambios });
