/**
 * El GPS en portugués (spec 2026-11-26-portugues, Task 2): lo que se lee manejando no puede salir
 * con una palabra en español, y en español tiene que salir exactamente como siempre.
 *
 * Cubre lo que se arma en `js/mapa/`: la tarjeta de cada aviso de la ruta (`textoDeAviso`, lo que
 * muestra `pendingRouteAlert`) y la banda del viaje (`estadoDeBanda`); y lo que dice la voz, de
 * `navigation.js`: la frase de maniobra de cada `kind` (`speakableInstruction`) y la de cada aviso
 * de la ruta (`speakableAlert`).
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
const { speakableInstruction, speakableAlert } = await import('../../src/TruckNavigator.Api/wwwroot/js/navigation.js');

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
    // Ninguno de estos sub es sólo un nombre propio: todos tienen texto que se traduce.
    assert.notEqual(pt.sub, es.sub, JSON.stringify(alerta));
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

/* --- lo que dice la voz (navigation.js) ------------------------------------------------------ */

/**
 * La lista de control de la voz. "metros" no está: en portugués se dice igual ("Em 300 metros, vire
 * à direita"), y la voz dice la distancia en palabras, no en "m". En su lugar van las palabras que
 * sólo dice el español de la voz.
 */
const CONTROL_DE_LA_VOZ = [
  ...CONTROL.filter((palabra) => palabra !== 'metros'),
  'adelante', 'tomá', 'rotonda', 'mantenete', 'derecha', 'izquierda', 'kilómetros', 'llegás', 'date la vuelta', 'entrá'
];
const enEspanolLaVoz = (texto) => CONTROL_DE_LA_VOZ.filter((palabra) => texto.toLowerCase().includes(palabra));

const CALLE = 'Av. Corrientes';

/**
 * La frase de cada `kind` cerca (50 m), cerca con calle, lejos con calle (287 m se dice 300) y en
 * kilómetros (1,5 y 12), como sale hoy. Escrita a partir del código de antes de traducir.
 */
