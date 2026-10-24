/**
 * ¿DÓNDE ESTOY?: lo puro de data/donde/fotos.mjs, el script que busca candidatas en
 * Panoramax, arma la página de revisión e importa las aprobadas al banco.
 *
 * Lo que importa: la foto que entra al banco no lleva NINGÚN metadato (el EXIF de
 * Panoramax trae el GPS; el XMP, la cámara y la posición) y conserva la imagen
 * byte a byte; la entrada que escribe es la que lee el servidor (el mismo fixture
 * que DondeBancoTests).
 *
 * Correr con:  node --test tests/web/donde-fotos-script.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  quitarMetadatos, dimensionesJpeg, normalizarRef, candidatasDe, ralear,
  entradaDelBanco, asignarDias, paginaDeRevision, TOLERANCIA_CANDIDATA_M, lugaresDeImportacion, opciones
} from '../../data/donde/fotos.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(AQUI, '../fixtures');
const SCRIPT = join(AQUI, '../../data/donde/fotos.mjs');

/** Corre un comando y devuelve su salida; si sale con error, rechaza con stdout y stderr. */
const ejecutar = (comando, args) => new Promise((resolver, rechazar) => {
  execFile(comando, args, (error, stdout, stderr) => {
    if (error) rechazar(Object.assign(error, { stdout, stderr }));
    else resolver({ stdout, stderr });
  });
});

// ---------------------------------------------------------------- un JPEG de prueba

const segmento = (marcador, datos) => {
  const largo = Buffer.alloc(2);
  largo.writeUInt16BE(datos.length + 2);
  return Buffer.concat([Buffer.from([0xFF, marcador]), largo, Buffer.from(datos)]);
};

const APP0 = segmento(0xE0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'));
const EXIF = segmento(0xE1, Buffer.from('Exif\0\0GPS -31.24 -64.48', 'latin1'));
const XMP = segmento(0xE1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta GPano/>', 'latin1'));
const ICC = segmento(0xE2, Buffer.from('ICC_PROFILE\0\x01\x01perfil', 'latin1'));
const IPTC = segmento(0xED, Buffer.from('Photoshop 3.0\0lugar', 'latin1'));
const COM = segmento(0xFE, Buffer.from('Ruta Nacional 38', 'latin1'));
const DQT = segmento(0xDB, Buffer.from([0x00, ...Array(64).fill(1)]));
const SOF0 = segmento(0xC0, Buffer.from([0x08, 0x04, 0x00, 0x08, 0x00, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]));
const DHT = segmento(0xC4, Buffer.from([0x00, ...Array(16).fill(0), 0x00]));
const SOS = segmento(0xDA, Buffer.from([0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3F, 0x00]));
// Datos de la imagen con un 0xFF escapado y un reinicio: no son marcadores.
const DATOS = Buffer.from([0x12, 0xFF, 0x00, 0x34, 0xFF, 0xD0, 0x56, 0x78]);
const EOI = Buffer.from([0xFF, 0xD9]);
const SOI = Buffer.from([0xFF, 0xD8]);

const conMetadatos = Buffer.concat([SOI, APP0, EXIF, XMP, ICC, DQT, IPTC, COM, SOF0, DHT, SOS, DATOS, EOI]);
const limpio = Buffer.concat([SOI, APP0, DQT, SOF0, DHT, SOS, DATOS, EOI]);

const marcadoresAntesDeLosDatos = (b) => {
  const vistos = [];
  let i = 2;
  while (i < b.length && b[i + 1] !== 0xDA) {
    vistos.push(b[i + 1]);
    i += 2 + b.readUInt16BE(i + 2);
  }
  return vistos;
};

test('quitarMetadatos saca EXIF, XMP, ICC, IPTC y comentarios, y deja la imagen byte a byte', () => {
  const salida = quitarMetadatos(conMetadatos);

  assert.deepEqual(salida, limpio);
  const marcadores = marcadoresAntesDeLosDatos(salida);
  assert.ok(marcadores.every((m) => !(m >= 0xE1 && m <= 0xEF) && m !== 0xFE), marcadores.map((m) => m.toString(16)).join(' '));
  assert.ok(marcadores.includes(0xE0), 'APP0 JFIF queda');
  assert.equal(salida.includes(Buffer.from('Exif')), false);
  assert.equal(salida.includes(Buffer.from('ns.adobe.com')), false);
  assert.equal(salida.includes(Buffer.from('Ruta Nacional')), false);
  assert.deepEqual(dimensionesJpeg(salida), { ancho: 2048, alto: 1024 });
});

test('quitarMetadatos también saca un APPn que venga entre dos barridos (JPEG progresivo)', () => {
  const sos2 = segmento(0xDA, Buffer.from([0x01, 0x01, 0x00, 0x00, 0x3F, 0x00]));
  const progresivo = Buffer.concat([SOI, APP0, SOF0, DHT, SOS, DATOS, EXIF, DHT, sos2, DATOS, EOI]);

  assert.deepEqual(quitarMetadatos(progresivo), Buffer.concat([SOI, APP0, SOF0, DHT, SOS, DATOS, DHT, sos2, DATOS, EOI]));
});

test('quitarMetadatos: relleno, un EXIF con su miniatura JPEG adentro y basura después del EOI, fuera', () => {
  // La miniatura del EXIF es un JPEG entero (FFD8 … FFDA … FFD9) dentro del APP1: no se lee como marcadores.
  const miniatura = Buffer.concat([SOI, SOF0, SOS, Buffer.from([0x01, 0x02]), EOI]);
  const exifConMiniatura = segmento(0xE1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), miniatura]));
  const relleno = Buffer.from([0xFF, 0xFF]);
  const entrada = Buffer.concat([SOI, APP0, relleno, exifConMiniatura, SOF0, SOS, DATOS, relleno, Buffer.from([0xD9]), Buffer.from('basura')]);

  assert.deepEqual(quitarMetadatos(entrada), Buffer.concat([SOI, APP0, SOF0, SOS, DATOS, EOI]));
});

