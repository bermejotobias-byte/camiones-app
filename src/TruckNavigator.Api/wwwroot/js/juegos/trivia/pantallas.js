/**
 * El marcado de las pantallas de la trivia (spec §7), como texto y sin DOM: se
 * prueba en node y la vista sólo lo pone en la página.
 *
 * El aspecto es el del prototipo aprobado (docs/diseno/prototipo-trivia/lienzo/) y
 * vive en la sección .trivia de app.css. Cada botón dice qué hace con data-accion,
 * y cada opción con data-opcion: la vista escucha un solo click en el contenedor.
 */

import { escapeHtml as e } from '../../ui.js';
import { mascota } from '../../mascota.js';
import {
  CATEGORIAS, NIVELES, faltaTexto, ordinalDeRueda, tituloDelFin, estrellasEnPalabras
} from './reglas.js';
import { filaDeRuedas, rueda, estadoDeRueda } from './ruedas.js';

const VOLVER = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"></path></svg>';
const CRUZ = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const RAYO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"></path></svg>';
const PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>';
const TILDE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
const EQUIS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ESTRELLA = '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"></path>';
const MEDALLA = '<svg width="40" height="46" viewBox="0 0 40 46" aria-hidden="true"><path d="M12 2h16l-4 14h-8z" fill="#5552d6"></path><circle cx="20" cy="30" r="13" fill="#b07f12"></circle><circle cx="20" cy="28" r="13" fill="#f5c04a"></circle><path d="M20 20l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" fill="#fff6d6"></path></svg>';

/** Las cuatro pistas de la trivia, con el texto de cada una. */
const METAS = {
  'trivia-correctas':  { etiqueta: 'RESPUESTAS CORRECTAS', titulo: (g) => `Acertá ${g} preguntas` },
  'trivia-partidas':   { etiqueta: 'PARTIDAS', titulo: (g) => `Jugá ${g} partidas` },
  'trivia-rachas':     { etiqueta: 'RACHAS', titulo: (g) => `Acertá 10 seguidas, ${g} ${g === 1 ? 'vez' : 'veces'}` },
  'trivia-categorias': { etiqueta: 'TODAS LAS CATEGORÍAS', titulo: (g) => `Acertá 10 de ${g} categorías` }
};

const nombreDeRanking = (alias) => `@${alias ?? 'anónimo'}`;
const inicial = (alias) => (alias ?? 'a').slice(0, 1).toUpperCase();
const AVATARES = ['#8fdcf7', '#c9a8ff', '#35b8e8', '#b9b6ff', '#ffb078'];
const host = (url) => { try { return new URL(url).host; } catch { return ''; } };

/** Las cuatro metas de la trivia, en el orden del catálogo. */
export function metasDeLaTrivia(pistas) {
  return (pistas ?? [])
    .filter((p) => METAS[p.code])
    .map((p) => {
      const terminada = p.tiersReached >= p.totalTiers;
      return {
        code: p.code,
        etiqueta: METAS[p.code].etiqueta,
        titulo: METAS[p.code].titulo(p.currentGoal),
        escalon: terminada ? 'COMPLETA' : `ESCALÓN ${p.tiersReached + 1} DE ${p.totalTiers}`,
        hecho: Math.min(p.count, p.currentGoal),
        total: p.currentGoal,
        fraccion: p.currentGoal > 0 ? Math.min(1, p.count / p.currentGoal) : 1,
        terminada
      };
    });
}

/** La meta de la trivia que está más cerca de completarse, o null. */
export function metaMasCerca(pistas) {
  const abiertas = metasDeLaTrivia(pistas).filter((m) => !m.terminada);
  if (abiertas.length === 0) return null;
  return abiertas.reduce((mejor, m) => (m.fraccion > mejor.fraccion ? m : mejor));
}

/** La barra de la EXP de la semana: el techo es la centena que viene. */
export function barraDeSemana(antes, despues) {
  const techo = Math.max(100, Math.ceil(despues / 100) * 100);
  return { lleno: Math.round((despues / techo) * 1000) / 10, desde: Math.round((antes / techo) * 1000) / 10 };
}

