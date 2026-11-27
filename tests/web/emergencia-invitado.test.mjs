/**
 * La pantalla de Emergencia con un invitado (spec de la entrada, "Todo lo que no puede,
 * lo dice el mono antes de fallar"): el 911 funciona siempre, pero los contactos no
 * existen sin cuenta, y la pantalla no puede pedirlos al servidor —dan 401 y salía un
 * cartel "Unauthorized" a un invitado que sólo abrió el S.O.S.— ni dejarlo escribir uno
 * que no se va a guardar: ahí aparece el mono, con el motivo de esta pantalla.
 *
 * app.js se arma contra el DOM y no se puede importar en node, así que la prueba lee su
 * texto, como trivia-css lee app.css: fija el cableado, no el dibujo. El dibujo se miró
 * en el navegador (verificación de punta a punta de la trivia, 10/10/2026).
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import { readFileSync } from 'node:fs';

import { permisos } from '../../src/TruckNavigator.Api/wwwroot/js/sesion.js';
import { textoDeCuenta } from '../../src/TruckNavigator.Api/wwwroot/js/cuenta.js';

const app = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/app.js', import.meta.url), 'utf8');
const desde = app.indexOf('function emergencyView(');
const hasta = app.indexOf('function settingsView(');
const emergencia = app.slice(desde, hasta);

test('la pantalla de emergencia se encontró en app.js', () => {
  assert.ok(desde > 0 && hasta > desde, 'cambió el lugar de emergencyView: actualizar esta prueba');
});

test('un invitado no puede tener contactos, y el 911 sí lo puede todo el mundo', () => {
  assert.equal(permisos({ tipo: 'invitado', invitadoVencido: false }).contactos, false);
  assert.equal(permisos({ tipo: 'invitado', invitadoVencido: false }).emergencia, true);
});

test('los contactos sólo se piden al servidor si el estado puede tenerlos', () => {
  // Acotado a cargar(): puede().contactos también aparece en draw(), y buscarlo en toda la
  // pantalla dejaba pasar el test aunque se borrara la guarda de cargar().
  const d = emergencia.indexOf('async function cargar(');
  assert.ok(d > 0, 'no está cargar() en emergencyView');
  const h = emergencia.indexOf('async function', d + 10);
  const cargar = emergencia.slice(d, h > d ? h : undefined);

  const pregunta = cargar.indexOf('api.emergencyContacts()');
  const guarda = cargar.indexOf('puede().contactos');

  assert.ok(pregunta > 0, 'cargar() ya no pide los contactos');
  assert.ok(guarda > 0 && guarda < pregunta, 'falta preguntar por puede().contactos ANTES de pedirlos, dentro de cargar()');
});

test('agregar un contacto, a mano o desde la agenda, le ofrece la cuenta a un invitado', () => {
  assert.match(emergencia, /hojaDeCuenta\('contacto'\)/);
  assert.match(emergencia, /'#c-agenda\?':[^\n]*puede\(\)\.contactos[^\n]*pedirCuenta\(\)/);
  assert.match(emergencia, /'#c-manual\?':[\s\S]*?!puede\(\)\.contactos[\s\S]*?pedirCuenta\(\)/);
});

test('el motivo de contacto existe y habla de la emergencia', () => {
  assert.match(textoDeCuenta('contacto').titulo, /contactos de emergencia/i);
});