test('quitarMetadatos de algo que no es un JPEG corta', () => {
  assert.throws(() => quitarMetadatos(Buffer.from('<html>')), /JPEG/);
});

// ---------------------------------------------------------------- ref

test('normalizarRef, el de mapa.mjs: los casos de la Task 2', () => {
  const casos = [
    ['RN9', 'RN 9'], ['Ruta Nacional N° 9', 'RN 9'],
    ['RP E53', 'RP E53'], ['RPE53', 'RP E53'], ['RP 9C', 'RP 9C'], ['RP 73a', 'RP 73A']
  ];
  for (const [crudo, ref] of casos) assert.deepEqual(normalizarRef(crudo), { ref, refs: [] }, crudo);
  assert.equal(normalizarRef('RN 1V09'), null);
  assert.equal(normalizarRef('RP133-01'), null);
  assert.equal(normalizarRef('098-CR-11'), null);
  assert.equal(normalizarRef('RNA019'), null);
  assert.deepEqual(normalizarRef('RN 8;RN 35'), { ref: 'RN 8', refs: ['RN 35'] });
});

// ---------------------------------------------------------------- candidatas

// La RN 9 por el meridiano -65 (comparte tramo con la RN 34); la RP 1 por el paralelo -27,2.
const RUTAS = [
  { type: 'Feature', properties: { tipo: 'ruta', ref: 'RN 9', nacional: true, refs: ['RN 34'] },
    geometry: { type: 'MultiLineString', coordinates: [[[-65.0, -27.4], [-65.0, -26.6]]] } },
  { type: 'Feature', properties: { tipo: 'ruta', ref: 'RP 1', nacional: false },
    geometry: { type: 'MultiLineString', coordinates: [[[-65.4, -27.2], [-65.1, -27.2]]] } }
];

const alEste = (lat, metros) => -65.0 + metros / (6371008.8 * Math.PI / 180 * Math.cos(lat * Math.PI / 180));

const item = (id, lon, lat, { fov = 360, sd = true } = {}) => ({
  id,
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  providers: [{ name: 'Alguien', roles: ['producer'] }],
  properties: {
    license: 'CC-BY-SA-4.0',
    datetime: '2025-03-07T16:13:36+00:00',
    'view:azimuth': 338,
    'geovisio:producer': 'Alguien',
    'pers:interior_orientation': { field_of_view: fov }
  },
  assets: sd ? {
    sd: { href: `https://panoramax.example/derivatives/${id}/sd.jpg` },
    thumb: { href: `https://panoramax.example/derivatives/${id}/thumb.jpg` }
  } : {}
});

