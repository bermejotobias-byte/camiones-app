/**
 * La pantalla del viaje: qué dice la banda en cada estado y qué muestra la
 * hoja. El marcado se verifica en el navegador; acá va la lógica que decide
 * qué se muestra, que es lo que se puede probar sin pantalla.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

import { estadoDeBanda, resumenRestante, textoDeAviso, preguntaDeReanudar, tarjetaReanudar, preguntaDeSalida, montarViaje, proximoAviso, partirLlegada } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/viaje.js';
import { Nodo } from './dom-falso.mjs';
import { ICONOS, dibujo } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/piezas.js';
import { arrivalTime } from '../../src/TruckNavigator.Api/wwwroot/js/ui.js';

/* ---------------------------------------------------------------------------
   La banda
--------------------------------------------------------------------------- */

const nav = (next, distanceToManeuver = 40) => ({ next, distanceToManeuver });

test('recalculando manda sobre todo lo demás', () => {
  const estado = estadoDeBanda({ recalculando: true, esperandoGps: true, nav: nav({ kind: 'Left', streetName: 'Junín' }) });

  assert.equal(estado.tipo, 'recalculando');
});

test('sin posición todavía, la banda dice que está buscando señal', () => {
  const estado = estadoDeBanda({ recalculando: false, esperandoGps: true, problema: null, nav: null });

  assert.equal(estado.tipo, 'buscando');
  assert.equal(estado.titulo, 'Buscando señal de GPS…');
  assert.match(estado.sub, /Bajo techo/);
});

test('si el GPS falló, la banda lo dice y recuerda que se puede salir', () => {
  const estado = estadoDeBanda({ recalculando: false, esperandoGps: true, problema: 'El GPS no responde.', nav: null });

  assert.equal(estado.tipo, 'buscando');
  assert.equal(estado.titulo, 'El GPS no responde.');
  assert.match(estado.sub, /Salir/);
});

test('con posición, la maniobra que viene con su distancia y su calle', () => {
  const estado = estadoDeBanda({ esperandoGps: false, nav: nav({ kind: 'Left', streetName: 'Junín', text: 'Girá a la izquierda' }, 40) });

  assert.deepEqual(estado, { tipo: 'maniobra', kind: 'Left', distancia: '40 m', calle: 'Junín' });
});

test('sin próxima maniobra se sigue derecho por la ruta', () => {
  const estado = estadoDeBanda({ esperandoGps: false, nav: nav(null, 1200) });

  assert.equal(estado.tipo, 'maniobra');
  assert.equal(estado.kind, 'Continue');
  assert.equal(estado.calle, 'Seguí la ruta');
  assert.equal(estado.distancia, '1,2 km', 'la coma decimal, como el lienzo');
});

test('si la calle no tiene nombre, la banda usa el texto de la instrucción', () => {
  const estado = estadoDeBanda({ esperandoGps: false, nav: nav({ kind: 'Right', streetName: '', text: 'Girá a la derecha' }, 80) });

  assert.equal(estado.calle, 'Girá a la derecha');
});

test('la primera posición del viaje saca la banda de "buscando" aunque la bandera siga puesta', () => {
  // `esperandoGps` se apaga en el mismo latido en que llega la posición; si
  // por orden de llamadas la banda se pinta antes, lo que manda es que ya
  // hay un estado de navegación.
  const estado = estadoDeBanda({ esperandoGps: true, nav: nav({ kind: 'Continue', streetName: 'Av. Sáenz' }, 200) });

  assert.equal(estado.tipo, 'maniobra');
});

/* ---------------------------------------------------------------------------
   La hoja
--------------------------------------------------------------------------- */

test('el resumen de la hoja es "39 min • 32 km", como en waze-06', () => {
  assert.equal(resumenRestante(39 * 60, 32_000), '39 min • 32 km');
});

test('sin cifras, el resumen no inventa: dos guiones', () => {
  assert.equal(resumenRestante(null, null), '— • —');
});

test('la hora de llegada va en 24 horas, sin "p. m."', () => {
  const tarde = new Date(2026, 8, 16, 20, 6).getTime();
  const madrugada = new Date(2026, 8, 16, 0, 5).getTime();

  assert.equal(arrivalTime(0, tarde), '20:06');
  assert.equal(arrivalTime(0, madrugada), '00:05');
  assert.equal(arrivalTime(39 * 60, tarde), '20:45');
});

