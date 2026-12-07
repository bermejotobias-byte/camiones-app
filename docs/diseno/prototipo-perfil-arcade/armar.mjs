// Arma index.html: el perfil arcade, tercera vuelta. Lo que el usuario eligió de las letras (03/12/2026):
// el carnet con la letra de Metroid y la cara de un mono de avatar haciendo muecas; el resumen del marcador (E) con el
// gorila en su taller camionero; el nivel con NIVEL de pegatina volando sobre el anillo (B) y REPARTIDOR en Metroid; y el
// cromo irrumpiendo en el medio, como el cartel (C). OUTER SPACE quedó afuera.
// Toma de los bocetos aprobados las piezas, los glifos y el pase; lo nuevo va con prefijo arc- o lt-. node armar.mjs
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { aca, pase, zocalo, cromo, et, seccion, tramos, fondo, piso, glifo, logro, meta, letra, destello, pagina } from './piezas.mjs';

const hay = (estilo, p) => existsSync(new URL(`img/letras/${estilo}/${p}.png`, aca));

// el cromo que irrumpe: la palabra encima del filo de arriba de su tarjeta, con tres destellos que respiran lento.
// Va una sola vez por pantalla, en la tarjeta del medio; si la palabra no está, queda la etiqueta de siempre.
const irrumpe = (p) => hay('cromo', p)
  ? `<div class="lt-cartel-letra arc-irrumpe">${letra('cromo', p, .34)}${destello(6, 14, 12, 0)}${destello(60, 4, 9, 1.5)}${destello(95, 64, 11, 2.8)}</div>`
  : '';
const titulo = (p, texto, extra = '') => hay('cromo', p) ? '' : seccion(texto, extra);
const cartel = (p) => hay('cromo', p) ? ' lt-cartel' : '';

// ---------------------------------------------------------------- 1 · el carnet
// la foto del pase es la cara de un mono que hace muecas (después cada camionero elige el suyo), y el nivel va en Metroid
const FOTO = '<div class="pase-foto"><span class="pase-inicial">TB</span></div>';
const NIVEL = '<span class="pase-nivel"><span class="pase-nivel-numero">1</span>Novato</span>';
if (!pase.includes(FOTO) || !pase.includes(NIVEL)) throw new Error('el pase cambió: revisar los reemplazos');
const paseMono = pase
  .replace(FOTO, '<div class="pase-foto arc-foto-mono"><div class="masc" data-masc="avatar"><canvas></canvas></div></div>')
  .replace(NIVEL, hay('metroid', 'novato')
    ? `<span class="arc-pase-nivel"><span class="pase-nivel-numero">1</span>${letra('metroid', 'novato', 1)}</span>`
    : NIVEL);
const tel1 = `<figure>
    <div class="tel arc" style="--tono:#b98cff;--tono2:#ff9a5a">
      ${fondo(`<canvas class="arc-globo-grande" data-globo="rgba(255,92,92,.9)" data-tam="320" data-vel=".45"></canvas>${piso()}`)}
      <div class="estado"><span>9:41</span><span>●●● ▮</span></div>
      <div class="pantalla arc-p1">
        <div class="arc-cab">
          <span class="arc-redondo">${glifo('compartir')}</span>
          <div class="arc-alias">${et('Pase de camionero · N.º 0012')}${cromo('tobiass', 'calido', 'arc-nombre')}<span class="arc-sub">Novato · desde 2026</span></div>
          <span class="arc-redondo">${glifo('mira')}</span>
        </div>
        ${paseMono}
        <div class="vidrio arc-espejo arc-marcador" style="--t:#8fdcf7">
          <div>${et('Siguiendo')}${cromo('3', 'frio', 'arc-cifra')}<small>+1 esta semana</small></div><i></i>
          <div>${et('Seguidores')}${cromo('5', 'frio', 'arc-cifra')}<small>+2 esta semana</small></div>
        </div>
        <div class="fila-btn arc-acciones"><button class="btn-uno arc-uno">${glifo('sumar')}Agregar amigos</button><span class="arc-cuadro">${glifo('qr')}</span></div>
      </div>
      ${zocalo}
    </div>
    <figcaption><b>1 · El carnet</b>La foto del pase es la cara del mono, que cada tanto hace una mueca; tocala para que haga otra. El nivel del pase va con la letra de Metroid, al lado de su número.</figcaption>
  </figure>`;