test(`candidatasDe: sólo 360 a menos de ${TOLERANCIA_CANDIDATA_M} m de una ruta, con su ruta y las del tramo`, () => {
  assert.equal(TOLERANCIA_CANDIDATA_M, 15);
  const items = [
    item('cerca', alEste(-27.0, 10), -27.0),
    item('lejos', alEste(-27.0, 16), -27.0),
    item('plana', alEste(-27.0, 5), -27.0, { fov: 120 }),
    item('sin-sd', alEste(-27.0, 5), -27.0, { sd: false }),
    item('provincial', -65.3, -27.2001)
  ];

  const candidatas = candidatasDe(items, RUTAS, 'AR-T');

  assert.deepEqual(candidatas.map((c) => c.id), ['cerca', 'provincial']);
  const [c, p] = candidatas;
  assert.equal(c.ruta, 'RN 9');
  assert.deepEqual(c.refs, ['RN 34']);
  assert.ok(Math.abs(c.distancia - 10) < 0.2, String(c.distancia));
  assert.equal(c.provincia, 'AR-T');
  assert.deepEqual(c.punto, { lat: -27.0, lon: alEste(-27.0, 10) });
  assert.equal(c.autor, 'Alguien');
  assert.equal(c.licencia, 'CC-BY-SA-4.0');
  assert.equal(c.fecha, '2025-03-07T16:13:36+00:00');
  assert.equal(c.sd, 'https://panoramax.example/derivatives/cerca/sd.jpg');
  assert.equal(c.enlace, 'https://api.panoramax.xyz/#focus=pic&pic=cerca');
  assert.equal(c.azimut, 338);
  assert.equal(p.ruta, 'RP 1');
  assert.deepEqual(p.refs, []);
});

test('ralear deja una candidata cada tantos metros: una secuencia no llena la hoja con el mismo lugar', () => {
  const seguidas = [0, 5, 10, 400, 405].map((m, i) => ({ id: `f${i}`, punto: { lat: -27.0 + m / 111_195, lon: -65.0 } }));

  assert.deepEqual(ralear(seguidas, 300).map((c) => c.id), ['f0', 'f3']);
});

// ---------------------------------------------------------------- importar

test('entradaDelBanco escribe lo que lee el servidor (el fixture de DondeBancoTests)', () => {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, 'donde-banco-entrada.json'), 'utf8'));
  const aprobada = {
    id: '7c4b1015-40a3-43b1-af44-1b99ea28260c',
    provincia: 'AR-X',
    punto: { lat: -31.24372, lon: -64.4843 },
    ruta: 'RN 38',
    refs: [],
    rutas: ['RN38'],
    lugar: '  Valle de Punilla, cerca de Cosquin ',
    parador: '',
    vista: { yaw: 338, pitch: -5, minPitch: -20 },
    azimut: 338,
    autor: 'Bastian Greshake Tzovaras',
    licencia: 'CC-BY-SA-4.0',
    enlace: 'https://api.panoramax.xyz/#focus=pic&pic=7c4b1015-40a3-43b1-af44-1b99ea28260c',
    sd: 'https://panoramax.example/sd.jpg'
  };

  const entrada = entradaDelBanco(aprobada, { codigo: 'D1', dia: '2026-10-20', orden: 1, archivo: 'd01.jpg' });

  assert.deepEqual(entrada, fixture.fotos[0]);
  assert.deepEqual(Object.keys(entrada), Object.keys(fixture.fotos[0]));
});