/* ---------------------------------------------------------------------------
   La tarjeta de aviso
--------------------------------------------------------------------------- */

const camion = { name: 'El Rayo', heightMeters: 4.2 };

test('un gálibo sobre la ruta se avisa como informativo: se pasa', () => {
  const aviso = textoDeAviso({ tipo: 'galibo', metres: 3.9, meters: 150, name: 'Avenida Sáenz' }, camion);

  assert.equal(aviso.calcomania, 'galiboOk');
  assert.equal(aviso.titulo, 'Gálibo de 3,90 m en 150 m');
  assert.match(aviso.sub, /Pasás/);
  assert.match(aviso.sub, /El Rayo/);
});

test('un paso a nivel dice qué barrera tiene y pide bajar la velocidad', () => {
  assert.equal(textoDeAviso({ tipo: 'paso', meters: 150, barrier: 'half' }).titulo, 'Paso a nivel en 150 m');
  assert.equal(textoDeAviso({ tipo: 'paso', meters: 150, barrier: 'half' }).sub, 'Con media barrera · Bajá la velocidad');
  assert.equal(textoDeAviso({ tipo: 'paso', meters: 80, barrier: 'no' }).sub, 'Sin barrera · Bajá la velocidad');
  assert.equal(textoDeAviso({ tipo: 'paso', meters: 80, barrier: null }).sub, 'Bajá la velocidad');
  assert.equal(textoDeAviso({ tipo: 'paso', meters: 80 }).calcomania, 'paso');
});

test('un reporte se avisa con su tipo y su calle; la restricción dice si está sin confirmar o si no pasás', () => {
  const accidente = textoDeAviso({ tipo: 'reporte', subtipo: 'Accident', meters: 300, street: 'Av. Rivadavia' });
  assert.equal(accidente.calcomania, 'accidente');
  assert.equal(accidente.titulo, 'Accidente en 300 m');
  assert.equal(accidente.sub, 'Av. Rivadavia · Reportado por la comunidad');

  const cierre = textoDeAviso({ tipo: 'reporte', subtipo: 'RoadClosed', meters: 400, street: null, validated: false });
  assert.equal(cierre.titulo, 'Calle cerrada en 400 m');
  assert.match(cierre.sub, /sin confirmar/i);

  const galibo = textoDeAviso({ tipo: 'reporte', subtipo: 'LowClearance', meters: 250, value: 3.8, validated: true, forYourTruck: 'incompatible' }, camion);
  assert.equal(galibo.calcomania, 'galiboReporte');
  assert.equal(galibo.titulo, 'Gálibo reportado de 3,80 m en 250 m');
  assert.match(galibo.sub, /no pasás/i);
  assert.match(galibo.sub, /El Rayo/);

  const camara = textoDeAviso({ tipo: 'reporte', subtipo: 'Camera', meters: 200, fixed: true });
  assert.equal(camara.calcomania, 'camaraComunidad');
  assert.equal(camara.titulo, 'Cámara en 200 m');
});

test('un radar dice dónde está', () => {
  const aviso = textoDeAviso({ tipo: 'radar', meters: 200, ubicacion: 'AV. SÁENZ - 1200' });

  assert.equal(aviso.calcomania, 'radar');
  assert.equal(aviso.titulo, 'Radar de velocidad en 200 m');
  assert.equal(aviso.sub, 'AV. SÁENZ - 1200');
});

test('un aviso que no se conoce no arma tarjeta', () => {
  assert.equal(textoDeAviso({ tipo: 'loquesea', meters: 10 }), null);
  assert.equal(textoDeAviso(null), null);
});

/* ---------------------------------------------------------------------------
   Los dibujos de interfaz (cruz, rutas, sonido…)
--------------------------------------------------------------------------- */

test('cada dibujo de interfaz que usan las hojas existe y va en el color del texto', () => {
  for (const nombre of ['cerrar', 'rutas', 'sonido', 'sonidoApagado', 'lupa', 'capas', 'ubicacion', 'centrar', 'mas', 'atras']) {
    assert.ok(ICONOS[nombre], `falta el dibujo ${nombre}`);
    assert.match(dibujo(nombre), /^<svg/);
    assert.match(dibujo(nombre), /stroke="currentColor"/);
  }
});

test('un dibujo que no existe no dibuja nada', () => {
  assert.equal(dibujo('inexistente'), '');
});

