/**
 * Un DOM de juguete para probar las vistas de Competir: el marcado de verdad, partido en nodos con
 * `querySelector`, `closest`, `dataset` y `classList`, y un anfitrión que acepta VARIOS oyentes por
 * tipo (como el navegador), a diferencia del de las pruebas de la parte 1 que guarda uno solo.
 *
 * Es la misma idea del DOM de donde-vista.test.mjs, sacada a un archivo para que la compartan las
 * pruebas de los duelos. No es un archivo de tests (no termina en `.test.mjs`).
 */

import assert from 'node:assert/strict';

const VACIOS = new Set(['br', 'img', 'input', 'hr', 'meta', 'source']);
const ETIQUETA = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/?>/g;

function simple(el, s) {
  const tag = s.match(/^[a-z]+/)?.[0];
  if (tag && el.tag !== tag) return false;
  const id = s.match(/#([a-zA-Z0-9_-]+)/)?.[1];
  if (id && el.attrs.id !== id) return false;
  for (const [, c] of s.replace(/\[[^\]]*\]/g, '').matchAll(/\.([a-zA-Z0-9_-]+)/g)) if (!el.clases.has(c)) return false;
  for (const [, a, v] of s.matchAll(/\[([a-z0-9-]+)(?:="([^"]*)")?\]/g)) {
    if (!(a in el.attrs)) return false;
    if (v !== undefined && el.attrs[a] !== v) return false;
  }
  return true;
}

function coincide(el, selector) {
  return selector.split(',').some((parte) => {
    const pasos = parte.trim().split(/\s+/);
    if (!simple(el, pasos.pop())) return false;
    let n = el.padre;
    while (pasos.length && n) { if (simple(n, pasos.at(-1))) pasos.pop(); n = n.padre; }
    return pasos.length === 0;
  });
}

/** Lo que mide cada clase en pantalla (getBoundingClientRect). Sin medida, un rectángulo vacío. */
export const medidas = {};
const VACIO = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };

export class Nodo {
  constructor(tag, attrs = {}, padre = null) {
    this.tag = tag; this.attrs = attrs; this.padre = padre; this.hijos = []; this.style = {}; this.oyentes = {};
    this.value = attrs.value ?? '';
    this.foco = false;
  }

