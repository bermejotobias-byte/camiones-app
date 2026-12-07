// Arma letras.html: las letras de los ejemplos (hechas en ChatGPT y recortadas con herramientas/letras.mjs) aplicadas
// de cinco maneras distintas sobre el perfil de la segunda vuelta. node armar-letras.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { aca, letra, destello, TEXTO, zocalo, cromo, et, seccion, tramos, fondo, piso, monitor, glifo, teja, ficha, logro, pagina } from './piezas.mjs';

const estado = `<div class="estado"><span>9:41</span><span>●●● ▮</span></div><div class="corte"></div>`;
const completar = `<div class="vidrio arc-espejo arc-completar" style="--t:#4ff0cf"><div class="masc" data-masc="mono"><canvas></canvas></div><div><b>¡Completá tu perfil!</b><p data-dice="mono">Te falta la fecha de nacimiento y la nacionalidad.</p><button class="btn-uno arc-uno arc-uno-chico">Continuar</button></div></div>`;
const anillo = (centro) => `<div class="arc-anillo"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" class="pista"/><circle cx="50" cy="50" r="44" class="arco" stroke-dasharray="138 277"/></svg><div class="arc-anillo-centro">${centro}</div></div>`;
const cifras = `<div class="arc-nivel-cifra"><strong>1.260</strong> / 2.500 km</div><div class="arc-nivel-falta">Faltan 1.240 km</div>`;
const pie = `<div class="arc-nivel-pie"><div class="arc-nivel-pie-cab"><span>Metas del nivel</span><b>5 de 10</b></div>${tramos(5, 10)}</div>`;
const METAS = [['kilometros', '#5fd8ff', 'velocimetro', 'Meta 6 · 250 km', 100, 250, 4], ['viajes', '#4ff0cf', 'bandera', '10 viajes cerrados', 7, 10, 7], ['repartos', '#7f9bff', 'mapa', '5 repartos de 3 paradas', 1, 5, 2]];
// una meta con el nombre que se le pase (texto o letra)
const meta = (nombre, [, c, g, sub, n, de, seg]) => `<div class="arc-meta" style="--c:${c}">${teja(c, g)}<div class="arc-meta-txt"><div class="arc-meta-fila"><b>${nombre}</b><span><strong>${n}</strong> / ${de}</span></div><small>${sub}</small>${tramos(seg, 10)}</div></div>`;
const metasTexto = `${seccion('Metas')}<div class="vidrio arc-espejo arc-metas" style="--t:#5fd8ff">${METAS.map(m => meta(TEXTO[m[0]], m)).join('')}</div>`;
const tel = (tono, extraFondo, cuerpo, clase = 'arc-p3') => `<div class="tel arc" style="--tono:${tono}">${fondo(`${extraFondo}${piso()}`)}${estado}<div class="pantalla ${clase}">${cuerpo}</div>${zocalo}</div>`;
const figura = (n, nombre, estilo, telefono, texto) => `<figure>${telefono}<figcaption><b>${n} · ${nombre}</b><span class="lt-fuente">${estilo}</span>${texto}</figcaption></figure>`;
const globo = (color, tam, vel, clase = 'arc-globo-chico') => `<canvas class="${clase}" data-globo="${color}" data-tam="${tam}" data-vel="${vel}"></canvas>`;

// ---------------------------------------------------------------- A · la pantalla de título (Metroid)
const telA = tel('#ffb36a', globo('rgba(255,140,80,.9)', 150, -.6), `
  ${completar}
  <div class="vidrio arc-espejo arc-nivel lt-titulo" style="--t:#ffb36a">
    <div class="lt-titulo-cab">${et('Próximo nivel')}${letra('metroid', 'repartidor', 1.5)}</div>
    <div class="arc-nivel-arriba">${anillo(`${et('Nivel')}${cromo('1', 'calido', 'arc-nivel-num')}`)}<div class="arc-nivel-datos">${cifras}<span class="lt-pulsa">Pulsá para ver las metas</span></div></div>
    ${pie}
  </div>
  ${metasTexto}`);