// ---------------------------------------------------------------- 2 · el resumen del marcador, con el gorila en su taller
// el mundo del camionero alrededor del gorila: la radio CB en su estante, con el canal 19 titilando, y una pila de cubiertas
const radio = `<svg class="arc-utileria" viewBox="0 0 44 46" shape-rendering="crispEdges" aria-hidden="true">
  <rect x="0" y="33" width="44" height="3" fill="#6b4426"/><rect x="0" y="33" width="44" height="1" fill="#a0683a"/><rect x="4" y="36" width="3" height="8" fill="#4a2e18"/><rect x="37" y="36" width="3" height="8" fill="#4a2e18"/>
  <rect x="3" y="17" width="32" height="16" rx="2" fill="#1f2433"/><rect x="3" y="17" width="32" height="1" fill="#5a6582"/>
  <rect x="6" y="21" width="15" height="8" fill="#0f3d24"/><g class="arc-canal" fill="#8dffb0"><rect x="8" y="22" width="1" height="6"/><rect x="11" y="22" width="4" height="1"/><rect x="14" y="22" width="1" height="6"/><rect x="11" y="22" width="1" height="3"/><rect x="11" y="24" width="4" height="1"/><rect x="11" y="27" width="4" height="1"/></g>
  <rect x="24" y="22" width="4" height="4" fill="#9aa3b5"/><rect x="24" y="22" width="4" height="1" fill="#d5dbe6"/><rect x="30" y="22" width="3" height="3" fill="#9aa3b5"/><rect x="24" y="28" width="9" height="1" fill="#3a4258"/>
  <rect x="14" y="5" width="1" height="12" fill="#5a6582"/><rect x="13" y="4" width="3" height="2" fill="#c9d1e0"/>
  <rect x="35" y="22" width="2" height="1" fill="#3a4258"/><rect x="37" y="22" width="1" height="5" fill="#3a4258"/><rect x="35" y="26" width="7" height="6" rx="2" fill="#2a3044"/><rect x="35" y="26" width="7" height="1" fill="#5a6582"/></svg>`;
// dos cubiertas acostadas, una sobre otra, y la tercera parada adelante, de frente: con la llanta a la vista se lee goma
const acostada = (x, y) => `<rect x="${x}" y="${y}" width="30" height="9" rx="4" fill="#16181f"/><rect x="${x + 3}" y="${y}" width="24" height="1" fill="#4a5163"/>${[3, 7, 11, 15, 19, 23].map(t => `<rect x="${x + t + 1}" y="${y + 2}" width="1" height="5" fill="#2b2f3b"/>`).join('')}`;
const cubiertas = `<svg class="arc-utileria" viewBox="0 0 44 46" shape-rendering="crispEdges" aria-hidden="true">
  ${acostada(1, 36)}${acostada(3, 27)}
  <circle cx="30" cy="31" r="13" fill="#16181f"/><circle cx="30" cy="31" r="13" fill="none" stroke="#2b2f3b" stroke-width="1.5" stroke-dasharray="2 2"/>
  <circle cx="30" cy="31" r="7" fill="#7d869c"/><circle cx="30" cy="31" r="5" fill="#a9b2c6"/><circle cx="30" cy="31" r="2" fill="#4a5163"/>
  ${[[30, 27], [34, 31], [30, 35], [26, 31]].map(([a, b]) => `<rect x="${a - .5}" y="${b - .5}" width="1" height="1" fill="#3a4152"/>`).join('')}
  <rect x="25" y="25" width="5" height="1" fill="#e6ebf5" opacity=".6"/></svg>`;
const fichaLetra = (c, p, val, nota) => `<div class="vidrio arc-espejo arc-ficha lt-ficha" style="--t:${c}">${letra('cromopixel', p, .21)}${cromo(val, 'frio', 'arc-valor')}<small>${nota}</small></div>`;
const tel2 = `<figure>
    <div class="tel arc" style="--tono:#6fa8ff">
      ${fondo(piso())}
      <div class="estado"><span>9:41</span><span>●●● ▮</span></div><div class="corte"></div>
      <div class="pantalla arc-p2">
        <div class="arc-capsula">${radio}<div class="masc" data-masc="gorila"><canvas></canvas></div>${cubiertas}</div>
        <div class="arc-globo-dice arc-globo-abajo" data-dice="gorila">Llevás 1.260 km. Te faltan 1.240 para Repartidor.</div>
        ${seccion('Resumen')}
        <div class="arc-fichas">
          ${fichaLetra('#ff6ae0', 'nivel', 'Novato', '1 de 7')}
          ${fichaLetra('#5fd8ff', 'kilometros', '1.260', '+120 esta semana')}
          ${fichaLetra('#4ff0cf', 'viajes', '7', 'el último, ayer')}
          ${fichaLetra('#7f9bff', 'repartos', '3', 'el último, el martes')}
        </div>
        ${titulo('logros', 'Logros', '<a>Ver todos</a>')}
        <div class="vidrio arc-espejo arc-vitrina${cartel('logros')}" style="--t:#b98cff">${irrumpe('logros')}<div class="arc-vitrina-fila"><div class="arc-vitrina-piso"></div>
          ${logro('#5fd8ff', 'kilometraje', 'Rey del Asfalto', 3)}
          ${logro('#b98cff', 'nocturnos', 'Repartidor Nocturno', 1)}
          ${logro('#ff6ae0', 'reportes', 'Reportador Estrella', 4)}
        </div></div>
      </div>
      ${zocalo}
    </div>
    <figcaption><b>2 · El resumen del marcador</b>El gorila en su taller, con la radio CB y las cubiertas. Cada ficha lleva su nombre en cromo pixel arriba de la cifra, y LOGROS irrumpe en cromo sobre la vitrina. Las barras de los logros son de HUD.</figcaption>
  </figure>`;