const MANIOBRAS = {
  Continue: ['Seguí derecho.', 'Seguí derecho por Av. Corrientes.', 'En 300 metros, seguí derecho por Av. Corrientes.', 'En 1,5 kilómetros, seguí derecho.', 'En 12 kilómetros, seguí derecho.'],
  SlightLeft: ['Girá suave a la izquierda.', 'Girá suave a la izquierda por Av. Corrientes.', 'En 300 metros, girá suave a la izquierda por Av. Corrientes.', 'En 1,5 kilómetros, girá suave a la izquierda.', 'En 12 kilómetros, girá suave a la izquierda.'],
  Left: ['Girá a la izquierda.', 'Girá a la izquierda por Av. Corrientes.', 'En 300 metros, girá a la izquierda por Av. Corrientes.', 'En 1,5 kilómetros, girá a la izquierda.', 'En 12 kilómetros, girá a la izquierda.'],
  SharpLeft: ['Girá fuerte a la izquierda.', 'Girá fuerte a la izquierda por Av. Corrientes.', 'En 300 metros, girá fuerte a la izquierda por Av. Corrientes.', 'En 1,5 kilómetros, girá fuerte a la izquierda.', 'En 12 kilómetros, girá fuerte a la izquierda.'],
  SlightRight: ['Girá suave a la derecha.', 'Girá suave a la derecha por Av. Corrientes.', 'En 300 metros, girá suave a la derecha por Av. Corrientes.', 'En 1,5 kilómetros, girá suave a la derecha.', 'En 12 kilómetros, girá suave a la derecha.'],
  Right: ['Girá a la derecha.', 'Girá a la derecha por Av. Corrientes.', 'En 300 metros, girá a la derecha por Av. Corrientes.', 'En 1,5 kilómetros, girá a la derecha.', 'En 12 kilómetros, girá a la derecha.'],
  SharpRight: ['Girá fuerte a la derecha.', 'Girá fuerte a la derecha por Av. Corrientes.', 'En 300 metros, girá fuerte a la derecha por Av. Corrientes.', 'En 1,5 kilómetros, girá fuerte a la derecha.', 'En 12 kilómetros, girá fuerte a la derecha.'],
  KeepLeft: ['Mantenete a la izquierda.', 'Mantenete a la izquierda por Av. Corrientes.', 'En 300 metros, mantenete a la izquierda por Av. Corrientes.', 'En 1,5 kilómetros, mantenete a la izquierda.', 'En 12 kilómetros, mantenete a la izquierda.'],
  KeepRight: ['Mantenete a la derecha.', 'Mantenete a la derecha por Av. Corrientes.', 'En 300 metros, mantenete a la derecha por Av. Corrientes.', 'En 1,5 kilómetros, mantenete a la derecha.', 'En 12 kilómetros, mantenete a la derecha.'],
  UTurn: ['Date la vuelta.', 'Date la vuelta por Av. Corrientes.', 'En 300 metros, date la vuelta por Av. Corrientes.', 'En 1,5 kilómetros, date la vuelta.', 'En 12 kilómetros, date la vuelta.'],
  Roundabout: ['Entrá a la rotonda.', 'Entrá a la rotonda por Av. Corrientes.', 'En 300 metros, entrá a la rotonda por Av. Corrientes.', 'En 1,5 kilómetros, entrá a la rotonda.', 'En 12 kilómetros, entrá a la rotonda.'],
  Waypoint: ['Llegaste al punto.', 'Llegaste al punto por Av. Corrientes.', 'En 300 metros, llegaste al punto por Av. Corrientes.', 'En 1,5 kilómetros, llegaste al punto.', 'En 12 kilómetros, llegaste al punto.'],
  Finish: ['Llegaste a destino.', 'Llegaste a destino.', 'Llegás a destino en 300 metros.', 'Llegás a destino en 1,5 kilómetros.', 'Llegás a destino en 12 kilómetros.'],
  Unknown: ['Seguí la ruta.', 'Seguí la ruta por Av. Corrientes.', 'En 300 metros, seguí la ruta por Av. Corrientes.', 'En 1,5 kilómetros, seguí la ruta.', 'En 12 kilómetros, seguí la ruta.']
};

const frasesDe = (kind) => [
  speakableInstruction({ kind }, 50),
  speakableInstruction({ kind, streetName: CALLE }, 50),
  speakableInstruction({ kind, streetName: CALLE }, 287),
  speakableInstruction({ kind }, 1500),
  speakableInstruction({ kind }, 12400)
];

const ROTONDA = [{ kind: 'Roundabout', exitNumber: 2 }, 300, 'En 300 metros, tomá la salida 2 de la rotonda.'];

/** Cada aviso de la ruta que dice la voz, con lo que dice hoy. */
const AVISOS_DE_LA_VOZ = [
  [{ tipo: 'galibo', metres: 4.5 }, 'Gálibo de 4,50 metros adelante. Pasás.'],
  [{ tipo: 'paso' }, 'Paso a nivel adelante.'],
  [{ tipo: 'radar' }, 'Radar de velocidad adelante.'],
  [{ tipo: 'reporte', subtipo: 'Accident' }, 'Accidente adelante.'],
  [{ tipo: 'reporte', subtipo: 'Traffic' }, 'Tránsito adelante.'],
  [{ tipo: 'reporte', subtipo: 'Checkpoint' }, 'Control adelante.'],
  [{ tipo: 'reporte', subtipo: 'Police' }, 'Policía adelante.'],
  [{ tipo: 'reporte', subtipo: 'Camera' }, 'Cámara adelante.'],
  [{ tipo: 'reporte', subtipo: 'Roadworks' }, 'Obra adelante.'],
  [{ tipo: 'reporte', subtipo: 'Pothole' }, 'Bache adelante.'],
  [{ tipo: 'reporte', subtipo: 'Hazard' }, 'Peligro adelante.'],
  [{ tipo: 'reporte', subtipo: 'Desconocido' }, 'Reporte adelante.'],
  [{ tipo: 'reporte', subtipo: 'RoadClosed', validated: true }, 'Calle cerrada confirmada adelante.'],
  [{ tipo: 'reporte', subtipo: 'RoadClosed' }, 'Calle cerrada reportada adelante, sin confirmar.'],
  [{ tipo: 'reporte', subtipo: 'LowClearance', value: 3.8, forYourTruck: 'incompatible' }, 'Gálibo reportado de 3,80 metros adelante. Tu camión no pasa.'],
  [{ tipo: 'reporte', subtipo: 'LowClearance', value: 4.6 }, 'Gálibo reportado de 4,60 metros adelante. Pasás.'],
  [{ tipo: 'reporte', subtipo: 'LowClearance' }, 'Gálibo adelante.']
];