test('entradaDelBanco corta con una ruta que no es del formato o una licencia que no entra', () => {
  const base = {
    id: 'x', provincia: 'AR-X', punto: { lat: -31, lon: -64 }, rutas: ['RN 38'], lugar: 'Algún lado',
    vista: { yaw: 0, pitch: 0, minPitch: -20 }, azimut: 10, autor: 'A', licencia: 'CC-BY-SA-4.0', enlace: 'https://e'
  };
  const lugar = { codigo: 'D1', dia: '2026-10-20', orden: 1, archivo: 'd01.jpg' };

  assert.throws(() => entradaDelBanco({ ...base, rutas: ['Camino viejo'] }, lugar), /ruta/);
  assert.throws(() => entradaDelBanco({ ...base, rutas: [] }, lugar), /ruta/);
  assert.throws(() => entradaDelBanco({ ...base, licencia: 'CC-BY-NC-4.0' }, lugar), /licencia/);
  assert.throws(() => entradaDelBanco({ ...base, lugar: ' ' }, lugar), /lugar/);
  assert.throws(() => entradaDelBanco({ ...base, vista: { yaw: 0, pitch: 0 } }, lugar), /vista/);
});

test('asignarDias: las cinco primeras al primer día con orden 1 a 5, las siguientes al segundo', () => {
  const lugares = asignarDias(10, ['2026-10-20', '2026-10-21']);

  assert.deepEqual(lugares.slice(0, 5), [1, 2, 3, 4, 5].map((orden) => ({ dia: '2026-10-20', orden })));
  assert.deepEqual(lugares.slice(5), [1, 2, 3, 4, 5].map((orden) => ({ dia: '2026-10-21', orden })));
  assert.throws(() => asignarDias(11, ['2026-10-20', '2026-10-21']), /5/);
  assert.throws(() => asignarDias(5, ['20/10/2026']), /fecha/);
});

// ---------------------------------------------------------------- revisar

test('paginaDeRevision: cada candidata con su ruta y su casillero, Pannellum 2.5.6 y todo escapado', () => {
  const [c] = candidatasDe([item('cerca', alEste(-27.0, 10), -27.0)], RUTAS, 'AR-T');
  const html = paginaDeRevision([{ ...c, autor: '<script>alert(1)</script>' }]);

  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /pannellum@2\.5\.6/);
  assert.ok(html.includes('data-id="cerca"'));
  assert.ok(html.includes('RN 9'));
  assert.ok(html.includes('RN 34'));
  assert.match(html, /type="checkbox"/);
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('paginaDeRevision precarga en Rutas sólo la ruta de la vía: las refs son de toda la ruta y van aparte, para mirar en OSM', () => {
  const [c] = candidatasDe([item('cerca', alEste(-27.0, 10), -27.0)], RUTAS, 'AR-T');
  assert.deepEqual([c.ruta, c.refs], ['RN 9', ['RN 34']]);
  const html = paginaDeRevision([c]);

  assert.match(html, /data-rutas value="RN 9"/);
  assert.doesNotMatch(html, /data-rutas value="[^"]*RN 34/);
  assert.match(html, /otras rutas del trazado, mirar en OSM: RN 34/);
});

test('paginaDeRevision precarga lo que la candidata ya trae: aprobada, rutas, lugar, parador y vista', () => {
  const [c] = candidatasDe([item('cerca', alEste(-27.0, 10), -27.0)], RUTAS, 'AR-T');
  const html = paginaDeRevision([{ ...c, aprobar: true, rutas: ['RN 34'], lugar: 'Potrerillos "alto"', parador: 'La Posta',
    vista: { yaw: 12, pitch: 3, minPitch: -15 } }]);

  assert.match(html, /data-aprobar checked/);
  assert.match(html, /data-rutas value="RN 34"/);
  assert.ok(html.includes('data-lugar size="32" value="Potrerillos &quot;alto&quot;"'));
  assert.ok(html.includes('value="La Posta"'));
  assert.match(html, /data-yaw type="number" step="1" value="12"/);
  assert.match(html, /data-pitch type="number" step="1" value="3"/);
  assert.match(html, /data-minpitch type="number" step="1" value="-15"/);

  const vacia = paginaDeRevision([c]);
  assert.doesNotMatch(vacia, /data-aprobar checked/);
  assert.match(vacia, /data-minpitch type="number" step="1" value="-30"/);
});