/* ---------------------------------------------------------------------------
   Reanudar (waze-03 y el prototipo): al abrir la app con un viaje abierto
--------------------------------------------------------------------------- */

test('la pregunta nombra el destino en corto; sin nombre, pregunta igual', () => {
  assert.equal(preguntaDeReanudar({ destinationLabel: 'Puerto de Buenos Aires, Retiro, CABA' }), '¿Seguís yendo a Puerto de Buenos Aires?');
  assert.equal(preguntaDeReanudar({ destinationLabel: 'Avenida Sáenz 1200, Nueva Pompeya' }), '¿Seguís yendo a Av. Sáenz 1200?');
  assert.equal(preguntaDeReanudar({ destinationLabel: null }), '¿Seguís con el viaje que quedó abierto?');
});

test('la tarjeta: la pregunta, la "i", y los botones No y Continuar viaje', () => {
  const html = tarjetaReanudar({ destinationLabel: 'Puerto <b>x</b>' });

  // El GPS sobrio: una sola jerarquía, la pregunta arriba y el destino como título.
  assert.match(html, /class="gps-eyebrow[^"]*"[^>]*>¿Seguís yendo a…</);
  assert.match(html, /class="gps-titulo"[^>]*>Puerto &lt;b&gt;x&lt;\/b&gt;</);
  assert.ok(html.includes('aria-label="¿Seguís yendo a Puerto &lt;b&gt;x&lt;/b&gt;?"'));
  assert.ok(html.includes('data-accion="info"'));
  assert.match(html, /class="gps-btn-dos[^"]*"[^>]*data-accion="no"/);
  assert.match(html, /class="gps-btn-uno"[^>]*data-accion="continuar"/);
  assert.ok(!html.includes('mascota'));
});

test('reanudar sin destino pregunta igual, y un destino largo va entero en el título (RF 1)', () => {
  assert.match(tarjetaReanudar({ destinationLabel: null }), /class="gps-titulo"[^>]*>¿Seguís con el viaje que quedó abierto\?</);

  const largo = 'Centro de Transferencia de Cargas del Mercado Central Tapial';
  assert.equal(largo.length, 60);
  assert.ok(tarjetaReanudar({ destinationLabel: `${largo}, La Matanza` }).includes(`>${largo}<`));
});

/* ---------------------------------------------------------------------------
   El cierre del viaje: qué dice la pantalla de fin
--------------------------------------------------------------------------- */

import { textoDeCierre } from '../../src/TruckNavigator.Api/wwwroot/js/views/fin-viaje.js';

test('el cierre del invitado dice los kilómetros que hizo y que no se guardaron', () => {
  const t = textoDeCierre({ invitado: true, distanceMeters: 24_300, creditedDistanceMeters: 0 });

  assert.equal(t.titulo, 'Hiciste 24,3 km');
  assert.match(t.bajada, /No se guardaron/);
  assert.match(t.bajada, /kilómetros/);
  assert.deepEqual(t.acciones, ['crear-cuenta', 'seguir']);
});

test('el cierre del invitado no festeja nada: no hay nada que festejar y fingirlo sería mentir', () => {
  assert.equal(textoDeCierre({ invitado: true, distanceMeters: 1_000, creditedDistanceMeters: 0 }).festeja, false);
});

test('el cierre con cuenta sigue siendo el de siempre', () => {
  const t = textoDeCierre({
    creditedDistanceMeters: 12_000,
    originLabel: 'Casa',
    destinationLabel: 'Depósito',
    earned: { totalExperience: 40 }
  });

  assert.equal(t.titulo, '¡Viaje completado!');
  assert.equal(t.bajada, 'Casa → Depósito');
  assert.equal(t.festeja, true);
});

test('subir de nivel se anuncia con el nombre del nivel nuevo', () => {
  const t = textoDeCierre({
    creditedDistanceMeters: 12_000,
    earned: { leveledUp: true, levelAfter: { name: 'Repartidor' } }
  });

  assert.equal(t.titulo, '¡Subiste a Repartidor!');
});

test('un viaje que no acreditó lo dice, y tampoco festeja', () => {
  const t = textoDeCierre({ creditedDistanceMeters: 0 });

  assert.equal(t.titulo, 'Llegaste');
  assert.match(t.bajada, /No sumó kilómetros/);
  assert.equal(t.festeja, false);
});

