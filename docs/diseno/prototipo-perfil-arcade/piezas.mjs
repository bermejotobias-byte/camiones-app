// Las piezas del perfil arcade que comparten las dos páginas (index.html y letras.html): el estilo y los glifos del
// boceto aprobado de perfil-juegos, el pase, el zócalo, el fondo con la sala del hangar y los ayudantes de marcado.
import { readFileSync, writeFileSync } from 'node:fs';

export const aca = new URL('.', import.meta.url);
export const pj = readFileSync(new URL('../prototipo-perfil-juegos/bocetos.html', aca), 'utf8');
export let estilo = pj.slice(pj.indexOf('<style>') + 7, pj.indexOf('</style>'));
estilo = estilo.replace(/@font-face \{ font-family: 'Nunito';[^\n]*\n/, '')
  .replace(/url\('\.\.\/\.\.\/\.\.\/src\/TruckNavigator\.Api\/wwwroot\/fonts\/[a-z-]+\/([^']+)'\)/g, "url('fonts/$1')");
export const defs = pj.slice(pj.indexOf('<svg width="0"'), pj.indexOf('<header class="lienzo">'));
export const pase = pj.slice(pj.indexOf('<div class="pase-en-tel">'), pj.indexOf('<div class="vidrio social">'));
export const zocalo = pj.match(/<div class="zocalo-barra">.*?<\/div>/)[0].replace(/class="ic on"/g, 'class="ic "')
  .replace('class="ic "><svg><use href="#z-perfil"', 'class="ic on"><svg><use href="#z-perfil"');

// las dos letras de título: el cromo cálido (sólo el alias y el número del nivel) y el cromo frío (las cifras)
export const cromo = (t, tono, clase = '') => `<span class="cr cr-${tono} ${clase}">${t}</span>`;
// la etiqueta techno: chica, espaciada, del tono de su pieza
export const et = (t) => `<span class="tec">${t}</span>`;
// el título de sección: la etiqueta, un filo que se apaga y dos bloques y un punto, apenas
export const seccion = (t, extra = '') => `<div class="arc-sec">${et(t)}<span class="arc-filo"></span><span class="arc-marca"><i></i><i></i><b></b></span>${extra}</div>`;
export const tramos = (n, de) => `<div class="arc-tramos">${Array.from({ length: de }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;
export const fondo = (extra) => `<div class="fondo arc-fondo"></div><div class="arc-estrellas" data-estrellas="22"></div>${sala}${extra}<div class="arc-vineta"></div>`;
export const piso = () => `<div class="arc-piso"><div class="arc-piso-plano"><div class="arc-piso-grilla"></div></div></div>`;
// la sala del hangar, como la pantalla de título de un juego de los 90: una cercha arriba, dos caños en los bordes y el
// resplandor del piso. Todo en los márgenes y en la cabecera, nunca detrás de una tarjeta, para que nada asome cortado.
export const sala = (() => {
  const r = [], az = '#0d1f52', luz = '#2b55b8', brillo = '#4d7fe6';
  // la cercha: dos vigas y sus diagonales, con remaches
  r.push(`<rect x="0" y="40" width="360" height="3" fill="${az}"/><rect x="0" y="40" width="360" height="1" fill="${luz}"/><rect x="0" y="58" width="360" height="3" fill="${az}"/><rect x="0" y="58" width="360" height="1" fill="${luz}"/>`);
  for (let x = 0; x < 360; x += 30) r.push(`<path d="M${x} 43 L${x + 15} 58 L${x + 30} 43" stroke="${az}" stroke-width="2" fill="none"/><rect x="${x - 1}" y="39" width="3" height="3" fill="${brillo}"/>`);
  // los caños de los bordes, con abrazaderas cada tanto y una luz de un píxel
  for (const x0 of [3, 351]) {
    r.push(`<rect x="${x0}" y="61" width="6" height="660" fill="${az}"/><rect x="${x0 + 1}" y="61" width="1" height="660" fill="${luz}"/>`);
    for (let y = 130; y < 700; y += 140) r.push(`<rect x="${x0 - 2}" y="${y}" width="10" height="5" fill="#152c6e"/><rect x="${x0 - 2}" y="${y}" width="10" height="1" fill="${brillo}"/><rect x="${x0 + 2}" y="${y + 2}" width="2" height="1" fill="${y % 280 ? '#5effe0' : '#cfa2ff'}"/>`);
  }
  return `<svg class="arc-sala" viewBox="0 0 360 780" preserveAspectRatio="none" shape-rendering="crispEdges">${r.join('')}</svg><div class="arc-resplandor"></div>`;
})();
// las dos pantallas de tubo que flanquean al gorila, como los monitores verdes alrededor de la cápsula
export const monitor = (lado) => `<svg class="arc-monitor" viewBox="0 0 40 46" shape-rendering="crispEdges"${lado ? ' style="transform:scaleX(-1)"' : ''}>
  <rect x="2" y="2" width="36" height="28" rx="3" fill="#13286a"/><rect x="2" y="2" width="36" height="1" fill="#4d7fe6"/>
  <rect x="6" y="6" width="28" height="20" fill="#0f3d24"/><rect x="6" y="6" width="28" height="20" fill="url(#arc-tubo)"/>
  <rect x="9" y="10" width="16" height="2" fill="#8dffb0"/><rect x="9" y="14" width="21" height="2" fill="#5ee88a"/><rect x="9" y="18" width="12" height="2" fill="#5ee88a"/><rect class="arc-cursor" x="23" y="18" width="3" height="2" fill="#c8ffd8"/>
  <rect x="16" y="30" width="8" height="5" fill="#0d1f52"/><rect x="8" y="35" width="24" height="5" rx="1" fill="#152c6e"/><rect x="8" y="35" width="24" height="1" fill="#4d7fe6"/>
  <rect x="36" y="20" width="4" height="3" fill="#2b55b8"/></svg>`;
export const glifo = (g) => `<svg viewBox="0 0 24 24"><use href="#g-${g}"/></svg>`;
export const teja = (c, g) => `<span class="arc-teja" style="--c:${c}">${glifo(g)}</span>`;

export const ficha = (c, g, nombre, val, nota) => `<div class="vidrio arc-espejo arc-ficha" style="--t:${c}">${teja(c, g)}<div>${et(nombre)}${cromo(val, 'frio', 'arc-valor')}<small>${nota}</small></div></div>`;
export const logro = (c, img, nombre, n) => `<div class="arc-logro" style="--c:${c}"><img src="img/${img}.webp" alt=""><small>${nombre}</small>${tramos(n, 5)}</div>`;
export const meta = (c, g, nombre, sub, n, de, seg) => `<div class="arc-meta" style="--c:${c}">${teja(c, g)}<div class="arc-meta-txt"><div class="arc-meta-fila"><b>${nombre}</b><span><strong>${n}</strong> / ${de}</span></div><small>${sub}</small>${tramos(seg, 10)}</div></div>`;

// el tamaño de cada palabra, leído del PNG (ancho y alto están en el IHDR)
export const medida = (estilo, palabra) => { const b = readFileSync(new URL(`img/letras/${estilo}/${palabra}.png`, aca)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
export const TEXTO = { repartidor: 'Repartidor', kilometros: 'Kilómetros', viajes: 'Viajes', repartos: 'Repartos', nivel: 'Nivel', novato: 'Novato', metas: 'Metas', resumen: 'Resumen', logros: 'Logros' };
// una palabra: las de pixel art van a escala entera de su grilla (x1,5 en una pantalla de densidad 2 son 3 píxeles parejos);
// las de cromo, a la altura pedida con el mismo factor para todas las de su hoja, así comparten la altura de letra
export const PIXEL = new Set(['1up', 'metroid']);
export const letra = (estilo, palabra, escala, clase = '') => {
  const [w, h] = medida(estilo, palabra);
  return `<img class="lt lt-${estilo} ${clase}" src="img/letras/${estilo}/${palabra}.png" width="${Math.round(w * escala)}" height="${Math.round(h * escala)}" alt="${TEXTO[palabra]}"${PIXEL.has(estilo) ? ' data-pixel' : ''}>`;
};
// los destellos del cromo: una estrella de cuatro puntas que respira lento, en lugares fijos
export const destello = (x, y, t, d = 0) => `<i class="lt-destello" style="left:${x}%;top:${y}%;--t:${t}px;animation-delay:${d}s"></i>`;

// la página entera: el estilo base, arcade.css, lo propio de la página y el script de los fondos y las mascotas
export const pagina = ({ titulo, h1, p, paleta = '', cuerpo, css = '', cabeza = '' }) => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo}</title>
${cabeza}
<style>${estilo}
${readFileSync(new URL('arcade.css', aca), 'utf8')}
${css}
</style>
</head>
<body>
${defs}
<header class="lienzo">
  <h1>${h1}</h1>
  <p>${p}</p>
  ${paleta}
</header>
<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="arc-tubo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3dff8a" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs></svg>
<main class="grilla">
${cuerpo}
</main>
<script type="module">
${readFileSync(new URL('arcade.js', aca), 'utf8')}
</script>
</body>
</html>
`;
