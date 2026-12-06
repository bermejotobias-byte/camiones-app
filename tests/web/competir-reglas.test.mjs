/**
 * Las reglas de Competir que la pantalla necesita para dibujar (spec 2026-10-24-lo-social-parte-2
 * §6 y §7): lo que falta para el cierre, el globo del mono en sus cuatro casos y lo que falta para
 * que venza un duelo. Acá no se decide nada: el servidor es el que cuenta.
 *
 * Correr con:  node --test tests/web/competir-reglas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as R from '../../src/TruckNavigator.Api/wwwroot/js/competir/reglas.js';
import { globo, ligaDe } from './competir-datos.mjs';

const AHORA = Date.parse('2026-10-27T15:00:00Z');
const dentroDe = (ms) => new Date(AHORA + ms).toISOString();
const MIN = 60_000;
const HORA = 3_600_000;
const DIA = 24 * HORA;

test('falta_para_el_cierre_en_dias_horas_y_minutos', () => {
  assert.equal(R.faltaParaElCierre(dentroDe(2 * DIA + 6 * HORA + 40 * MIN), AHORA), '2 d 6 h');
  assert.equal(R.faltaParaElCierre(dentroDe(6 * HORA + 10 * MIN), AHORA), '6 h 10 min');
  assert.equal(R.faltaParaElCierre(dentroDe(45 * MIN), AHORA), '45 min');
  assert.equal(R.faltaParaElCierre(dentroDe(59 * 1000), AHORA), 'menos de 1 min');
  assert.equal(R.faltaParaElCierre(dentroDe(MIN), AHORA), '1 min');
});

test('el cierre ya pasado o ilegible no dice un número negativo', () => {
  assert.equal(R.faltaParaElCierre(dentroDe(-HORA), AHORA), 'menos de 1 min');
  assert.equal(R.faltaParaElCierre('no es una fecha', AHORA), 'menos de 1 min');
  assert.equal(R.faltaParaElCierre(undefined, AHORA), 'menos de 1 min');
});

test('una unidad en cero no se escribe: 2 d, 6 h', () => {
  assert.equal(R.faltaParaElCierre(dentroDe(2 * DIA), AHORA), '2 d');
  assert.equal(R.faltaParaElCierre(dentroDe(6 * HORA), AHORA), '6 h');
  assert.equal(R.faltaParaElCierre(dentroDe(DIA - 1000), AHORA), '23 h 59 min');
});

test('vence_en_horas_y_minutos', () => {
  assert.equal(R.venceEn(dentroDe(41 * HORA + 20 * MIN), AHORA), '41 h');
  assert.equal(R.venceEn(dentroDe(48 * HORA), AHORA), '48 h');
  assert.equal(R.venceEn(dentroDe(HORA), AHORA), '1 h');
  assert.equal(R.venceEn(dentroDe(50 * MIN + 30_000), AHORA), '50 min');
  assert.equal(R.venceEn(dentroDe(-MIN), AHORA), 'menos de 1 min', 'un duelo vencido no dice un negativo');
});

test('el_globo_en_sus_cuatro_casos', () => {
  const sin = R.textoDelGlobo(globo('sinEntrar'), 'la Trivia');
  assert.equal(sin.titulo, 'Todavía no jugaste la Trivia esta semana');
  assert.equal(sin.texto, 'Jugá una partida y entrás a la liga de esta semana');

  const primero = R.textoDelGlobo(globo('primero', 1, 1250, 'tito_ramirez'), 'la Trivia');
  assert.equal(primero.titulo, '¡Vas primero!');
  assert.equal(primero.texto, 'tito_ramirez está a 1.250 EXP');

  const podio = R.textoDelGlobo(globo('podio', 3, 311, 'tito_ramirez'), 'la Trivia');
  assert.equal(podio.titulo, '¡Estás 3.º, en el podio!');
  assert.equal(podio.texto, 'Te faltan 311 EXP para pasar a tito_ramirez');

  const afuera = R.textoDelGlobo(globo('afuera', 7, 2800), '¿Dónde estoy?');
  assert.equal(afuera.titulo, 'Estás 7.º');
  assert.equal(afuera.texto, 'Te faltan 2.800 EXP para entrar al podio');
});

test('el globo del primero solo en la liga no nombra a nadie', () => {
  const solo = R.textoDelGlobo(globo('primero', 1, 0, null), 'la Trivia');
  assert.equal(solo.titulo, '¡Vas primero!');
  assert.doesNotMatch(solo.texto, /null|undefined| está a /);
});

test('el globo con un tipo que no conoce cae en el de sin entrar, no en undefined', () => {
  const raro = R.textoDelGlobo(globo('inventado'), 'la Trivia');
  assert.equal(raro.texto, 'Jugá una partida y entrás a la liga de esta semana');
  assert.equal(R.textoDelGlobo(undefined, 'la Trivia').texto, raro.texto);
});

test('el puesto en la liga sólo existe si entraste', () => {
  assert.equal(R.puestoEnLiga(ligaDe()), 3);
  assert.equal(R.puestoEnLiga(ligaDe({ entraste: false })), null);
  assert.equal(R.puestoEnLiga(null), null);
  assert.equal(R.puestoEnLiga(undefined), null);
});

test('el enlace de Juegos dice el puesto, que no entraste o que no llegó', () => {
  assert.equal(R.textoDeLaLiga(ligaDe()), 'Vas 3.º en tu liga');
  assert.equal(R.textoDeLaLiga(ligaDe({ entraste: false })), 'Todavía no entraste a la liga');
  assert.equal(R.textoDeLaLiga(null), 'Mirá tu liga', 'si la liga no llegó no se inventa un puesto ni un "no entraste"');
});

test('el texto del período: la semana de lunes a domingo, el mes y el año de Buenos Aires', () => {
  const ahora = '2026-10-27T15:00:00+00:00';
  assert.match(R.textoDelPeriodo('dia', ahora), /hoy, hasta las 0 h/);
  assert.match(R.textoDelPeriodo('semana', ahora), /de lunes a domingo/);
  assert.match(R.textoDelPeriodo('mes', ahora), /octubre/);
  assert.match(R.textoDelPeriodo('anio', ahora), /2026/);
  // El 1.º de noviembre a las 01:00 UTC todavía es el 31 de octubre en Buenos Aires.
  assert.match(R.textoDelPeriodo('mes', '2026-11-01T01:00:00+00:00'), /octubre/);
  assert.match(R.textoDelPeriodo('anio', '2027-01-01T01:00:00+00:00'), /2026/);
});

test('el historial del par: ganados – perdidos, y los empates sólo si los hubo', () => {
  assert.equal(R.textoDelHistorial({ ganados: 4, perdidos: 2, empates: 0 }), '4 – 2');
  assert.equal(R.textoDelHistorial({ ganados: 4, perdidos: 2, empates: 1 }), '4 – 2 · 1 empate');
  assert.equal(R.textoDelHistorial({ ganados: 1, perdidos: 3, empates: 2 }), '1 – 3 · 2 empates');
});

test('los motivos de un desafío rechazado se dicen con palabras, y todos distintos', () => {
  const motivos = ['sin-alias', 'a-uno-mismo', 'ya-hay-uno', 'tope', 'sin-fotos', 'sin-camionero'];
  const textos = motivos.map((motivo) => R.mensajeDeDesafio({ problem: { motivo } }, 'la_chata'));
  assert.equal(new Set(textos).size, motivos.length);
  assert.match(R.mensajeDeDesafio({ problem: { motivo: 'sin-fotos' } }, 'la_chata'), /Todavía no hay fotos nuevas para un duelo con la_chata/);
  assert.equal(R.mensajeDeDesafio({ problem: { motivo: 'sin-camionero' } }, 'la_chata'), 'No encontramos a @la_chata.');
  assert.equal(R.mensajeDeDesafio({ problem: { motivo: 'sin-camionero' } }), 'No encontramos a ese camionero.');
  assert.match(R.mensajeDeDesafio({ status: 0 }), /conexión/);
});

test('cada juego tiene el color del lienzo', () => {
  assert.equal(R.JUEGOS.trivia.color, '#a97bf0');
  assert.equal(R.JUEGOS.trivia.tinta, '#c9a8ff');
  assert.equal(R.JUEGOS.donde.color, '#35b8e8');
  assert.equal(R.JUEGOS.donde.tinta, '#8fdcf7');
  assert.equal(R.juegoDe('cualquier cosa').id, 'trivia', 'lo que no es un juego cae en la Trivia');
});