test('entradaDelBanco lleva el azimut del centro de la panoramica a vista.azimut, normalizado a 0..360', () => {
  const base = {
    id: 'x', provincia: 'AR-X', punto: { lat: -31, lon: -64 }, rutas: ['RN 38'], lugar: 'Algún lado',
    vista: { yaw: 0, pitch: 0, minPitch: -20 }, autor: 'A', licencia: 'CC-BY-SA-4.0', enlace: 'https://e'
  };
  const lugar = { codigo: 'D1', dia: '2026-10-20', orden: 1, archivo: 'd01.jpg' };
  const azimutDe = (azimut) => entradaDelBanco({ ...base, azimut }, lugar).vista.azimut;

  assert.equal(azimutDe(0), 0);
  assert.equal(azimutDe(338), 338);
  assert.equal(azimutDe(360), 0, 'Panoramax puede dar 360: el banco exige menos de 360');
  assert.equal(azimutDe(-22), 338);
  assert.deepEqual(Object.keys(entradaDelBanco({ ...base, azimut: 10 }, lugar).vista), ['yaw', 'pitch', 'minPitch', 'azimut']);
});

test('entradaDelBanco corta si la foto no trae azimut: sin él la brújula del juego mentiría', () => {
  const base = {
    id: 'x', provincia: 'AR-X', punto: { lat: -31, lon: -64 }, rutas: ['RN 38'], lugar: 'Algún lado',
    vista: { yaw: 0, pitch: 0, minPitch: -20 }, autor: 'A', licencia: 'CC-BY-SA-4.0', enlace: 'https://e'
  };
  const lugar = { codigo: 'D1', dia: '2026-10-20', orden: 1, archivo: 'd01.jpg' };

  assert.throws(() => entradaDelBanco(base, lugar), /azimut/);
  assert.throws(() => entradaDelBanco({ ...base, azimut: null }, lugar), /azimut/);
  assert.throws(() => entradaDelBanco({ ...base, azimut: 'norte' }, lugar), /azimut/);
});

// ---------------------------------------------------------------- importar para duelos (lo social, parte 2)

const APROBADA = {
  id: '7c4b1015-40a3-43b1-af44-1b99ea28260c',
  provincia: 'AR-X',
  punto: { lat: -31.24372, lon: -64.4843 },
  ruta: 'RN 38',
  refs: [],
  rutas: ['RN38'],
  lugar: '  Valle de Punilla, cerca de Cosquin ',
  parador: '',
  vista: { yaw: 338, pitch: -5, minPitch: -20 },
  azimut: 338,
  autor: 'Bastian Greshake Tzovaras',
  licencia: 'CC-BY-SA-4.0',
  enlace: 'https://api.panoramax.xyz/#focus=pic&pic=7c4b1015-40a3-43b1-af44-1b99ea28260c',
  sd: 'https://panoramax.example/sd.jpg'
};

test('entradaDelBanco de duelo escribe lo que lee el servidor: sin día ni orden y con duelo: true (el fixture de DondeBancoTests)', () => {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, 'donde-banco-entrada-duelo.json'), 'utf8'));

  const entrada = entradaDelBanco(APROBADA, { codigo: 'D2', archivo: 'd02.jpg', duelo: true });

  assert.deepEqual(entrada, fixture.fotos[0]);
  assert.deepEqual(Object.keys(entrada), Object.keys(fixture.fotos[0]));
  assert.equal(entrada.duelo, true);
  assert.equal('dia' in entrada, false);
  assert.equal('orden' in entrada, false);
});

test('entradaDelBanco del día no lleva la marca de duelo, y una de duelo con día u orden corta', () => {
  const delDia = entradaDelBanco(APROBADA, { codigo: 'D1', dia: '2026-10-20', orden: 1, archivo: 'd01.jpg' });

  assert.equal('duelo' in delDia, false);
  assert.equal(delDia.dia, '2026-10-20');
  assert.throws(() => entradaDelBanco(APROBADA, { codigo: 'D2', archivo: 'd02.jpg', duelo: true, dia: '2026-10-20' }), /duelo/);
  assert.throws(() => entradaDelBanco(APROBADA, { codigo: 'D2', archivo: 'd02.jpg', duelo: true, orden: 2 }), /duelo/);
});

