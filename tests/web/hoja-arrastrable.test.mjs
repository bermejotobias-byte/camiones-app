/**
 * La hoja que sube y se arrastra (spec 2026-10-29-valorar-lugares §4): a qué estado va al soltarla
 * (pura, en cada borde) y el controlador sobre el DOM de juguete —la animación del boceto, el
 * arrastre desde la manija y la cabeza sin que el mapa se entere, con movimiento reducido y al
 * desmontar.
 *
 * Correr con:  node --test tests/web/hoja-arrastrable.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  estadoAlSoltar, montarHojaArrastrable, DURACION_MS, CURVA, UMBRAL_DE_SACUDIDA
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/hoja-arrastrable.js';
import { anfitrion } from './dom-falso.mjs';

const ALTURAS = { cerrada: 0, medio: 300, entera: 640 };

/* ---------------------------------------------------------------------------
   A qué estado va al soltar
--------------------------------------------------------------------------- */

const soltar = (altura, velocidad = 0) => estadoAlSoltar({ altura, velocidad, alturas: ALTURAS });

test('la animación y la sacudida son las del boceto y las del brief', () => {
  assert.equal(DURACION_MS, 380);
  assert.equal(CURVA, 'cubic-bezier(.2, 0, 0, 1)');
  assert.equal(UMBRAL_DE_SACUDIDA, 0.5);
});

test('sin velocidad va al estado más cercano: cerca de cada uno se queda', () => {
  assert.equal(soltar(0), 'cerrada');
  assert.equal(soltar(40), 'cerrada');
  assert.equal(soltar(290), 'medio');
  assert.equal(soltar(300), 'medio');
  assert.equal(soltar(330), 'medio');
  assert.equal(soltar(620), 'entera');
  assert.equal(soltar(640), 'entera');
});

test('sin velocidad el límite entre dos estados es la mitad entre ambos', () => {
  assert.equal(soltar(149), 'cerrada');
  assert.equal(soltar(151), 'medio');
  assert.equal(soltar(469), 'medio');
  assert.equal(soltar(471), 'entera');
});

test('una sacudida hacia arriba va al siguiente estado de arriba, aunque haya recorrido poco', () => {
  assert.equal(soltar(310, 0.6), 'entera', 'recién salida de la mitad');
  assert.equal(soltar(100, 0.6), 'medio', 'desde abajo de la mitad sube a la mitad, no a la entera');
  assert.equal(soltar(10, 0.9), 'medio');
  assert.equal(soltar(630, 0.9), 'entera', 'ya está arriba del todo');
});

test('una sacudida hacia abajo va al siguiente estado de abajo', () => {
  assert.equal(soltar(320, -0.6), 'medio', 'desde un poco arriba de la mitad vuelve a la mitad');
  assert.equal(soltar(300, -0.6), 'cerrada', 'desde la mitad se cierra');
  assert.equal(soltar(640, -0.9), 'medio', 'desde la entera baja a la mitad, no a cerrar');
  assert.equal(soltar(200, -0.6), 'cerrada');
  assert.equal(soltar(0, -0.9), 'cerrada', 'ya está cerrada');
});

test('la velocidad justo bajo el umbral no cuenta: manda la posición', () => {
  assert.equal(soltar(440, 0.49), 'medio', 'más cerca de la mitad que de la entera');
  assert.equal(soltar(440, 0.5), 'entera', 'en el umbral sí cuenta');
  assert.equal(soltar(160, -0.49), 'medio');
  assert.equal(soltar(160, -0.5), 'cerrada');
  assert.equal(soltar(480, -0.3), 'entera');
});

test('una altura a un píxel de un estado es estar en ese estado', () => {
  assert.equal(soltar(300.6, 0.6), 'entera');
  assert.equal(soltar(299.6, -0.6), 'cerrada');
});

/* ---------------------------------------------------------------------------
   El controlador
--------------------------------------------------------------------------- */