// ---------------------------------------------------------------- B · las pegatinas (+1UP)
const telB = tel('#6f8bff', globo('rgba(255,92,92,.9)', 150, -.6), `
  ${completar}
  <div class="vidrio arc-espejo arc-nivel lt-pegado" style="--t:#6f8bff">
    <div class="arc-nivel-arriba">
      <div class="lt-anillo-pegado">${letra('1up', 'nivel', 2, 'lt-sobre')}${anillo(cromo('1', 'calido', 'arc-nivel-num'))}</div>
      <div class="arc-nivel-datos">${et('Próximo nivel')}${letra('1up', 'repartidor', 2)}${cifras}</div>
    </div>
    ${pie}
  </div>
  ${seccion('Metas')}
  <div class="vidrio arc-espejo arc-metas" style="--t:#6f8bff">${METAS.map(m => meta(letra('1up', m[0], 1.5), m)).join('')}</div>`);

// ---------------------------------------------------------------- C · el cartel (cromo de ULTRA)
const telC = tel('#9fc4ff', '', `
  ${completar}
  <div class="vidrio arc-espejo arc-nivel lt-cartel" style="--t:#9fc4ff">
    <div class="lt-cartel-letra">${letra('cromo', 'repartidor', .56)}${destello(4, 8, 14, 0)}${destello(52, 2, 10, 1.4)}${destello(94, 62, 12, 2.6)}</div>
    <div class="lt-cartel-sub">${et('Tu próximo nivel')}</div>
    <div class="arc-nivel-arriba">${anillo(`${et('Nivel')}${cromo('1', 'frio', 'arc-nivel-num')}`)}<div class="arc-nivel-datos">${cifras}</div></div>
    ${pie}
  </div>
  ${metasTexto}`);

// ---------------------------------------------------------------- D · los encabezados (OUTER SPACE)
const telD = tel('#ff6ae0', globo('rgba(255,106,224,.9)', 150, -.6), `
  <div class="lt-enc">${letra('espacio', 'nivel', .34)}<span class="arc-filo"></span></div>
  <div class="vidrio arc-espejo arc-nivel" style="--t:#ff6ae0">
    <div class="arc-nivel-arriba">${anillo(cromo('1', 'calido', 'arc-nivel-num'))}<div class="arc-nivel-datos">${et('Próximo nivel')}${letra('espacio', 'repartidor', .4)}${cifras}</div></div>
    ${pie}
  </div>
  <div class="lt-metas-sueltas">${METAS.map(([p, c, g, sub, n, de, seg]) => `
    <div class="vidrio arc-espejo lt-meta-suelta" style="--t:${c}">
      <div class="lt-meta-cab">${letra('espacio', p, .3)}<span><strong>${n}</strong> / ${de}</span></div>
      <div class="lt-meta-pie">${teja(c, g)}<div><small>${sub}</small>${tramos(seg, 10)}</div></div>
    </div>`).join('')}</div>`);

// ---------------------------------------------------------------- E · el marcador (cromo pixel)
// la letra es la etiqueta: sin teja, para que KILÓMETROS entre a la misma altura que las demás
const fichaLetra = (c, g, p, val, nota) => `<div class="vidrio arc-espejo arc-ficha lt-ficha" style="--t:${c}">${letra('cromopixel', p, .21)}${cromo(val, 'frio', 'arc-valor')}<small>${nota}</small></div>`;
const telE = tel('#6fa8ff', '', `
  <div class="arc-capsula">${monitor(0)}<div class="masc" data-masc="gorila"><canvas></canvas></div>${monitor(1)}</div>
  <div class="arc-globo-dice arc-globo-abajo" data-dice="gorila">Llevás 1.260 km. Te faltan 1.240 para Repartidor.</div>
  ${seccion('Resumen')}
  <div class="arc-fichas">
    ${fichaLetra('#ff6ae0', 'medalla', 'nivel', 'Novato', '1 de 7')}
    ${fichaLetra('#5fd8ff', 'velocimetro', 'kilometros', '1.260', '+120 esta semana')}
    ${fichaLetra('#4ff0cf', 'bandera', 'viajes', '7', 'el último, ayer')}
    ${fichaLetra('#7f9bff', 'mapa', 'repartos', '3', 'el último, el martes')}
  </div>
  ${seccion('Logros', '<a>Ver todos</a>')}
  <div class="vidrio arc-espejo arc-vitrina" style="--t:#b98cff"><div class="arc-vitrina-piso"></div>
    ${logro('#5fd8ff', 'kilometraje', 'Rey del Asfalto', 3)}${logro('#b98cff', 'nocturnos', 'Repartidor Nocturno', 1)}${logro('#ff6ae0', 'reportes', 'Reportador Estrella', 4)}
  </div>`, 'arc-p2');