  get id() { return this.attrs.id ?? ''; }
  get dataset() {
    const d = {};
    for (const [k, v] of Object.entries(this.attrs)) {
      if (k.startsWith('data-')) d[k.slice(5).replace(/-([a-z])/g, (_, l) => l.toUpperCase())] = v;
    }
    return d;
  }
  get clases() { return new Set((this.attrs.class ?? '').split(/\s+/).filter(Boolean)); }
  get classList() {
    const poner = (s) => { this.attrs.class = [...s].join(' '); };
    return {
      contains: (c) => this.clases.has(c),
      add: (c) => { const s = this.clases; s.add(c); poner(s); },
      remove: (c) => { const s = this.clases; s.delete(c); poner(s); },
      toggle: (c, si = !this.clases.has(c)) => { const s = this.clases; if (si) s.add(c); else s.delete(c); poner(s); return si; }
    };
  }
  get className() { return this.attrs.class ?? ''; }
  set className(v) { this.attrs.class = v; }
  get disabled() { return 'disabled' in this.attrs; }
  set disabled(v) { if (v) this.attrs.disabled = ''; else delete this.attrs.disabled; }
  get innerHTML() { return this.hijos.map(serializar).join(''); }
  set innerHTML(html) { this.hijos = partir(String(html), this); }
  get textContent() { return this.hijos.map((h) => (h instanceof Nodo ? h.textContent : h.texto)).join(''); }
  set textContent(v) { this.hijos = [{ texto: String(v) }]; }
  /** Reemplaza este nodo, en su padre, por lo que dice el marcado (como el outerHTML del navegador). */
  set outerHTML(html) {
    if (!this.padre) return;
    const nuevos = partir(String(html), this.padre);
    const i = this.padre.hijos.indexOf(this);
    this.padre.hijos.splice(i, 1, ...nuevos);
  }
  todos() {
    const lista = [];
    const recorrer = (n) => { for (const h of n.hijos) if (h instanceof Nodo) { lista.push(h); recorrer(h); } };
    recorrer(this);
    return lista;
  }
  querySelector(sel) { return this.todos().find((el) => coincide(el, sel)) ?? null; }
  querySelectorAll(sel) { return this.todos().filter((el) => coincide(el, sel)); }
  closest(sel) { for (let n = this; n; n = n.padre) if (coincide(n, sel)) return n; return null; }
  getBoundingClientRect() { return [...this.clases].map((c) => medidas[c]).find(Boolean) ?? VACIO; }
  focus() { this.foco = true; }
  setSelectionRange() {}
  addEventListener(tipo, f) { (this.oyentes[tipo] ??= []).push(f); }
  removeEventListener(tipo, f) { this.oyentes[tipo] = (this.oyentes[tipo] ?? []).filter((x) => x !== f); }
  replaceWith() {}
  appendChild(nodo) { nodo.padre = this; this.hijos.push(nodo); return nodo; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  /** Agrega marcado al principio o al final, sin tocar los hijos que ya estaban (como el navegador). */
  insertAdjacentHTML(donde, html) {
    const nuevos = partir(String(html), this);
    if (donde === 'afterbegin') this.hijos.unshift(...nuevos);
    else this.hijos.push(...nuevos);
  }
  remove() {
    if (!this.padre) return;
    const i = this.padre.hijos.indexOf(this);
    if (i >= 0) this.padre.hijos.splice(i, 1);
  }
}

function serializar(n) {
  if (!(n instanceof Nodo)) return n.texto;
  const attrs = Object.entries(n.attrs).map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${v}"`)).join('');
  return VACIOS.has(n.tag) ? `<${n.tag}${attrs}>` : `<${n.tag}${attrs}>${n.innerHTML}</${n.tag}>`;
}

function partir(html, padre) {
  const raiz = [];
  const pila = [];
  let i = 0;
  const agregar = (h) => (pila.at(-1)?.hijos ?? raiz).push(h);
  for (const m of html.matchAll(ETIQUETA)) {
    if (m.index > i) agregar({ texto: html.slice(i, m.index) });
    i = m.index + m[0].length;
    const [entero, cierra, tag, resto] = m;
    const nombre = tag.toLowerCase();
    if (cierra) { pila.pop(); continue; }
    const attrs = {};
    for (const [, k, v] of resto.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) attrs[k] = v ?? '';
    const el = new Nodo(nombre, attrs, pila.at(-1) ?? padre);
    agregar(el);
    if (!VACIOS.has(nombre) && !entero.endsWith('/>')) pila.push(el);
  }
  if (i < html.length) agregar({ texto: html.slice(i) });
  return raiz;
}

/**
 * Un anfitrión con ayudas para tocar como lo haría la pantalla:
 *  - `tocar(accion, dataset?)`: el click sobre el botón `data-accion` (y, si se pasa, con esos `data-*`).
 *    Un botón deshabilitado en el marcado no recibe el toque, como en el navegador.
 *  - `tocarOpcion(i)`: el click sobre `data-opcion="i"`.
 *  - `escribir(valor)`: lo escrito en `#tv-texto`, con su evento `input`.
 *  - `teclear(tecla)`: un `keydown` sobre `#tv-texto`.
 */
export function anfitrion() {
  const host = new Nodo('div');

  const emitir = (tipo, evento) => { for (const f of [...(host.oyentes[tipo] ?? [])]) f(evento); };

  host.buscarBoton = (accion, dataset = {}) => {
    const sufijos = Object.entries(dataset).map(([k, v]) => `[data-${k}="${v}"]`).join('');
    return host.querySelector(`[data-accion="${accion}"]${sufijos}`);
  };

  host.tocar = (accion, dataset = {}) => {
    const boton = host.buscarBoton(accion, dataset);
    assert.ok(boton, `existe el botón ${accion}`);
    if (boton.disabled) return false;
    emitir('click', { target: boton });
    return true;
  };

  /** Un toque que llega aunque el botón esté deshabilitado en el marcado (el dedo gana al redibujo). */
  host.tocarSinMirar = (accion, dataset = {}) => {
    const boton = host.buscarBoton(accion, dataset);
    assert.ok(boton, `existe el botón ${accion}`);
    emitir('click', { target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: false, dataset: { ...boton.dataset, accion } } : null) } });
  };

  host.tocarOpcion = (i) => {
    const boton = host.querySelector(`[data-opcion="${i}"]`);
    assert.ok(boton, `existe la opción ${i}`);
    if (boton.disabled) return false;
    emitir('click', { target: boton });
    return true;
  };

  host.escribir = (valor) => {
    const campo = host.querySelector('#tv-texto');
    assert.ok(campo, 'existe el casillero');
    campo.value = valor;
    emitir('input', { target: campo });
  };

  host.teclear = (tecla) => {
    const campo = host.querySelector('#tv-texto');
    assert.ok(campo, 'existe el casillero');
    let frenado = false;
    emitir('keydown', { target: campo, key: tecla, preventDefault: () => { frenado = true; } });
    return frenado;
  };

  host.emitir = emitir;
  return host;
}

/** Deja correr las promesas pendientes. */
export const vaciar = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
