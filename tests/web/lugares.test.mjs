/**
 * La capa de lugares (el prototipo, tableros "Capas" y "Lugar"): qué pin le
 * toca a cada lugar —verificado, de la comunidad, sin confirmar—, cómo viaja
 * al mapa y cómo se piden al servidor.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

import {
  estadoDelPin, contadorDelPin, featuresDeLugares, pinSvg, categoriasParaPedir, calcomaniaDeCategoria,
  metrosEntre, fichaDeLugar, fichaLugar, nombresDePines, nombresDePinesElegidos, instalarLugares, mostrarLugares
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/lugares.js';
import { TRAZOS } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/piezas.js';

const sinVotos = { suitable: 0, notSuitable: 0, seal: 'NoVotesYet', forYourTruck: null, yourVote: null, contributed: null };

const lugar = (extra = {}) => ({
  id: 'a1', name: 'Gomería Los Amigos', category: 'TyreShop', latitude: -34.6, longitude: -58.4,
  verificationLevel: 'NotConfirmed', community: sinVotos, ...extra
});

/* ---------------------------------------------------------------------------
   El estado del pin
--------------------------------------------------------------------------- */

test('confirmado por la fuente, de la comunidad (aportado o con votos), o sin confirmar', () => {
  assert.equal(estadoDelPin(lugar({ verificationLevel: 'Confirmed' })), 'verificado');
  assert.equal(estadoDelPin(lugar({ community: { ...sinVotos, contributed: { at: '2026-09-12', byAlias: 'lauta' } } })), 'comunidad');
  assert.equal(estadoDelPin(lugar({ community: { ...sinVotos, suitable: 3, seal: 'Recommended' } })), 'comunidad');
  assert.equal(estadoDelPin(lugar()), 'sin');
  assert.equal(estadoDelPin(lugar({ verificationLevel: 'Probable' })), 'sin');
});

test('lo verificado sigue siendo verificado aunque la comunidad vote', () => {
  assert.equal(estadoDelPin(lugar({ verificationLevel: 'Confirmed', community: { ...sinVotos, suitable: 5 } })), 'verificado');
});

test('el contador es el total de votos, y sólo en los pines de la comunidad', () => {
  assert.equal(contadorDelPin(lugar({ community: { ...sinVotos, suitable: 2, notSuitable: 1, contributed: { at: '2026-09-12', byAlias: null } } })), 3);
  assert.equal(contadorDelPin(lugar({ community: { ...sinVotos, contributed: { at: '2026-09-12', byAlias: null } } })), null);
  assert.equal(contadorDelPin(lugar({ verificationLevel: 'Confirmed', community: { ...sinVotos, suitable: 5 } })), null);
  assert.equal(contadorDelPin(lugar()), null);
});

/* ---------------------------------------------------------------------------
   Al mapa
--------------------------------------------------------------------------- */

test('cada categoría del servidor tiene su calcomanía; una desconocida cae en el pin genérico', () => {
  assert.equal(calcomaniaDeCategoria('TyreShop'), 'gomeria');
  assert.equal(calcomaniaDeCategoria('TruckParking'), 'playa');
  assert.equal(calcomaniaDeCategoria('HeavyRoadsideAssistance'), 'auxilio');
  assert.equal(calcomaniaDeCategoria('Otra'), 'lugar');
});

test('los lugares viajan como GeoJSON: un punto por lugar con su icono y su contador', () => {
  const geojson = featuresDeLugares([
    lugar(),
    lugar({ id: 'b2', name: 'Taller El Tano', category: 'RepairShop', community: { ...sinVotos, suitable: 2, notSuitable: 1, contributed: { at: '2026-09-12', byAlias: 'lauta' } } })
  ]);

  assert.equal(geojson.type, 'FeatureCollection');
  assert.equal(geojson.features.length, 2);

  const [a, b] = geojson.features;
  assert.deepEqual(a.geometry, { type: 'Point', coordinates: [-58.4, -34.6] });
  assert.deepEqual(a.properties, { id: 'a1', nombre: 'Gomería Los Amigos', icono: 'pin-gomeria-sin', estado: 'sin', contador: '' });
  assert.deepEqual(b.properties, { id: 'b2', nombre: 'Taller El Tano', icono: 'pin-taller-comunidad', estado: 'comunidad', contador: '3' });
});