test('en español, la frase de maniobra de cada kind dice exactamente lo de siempre', () => {
  fijarIdioma('es');
  for (const [kind, esperado] of Object.entries(MANIOBRAS)) assert.deepEqual(frasesDe(kind), esperado, kind);
  assert.equal(speakableInstruction(ROTONDA[0], ROTONDA[1]), ROTONDA[2]);
  assert.equal(speakableInstruction(null, 50), '');
});

test('en portugués, ninguna frase de maniobra lleva una palabra en español', () => {
  fijarIdioma('pt');
  const frases = [...Object.keys(MANIOBRAS).flatMap(frasesDe), speakableInstruction(ROTONDA[0], ROTONDA[1])];
  for (const frase of frases) {
    // La calle es un nombre propio: no se traduce y no cuenta.
    assert.deepEqual(enEspanolLaVoz(frase.replace(CALLE, '')), [], frase);
  }
});

test('en portugués, cada frase de maniobra cambia de idioma y conserva la calle y la distancia', () => {
  for (const kind of Object.keys(MANIOBRAS)) {
    fijarIdioma('es');
    const es = frasesDe(kind);
    fijarIdioma('pt');
    const pt = frasesDe(kind);
    pt.forEach((frase, i) => assert.notEqual(frase, es[i], `${kind} #${i}`));
    if (kind !== 'Finish') assert.ok(pt[1].includes(CALLE) && pt[2].includes(CALLE), kind);
    assert.ok(pt[2].includes('300 metros') && pt[3].includes('1,5 quilômetros') && pt[4].includes('12 quilômetros'), `${kind}: ${pt.join(' | ')}`);
  }
  fijarIdioma('pt');
  assert.equal(speakableInstruction({ kind: 'Right', streetName: CALLE }, 287), 'Em 300 metros, vire à direita na Av. Corrientes.');
  assert.equal(speakableInstruction(ROTONDA[0], ROTONDA[1]), 'Em 300 metros, na rotatória, pegue a 2ª saída.');
  assert.equal(speakableInstruction({ kind: 'Finish' }, 50), 'Você chegou ao destino.');
});

test('en español, cada aviso de la voz dice exactamente lo de siempre', () => {
  fijarIdioma('es');
  for (const [alerta, esperado] of AVISOS_DE_LA_VOZ) assert.equal(speakableAlert(alerta), esperado, JSON.stringify(alerta));
  assert.equal(speakableAlert({ tipo: 'otro' }), null);
  assert.equal(speakableAlert(null), null);
});

test('en portugués, ningún aviso de la voz lleva una palabra en español y todos cambian', () => {
  for (const [alerta, esperado] of AVISOS_DE_LA_VOZ) {
    fijarIdioma('pt');
    const frase = speakableAlert(alerta);
    assert.deepEqual(enEspanolLaVoz(frase), [], `${JSON.stringify(alerta)} → ${frase}`);
    assert.notEqual(frase, esperado, JSON.stringify(alerta));
  }
  fijarIdioma('pt');
  assert.equal(speakableAlert({ tipo: 'galibo', metres: 4.5 }), 'Altura livre de 4,50 metros à frente. Você passa.');
});
