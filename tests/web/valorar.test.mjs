/**
 * Valorar un lugar (spec 2026-10-29-valorar-lugares §4, §5 y §6): el catálogo de la experiencia
 * —que se LEE de PoiExperiencia.cs, no se copia—, el resumen, los íconos más marcados, las dos
 * manos, la hoja de llegada, la tarjeta de parada y la ficha a medias y entera.
 *
 * Correr con:  node --test tests/web/valorar.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  EXPERIENCIA, resumenDeVotos, destacadosOrdenados, bloqueDeValorar, hojaDeLlegada, tarjetaDeParada
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/valorar.js';
import { fichaDeLugar, fichaLugar } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/lugares.js';
import { icono, ICONOS_ILUSTRADOS } from '../../src/TruckNavigator.Api/wwwroot/js/iconos.js';

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

const EMOJI = /\p{Extended_Pictographic}/u;

/* ---------------------------------------------------------------------------
   El catálogo: el mismo que el del dominio
--------------------------------------------------------------------------- */

/** Lo que dice PoiExperiencia.cs: los cuatro grupos de códigos y a qué categorías sirve cada uno. */
function catalogoDeCSharp() {
  const fuente = leer('src/TruckNavigator.Domain/Pois/PoiExperiencia.cs');

  const grupos = {};
  for (const [, nombre, lista] of fuente.matchAll(/string\[\]\s+(\w+)\s*=\s*\[([^\]]*)\]/g)) {
    grupos[nombre] = [...lista.matchAll(/"(\w+)"/g)].map((m) => m[1]);
  }

  const porCategoria = {};
  for (const [, categorias, grupo] of fuente.matchAll(/(PoiCategory\.\w+(?:\s+or\s+PoiCategory\.\w+)*)\s*=>\s*(\w+)/g)) {
    for (const [, categoria] of categorias.matchAll(/PoiCategory\.(\w+)/g)) porCategoria[categoria] = grupos[grupo];
  }

  return porCategoria;
}

test('el catálogo de la web es el del dominio: las mismas categorías, los mismos códigos, en el mismo orden', () => {
  const delDominio = catalogoDeCSharp();

  assert.equal(Object.keys(delDominio).length, 6, 'seis categorías en PoiExperiencia.cs');
  assert.deepEqual(Object.keys(EXPERIENCIA).sort(), Object.keys(delDominio).sort());

  for (const [categoria, codigos] of Object.entries(delDominio)) {
    assert.deepEqual(EXPERIENCIA[categoria].map((e) => e.codigo), codigos, categoria);
  }
});

test('cada entrada del catálogo tiene su texto y su dibujo, y ningún dibujo es un emoji', () => {
  const codigos = new Set();

  for (const lista of Object.values(EXPERIENCIA)) {
    assert.equal(lista.length, 3);
    for (const e of lista) {
      codigos.add(e.codigo);
      assert.ok(e.texto && !EMOJI.test(e.texto), `texto de ${e.codigo}`);
      // `icono()` devuelve vacío para un nombre que no existe y el hueco no avisa (trampa de CLAUDE.md).
      assert.ok(ICONOS_ILUSTRADOS.includes(e.icono), `${e.codigo} apunta a un dibujo que no existe: ${e.icono}`);
      assert.match(icono(e.icono, 24), /^<svg/);
    }
  }

  assert.deepEqual([...codigos].sort(), ['atencion', 'banos', 'comida', 'duchas', 'precio', 'rapidez', 'seguridad']);
});