test('sin lugares, una colección vacía', () => {
  assert.deepEqual(featuresDeLugares([]), { type: 'FeatureCollection', features: [] });
  assert.deepEqual(featuresDeLugares(null), { type: 'FeatureCollection', features: [] });
});

test('el pin de 32: el anillo fino del estado y el ícono de trazo de la categoría adentro (GPS sobrio)', () => {
  const verificado = pinSvg('gomeria', 'verificado');
  assert.ok(verificado.startsWith('<svg'));
  assert.ok(verificado.includes('stroke="#eaf1f5" stroke-width="2"'), 'el anillo del verificado');
  assert.ok(verificado.includes('fill="#16212a"'), 'el disco de vidrio oscuro');
  assert.ok(verificado.includes('viewBox="0 0 24 24"'), 'el ícono de trazo, en su caja de 24');
  assert.ok(verificado.includes(TRAZOS.gomeria), 'el trazo de la gomería');

  assert.ok(pinSvg('taller', 'comunidad').includes('stroke="#35b8e8"'));
  assert.ok(pinSvg('taller', 'sin').includes('stroke="#5d6f7c"'));
  assert.ok(pinSvg('inexistente', 'sin').includes('stroke="#5d6f7c"'), 'sin dibujo sigue habiendo pin');
});

/* ---------------------------------------------------------------------------
   Al servidor
--------------------------------------------------------------------------- */

test('las categorías se piden con el nombre del servidor, en el orden de los chips', () => {
  assert.equal(categoriasParaPedir(['playa', 'gomeria']), 'TyreShop,TruckParking');
  assert.equal(categoriasParaPedir(['gomeria', 'inventada']), 'TyreShop');
  assert.equal(categoriasParaPedir([]), '');
});

/* ---------------------------------------------------------------------------
   La ficha (el prototipo, tableros "Lugar verificado" y "Lugar de la comunidad")
--------------------------------------------------------------------------- */

const camion = { id: 'c1', name: 'El Rayo', vehicleType: 'SemiTrailer', grossWeightKg: 40_000 };
const obelisco = { lat: -34.6037, lng: -58.3816 };

test('la distancia entre dos puntos, en metros', () => {
  // Del Obelisco a Plaza de Mayo hay poco mas de un kilometro.
  const m = metrosEntre(obelisco, { lat: -34.6083, lng: -58.3712 });
  assert.ok(m > 1000 && m < 1200, String(m));
  assert.equal(metrosEntre(obelisco, obelisco), 0);
});

test('un lugar verificado: la cabecera, el bloque verde con la evidencia y su fecha, la comunidad y el voto propio', () => {
  const ficha = fichaDeLugar(lugar({
    name: 'Gomería Los Amigos', address: 'Av. Vélez Sarsfield 1310',
    verificationLevel: 'Confirmed', suitabilityEvidenceKind: 'Operator', sourceRetrievedOn: '2026-09-15',
    suitableForLightTruck: true, suitableForHeavyTruck: true, suitableForSemiTrailer: true, suitableForTrailer: true,
    suitableForSelectedTruck: true, phone: '11 4444-5555',
    latitude: -34.6083, longitude: -58.3712,
    community: { suitable: 5, notSuitable: 0, seal: 'Recommended', forYourTruck: { truckClass: 'SemiTrailer', suitable: 3, notSuitable: 0, seal: 'Recommended' }, yourVote: 'Suitable', contributed: null }
  }), { camion, desde: obelisco });

  assert.equal(ficha.calcomania, 'gomeria');
  assert.equal(ficha.nombre, 'Gomería Los Amigos');
  assert.equal(ficha.sub, 'Gomería · a 1,1 km · Av. Vélez Sarsfield 1310');
  assert.equal(ficha.aportado, null);
  assert.deepEqual(ficha.verificado, { nivel: 'confirmado', titulo: 'Verificado · recibe todo tipo de camión', sub: 'Lo declara el comercio · 15/09/2026' });
  assert.deepEqual(ficha.comunidad, { titulo: '3 camioneros con un camión como el tuyo lo recomiendan', sub: '5 en total · nadie lo desaconseja' });
  assert.equal(ficha.voto, 'Suitable');
  assert.equal(ficha.telefono, '11 4444-5555');
  // GPS sobrio: la pregunta no nombra el camión (el lienzo; un nombre largo no entra al lado de las manos).
  assert.equal(ficha.pregunta, '¿Es apto para tu camión?');
});