/** Una hoja con manija, cabeza con su cruz y un contenido, y el controlador montado con relojes de mentira. */
function montar({ reducido = false, alCerrando = () => {} } = {}) {
  const hoja = anfitrion();
  hoja.innerHTML = `
    <div class="gps-ficha-medio">
      <div class="gps-manija"></div>
      <div class="gps-ficha-cabeza"><b>Parador</b><button data-accion="cerrar"></button></div>
    </div>
    <div class="gps-ficha-resto"><p>contenido</p></div>`;

  const cambios = [];
  const pendientes = [];
  const hoja_ = montarHojaArrastrable(hoja, {
    alturas: ALTURAS,
    alCambiar: (estado) => cambios.push(estado),
    alCerrando,
    programar: (fn, ms) => pendientes.push({ fn, ms }),
    reducirMovimiento: () => reducido
  });

  const evento = (extra = {}) => ({
    pointerId: 1, clientY: 0, timeStamp: 0, target: hoja.querySelector('.gps-manija'),
    stopPropagation() { this.detenido = true; }, preventDefault() { this.prevenido = true; }, ...extra
  });

  return {
    hoja, ctl: hoja_, cambios, pendientes, evento,
    manija: hoja.querySelector('.gps-manija'),
    cabeza: hoja.querySelector('.gps-ficha-cabeza'),
    cruz: hoja.querySelector('[data-accion="cerrar"]'),
    contenido: hoja.querySelector('p'),
    terminarAnimacion: () => { for (const p of pendientes.splice(0)) p.fn(); }
  };
}

test('abrir sube a la mitad con la curva del boceto y avisa', () => {
  const { hoja, ctl, cambios } = montar();
  ctl.abrir('medio');

  assert.equal(hoja.style.height, '300px');
  assert.equal(hoja.style.transform, 'translateY(0px)');
  assert.equal(hoja.style.transition, `transform ${DURACION_MS}ms ${CURVA}, height ${DURACION_MS}ms ${CURVA}`);
  assert.ok(hoja.classList.contains('arrastrable') && hoja.classList.contains('es-medio'));
  assert.deepEqual(cambios, ['medio']);
  assert.equal(ctl.estado(), 'medio');
});

test('abrir entera alarga la hoja; volver a la mitad la acorta', () => {
  const { hoja, ctl, cambios } = montar();
  ctl.abrir('medio');
  ctl.abrir('entera');

  assert.equal(hoja.style.height, '640px');
  assert.equal(hoja.style.transform, 'translateY(0px)');
  assert.ok(hoja.classList.contains('es-entera') && !hoja.classList.contains('es-medio'));

  ctl.abrir('medio');
  assert.equal(hoja.style.height, '300px');
  assert.deepEqual(cambios, ['medio', 'entera', 'medio']);
});

test('cerrar desliza la hoja hacia abajo y avisa recién cuando termina la animación', () => {
  const { hoja, ctl, cambios, pendientes, terminarAnimacion } = montar();
  ctl.abrir('medio');
  ctl.cerrar();

  assert.equal(hoja.style.transform, 'translateY(300px)', 'se va por abajo sin aplastarse');
  assert.equal(hoja.style.height, '300px');
  assert.deepEqual(cambios, ['medio'], 'todavía no avisó');
  assert.equal(pendientes[0].ms, DURACION_MS);

  terminarAnimacion();
  assert.deepEqual(cambios, ['medio', 'cerrada']);
  assert.equal(ctl.estado(), 'cerrada');
});

test('si se abre otra ficha mientras se cierra, el cierre pendiente ya no vale', () => {
  const { ctl, cambios, terminarAnimacion } = montar();
  ctl.abrir('medio');
  ctl.cerrar();
  ctl.abrir('medio');

  terminarAnimacion();
  assert.deepEqual(cambios, ['medio', 'medio']);
  assert.equal(ctl.estado(), 'medio');
});

