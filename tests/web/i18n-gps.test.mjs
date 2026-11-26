/**
 * El GPS en portugués (spec 2026-11-26-portugues, Task 2): lo que se lee manejando no puede salir
 * con una palabra en español, y en español tiene que salir exactamente como siempre.
 *
 * Esta parte cubre lo que se arma en `js/mapa/`: la tarjeta de cada aviso de la ruta
 * (`textoDeAviso`, lo que muestra `pendingRouteAlert`) y la banda del viaje (`estadoDeBanda`). Las
 * frases de maniobra y lo que dice la voz viven en `navigation.js` y se suman acá con la Task 2b.
 *
 * Correr con:  node --test tests/web/i18n-gps.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map();
globalThis.localStorage ??= {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};

const { fijarIdioma } = await import('../../src/TruckNavigator.Api/wwwroot/js/i18n.js');
const { textoDeAviso, estadoDeBanda } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/viaje.js');

test.afterEach(() => fijarIdioma(null));

/** La lista de control: palabras que en portugués delatan un texto que quedó en español. */
const CONTROL = ['doblá', 'girá', 'seguí', 'metros', 'llegaste', 'puente', 'radar de', 'paso a nivel'];

const camion = { name: 'El Rayo', heightMeters: 4.1 };

/**
 * Cada aviso que puede llegar a la tarjeta, con lo que dice hoy en español. Los textos esperados se
 * escribieron a mano a partir del código de antes de traducir: si alguno cambia, cambió el español.
 */
const AVISOS = [
  [{ tipo: 'galibo', meters: 320, metres: 4.5 }, null,
    { calcomania: 'galiboOk', titulo: 'Gálibo de 4,50 m en 320 m', sub: 'Pasás' }],
  [{ tipo: 'galibo', meters: 9100, metres: 4.5, name: 'Puente Alsina' }, camion,
    { calcomania: 'galiboOk', titulo: 'Gálibo de 4,50 m en 9,1 km', sub: 'Pasás: El Rayo mide 4,10 m · Puente Alsina' }],
  ...['no', 'yes', 'full', 'half', 'double_half'].map((barrier, i) => [{ tipo: 'paso', meters: 150, barrier }, null,
    { calcomania: 'paso', titulo: 'Paso a nivel en 150 m',
      sub: `${['Sin barrera', 'Con barrera', 'Con barrera completa', 'Con media barrera', 'Con doble media barrera'][i]} · Bajá la velocidad` }]),
  [{ tipo: 'paso', meters: 150 }, null, { calcomania: 'paso', titulo: 'Paso a nivel en 150 m', sub: 'Bajá la velocidad' }],
  [{ tipo: 'radar', meters: 400 }, null, { calcomania: 'radar', titulo: 'Radar de velocidad en 400 m', sub: 'Controlá la velocidad' }],
  [{ tipo: 'reporte', subtipo: 'LowClearance', value: 3.8, meters: 200, forYourTruck: 'incompatible', validated: true, street: 'Av. Sáenz' }, camion,
    { calcomania: 'galiboReporte', titulo: 'Gálibo reportado de 3,80 m en 200 m', sub: 'No pasás: El Rayo mide 4,10 m · Confirmado · Av. Sáenz' }],
  [{ tipo: 'reporte', subtipo: 'LowClearance', value: 4.6, meters: 200 }, null,
    { calcomania: 'galiboReporte', titulo: 'Gálibo reportado de 4,60 m en 200 m', sub: 'Pasás · Sin confirmar' }],
  [{ tipo: 'reporte', subtipo: 'LowClearance', value: 3.8, meters: 200, forYourTruck: 'incompatible' }, null,
    { calcomania: 'galiboReporte', titulo: 'Gálibo reportado de 3,80 m en 200 m', sub: 'No pasás · Sin confirmar' }],
  [{ tipo: 'reporte', subtipo: 'RoadClosed', meters: 600, validated: true, street: 'Pepirí' }, null,
    { calcomania: 'calleCerrada', titulo: 'Calle cerrada en 600 m', sub: 'Confirmada por la comunidad · Pepirí' }],
  [{ tipo: 'reporte', subtipo: 'RoadClosed', meters: 600 }, null,
    { calcomania: 'calleCerrada', titulo: 'Calle cerrada en 600 m', sub: 'Sin confirmar todavía' }],
  [{ tipo: 'reporte', subtipo: 'Accident', meters: 1500, street: 'Av. Gral. Paz' }, null,
    { calcomania: 'accidente', titulo: 'Accidente en 1,5 km', sub: 'Av. Gral. Paz · Reportado por la comunidad' }],
  [{ tipo: 'reporte', subtipo: 'Camera', meters: 80, fixed: true }, null,
    { calcomania: 'camaraComunidad', titulo: 'Cámara en 80 m', sub: 'Dato de la app' }],
  [{ tipo: 'reporte', subtipo: 'Desconocido', meters: 80 }, null,
    { calcomania: 'peligro', titulo: 'Reporte en 80 m', sub: 'Reportado por la comunidad' }]
];