/* ---------------------------------------------------------------------------
   Salir del viaje
--------------------------------------------------------------------------- */

test('salir del viaje pregunta lo mismo de siempre: llegué, abandonar o seguir', () => {
  const p = preguntaDeSalida({ invitado: false });

  assert.equal(p.title, '¿Salís del viaje?');
  assert.deepEqual(p.options.map((o) => o.id), ['arrived', 'abandon', 'stay']);
  assert.match(p.message, /acreditan los kilómetros/);
});

test('al invitado no se le prometen kilómetros: su viaje no se guarda', () => {
  const p = preguntaDeSalida({ invitado: true });

  // Las mismas tres salidas: "Llegué" lleva a su pantalla de cierre, que es
  // donde ve lo que anduvo y la invitación a crear la cuenta.
  assert.deepEqual(p.options.map((o) => o.id), ['arrived', 'abandon', 'stay']);
  assert.doesNotMatch(p.message, /acredit/);
  assert.match(p.message, /no se guarda/);
});

/* ---------------------------------------------------------------------------
   Manejando (el GPS sobrio): los cuatro estados de la pantalla del viaje
--------------------------------------------------------------------------- */

/** Monta la pantalla sobre el DOM de juguete. */
function montar() {
  globalThis.document = { createElement: (tag) => new Nodo(tag) };
  const host = new Nodo('div');
  return { host, viaje: montarViaje(host, {}) };
}

/** Oculto por el atributo del marcado o por la propiedad que puso el código. */
const oculto = (n) => (n.hidden !== undefined ? n.hidden : 'hidden' in n.attrs);

/** Hay al menos uno que se ve: ni él ni nadie arriba suyo está oculto. */
function seVe(host, selector) {
  return host.querySelectorAll(selector).some((n) => {
    for (let x = n; x && x !== host; x = x.padre) if (oculto(x)) return false;
    return true;
  });
}

const GENERAL = { modo: 'mapa', destino: 'Rodolfo Walsh', hora: '16:50', resto: '23 min • 18,1 km', tarjetas: [] };

test('la vista general dice adónde llegás y no lleva la barra', () => {
  const { host, viaje } = montar();
  viaje.general(GENERAL);

  const hoja = host.querySelector('#gps-general-hoja');
  assert.ok(seVe(host, '#gps-general-hoja'));
  assert.match(hoja.innerHTML, /Llegás a Rodolfo Walsh/);
  assert.match(hoja.innerHTML, /16:50/);
  assert.doesNotMatch(hoja.innerHTML, /gps-barra-red/);
  assert.match(hoja.innerHTML, /data-accion="reanudar"[^>]*>.*Seguir viaje/s);
});

test('la vista general muestra lo próximo del camino, si hay', () => {
  const { host, viaje } = montar();
  viaje.general({ ...GENERAL, proximo: { calcomania: 'galiboOk', titulo: 'Gálibo de 4,50 m en 9,1 km', sub: 'Pasás' } });
  assert.match(host.querySelector('#gps-general-hoja').innerHTML, /Gálibo de 4,50 m en 9,1 km/);
});

/* Revision final: en los viajes del corredor (AD-64) la hora trae el dia, y el pie decia
   "Llegás a las mañana 14:30"; la cifra grande de la vista general se salia de la hoja. */
test('la llegada se parte en etiqueta y hora: la cifra grande es siempre HH:MM', () => {
  assert.deepEqual(partirLlegada('14:30'), { etiqueta: 'Llegás a las', hora: '14:30', dia: '' });
  assert.deepEqual(partirLlegada('mañana 06:40'), { etiqueta: 'Llegás mañana a las', hora: '06:40', dia: 'mañana' });
  assert.deepEqual(partirLlegada('09/11 14:30'), { etiqueta: 'Llegás el 09/11 a las', hora: '14:30', dia: 'el 09/11' });
  assert.deepEqual(partirLlegada('—'), { etiqueta: 'Llegás', hora: '—', dia: '' });
  assert.deepEqual(partirLlegada(null), { etiqueta: 'Llegás', hora: '—', dia: '' });
});