test('con movimiento reducido no hay transición: aparece y desaparece', () => {
  const { hoja, ctl, cambios, pendientes } = montar({ reducido: true });
  ctl.abrir('medio');
  assert.equal(hoja.style.transition, 'none');
  assert.equal(hoja.style.transform, 'translateY(0px)');

  ctl.cerrar();
  assert.equal(hoja.style.transition, 'none');
  assert.deepEqual(cambios, ['medio', 'cerrada'], 'avisa al instante');
  assert.equal(pendientes.length, 0, 'no espera ninguna animación');
});

test('arrastrar la manija mueve la hoja con el dedo, sin transición, y el mapa no se entera', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  const bajar = evento({ clientY: 500, target: manija });
  hoja.emitir('pointerdown', bajar);
  assert.equal(bajar.detenido, true, 'el pointerdown no burbujea');
  assert.ok(hoja.classList.contains('arrastrando'));

  const mover = evento({ clientY: 450, timeStamp: 400, target: manija });
  hoja.emitir('pointermove', mover);
  assert.equal(mover.detenido, true);
  assert.equal(mover.prevenido, true);
  assert.equal(hoja.style.height, '350px', '50 px hacia arriba: 300 + 50');
  assert.equal(hoja.style.transition, 'none');
});

test('arrastrar la cabeza también', () => {
  const { hoja, ctl, cabeza, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 500, target: cabeza }));
  hoja.emitir('pointermove', evento({ clientY: 460, timeStamp: 300, target: cabeza }));
  assert.equal(hoja.style.height, '340px');
});

test('hacia abajo la hoja se desliza sin aplastarse', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 500, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 560, timeStamp: 400 }));

  assert.equal(hoja.style.height, '300px');
  assert.equal(hoja.style.transform, 'translateY(60px)');
});

test('no pasa de la altura entera ni baja de cero', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 900, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 0, timeStamp: 5000 }));
  assert.equal(hoja.style.height, '640px');

  hoja.emitir('pointermove', evento({ clientY: 2000, timeStamp: 9000 }));
  assert.equal(hoja.style.transform, 'translateY(300px)');
});

test('soltar una sacudida hacia arriba la abre entera aunque recorra poco', () => {
  const { hoja, ctl, manija, evento, cambios } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 500, timeStamp: 0, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 475, timeStamp: 50 }));
  hoja.emitir('pointermove', evento({ clientY: 450, timeStamp: 100 }));   // 0,5 px/ms
  hoja.emitir('pointerup', evento({ clientY: 450, timeStamp: 100 }));

  assert.equal(ctl.estado(), 'entera');
  assert.equal(hoja.style.height, '640px');
  assert.ok(!hoja.classList.contains('arrastrando'));
  assert.deepEqual(cambios, ['medio', 'entera']);
});

test('soltar despacio cerca de la mitad la deja en la mitad', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 500, timeStamp: 0, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 470, timeStamp: 600 }));   // 0,05 px/ms
  hoja.emitir('pointerup', evento({ clientY: 470, timeStamp: 600 }));

  assert.equal(ctl.estado(), 'medio');
  assert.equal(hoja.style.height, '300px');
});

test('soltarla bien abajo la cierra, con su animación', () => {
  const { hoja, ctl, manija, evento, cambios, terminarAnimacion } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 400, timeStamp: 0, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 590, timeStamp: 900 }));   // 190 px abajo: queda en 110
  hoja.emitir('pointerup', evento({ clientY: 590, timeStamp: 900 }));

  assert.equal(ctl.estado(), 'cerrada');
  assert.deepEqual(cambios, ['medio']);
  terminarAnimacion();
  assert.deepEqual(cambios, ['medio', 'cerrada']);
});

test('una sacudida hacia abajo desde la mitad la cierra', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 400, timeStamp: 0, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 430, timeStamp: 40 }));   // 0,75 px/ms hacia abajo
  hoja.emitir('pointerup', evento({ clientY: 430, timeStamp: 40 }));

  assert.equal(ctl.estado(), 'cerrada');
});