test('lugaresDeImportacion: con días reparte de a cinco; con --duelo todas son de duelo; las dos cosas juntas o ninguna cortan', () => {
  assert.deepEqual(lugaresDeImportacion(2, ['2026-10-20'], false), [
    { dia: '2026-10-20', orden: 1 }, { dia: '2026-10-20', orden: 2 }
  ]);
  assert.deepEqual(lugaresDeImportacion(3, [], true), [{ duelo: true }, { duelo: true }, { duelo: true }]);
  assert.throws(() => lugaresDeImportacion(3, ['2026-10-20'], true), /duelo/);
  assert.throws(() => lugaresDeImportacion(3, [], false), /día|--duelo/);
});

test('opciones: --duelo es una bandera y no se come el argumento que sigue', () => {
  const { sueltos, opts } = opciones(['aprobadas.json', '--duelo', '--banco', 'b.json']);

  assert.deepEqual(sueltos, ['aprobadas.json']);
  assert.equal(opts.duelo, true);
  assert.equal(opts.banco, 'b.json');
  assert.deepEqual(opciones(['a.json', '--banco', 'b.json', '--duelo']).opts, { banco: 'b.json', duelo: true });
});

test('importar_con_duelo_escribe_sin_dia_ni_orden: el comando entero, contra un Panoramax de juguete', async () => {
  const servidor = createServer((_pedido, respuesta) => {
    respuesta.writeHead(200, { 'Content-Type': 'image/jpeg' });
    respuesta.end(conMetadatos);
  });
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  const carpeta = mkdtempSync(join(tmpdir(), 'duelo-'));

  try {
    const url = `http://127.0.0.1:${servidor.address().port}/sd.jpg`;
    writeFileSync(join(carpeta, 'aprobadas.json'), JSON.stringify([{ ...APROBADA, sd: url }]));
    // El banco ya tiene una foto del día: la de duelo toma el número que sigue y no toca la otra.
    const existente = entradaDelBanco(APROBADA, { codigo: 'D1', dia: '2026-10-20', orden: 1, archivo: 'd01.jpg' });
    writeFileSync(join(carpeta, 'banco.json'), JSON.stringify({ fotos: [existente] }));

    const { stdout } = await ejecutar(process.execPath, [
      SCRIPT, 'importar', join(carpeta, 'aprobadas.json'), '--duelo',
      '--banco', join(carpeta, 'banco.json'), '--imagenes', join(carpeta, 'imagenes')
    ]);

    const banco = JSON.parse(readFileSync(join(carpeta, 'banco.json'), 'utf8'));
    assert.equal(banco.fotos.length, 2);
    assert.deepEqual(banco.fotos[0], existente);
    const nueva = banco.fotos[1];
    assert.equal(nueva.codigo, 'D2');
    assert.equal(nueva.archivo, 'd02.jpg');
    assert.equal(nueva.duelo, true);
    assert.equal('dia' in nueva, false);
    assert.equal('orden' in nueva, false);
    assert.match(stdout, /de duelo/);

    // La imagen se bajó sin un solo metadato, como las del día.
    const jpeg = readFileSync(join(carpeta, 'imagenes', 'd02.jpg'));
    assert.deepEqual(jpeg, limpio);
    assert.equal(jpeg.includes(Buffer.from('Exif')), false);
  } finally {
    servidor.close();
    rmSync(carpeta, { recursive: true, force: true });
  }
});

test('importar --duelo junto con días corta sin tocar el banco', async () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'duelo-'));

  try {
    writeFileSync(join(carpeta, 'aprobadas.json'), JSON.stringify([APROBADA]));
    writeFileSync(join(carpeta, 'banco.json'), JSON.stringify({ fotos: [] }));

    await assert.rejects(
      ejecutar(process.execPath, [
        SCRIPT, 'importar', join(carpeta, 'aprobadas.json'), '2026-10-20', '--duelo',
        '--banco', join(carpeta, 'banco.json'), '--imagenes', join(carpeta, 'imagenes')
      ]),
      (error) => /duelo/.test(error.stderr) && error.code === 1
    );
    assert.deepEqual(JSON.parse(readFileSync(join(carpeta, 'banco.json'), 'utf8')), { fotos: [] });
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
});