test('los dibujos nuevos no son emojis ni llevan colores fijos: se pintan con el color del texto', () => {
  for (const nombre of [...new Set(Object.values(EXPERIENCIA).flat().map((e) => e.icono)), 'mano-arriba', 'mano-abajo']) {
    const svg = icono(nombre, 26);
    assert.match(svg, /^<svg/, nombre);
    assert.ok(!EMOJI.test(svg), `${nombre} no es un emoji`);
    assert.ok(svg.includes('currentColor'), `${nombre} usa currentColor`);
    assert.ok(!/#[0-9a-f]{3,6}/i.test(svg), `${nombre} no lleva un color fijo`);
  }
});

/* ---------------------------------------------------------------------------
   El resumen y los íconos más marcados
--------------------------------------------------------------------------- */

test('el resumen es el porcentaje de aptos sobre el total de votos: 33 de 38 es 87 %', () => {
  assert.deepEqual(resumenDeVotos({ suitable: 33, notSuitable: 5 }), { porcentaje: 87, total: 38 });
  assert.deepEqual(resumenDeVotos({ suitable: 1, notSuitable: 0 }), { porcentaje: 100, total: 1 });
  assert.deepEqual(resumenDeVotos({ suitable: 0, notSuitable: 2 }), { porcentaje: 0, total: 2 });
});

test('sin votos no hay resumen', () => {
  assert.equal(resumenDeVotos({ suitable: 0, notSuitable: 0 }), null);
  assert.equal(resumenDeVotos(null), null);
  assert.equal(resumenDeVotos(undefined), null);
});

test('los destacados salen de mayor a menor, sin los de cero y con los textos del catálogo', () => {
  const lista = destacadosOrdenados({ destacados: { banos: 21, atencion: 17, comida: 30 } }, 'TruckFriendlyEatery');

  assert.deepEqual(lista.map((d) => [d.codigo, d.texto, d.veces]), [['comida', 'Comida', 30], ['banos', 'Baños', 21], ['atencion', 'Atención', 17]]);
  assert.ok(lista.every((d) => d.icono.startsWith('exp-')));

  const sin = destacadosOrdenados({ destacados: { atencion: 4 } }, 'TyreShop');
  assert.deepEqual(sin.map((d) => d.codigo), ['atencion'], 'rapidez y precio, que nadie marcó, no se muestran');
});

test('un empate se desempata por el orden del catálogo; lo que no es de la categoría no se cuenta', () => {
  const lista = destacadosOrdenados({ destacados: { precio: 3, atencion: 3, comida: 9 } }, 'TyreShop');
  assert.deepEqual(lista.map((d) => d.codigo), ['atencion', 'precio'], 'comida no es de una gomería');

  assert.deepEqual(destacadosOrdenados({ destacados: { atencion: 2 } }, 'Inventada'), []);
  assert.deepEqual(destacadosOrdenados(null, 'TyreShop'), []);
  assert.deepEqual(destacadosOrdenados({ destacados: { atencion: 0 } }, 'TyreShop'), []);
});

/* ---------------------------------------------------------------------------
   Las dos manos y los tres íconos
--------------------------------------------------------------------------- */

const botonDe = (html, atributo) => html.match(new RegExp(`<button[^>]*${atributo}[^>]*>`))?.[0] ?? '';

test('las dos manos: Apto y No apto, con la tuya marcada', () => {
  const html = bloqueDeValorar({ categoria: 'TyreShop', voto: 'NotSuitable', destacados: [], pregunta: '¿Es apto para El Rayo?' });

  const apto = botonDe(html, 'data-veredicto="Suitable"');
  const noApto = botonDe(html, 'data-veredicto="NotSuitable"');

  assert.ok(apto.includes('data-accion="mano"'));
  assert.ok(apto.includes('aria-pressed="false"') && !/ on[ "]/.test(apto));
  assert.ok(noApto.includes('aria-pressed="true"') && / on[ "]/.test(noApto));
  assert.ok(html.includes('¿Es apto para El Rayo?'));
  assert.ok(html.includes('>Apto<') && html.includes('>No apto<'));
});

test('los tres íconos de cada tipo, en su orden, con los marcados en su estado', () => {
  const html = bloqueDeValorar({ categoria: 'TruckFriendlyEatery', voto: 'Suitable', destacados: ['banos', 'comida'] });

  const codigos = [...html.matchAll(/data-accion="destacado"[^>]*data-codigo="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(codigos, ['banos', 'atencion', 'comida']);

  assert.ok(/aria-pressed="true"/.test(botonDe(html, 'data-codigo="banos"')));
  assert.ok(/aria-pressed="false"/.test(botonDe(html, 'data-codigo="atencion"')));
  assert.ok(/aria-pressed="true"/.test(botonDe(html, 'data-codigo="comida"')));

  const playa = bloqueDeValorar({ categoria: 'TruckParking', voto: 'Suitable' });
  assert.deepEqual([...playa.matchAll(/data-codigo="(\w+)"/g)].map((m) => m[1]), ['seguridad', 'banos', 'duchas']);
});

test('sin mano los íconos se ven apagados y lo dicen; con mano no', () => {
  const sin = bloqueDeValorar({ categoria: 'TyreShop', voto: null });
  assert.ok(botonDe(sin, 'data-codigo="atencion"').includes('aria-disabled="true"'));
  assert.ok(botonDe(sin, 'data-codigo="atencion"').includes('sin-mano'));

  const con = bloqueDeValorar({ categoria: 'TyreShop', voto: 'Suitable' });
  assert.ok(botonDe(con, 'data-codigo="atencion"').includes('aria-disabled="false"'));
  assert.ok(!botonDe(con, 'data-codigo="atencion"').includes('sin-mano'));
});

test('el título de la experiencia dice que es opcional, y la ayuda va debajo de las manos', () => {
  const html = bloqueDeValorar({ categoria: 'TyreShop', voto: null, pregunta: 'Valorá tu experiencia', ayuda: '¿Tu camión entró y pudo maniobrar?' });

  assert.ok(html.includes('¿Qué estuvo bien?'));
  assert.ok(html.includes('opcional'));
  assert.ok(html.indexOf('Valorá tu experiencia') < html.indexOf('¿Tu camión entró y pudo maniobrar?'));
  assert.ok(html.indexOf('¿Tu camión entró y pudo maniobrar?') < html.indexOf('¿Qué estuvo bien?'));
});

test('una categoría que no se conoce deja las manos y no inventa íconos', () => {
  const html = bloqueDeValorar({ categoria: 'Inventada', voto: 'Suitable' });
  assert.ok(html.includes('data-accion="mano"'));
  assert.ok(!html.includes('data-accion="destacado"'));
  assert.ok(!html.includes('¿Qué estuvo bien?'));
});

/* ---------------------------------------------------------------------------
   La hoja de llegada (boceto 2)
--------------------------------------------------------------------------- */

const gomeria = { id: 'g1', name: 'Gomería El Rulo', category: 'TyreShop', address: 'Av. Gral. Paz 10.400', latitude: -34.6, longitude: -58.4 };

test('la hoja de llegada: Llegaste a…, Valorá tu experiencia, la ayuda, los íconos, LISTO y Ahora no', () => {
  const html = hojaDeLlegada(gomeria, { voto: null, destacados: [] });

  assert.ok(html.includes('<b>Llegaste a Gomería El Rulo</b>'));
  assert.ok(html.includes('Gomería · Av. Gral. Paz 10.400'));
  assert.ok(html.includes('Valorá tu experiencia'));
  assert.ok(html.includes('¿Tu camión entró y pudo maniobrar?'));
  assert.ok(html.includes('¿Qué estuvo bien?'));
  assert.deepEqual([...html.matchAll(/data-codigo="(\w+)"/g)].map((m) => m[1]), ['atencion', 'rapidez', 'precio']);
  assert.ok(html.includes('data-accion="listo"') && html.includes('>Listo<'));
  assert.ok(html.includes('data-accion="ahora-no"') && html.includes('>Ahora no<'));
});

test('LISTO está apagado sin mano elegida y prendido con mano', () => {
  const sin = hojaDeLlegada(gomeria, { voto: null, destacados: [] });
  assert.ok(botonDe(sin, 'data-accion="listo"').includes(' disabled'), 'sin mano, apagado');

  const con = hojaDeLlegada(gomeria, { voto: 'Suitable', destacados: ['atencion'] });
  assert.ok(!botonDe(con, 'data-accion="listo"').includes(' disabled'), 'con mano, prendido');
  assert.ok(/aria-pressed="true"/.test(botonDe(con, 'data-codigo="atencion"')));
});

test('la hoja de llegada de un lugar de comida lleva baños, atención y comida', () => {
  const html = hojaDeLlegada({ ...gomeria, name: 'Parador La Ruta', category: 'TruckFriendlyEatery', address: 'Ruta 9 km 52' }, { voto: 'Suitable', destacados: [] });
  assert.deepEqual([...html.matchAll(/data-codigo="(\w+)"/g)].map((m) => m[1]), ['banos', 'atencion', 'comida']);
  assert.ok(html.includes('Comida · Ruta 9 km 52'));
});

/* ---------------------------------------------------------------------------
   La tarjeta de parada (boceto 3)
--------------------------------------------------------------------------- */

const estacion = { id: 'e1', name: 'YPF Ruta 9 km 41', category: 'FuelStation', latitude: -34.5, longitude: -58.5 };

test('la tarjeta de parada: Paraste en…, Categoría · N min, las manos y los íconos', () => {
  const html = tarjetaDeParada({ poi: estacion, minutos: 18 }, { voto: null, destacados: [] });

  assert.ok(html.includes('Paraste en YPF Ruta 9 km 41'));
  assert.ok(html.includes('Estación de servicio · 18 min'));
  assert.ok(html.includes('data-lugar="e1"'));
  assert.deepEqual([...html.matchAll(/data-codigo="(\w+)"/g)].map((m) => m[1]), ['banos', 'atencion', 'duchas']);
  assert.ok(html.includes('data-accion="mano"'));
  assert.ok(!html.includes('data-accion="listo"'), 'un toque en la mano guarda: no hay LISTO');
});

test('la tarjeta cuenta el tiempo en horas cuando pasa de la hora', () => {
  assert.ok(tarjetaDeParada({ poi: estacion, minutos: 75 }).includes('1 h 15 min'));
  assert.ok(tarjetaDeParada({ poi: estacion, minutos: 120 }).includes('2 h'));
  assert.ok(tarjetaDeParada({ poi: estacion, minutos: 5 }).includes('5 min'));
});

/* ---------------------------------------------------------------------------
   La ficha: a medias y entera
--------------------------------------------------------------------------- */

const camion = { id: 'c1', name: 'El Rayo' };

const parador = (extra = {}) => ({
  id: 'p1', name: 'Parador La Ruta', category: 'TruckFriendlyEatery', address: 'Ruta 9 km 52', phone: '11 4444-5555',
  latitude: -34.6, longitude: -58.4, verificationLevel: 'Confirmed', suitabilityEvidenceKind: 'Operator', sourceRetrievedOn: '2026-10-12',
  suitableForSemiTrailer: true, suitableForSelectedTruck: true,
  community: {
    suitable: 33, notSuitable: 5, seal: 'Recommended', forYourTruck: null, yourVote: 'Suitable', contributed: null,
    destacados: { banos: 21, atencion: 17, comida: 30 }, yourHighlights: ['comida']
  },
  ...extra
});

test('fichaDeLugar suma el resumen, los destacados ordenados y la categoría', () => {
  const f = fichaDeLugar(parador(), { camion });

  assert.deepEqual(f.resumen, { porcentaje: 87, total: 38 });
  assert.deepEqual(f.destacados.map((d) => [d.codigo, d.veces]), [['comida', 30], ['banos', 21], ['atencion', 17]]);
  assert.equal(f.categoria, 'TruckFriendlyEatery');
  assert.deepEqual(f.tusDestacados, ['comida']);
});

test('la ficha a medias: nombre, sub, resumen, íconos con su conteo y las píldoras; sin las manos', () => {
  const html = fichaLugar(fichaDeLugar(parador(), { camion }), { estado: 'medio' });

  assert.ok(html.includes('Parador La Ruta'));
  assert.ok(html.includes('Comida · Ruta 9 km 52'));
  assert.ok(html.includes('87 %') && html.includes('apto') && html.includes('38 camioneros'));
  assert.deepEqual([...html.matchAll(/data-chip="(\w+)"[^>]*>[\s\S]*?<small>(\d+)<\/small>/g)].map((m) => [m[1], m[2]]),
    [['comida', '30'], ['banos', '21'], ['atencion', '17']]);
  assert.ok(html.includes('data-accion="ir"') && html.includes('data-accion="llamar"') && html.includes('data-accion="compartir"'));
  assert.ok(html.includes('data-accion="cerrar"'));
  assert.ok(!html.includes('data-accion="mano"'), 'las manos son de la ficha entera');
  assert.ok(!html.includes('data-accion="destacado"'));
  assert.ok(!html.includes('Verificado'));
});

test('la ficha entera suma lo verificado, la comunidad, las manos y los íconos para marcar', () => {
  const html = fichaLugar(fichaDeLugar(parador(), { camion }), { estado: 'entera' });

  assert.ok(html.includes('Verificado · recibe semis'));
  assert.ok(/data-accion="mano"[^>]*data-veredicto="Suitable"/.test(html));
  assert.ok(html.includes('¿Es apto para El Rayo?'));
  assert.ok(html.includes('¿Qué estuvo bien?'));
  assert.deepEqual([...html.matchAll(/data-accion="destacado"[^>]*data-codigo="(\w+)"/g)].map((m) => m[1]), ['banos', 'atencion', 'comida']);
  assert.ok(/aria-pressed="true"/.test(botonDe(html, 'data-accion="destacado"[^>]*data-codigo="comida"')));
  assert.ok(html.includes('data-accion="cerrar"'));
});

test('sin decir el estado la ficha se dibuja entera', () => {
  const f = fichaDeLugar(parador(), { camion });
  assert.equal(fichaLugar(f), fichaLugar(f, { estado: 'entera' }));
});

test('un lugar aportado dice quién lo aportó en la ficha entera', () => {
  const html = fichaLugar(fichaDeLugar(parador({
    verificationLevel: 'NotConfirmed',
    community: { suitable: 1, notSuitable: 0, seal: 'NoVotesYet', forYourTruck: null, yourVote: null, contributed: { at: '2026-09-12', byAlias: 'lauta' } }
  }), { camion }), { estado: 'entera' });

  assert.ok(html.includes('Aportado por la comunidad · @lauta · 12/09/2026'));
});

test('sin votos la ficha dice que nadie la valoró y no inventa un porcentaje', () => {
  const sinVotos = { suitable: 0, notSuitable: 0, seal: 'NoVotesYet', forYourTruck: null, yourVote: null, contributed: null };
  const f = fichaDeLugar(parador({ community: sinVotos }), { camion });

  assert.equal(f.resumen, null);
  const html = fichaLugar(f, { estado: 'medio' });
  assert.ok(html.includes('Nadie la valoró todavía'));
  assert.ok(!html.includes('%'));
  assert.ok(!html.includes('data-chip='), 'sin íconos marcados no hay chips');
});

test('un lugar sin teléfono no ofrece Llamar', () => {
  const html = fichaLugar(fichaDeLugar(parador({ phone: null }), { camion }));
  assert.ok(!html.includes('data-accion="llamar"'));
});

test('Guardar no está: los lugares guardados son sólo Casa y Depósito', () => {
  const html = fichaLugar(fichaDeLugar(parador(), { camion }));
  assert.ok(!/guardar/i.test(html));
});

/* ---------------------------------------------------------------------------
   Escapes y emojis
--------------------------------------------------------------------------- */

test('ningún texto del lugar se dibuja sin escapar, en ninguna de las cuatro piezas', () => {
  const base = parador();
  const malo = {
    ...base, name: 'X <img src=x onerror=1>', address: 'Calle <script>1</script>',
    community: { ...base.community, contributed: { at: '2026-09-12', byAlias: '<b>yo</b>' } }
  };
  const feo = { id: 'q"1', name: malo.name, category: 'TyreShop', address: malo.address };

  for (const html of [
    fichaLugar(fichaDeLugar(malo, { camion: { id: 'c', name: 'Camión <i>raro</i>' } })),
    hojaDeLlegada(feo, { voto: null }),
    tarjetaDeParada({ poi: feo, minutos: 6 })
  ]) {
    assert.ok(!html.includes('<img') && !html.includes('<script') && !html.includes('<i>raro') && !html.includes('<b>yo'), html.slice(0, 200));
  }

  assert.ok(!tarjetaDeParada({ poi: feo, minutos: 6 }).includes('data-lugar="q"1"'), 'el id también se escapa en el atributo');
});

test('ninguna de las piezas dibuja un emoji', () => {
  const salidas = [
    fichaLugar(fichaDeLugar(parador(), { camion }), { estado: 'medio' }),
    fichaLugar(fichaDeLugar(parador(), { camion }), { estado: 'entera' }),
    hojaDeLlegada(gomeria, { voto: 'Suitable', destacados: ['atencion'] }),
    tarjetaDeParada({ poi: estacion, minutos: 18 }, { voto: 'NotSuitable', destacados: ['duchas'] }),
    bloqueDeValorar({ categoria: 'TruckParking', voto: 'Suitable' })
  ];

  for (const html of salidas) assert.ok(!EMOJI.test(html), html.match(EMOJI)?.[0]);
});

test('el código de las piezas no lleva emojis', () => {
  for (const ruta of ['valorar.js', 'lugares.js']) {
    assert.ok(!EMOJI.test(leer(`src/TruckNavigator.Api/wwwroot/js/mapa/${ruta}`)), ruta);
  }
});