/** El podio plano: oro, plata y bronce sin degradé. Toma las 3 primeras filas por índice (no por puesto). */
export function podio(filas, { yoPuesto = null, chico = true } = {}) {
  // [numero de columna, metal, alto, indice de la fila]: el orden visual es plata, oro, bronce,
  // pero la fila 0 (la primera) va en el oro, la 1 en la plata y la 2 en el bronce.
  const columnas = [[2, 'plata', chico ? 30 : 76, 1], [1, 'oro', chico ? 44 : 100, 0], [3, 'bronce', chico ? 22 : 60, 2]];

  return `<div class="tv-podio ${chico ? 'es-chico' : ''}">${columnas.map(([orden, metal, alto, indice]) => {
    const f = filas[indice] ?? null;
    const puesto = f ? f.puesto : orden;
    // Marca tv-podio-yo: con filas, va en la columna que tiene soyYo; sin filas, va en yoPuesto
    const esYo = filas.length > 0 ? f?.soyYo : yoPuesto === orden;
    const marca = esYo && chico ? '<span class="tv-podio-yo"></span>' : '';
    const quien = chico || !f ? '' : `
      ${orden === 1 ? '<svg class="tv-corona" width="30" height="22" viewBox="0 0 30 22" aria-hidden="true"><path d="M2 20h26L26 6l-6 6-5-10-5 10-6-6z" fill="#e8b23a"></path></svg>' : ''}
      <span class="tv-avatar tv-podio-avatar-${metal}" style="background:${AVATARES[puesto % AVATARES.length]}">${e(inicial(f.alias))}</span>
      <span class="tv-podio-alias ${f.soyYo ? 'es-yo' : ''}">${e(nombreDeRanking(f.alias))}</span>`;
    const correctas = chico || !f ? '' : `<span>${f.correctas} correctas</span>`;
    return `
      <div class="tv-podio-columna">
        ${quien}${marca}
        <div class="tv-podio-${metal}" style="height:${alto}px"><span class="tv-podio-tapa"></span><span class="tv-podio-frente"><b>${puesto}</b>${correctas}</span></div>
      </div>`;
  }).join('')}</div>`;
}

function anilloDeMeta(fraccion) {
  const vuelta = 2 * Math.PI * 18;
  return `<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="18" fill="none" stroke="#27373f" stroke-width="5"></circle>
    <circle cx="22" cy="22" r="18" fill="none" stroke="#a97bf0" stroke-width="5" stroke-linecap="round"
      stroke-dasharray="${(vuelta * fraccion).toFixed(1)} ${vuelta.toFixed(1)}" transform="rotate(-90 22 22)"></circle>
  </svg>`;
}

/* ------------------------------------------------------------------ inicio */

export function pantallaInicio({ estado, tabla, meta, ahoraMs }) {
  const puesto = tabla?.yo?.puesto ?? null;
  const proxima = estado.proximaRuedaAt;
  const vuelve = proxima
    ? `<div class="tv-vuelve"><span>${ordinalDeRueda(estado.infladas + 1)} VUELVE</span><b data-falta="${e(new Date(Date.parse(proxima)).toISOString())}">${faltaTexto(Date.parse(proxima) - ahoraMs)}</b></div>`
    : '<div class="tv-vuelve"><span>LAS CINCO</span><b>Infladas</b></div>';

  return `
    <div class="tv-inicio">
      <div class="tv-cielo" aria-hidden="true"></div>
      <div class="tv-barra">
        <button type="button" class="tv-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button>
        ${puesto ? `<button type="button" class="tv-chapa" data-accion="ranking">RANKING · ${puesto}.º</button>` : ''}
      </div>
      <div class="tv-titulo"><span class="tv-titulo-chico">LA TRIVIA DEL</span><span class="tv-titulo-cromo">CAMIONERO</span></div>
      <div class="tv-escenario"><div class="tv-sombra"></div>${mascota('trivia', { escala: 3.2, clase: 'tv-mono' })}</div>
      <div class="tv-cuerpo">
        <div class="tv-ruedas-tarjeta">
          <div class="tv-ruedas" aria-label="${estado.infladas} ruedas de 5">${filaDeRuedas(estado.ruedas, ahoraMs, { anillo: true })}</div>
          ${vuelve}
        </div>
        <button type="button" class="tv-jugar" data-accion="jugar">${PLAY}JUGAR</button>
        <div class="tv-hoy">
          <div><b class="tv-hoy-correctas">${estado.hoy.correctas}</b><span>CORRECTAS HOY</span></div>
          <div><b class="tv-hoy-exp">+${estado.hoy.exp}</b><span>EXP HOY</span></div>
          <div><b class="tv-hoy-racha">${estado.mejorRacha ?? 0}</b><span>MEJOR RACHA</span></div>
        </div>
        <div class="tv-dos">
          <button type="button" class="tv-mini" data-accion="ranking">
            <span class="tv-etiqueta">RANKING TRIVIA</span>
            ${podio(tabla?.filas ?? [], { yoPuesto: puesto })}
            <b>${puesto ? `Vas ${puesto}.º` : 'Todavía sin puesto'}</b>
          </button>
          <button type="button" class="tv-mini" data-accion="metas">
            <span class="tv-etiqueta">PRÓXIMA META</span>
            ${meta
              ? `<div class="tv-meta">${anilloDeMeta(meta.fraccion)}<span>${meta.hecho}<small>/${meta.total}</small></span></div><b>${e(meta.etiqueta.charAt(0) + meta.etiqueta.slice(1).toLowerCase())}</b>`
              : '<div class="tv-meta"></div><b>Todas completas</b>'}
          </button>
        </div>
        <div class="tv-categorias">
          <div class="tv-franja-10">${Object.values(CATEGORIAS).map((c) => `<span style="background:${c.color}"></span>`).join('')}</div>
          <span>10 categorías, al azar · ${estado.preguntas} preguntas</span>
        </div>
      </div>
    </div>`;
}

