/**
 * Los datos de prueba de lo social, con la forma EXACTA de lo que manda el servidor.
 *
 * No se inventan: `camposDe` lee los records de C# (`PerfilSocial`, `PerfilEnLista`, `TrackView`,
 * `RecordView`…) y los tests comparan estos objetos contra esos campos, en camelCase, que es como
 * viajan en el JSON. Si el servidor suma o cambia un campo, el test lo dice antes que la pantalla.
 *
 * No es un archivo de tests (no termina en `.test.mjs`): lo importan social-pase y social-vistas.
 */

import { readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);
const fuentes = {
  lector: readFileSync(new URL('src/TruckNavigator.Infrastructure/Social/PerfilSocialReader.cs', raiz), 'utf8'),
  servicio: readFileSync(new URL('src/TruckNavigator.Infrastructure/Social/SocialService.cs', raiz), 'utf8'),
  progreso: readFileSync(new URL('src/TruckNavigator.Infrastructure/Progression/ProgressionReader.cs', raiz), 'utf8')
};

/** Los campos de un record de C#, en camelCase y en orden. */
export function camposDe(record) {
  for (const texto of Object.values(fuentes)) {
    // Termina en `);` o en `)` seguido del cuerpo `{`: lo del cuerpo no son campos posicionales.
    const m = texto.match(new RegExp(`record ${record}\\(([\\s\\S]*?)\\)\\s*[;{]`));
    if (!m) continue;
    return m[1]
      .split(',')
      // Sin los atributos ni el valor por defecto de un campo opcional (`bool? Bloqueado = null`).
      .map((p) => p.replace(/\[[^\]]*\]/g, '').replace(/=[\s\S]*$/, '').trim().split(/\s+/).pop())
      .map((n) => n[0].toLowerCase() + n.slice(1));
  }
  throw new Error(`no está el record ${record} en los fuentes de lo social`);
}

/** Las seis pistas de la app, sin las de la trivia: las que trae `PerfilSocial.pistas`. */
export const PISTAS = [
  { code: 'kilometraje', count: 61200, tiersReached: 41, totalTiers: 70, currentGoal: 66000 },
  { code: 'viajes', count: 512, tiersReached: 8, totalTiers: 10, currentGoal: 1000 },
  { code: 'repartos', count: 640, tiersReached: 7, totalTiers: 10, currentGoal: 1000 },
  { code: 'nocturnos', count: 150, tiersReached: 9, totalTiers: 10, currentGoal: 180 },
  { code: 'lugares', count: 41, tiersReached: 5, totalTiers: 10, currentGoal: 60 },
  { code: 'reportes', count: 22, tiersReached: 4, totalTiers: 10, currentGoal: 30 }
];

export const RECORDS = [
  { code: 'viborita', value: 410, achievedAt: '2026-10-12T15:00:00+00:00' },
  { code: 'cruza', value: 1860, achievedAt: '2026-10-08T15:00:00+00:00' },
  { code: 'trivia-racha', value: 23, achievedAt: '2026-10-16T15:00:00+00:00' }
];

/** Las seis insignias de la liga (`PerfilSocial.ligas`): dos juegos por tres puestos, con las veces ganadas. */
export const LIGAS = [
  { juego: 'trivia', puesto: 1, veces: 2 },
  { juego: 'trivia', puesto: 2, veces: 0 },
  { juego: 'trivia', puesto: 3, veces: 1 },
  { juego: 'donde', puesto: 1, veces: 0 },
  { juego: 'donde', puesto: 2, veces: 1 },
  { juego: 'donde', puesto: 3, veces: 0 }
];

/** Un `PerfilSocial`: el tuyo (`esVos`) o el de otro camionero. */
export function perfilDe({ esVos, ...cambios }) {
  const base = {
    alias: esVos ? 'tobias_tbf' : 'ruso_tbf',
    nombreAMostrar: esVos ? 'Tobías Bermejo' : 'ruso_tbf',
    numeroDeSocio: esVos ? '0042' : '0037',
    desde: 2026,
    nivel: esVos ? 3 : 5,
    nivelNombre: esVos ? 'Fletero' : 'Rutero',
    kilometros: esVos ? 9840 : 61200,
    exp: esVos ? 3215 : 18900,
    viajes: esVos ? 47 : 512,
    logros: esVos ? 9 : 38,
    camion: esVos
      ? { nombre: 'Mercedes 1114', patente: 'AB 123 CD', vehicleType: 0, numberOfAxles: 2, grossWeightKg: 11_000 }
      : { nombre: 'Volvo FH 460', patente: null, vehicleType: 2, numberOfAxles: 3, grossWeightKg: 45_000 },
    siguiendo: esVos ? 12 : 40,
    seguidores: esVos ? 8 : 112,
    amigos: esVos ? 15 : 130,
    esVos,
    loSeguis: false,
    teSigue: false,
    sonAmigos: false,
    pistas: PISTAS,
    records: RECORDS,
    ligas: LIGAS,
    // Opcional (26/10/2026): true si lo bloqueaste, false si no, nulo sin sesion.
    bloqueado: esVos ? false : null,
    // Opcional (26/10/2026): lo que hace falta para CONVERSAR; nulo en tu perfil y sin sesion.
    charla: esVos ? null : { estado: 'ninguna', charlaId: null }
  };
  return { ...base, ...cambios };
}

/** Una `PerfilEnLista`: una fila de Siguiendo, Seguidores o los amigos. */
export const filaDe = (alias, cambios = {}) => ({
  alias,
  nombreAMostrar: alias,
  nivel: 3,
  nivelNombre: 'Fletero',
  kilometros: 11300,
  loSeguis: false,
  ...cambios
});