test('cancelar el gesto (el sistema se lo queda) la deja en el estado más cercano, sin sacudida', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 500, timeStamp: 0, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 450, timeStamp: 50 }));   // iba rápido...
  hoja.emitir('pointercancel', evento({ clientY: 450, timeStamp: 50 }));

  assert.equal(ctl.estado(), 'medio', '...pero cancelado manda la posición: 350 está más cerca de la mitad');
});

test('soltar() termina el arrastre en curso donde está', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ clientY: 500, timeStamp: 0, target: manija }));
  hoja.emitir('pointermove', evento({ clientY: 100, timeStamp: 3000 }));   // 400 px arriba, despacio: 640 (tope)
  ctl.soltar();

  assert.equal(ctl.estado(), 'entera');
  assert.ok(!hoja.classList.contains('arrastrando'));
});

test('la cruz y el contenido no arrastran: el pointerdown pasa de largo', () => {
  const { hoja, ctl, cruz, contenido, evento } = montar();
  ctl.abrir('medio');

  for (const blanco of [cruz, contenido]) {
    const e = evento({ clientY: 500, target: blanco });
    hoja.emitir('pointerdown', e);
    assert.notEqual(e.detenido, true);
    assert.ok(!hoja.classList.contains('arrastrando'));
  }

  hoja.emitir('pointermove', evento({ clientY: 400, timeStamp: 300 }));
  assert.equal(hoja.style.height, '300px', 'sin arrastre no se mueve');
});

test('con la hoja cerrada no se arrastra nada', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');
  ctl.cerrar();

  const e = evento({ clientY: 500, target: manija });
  hoja.emitir('pointerdown', e);
  assert.notEqual(e.detenido, true);
});

test('un dedo que no es el del arrastre no lo mueve', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('medio');

  hoja.emitir('pointerdown', evento({ pointerId: 1, clientY: 500, target: manija }));
  hoja.emitir('pointermove', evento({ pointerId: 2, clientY: 300, timeStamp: 300 }));
  assert.equal(hoja.style.height, '300px');
});

test('reajustar vuelve a medir y acomoda la hoja en su estado', () => {
  const alturas = { cerrada: 0, medio: 300, entera: 640 };
  const hoja = anfitrion();
  hoja.innerHTML = '<div class="gps-ficha-medio"></div>';
  const ctl = montarHojaArrastrable(hoja, { alturas: () => alturas, reducirMovimiento: () => true });

  ctl.abrir('medio');
  alturas.medio = 340;
  ctl.reajustar();
  assert.equal(hoja.style.height, '340px');
});

test('desmontar deja la hoja limpia para otra pantalla y suelta los oyentes', () => {
  const { hoja, ctl, manija, evento } = montar();
  ctl.abrir('entera');
  ctl.desmontar();

  assert.equal(hoja.style.height, '');
  assert.equal(hoja.style.transform, '');
  assert.equal(hoja.style.transition, '');
  for (const clase of ['arrastrable', 'es-medio', 'es-entera', 'arrastrando']) assert.ok(!hoja.classList.contains(clase), clase);

  const e = evento({ clientY: 500, target: manija });
  hoja.emitir('pointerdown', e);
  assert.notEqual(e.detenido, true, 'ya no escucha');
});

test('al empezar a cerrarse avisa antes de la animación, para que el pin vuelva ya', () => {
  const orden = [];
  const { ctl, cambios, terminarAnimacion } = montar({ alCerrando: () => orden.push('cerrando') });
  ctl.abrir('medio');
  ctl.cerrar();

  assert.deepEqual(orden, ['cerrando']);
  assert.deepEqual(cambios, ['medio'], 'la hoja todavía no terminó de irse');
  terminarAnimacion();
  assert.deepEqual(cambios, ['medio', 'cerrada']);
});