export function pantallaSinRuedas({ ruedas, ahoraMs }) {
  const relojes = ruedas.map((r, i) => {
    const s = estadoDeRueda(r, ahoraMs);
    const falta = s.estado === 'inflada' ? '<b>lista</b>' : `<b data-falta="${e(r.vuelveAt)}">${faltaTexto(Date.parse(r.vuelveAt) - ahoraMs)}</b>`;
    return `<li>${rueda(s.estado === 'inflada' ? 'inflada' : 'volviendo', 40, s.progreso ?? 0)}<span>Rueda ${i + 1}</span>${falta}</li>`;
  }).join('');

  return `
    <div class="tv-sin">
      <div class="tv-barra"><button type="button" class="tv-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button></div>
      ${mascota('error', { escala: 2.4, clase: 'tv-mono' })}
      <h1>Te quedaste sin ruedas</h1>
      <p>Cada rueda vuelve sola 24 horas después de pincharla. La primera ya está en la gomería.</p>
      <ul class="tv-relojes">${relojes}</ul>
      <button type="button" class="tv-apagado" disabled>MIRAR UN VIDEO Y SUMAR UNA RUEDA <span class="tv-pronto">PRONTO</span></button>
      <button type="button" class="tv-apagado" disabled>CONSEGUIR RUEDAS <span class="tv-pronto">PRONTO</span></button>
      <button type="button" class="tv-secundario" data-accion="ranking">VER EL RANKING</button>
    </div>`;
}

export function pantallaSinConexion() {
  return `
    <div class="tv-sin">
      <div class="tv-barra"><button type="button" class="tv-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button></div>
      ${mascota('error', { escala: 2.4, clase: 'tv-mono' })}
      <h1>La trivia necesita conexión</h1>
      <p>Cada respuesta pasa por el servidor: así nadie puede inventar la suya.</p>
      <button type="button" class="tv-jugar" data-accion="recargar">REINTENTAR</button>
    </div>`;
}

/* ------------------------------------------------------------------ partida */