test('lo que recibe se dice por tipo, y la evidencia por su clase', () => {
  const base = { verificationLevel: 'Confirmed', sourceRetrievedOn: '2026-09-01', suitableForSelectedTruck: true };

  const resenas = fichaDeLugar(lugar({ ...base, suitabilityEvidenceKind: 'Reviews', suitableForSemiTrailer: true, suitableForTrailer: true }), { camion });
  assert.equal(resenas.verificado.titulo, 'Verificado · recibe semis y acoplados');
  assert.equal(resenas.verificado.sub, 'Lo cuentan conductores en reseñas · 01/09/2026');

  const oficial = fichaDeLugar(lugar({ ...base, suitabilityEvidenceKind: 'Official', suitableForHeavyTruck: true }), { camion });
  assert.equal(oficial.verificado.titulo, 'Verificado · recibe camiones pesados');
  assert.equal(oficial.verificado.sub, 'Lo dice una fuente oficial · 01/09/2026');

  const dos = fichaDeLugar(lugar({ ...base, suitabilityEvidenceKind: 'Official', suitableForLightTruck: true, suitableForHeavyTruck: true }), { camion });
  assert.equal(dos.verificado.titulo, 'Verificado · recibe camiones livianos y pesados');
  const tres = fichaDeLugar(lugar({ ...base, suitabilityEvidenceKind: 'Official', suitableForHeavyTruck: true, suitableForSemiTrailer: true, suitableForTrailer: true }), { camion });
  assert.equal(tres.verificado.titulo, 'Verificado · recibe camiones pesados, semis y acoplados');
});

test('verificado pero NO apto para tu camión se dice en rojo, con lo que sí recibe', () => {
  const ficha = fichaDeLugar(lugar({
    verificationLevel: 'Confirmed', suitabilityEvidenceKind: 'Operator', sourceRetrievedOn: '2026-09-15',
    suitableForLightTruck: true, suitableForSemiTrailer: false, suitableForSelectedTruck: false
  }), { camion });

  assert.equal(ficha.verificado.nivel, 'no-apto');
  assert.equal(ficha.verificado.titulo, 'Verificado · no recibe tu camión');
  assert.equal(ficha.verificado.sub, 'Recibe camiones livianos · lo declara el comercio · 15/09/2026');
});

test('un lugar probable lleva su bloque, en gris, y dice de dónde salen las señales', () => {
  const ficha = fichaDeLugar(lugar({ verificationLevel: 'Probable', suitabilityEvidenceKind: 'Signals', sourceRetrievedOn: '2026-09-15' }), { camion });

  assert.deepEqual(ficha.verificado, { nivel: 'probable', titulo: 'Probable · hay señales de que recibe camiones', sub: 'Por el nombre, una etiqueta o fotos; nadie lo confirmó · 15/09/2026' });
});