// ---------------------------------------------------------------- 3 · completar, nivel y metas
const tel3 = `<figure>
    <div class="tel arc" style="--tono:#ffd27a">
      ${fondo(`<canvas class="arc-globo-chico" data-globo="rgba(80,230,150,.9)" data-tam="150" data-vel="-.6"></canvas>${piso()}`)}
      <div class="estado"><span>9:41</span><span>●●● ▮</span></div><div class="corte"></div>
      <div class="pantalla arc-p3">
        <div class="vidrio arc-espejo arc-completar" style="--t:#4ff0cf"><div class="masc" data-masc="mono"><canvas></canvas></div><div><b>¡Completá tu perfil!</b><p data-dice="mono">Te falta la fecha de nacimiento y la nacionalidad.</p><button class="btn-uno arc-uno arc-uno-chico">Continuar</button></div></div>
        <div class="vidrio arc-espejo arc-nivel lt-pegado" style="--t:#ffd27a">
          <div class="arc-nivel-arriba">
            <div class="lt-anillo-pegado">${letra('1up', 'nivel', 2, 'lt-sobre')}<div class="arc-anillo"><svg viewBox="0 0 100 100"><defs><linearGradient id="anillo-oro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset=".48" stop-color="#ffd27a"/><stop offset=".52" stop-color="#9a6a2a"/><stop offset="1" stop-color="#ffe2a0"/></linearGradient></defs>
              <circle cx="50" cy="50" r="44" class="pista"/><circle cx="50" cy="50" r="44" class="arco" stroke-dasharray="138 277"/></svg>
              <div class="arc-anillo-centro">${cromo('1', 'calido', 'arc-nivel-num')}</div></div></div>
            <div class="arc-nivel-datos">${et('Próximo nivel')}${letra('metroid', 'repartidor', .9)}<div class="arc-nivel-cifra"><strong>1.260</strong> / 2.500 km</div><div class="arc-nivel-falta">Faltan 1.240 km</div></div>
          </div>
          <div class="arc-nivel-pie"><div class="arc-nivel-pie-cab"><span>Metas del nivel</span><b>5 de 10</b></div>${tramos(5, 10)}</div>
        </div>
        ${titulo('metas', 'Metas')}
        <div class="vidrio arc-espejo arc-metas${cartel('metas')}" style="--t:#5fd8ff">${irrumpe('metas')}
          ${meta('#5fd8ff', 'velocimetro', 'Kilómetros', 'Meta 6 · 250 km', 100, 250, 4)}
          ${meta('#4ff0cf', 'bandera', 'Viajes', '10 viajes cerrados', 7, 10, 7)}
          ${meta('#7f9bff', 'mapa', 'Repartos', '5 repartos de 3 paradas', 1, 5, 2)}
        </div>
      </div>
      ${zocalo}
    </div>
    <figcaption><b>3 · Completar, nivel y metas</b>NIVEL vuela sobre el anillo como una pegatina y REPARTIDOR va en Metroid. METAS irrumpe en cromo. La barra del nivel y las de las metas son barras de vida de HUD: marco de metal y segmentos con su brillo arriba.</figcaption>
  </figure>`;

const html = pagina({ titulo: 'Perfil arcade', h1: 'El perfil arcade, tercera vuelta con barras de HUD',
  p: 'La tercera vuelta tal como estaba: Metroid en el carnet y en el próximo nivel, la pegatina del +1UP para NIVEL, el cromo pixel en las fichas del resumen y el cromo que irrumpe una sola vez en el medio de cada pantalla. Lo único nuevo son las barras: de HUD, con marco de metal y segmentos gruesos, como las barras de vida de un juego.',
  cuerpo: `  ${tel1}\n  ${tel2}\n  ${tel3}`,
  css: readFileSync(new URL('letras.css', aca), 'utf8') + readFileSync(new URL('tercera.css', aca), 'utf8') + readFileSync(new URL('barras.css', aca), 'utf8') });
writeFileSync(new URL('index.html', aca), html);
console.log('index.html', html.length);