test('con la llegada mañana, la general y el pie de la lista no dicen "a las mañana"', () => {
  const general = montar();
  general.viaje.general({ ...GENERAL, hora: 'mañana 06:40' });
  const hoja = general.host.querySelector('#gps-general-hoja').innerHTML;
  assert.match(hoja, /Llegás a Rodolfo Walsh mañana/);
  assert.match(hoja, /<b>06:40<\/b>/);

  const lista = montar();
  lista.viaje.general({ ...GENERAL, modo: 'lista', hora: 'mañana 06:40' });
  assert.equal(lista.host.querySelector('#gps-lista-pie-llegas').textContent, 'Llegás mañana a las');
  assert.equal(lista.host.querySelector('#gps-lista-pie-hora').textContent, '06:40');
});

test('la hoja del viaje: con la llegada mañana dice "Llegás mañana a las" y la hora sola', () => {
  const { host, viaje } = montar();
  viaje.hoja({ segundos: 20 * 3600, metros: 1_200_000, progreso: 0 });
  const hora = host.querySelector('#gps-hora').textContent;
  const llegas = host.querySelector('#gps-llegas').textContent;
  assert.match(hora, /^\d{2}:\d{2}$/);
  assert.match(llegas, /^Llegás (mañana |el \d{2}\/\d{2} )?a las$/);
});

test('la cruz y el S.O.S. siguen en los tres estados (y en la lista)', () => {
  const estados = {
    siguiendo: () => {},
    movido: (v) => v.movido(true),
    general: (v) => v.general(GENERAL),
    lista: (v) => v.general({ ...GENERAL, modo: 'lista' })
  };

  for (const [nombre, poner] of Object.entries(estados)) {
    const { host, viaje } = montar();
    poner(viaje);
    assert.ok(seVe(host, '[data-accion="salir"]'), `${nombre}: falta la salida`);
    assert.ok(seVe(host, '[data-accion="sos"]'), `${nombre}: falta el S.O.S.`);
  }
});

test('al volver de la vista general la cruz vuelve a su lugar y la hoja de la general se va', () => {
  const { host, viaje } = montar();
  viaje.general(GENERAL);
  viaje.general(null);
  assert.ok(seVe(host, '#stop-nav'));
  assert.ok(!seVe(host, '#gps-general-hoja'));
  assert.ok(seVe(host, '#gps-hoja'));
});

test('la lista apila las rutas con su barra; la que se sigue dice "Tu ruta"', () => {
  const { host, viaje } = montar();
  viaje.general({
    ...GENERAL,
    modo: 'lista',
    tarjetas: [
      { accion: 'reanudar', tiempo: '23 min', km: '18,1 km', por: 'Av. Dorrego', red: 79 },
      { accion: 'ir', indice: 1, tiempo: '24 min', km: '19 km', por: 'Av. Rivadavia', red: 43 }
    ]
  });

  assert.ok(seVe(host, '#gps-lista'));
  assert.ok(!seVe(host, '#gps-general-hoja'));
  const tarjetas = host.querySelectorAll('.gps-tarjeta-ruta');
  assert.equal(tarjetas.length, 2);
  assert.equal(host.querySelectorAll('.gps-barra-red').length, 2);
  assert.match(tarjetas[0].innerHTML, /Tu ruta/);
  assert.equal(tarjetas[1].attrs['data-indice'], '1');
});

test('el pie dice cuánto se anduvo con una raya que avanza', () => {
  const { host, viaje } = montar();
  viaje.hoja({ segundos: 1380, metros: 18100, progreso: 0.25 });
  assert.equal(host.querySelector('#gps-riel').style.width, '25%');
  viaje.hoja({ segundos: 1380, metros: 18100, progreso: 7 });
  assert.equal(host.querySelector('#gps-riel').style.width, '100%');
});

test('lo próximo del camino es el primer aviso que todavía no se pasó', () => {
  const avisos = [{ tipo: 'radar', at: 100 }, { tipo: 'galibo', at: 900, metres: 4.5 }];
  assert.deepEqual(proximoAviso(avisos, 300), { tipo: 'galibo', at: 900, metres: 4.5, meters: 600 });
  assert.equal(proximoAviso(avisos, 1000), null);
  assert.equal(proximoAviso([], 0), null);
});

test('un aviso lejano se dice en km', () => {
  const t = textoDeAviso({ tipo: 'galibo', metres: 4.5, meters: 9100 });
  assert.match(t.titulo, /en 9,1 km$/);
  assert.match(textoDeAviso({ tipo: 'galibo', metres: 4.5, meters: 190 }).titulo, /en 190 m$/);
});