const defsAnillo = `<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="anillo-oro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset=".48" stop-color="#ffd27a"/><stop offset=".52" stop-color="#9a6a2a"/><stop offset="1" stop-color="#ffe2a0"/></linearGradient></defs></svg>`;
const cuerpo = [defsAnillo,
  figura('A', 'La pantalla de título', 'Letra de Super Metroid', telA, 'El próximo nivel se anuncia como el título de un juego: REPARTIDOR, en pixel a escala 1,5 (en el teléfono son tres píxeles parejos por cada uno), con su etiqueta chica arriba. Todo lo demás queda como estaba. Es la forma más contenida: una sola palabra con letra, en la tarjeta que más importa. ChatGPT sólo hizo REPARTIDOR en este estilo; las otras cuatro las rechazó por parecido con terceros.'),
  figura('B', 'Las pegatinas', 'Letra del +1UP', telB, 'La letra va en todos los nombres, chica y a escala entera de su grilla en el teléfono (2 y 1,5): NIVEL pegado arriba del anillo como una calcomanía, REPARTIDOR al lado y cada meta con su palabra. Es la más juguetona, y la que más se lee como juego. El precio es que las metas pierden la caja mixta de Inter.'),
  figura('C', 'El cartel', 'Letra cromada de ULTRA MONO', telC, 'REPARTIDOR en cromo grande, encima de la tarjeta del nivel, con tres destellos que respiran lento. Abajo, una etiqueta chica dice qué es. El número del nivel pasa al cromo frío para no competir. Las metas siguen en Inter: el cromo es sólo para el héroe de la pantalla.'),
  figura('D', 'Los encabezados', 'Letra de OUTER SPACE', telD, 'La letra reemplaza a las etiquetas: NIVEL encabeza su tarjeta, y cada meta pasa a ser una tarjeta propia con su nombre en la letra y la cifra a la derecha. REPARTIDOR va adentro, más chico. Es la que más cambia la estructura y la que tiene más color (violeta, magenta y naranja). En este boceto no entra la tarjeta del mono.'),
  figura('E', 'El marcador', 'Letra cromada pixel (Truckers)', telE, 'En el resumen, cada ficha lleva su nombre en cromo pixel arriba de la cifra, como el marcador de un arcade; la letra reemplaza a la teja del ícono, todas a la misma altura. Para que las cuatro tengan letra, EXP cede su lugar a Repartos. El gorila queda en su cápsula, entre las dos pantallas de tubo.'),
].join('\n');

const html = pagina({
  titulo: 'Letras arcade',
  h1: 'Las letras de los ejemplos, aplicadas',
  p: 'Cinco letras hechas en ChatGPT a partir de tus ejemplos: Super Metroid (sólo REPARTIDOR), el +1UP, el cromo de ULTRA MONO, OUTER SPACE y el cromo pixel de Truckers. Cada boceto prueba una letra y una manera distinta de usarla: como pantalla de título, como pegatinas, como cartel, como encabezados y como marcador. El fondo es el hangar nuevo, en los bordes y más tenue, y la grilla del piso se desliza lenta.',
  cuerpo,
  css: readFileSync(new URL('letras.css', aca), 'utf8'),
});
writeFileSync(new URL('letras.html', aca), html);
console.log('letras.html', html.length);