test('un lugar de la comunidad: la etiqueta de quién lo aportó, sin bloque verde, y "sin verificar"', () => {
  const ficha = fichaDeLugar(lugar({
    name: 'Taller El Tano', category: 'RepairShop', address: 'Traful 3400',
    community: { suitable: 3, notSuitable: 0, seal: 'Recommended', forYourTruck: { truckClass: 'SemiTrailer', suitable: 1, notSuitable: 0, seal: 'NoVotesYet' }, yourVote: null, contributed: { at: '2026-09-12', byAlias: 'lauta' } }
  }), { camion });

  assert.equal(ficha.sub, 'Taller · Traful 3400');
  assert.equal(ficha.aportado, 'Aportado por la comunidad · @lauta · 12/09/2026');
  assert.equal(ficha.verificado, null);
  assert.deepEqual(ficha.comunidad, { titulo: '1 camionero con un camión como el tuyo lo recomienda', sub: '3 en total · sin verificar: nadie confirmó el dato todavía' });
  assert.equal(ficha.voto, null);
  assert.equal(ficha.telefono, null);
});

test('sin votos se invita a ser el primero; con votos en contra se dice cuántos', () => {
  assert.deepEqual(fichaDeLugar(lugar(), { camion }).comunidad, { titulo: 'Nadie votó todavía', sub: 'Sé el primero: ¿es apto para tu camión?' });

  const discutido = fichaDeLugar(lugar({
    community: { suitable: 2, notSuitable: 3, seal: 'Disputed', forYourTruck: { truckClass: 'SemiTrailer', suitable: 0, notSuitable: 2, seal: 'NoVotesYet' }, yourVote: 'NotSuitable', contributed: null }
  }), { camion });
  assert.equal(discutido.comunidad.titulo, '2 camioneros con un camión como el tuyo lo desaconsejan');
  assert.equal(discutido.comunidad.sub, '5 en total · 3 lo desaconsejan · sin verificar');

  const otros = fichaDeLugar(lugar({
    community: { suitable: 2, notSuitable: 0, seal: 'NoVotesYet', forYourTruck: { truckClass: 'SemiTrailer', suitable: 0, notSuitable: 0, seal: 'NoVotesYet' }, yourVote: null, contributed: null }
  }), { camion });
  assert.equal(otros.comunidad.titulo, 'Nadie con un camión como el tuyo votó todavía');
});

test('sin camión elegido la comunidad se cuenta entre todos y la pregunta es genérica', () => {
  const ficha = fichaDeLugar(lugar({ community: { suitable: 4, notSuitable: 1, seal: 'Recommended', forYourTruck: null, yourVote: null, contributed: null } }), {});

  assert.equal(ficha.comunidad.titulo, '4 camioneros lo recomiendan');
  assert.equal(ficha.pregunta, '¿Es apto para tu camión?');
  assert.equal(ficha.sub, 'Gomería');
});

// La ficha cambió con la spec de valorar (29/10/2026): el voto Apto / No apto es ahora la mano
// (data-accion="mano"), y la ficha suma Compartir. El detalle está en valorar.test.mjs.
test('la ficha dibujada: cerrar, las dos manos (la propia marcada), Llamar sólo con teléfono, Ir y Compartir', () => {
  const con = fichaLugar(fichaDeLugar(lugar({ phone: '11 4444-5555', community: { ...sinVotos, yourVote: 'Suitable' } }), { camion }));

  assert.ok(con.includes('data-accion="cerrar"'));
  assert.ok(/data-accion="mano"[^>]*data-veredicto="Suitable"/.test(con));
  assert.ok(/data-accion="mano"[^>]*data-veredicto="NotSuitable"/.test(con));
  assert.ok(con.includes('data-accion="llamar"'));
  assert.ok(con.includes('data-accion="ir"'));
  assert.ok(con.includes('data-accion="compartir"'));

  const apto = con.match(/<button[^>]*data-veredicto="Suitable"[^>]*>/)[0];
  const noApto = con.match(/<button[^>]*data-veredicto="NotSuitable"[^>]*>/)[0];
  assert.ok(apto.includes('aria-pressed="true"'));
  assert.ok(noApto.includes('aria-pressed="false"'));

  const sin = fichaLugar(fichaDeLugar(lugar(), { camion }));
  assert.ok(!sin.includes('data-accion="llamar"'));
});