const SUBTIPOS = ['Accident', 'Traffic', 'Checkpoint', 'Police', 'Camera', 'Roadworks', 'Pothole', 'Hazard'];

const BANDAS = [
  [{ recalculando: false, esperandoGps: true }, { tipo: 'buscando', titulo: 'Buscando señal de GPS…', sub: 'Bajo techo puede tardar. Al aire libre engancha enseguida.' }],
  [{ esperandoGps: true, problema: 'GPS apagado' }, { tipo: 'buscando', titulo: 'GPS apagado', sub: 'El viaje quedó abierto: podés cerrarlo desde Salir.' }],
  [{}, { tipo: 'maniobra', kind: 'Continue', distancia: '—', calle: 'Seguí la ruta' }]
];

const enEspanol = (texto) => CONTROL.filter((palabra) => texto.toLowerCase().includes(palabra));

test('en español, cada aviso de la ruta dice exactamente lo de siempre', () => {
  fijarIdioma('es');
  for (const [alerta, conCamion, esperado] of AVISOS) {
    assert.deepEqual(textoDeAviso(alerta, conCamion), esperado, JSON.stringify(alerta));
  }
});

test('en español, la banda del viaje dice exactamente lo de siempre', () => {
  fijarIdioma('es');
  for (const [estado, esperado] of BANDAS) assert.deepEqual(estadoDeBanda(estado), esperado);
});

test('en portugués, ningún aviso de la ruta lleva una palabra en español', () => {
  fijarIdioma('pt');
  const avisos = [
    ...AVISOS.map(([alerta, conCamion]) => [alerta, conCamion]),
    ...SUBTIPOS.map((subtipo) => [{ tipo: 'reporte', subtipo, meters: 300 }, null])
  ];

  for (const [alerta, conCamion] of avisos) {
    const { titulo, sub } = textoDeAviso(alerta, conCamion);
    // El nombre del puente es un nombre propio: no se traduce y no cuenta.
    const texto = `${titulo} | ${sub}`.replace(alerta.name ?? '\u0000', '');
    assert.deepEqual(enEspanol(texto), [], `${JSON.stringify(alerta)} → ${texto}`);
  }
});

test('en portugués, cada aviso cambia de idioma: ningún título queda igual que en español', () => {
  for (const [alerta, conCamion] of AVISOS) {
    fijarIdioma('es');
    const es = textoDeAviso(alerta, conCamion);
    fijarIdioma('pt');
    const pt = textoDeAviso(alerta, conCamion);
    assert.notEqual(pt.titulo, es.titulo, JSON.stringify(alerta));
    assert.equal(pt.calcomania, es.calcomania, 'la calcomanía no depende del idioma');
  }
});

test('en portugués, la banda del viaje no lleva una palabra en español', () => {
  fijarIdioma('pt');
  for (const [estado] of BANDAS) {
    const banda = estadoDeBanda(estado);
    const texto = [banda.titulo, banda.sub, banda.calle].filter(Boolean).join(' | ').replace('GPS apagado', '');
    assert.deepEqual(enEspanol(texto), [], texto);
  }
});

test('el idioma se lee al dibujar: cambiarlo cambia el próximo aviso sin recargar el módulo', () => {
  const alerta = { tipo: 'radar', meters: 400 };
  fijarIdioma('pt');
  const pt = textoDeAviso(alerta).titulo;
  fijarIdioma('es');
  assert.equal(textoDeAviso(alerta).titulo, 'Radar de velocidad en 400 m');
  assert.equal(pt, 'Radar em 400 m');
});