export function pantallaPartida({ pregunta, ruedas, racha, resultado = null, elegida = null, segundos, fraccion = 1, aviso = null, enviando = false, ahoraMs }) {
  const cat = CATEGORIAS[pregunta.categoria] ?? CATEGORIAS.Rutas;
  const respondida = Boolean(resultado);
  const infladas = ruedas.filter((r) => estadoDeRueda(r, ahoraMs).estado === 'inflada').length;

  const opciones = pregunta.opciones.map((texto, i) => {
    let clase = '';
    let marca = '';
    if (respondida) {
      if (i === resultado.correctaEn) { clase = 'es-correcta'; marca = TILDE; }
      else if (i === elegida) { clase = 'es-mala'; marca = EQUIS; }
      else clase = 'es-otra';
    } else if (i === elegida) {
      clase = 'es-tocada';
    }
    const exp = respondida && resultado.correcta && i === resultado.correctaEn ? `<span class="tv-exp-chip">+${resultado.exp} EXP</span>` : '';
    // Con el aviso de que no llegó, sólo REINTENTAR: tocar otra la pintaría como incorrecta.
    return `<button type="button" data-opcion="${i}" class="tv-opcion ${clase}" ${respondida || enviando || aviso ? 'disabled' : ''}>${marca}${e(texto)}${exp}</button>`;
  }).join('');

  const sello = respondida
    ? `<div class="tv-sello-lugar"><span class="tv-sello ${resultado.correcta ? 'es-bien' : 'es-mal'}">${resultado.correcta ? '¡CORRECTO!' : '¡INCORRECTO!'}</span></div>`
    : '';

  // El crédito de la foto llega con el resultado, no con la pregunta: el origen y el
  // autor nombran el modelo (la página de Commons, "Torino 380").
  const credito = respondida && resultado.credito
    ? `<span>Foto: ${e([resultado.credito.autor, host(resultado.credito.origen)].filter(Boolean).join(' · '))}</span>`
    : '';

  const tarjeta = pregunta.foto
    ? `<div class="tv-pila tv-pila-foto"><span class="tv-capa-1"></span><span class="tv-capa-2"></span>
        <div class="tv-tarjeta tv-tarjeta-foto ${respondida ? (resultado.correcta ? 'es-bien' : 'es-mal') : ''}">
          <figure class="tv-foto"><img src="${e(pregunta.foto.url)}" alt="La foto de un vehículo"></figure>
          <div class="tv-foto-pie"><p>${e(pregunta.texto)}</p>${credito}</div>
        </div>${sello}</div>`
    : `<div class="tv-pila"><span class="tv-capa-1"></span><span class="tv-capa-2"></span>
        <div class="tv-tarjeta ${respondida ? (resultado.correcta ? 'es-bien' : 'es-mal') : ''}">
          <span class="tv-numero" style="color:${cat.color}">PREGUNTA ${pregunta.numero} · ${NIVELES[pregunta.nivel] ?? ''}</span>
          <p>${e(pregunta.texto)}</p>
        </div>${sello}</div>`;

  let pie = '';
  if (aviso) {
    pie = `<div class="tv-aviso" role="alert"><span>${e(aviso)}</span><button type="button" class="tv-siguiente" data-accion="reintentar">REINTENTAR</button></div>`;
  } else if (respondida) {
    const accion = resultado.fin ? '<button type="button" class="tv-siguiente" data-accion="fin">VER CÓMO TE FUE</button>'
      : '<button type="button" class="tv-siguiente" data-accion="siguiente">SIGUIENTE</button>';
    const texto = resultado.correcta
      ? `<span class="tv-pie-texto">Racha de <b>${resultado.racha}</b>.</span>`
      : `${mascota('error', { escala: 1, clase: 'tv-mono-chico' })}<span class="tv-pie-texto">${resultado.porTiempo ? 'Se acabó el tiempo. ' : ''}Se pinchó una rueda. <b>Te quedan ${infladas}.</b></span>`;
    pie = `<div class="tv-pie">${texto}${accion}</div>`;
  }

  const rachaApagada = respondida && !resultado.correcta;

  return `
    <div class="tv-partida">
      <div class="tv-cabecera">
        <button type="button" class="tv-cruz" data-accion="salir" aria-label="Terminar la partida">${CRUZ}</button>
        <div class="tv-ruedas" aria-label="${infladas} ruedas de 5">${filaDeRuedas(ruedas, ahoraMs, { pinchandose: respondida && !resultado.correcta })}</div>
        <div class="tv-racha ${rachaApagada ? 'es-cortada' : ''}" aria-label="Racha de ${racha}">${RAYO}${racha}</div>
      </div>
      <div class="tv-franja" style="--cat:${cat.color};--cat-sombra:${cat.sombra}">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${cat.icono}"></path></svg>
        <span>${cat.nombre}</span>
        <b class="tv-reloj">${segundos}”</b>
      </div>
      <div class="tv-tiempo"><i style="width:${Math.round(fraccion * 100)}%;background:${cat.tiempo}"></i></div>
      <div class="tv-juego">
        ${tarjeta}
        <div class="tv-opciones ${pregunta.foto ? 'tv-dos' : ''}">${opciones}</div>
        ${pie}
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ fin */

export function pantallaFin({ fin, meta, quieto, ahoraMs }) {
  const estrellas = [1, 2, 3].map((n) => {
    const clase = n <= fin.estrellas ? 'es-llena' : 'es-vacia';
    return `<svg class="tv-estrella ${clase} tv-estrella-${n}" viewBox="0 0 24 24" aria-hidden="true">${ESTRELLA}</svg>`;
  }).join('');

  const barra = barraDeSemana(fin.expSemanaAntes, fin.expSemanaDespues);
  const subio = fin.puestoAntes && fin.puestoDespues && fin.puestoDespues < fin.puestoAntes ? fin.puestoAntes - fin.puestoDespues : 0;
  const puesto = !fin.puestoDespues
    ? '<b>Sin puesto todavía</b><span class="tv-sub">acertá una para entrar</span>'
    : subio > 0
      ? `<b>Subiste al ${fin.puestoDespues}.º</b><span class="tv-sub tv-sube">▲ ${subio} ${subio === 1 ? 'PUESTO' : 'PUESTOS'}</span>`
      : fin.puestoAntes
        ? `<b>Vas ${fin.puestoDespues}.º</b><span class="tv-sub">esta semana</span>`
        : `<b>Entraste al ${fin.puestoDespues}.º</b><span class="tv-sub">esta semana</span>`;

  const racha = fin.nuevoRecord
    ? `<b>Racha de ${fin.mejorRacha}</b><span class="tv-sub tv-record">¡RÉCORD NUEVO!</span>`
    : `<b>Racha de ${fin.mejorRacha}</b><span class="tv-sub">Récord: ${fin.record ?? fin.mejorRacha}</span>`;

  const metaTarjeta = meta ? `
    <div class="tv-meta-fin">
      <div class="tv-meta-fin-arriba"><span>${e(meta.titulo)}</span><span class="tv-chip-exp">+100 EXP AL LLEGAR</span></div>
      <div class="tv-barra-meta"><i style="width:${Math.round(meta.fraccion * 100)}%"></i><span>${meta.hecho} / ${meta.total} · te faltan ${meta.total - meta.hecho}</span></div>
    </div>` : '';

  const proxima = fin.proximaRuedaAt
    ? `<button type="button" class="tv-secundario" data-accion="inicio">${rueda('volviendo', 24, 0)}PRÓXIMA RUEDA <span data-falta="${e(fin.proximaRuedaAt)}">${faltaTexto(Date.parse(fin.proximaRuedaAt) - ahoraMs)}</span></button>`
    : '<button type="button" class="tv-secundario" data-accion="inicio">VOLVER A LA TRIVIA</button>';

  return `
    <div class="tv-fin">
      <div class="tv-rayos" aria-hidden="true"></div>
      ${!quieto && fin.estrellas > 0 ? '<div class="tv-confeti" aria-hidden="true"></div>' : ''}
      <div class="tv-barra"><button type="button" class="tv-cruz" data-accion="inicio" aria-label="Volver a la trivia">${CRUZ}</button></div>
      <div class="tv-fin-arriba">
        <div class="tv-estrellas">${estrellas}</div>
        ${mascota(fin.estrellas > 0 ? 'festejo' : 'error', { escala: 2.75, clase: 'tv-mono' })}
        <div class="tv-cinta"><span>${tituloDelFin(fin.estrellas)}</span></div>
        <span class="tv-resumen">${fin.correctas} de ${fin.respondidas} bien · ${estrellasEnPalabras(fin.estrellas)}</span>
      </div>
      <div class="tv-fin-cuerpo">
        <div class="tv-exp-fin">
          <div class="tv-exp-fin-arriba"><b>+${fin.exp} <small>EXP</small></b><span>EXP de la trivia esta semana: ${fin.expSemanaAntes} → ${fin.expSemanaDespues}</span></div>
          <div class="tv-barra-exp"><i style="width:${barra.lleno}%"></i><em style="left:${barra.desde}%;width:${Math.max(0, barra.lleno - barra.desde)}%"></em></div>
        </div>
        <div class="tv-dos">
          <div class="tv-ficha">${MEDALLA}<span class="tv-ficha-texto">${racha}</span></div>
          <div class="tv-ficha">${podio([], { yoPuesto: fin.puestoDespues })}<span class="tv-ficha-texto">${puesto}</span></div>
        </div>
        ${metaTarjeta}
        <div class="tv-fin-botones">
          <button type="button" class="tv-jugar" data-accion="ranking">VER EL RANKING</button>
          ${proxima}
        </div>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ ranking y metas */

export function pantallaRanking({ tabla, vista }) {
  const filas = tabla?.filas ?? [];
  const lista = filas.slice(3);
  const yoAfuera = tabla?.yo && !filas.some((f) => f.soyYo) ? tabla.yo : null;
  const fila = (f) => `
    <div class="tv-fila ${f.soyYo ? 'es-yo' : ''}">
      <span class="tv-fila-puesto">${f.puesto}</span>
      <span class="tv-avatar" style="background:${AVATARES[f.puesto % AVATARES.length]}">${e(inicial(f.alias))}</span>
      <span class="tv-fila-alias">${e(nombreDeRanking(f.alias))}</span>
      <span class="tv-fila-correctas">${f.correctas} correctas</span>
    </div>`;

  return `
    <div class="tv-ranking">
      <div class="tv-barra-titulo">
        <button type="button" class="tv-volver" data-accion="volver" aria-label="Volver">${VOLVER}</button>
        <h1>Ranking</h1>
      </div>
      <div class="tv-pestanas">
        <span class="tv-pestana es-apagada">GLOBAL <span class="tv-pronto">PRONTO</span></span>
        <span class="tv-pestana es-activa">TRIVIA</span>
      </div>
      <div class="tv-vistas">
        <button type="button" data-accion="vista" data-vista="semana" class="${vista === 'semana' ? 'es-activa' : ''}">Esta semana</button>
        <button type="button" data-accion="vista" data-vista="siempre" class="${vista === 'siempre' ? 'es-activa' : ''}">De siempre</button>
      </div>
      ${filas.length === 0
        ? `<div class="tv-vacio">${mascota('trivia', { escala: 2, clase: 'tv-mono' })}<p>Todavía nadie acertó ${vista === 'semana' ? 'esta semana' : 'ninguna'}. El primer puesto está libre.</p></div>`
        : `${podio(filas, { chico: false })}
           <div class="tv-lista">${lista.map(fila).join('')}${yoAfuera ? `<div class="tv-lista-corte">…</div>${fila(yoAfuera)}` : ''}</div>`}
      <p class="tv-nota">${vista === 'semana' ? 'Cuenta las respuestas correctas · se reinicia el lunes' : 'Cuenta las respuestas correctas de siempre'}</p>
    </div>`;
}

export function pantallaMetas({ pistas }) {
  const tarjetas = metasDeLaTrivia(pistas).map((m) => `
    <div class="tv-meta-tarjeta">
      <div class="tv-meta-arriba"><span class="tv-etiqueta">${m.etiqueta}</span><span class="tv-escalon">${m.escalon}</span></div>
      <div class="tv-meta-titulo">${e(m.titulo)}</div>
      <div class="tv-meta-abajo">
        <div class="tv-barra-meta tv-barra-violeta"><i style="width:${Math.round(m.fraccion * 100)}%"></i><span>${m.hecho} / ${m.total}</span></div>
        <span class="tv-chip-exp">+100 EXP</span>
      </div>
    </div>`).join('');

  return `
    <div class="tv-metas">
      <div class="tv-metas-cabecera">
        <div class="tv-barra-titulo">
          <button type="button" class="tv-volver" data-accion="volver" aria-label="Volver">${VOLVER}</button>
          <h1>Metas de la trivia</h1>
        </div>
        <div class="tv-metas-bajada"><p>Son aparte de las del GPS. Cada escalón paga 100 de EXP.</p>${mascota('trivia', { escala: 2, clase: 'tv-mono' })}</div>
      </div>
      <div class="tv-metas-lista">${tarjetas}</div>
    </div>`;
}