test('lo que viene del servidor se escapa en la ficha', () => {
  const html = fichaLugar(fichaDeLugar(lugar({ name: 'Gomería <b>x</b>' }), { camion }));
  assert.ok(!html.includes('<b>x</b>'));
});

test('los pines se dibujan de antemano: uno por categoría y estado, más el contador', () => {
  const nombres = nombresDePines();

  assert.equal(nombres.length, 6 * 3 + 1);
  assert.ok(nombres.includes('pin-gomeria-verificado'));
  assert.ok(nombres.includes('pin-playa-sin'));
  assert.ok(nombres.includes('lugar-badge'));
});

test('instalar sobre un mapa que ya no existe no rompe (medido en el teléfono: "Invalid value used in weak set")', () => {
  // Al cambiar de pantalla el mapa se destruye y su estilo todavia dispara
  // eventos; el anfitrion llega con null y antes explotaba en el WeakSet.
  assert.doesNotThrow(() => instalarLugares(null));
  assert.doesNotThrow(() => mostrarLugares(null, []));
});

/* ---------------------------------------------------------------------------
   El pin elegido (valorar un lugar, 29/10/2026): se agranda y se pinta del celeste de acción
--------------------------------------------------------------------------- */

test('el lugar elegido viaja con su pin de celeste y marcado como elegido; los demás no cambian', () => {
  const pois = [lugar(), lugar({ id: 'b2', name: 'Taller El Tano', category: 'RepairShop' })];
  const geojson = featuresDeLugares(pois, 'b2');
  const [a, b] = geojson.features;

  assert.deepEqual(a.properties, { id: 'a1', nombre: 'Gomería Los Amigos', icono: 'pin-gomeria-sin', estado: 'sin', contador: '' });
  assert.equal(b.properties.icono, 'pin-taller-elegido');
  assert.equal(b.properties.elegido, true);
  assert.equal(b.properties.estado, 'sin', 'el estado real sigue siendo el del dato');
});

test('sin elegido, o con uno que no está, nada cambia', () => {
  assert.deepEqual(featuresDeLugares([lugar()], null), featuresDeLugares([lugar()]));
  assert.deepEqual(featuresDeLugares([lugar()], 'otro'), featuresDeLugares([lugar()]));
});

test('el pin elegido se dibuja con el disco azul petróleo y el anillo celeste', () => {
  const svg = pinSvg('gomeria', 'elegido');
  assert.ok(svg.includes('fill="#0f2f3f"'), 'el disco');
  assert.ok(svg.includes('stroke="#35b8e8"'), 'el anillo');
  assert.ok(svg.includes(TRAZOS.gomeria), 'el trazo de la gomería adentro');
});

test('las imágenes del elegido se registran de antemano, una por categoría, aparte de las 19 de siempre', () => {
  assert.equal(nombresDePines().length, 19, 'las de siempre no cambian');
  assert.deepEqual(nombresDePinesElegidos().slice(0, 2), ['pin-gomeria-elegido', 'pin-taller-elegido']);
  assert.equal(nombresDePinesElegidos().length, 6);
});

test('la capa agranda el pin elegido, lo deja opaco y esconde su contador', () => {
  const capas = [];
  const mapa = {
    on() {}, hasImage: () => true, getSource: () => null, addSource() {}, addLayer: (c) => capas.push(c),
    getLayer: (id) => capas.find((c) => c.id === id), setLayoutProperty() {}
  };
  instalarLugares(mapa);

  const pines = capas.find((c) => c.id === 'lugar-pin');
  assert.deepEqual(pines.layout['icon-size'], ['case', ['==', ['get', 'elegido'], true], 1.3, 1]);
  assert.deepEqual(pines.paint['icon-opacity'][0], 'case');

  const contador = capas.find((c) => c.id === 'lugar-contador');
  assert.deepEqual(contador.filter, ['all', ['!=', ['get', 'contador'], ''], ['!=', ['get', 'elegido'], true]]);
});
