// Arma index.html: las pantallas de hoy (los bocetos aprobados de perfil-juegos y del rebranding)
// con las mascotas puestas donde Duolingo pone a su personaje. node armar.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';

const aca = new URL('.', import.meta.url);
const pj = readFileSync(new URL('../prototipo-perfil-juegos/bocetos.html', aca), 'utf8');

// las fuentes, al lado de la página (así viajan con el artifact)
mkdirSync(new URL('fonts', aca), { recursive: true });
const raizFuentes = new URL('../../../src/TruckNavigator.Api/wwwroot/fonts/', aca);
for (const f of ['inter/InterVariable.woff2', 'space-mono/space-mono-400-latin.woff2', 'space-mono/space-mono-700-latin.woff2'])
  copyFileSync(new URL(f, raizFuentes), new URL('fonts/' + f.split('/')[1], aca));

let estilo = pj.slice(pj.indexOf('<style>') + 7, pj.indexOf('</style>'));
estilo = estilo.replace(/@font-face \{ font-family: 'Nunito';[^\n]*\n/, '')
  .replace(/url\('\.\.\/\.\.\/\.\.\/src\/TruckNavigator\.Api\/wwwroot\/fonts\/[a-z-]+\/([^']+)'\)/g, "url('fonts/$1')");
const defs = pj.slice(pj.indexOf('<svg width="0"'), pj.indexOf('<header class="lienzo">'));

const figura = (marca) => { const i = pj.indexOf(marca); return pj.slice(pj.lastIndexOf('<figure>', i), pj.indexOf('</figure>', i) + 9); };
const zocalo = (on) => { const z = pj.match(/<div class="zocalo-barra">.*?<\/div>/)[0].replace(/class="ic on"/g, 'class="ic "');
  return z.replace(`class="ic "><svg><use href="#z-${on}"`, `class="ic on"><svg><use href="#z-${on}"`); };
const pie = (fig, txt) => fig.replace(/<figcaption[\s\S]*?<\/figcaption>/, `<figcaption>${txt}</figcaption>`);

// la mascota en la pantalla: el lienzo y su globo
const mascota = (id, clase, globo) => `<div class="masc ${clase}" data-masc="${id}"><canvas></canvas></div>` + (globo ? `<div class="dice ${clase}-dice" data-dice="${id}">${globo}</div>` : '');

// 1 · Perfil: la tarjeta de completar con el mono, que es el lugar reservado
let perfil = figura('vidrio completar')
  .replace('<div class="vidrio completar"><img src="img/mono-mapa.webp" alt="">',
    `<div class="vidrio completar con-masc">${mascota('mono', 'en-completar')}`)
  .replace('<p>Te falta la fecha de nacimiento y la nacionalidad.</p>', '<p data-dice="mono">Te falta la fecha de nacimiento y la nacionalidad.</p>');
perfil = pie(perfil, '<b>Perfil</b>El mono, el anfitrión, vive en la tarjeta de completar el perfil, que ya tenía su lugar reservado: asoma por arriba del vidrio y es él quien pide lo que falta, con la boca en cada palabra. Cuando completás el dato, festeja y la tarjeta se va.');

// 2 · Mis camiones: el gorila mecánico arriba, a lo Duolingo, con su globo
const camiones = `<figure>
    <div class="tel">
      <div class="fondo" style="--op:.3"><svg viewBox="0 0 360 780" preserveAspectRatio="xMidYMid slice"><use href="#red"/></svg></div>
      <div class="estado"><span>9:41</span><span>●●● ▮</span></div>
      <div class="pantalla" style="padding-bottom:76px;gap:10px">
        <div class="cabecera"><div class="volver"></div><h2>Mis camiones</h2></div>
        <div class="fila-masc">${mascota('gorila2', 'en-camiones', 'Revisé el Scania: 4,2 m de alto. Si un puente es más bajo, la ruta lo esquiva.')}</div>
        <div class="vidrio" style="padding:12px 14px;--acento:var(--cian);box-shadow:0 0 0 1.5px rgba(50,204,254,.45), 0 0 30px -10px var(--accion)">
          <div style="display:flex;justify-content:space-between;align-items:center"><span class="activo">MANEJANDO</span><span style="font-family:'Space Mono',monospace;font-size:13px;color:var(--ink-2);letter-spacing:.12em">AE 123 KD</span></div>
          <img class="foto reflejo" src="img/camion-semi.webp" alt="" style="width:196px;margin:2px auto 0">
          <div style="margin-top:8px;font-size:19px;font-weight:700">Scania R450 <span style="font-size:13px;color:var(--ink-2);font-weight:500">· Semirremolque</span></div>
          <div class="medidas"><div><b>4,2</b><small>alto</small></div><div><b>2,55</b><small>ancho</small></div><div><b>18</b><small>largo</small></div><div><b>40 t</b><small>peso</small></div></div>
        </div>
        <div class="vidrio">
          <div class="fila"><img class="mini" src="img/camion-liviano.webp" style="--c:#19d3ff" alt=""><div class="txt"><b>Iveco Daily</b><small>Liviano · 3,2 m · 7,5 t · AB 456 CD</small></div><div class="chev"></div></div>
          <div class="fila"><img class="mini" src="img/camion-pesado.webp" style="--c:#b45cff" alt=""><div class="txt"><b>Mercedes Atego</b><small>Pesado · 3,8 m · 18 t · AC 789 EF</small></div><div class="chev"></div></div>
        </div>
      </div>
      ${zocalo('mas')}
    </div>
    <figcaption><b>Mis camiones</b>El gorila mecánico recibe arriba, como el búho en las lecciones: el busto a la izquierda y el globo de vidrio a la derecha. Habla del camión que manejás con sus medidas reales, y cambia de frase al elegir otro. Tocalo y hace una mueca.</figcaption>
  </figure>`;

// 3 · Juegos: el mandril en la cabecera, donde estaba el mono, y su globo en el vidrio
let juegos = figura('class="jg-cab"')
  .replace(/<div class="vidrio globo-v">[^<]*<\/div>/, '<div class="vidrio globo-v" data-dice="mandril">¿Duelo? Dale, a ver quién sabe más.</div>')
  .replace(/<img class="jg-logro"[^>]*>/, mascota('mandril', 'en-juegos'));
juegos = pie(juegos, '<b>Juegos</b>El mandril, el de competir, ocupa la cabecera: el globo de vidrio es suyo y cambia de frase (duelos, la liga, la trivia). Las cuatro tarjetas quedan como están; el mono sigue en la de la trivia porque es su dibujo.');

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mascotas en pantallas</title>
<style>${estilo}
/* ===== las mascotas en las pantallas ===== */
.masc canvas { display: block; image-rendering: pixelated; image-rendering: crisp-edges; cursor: pointer; }
.completar.con-masc { overflow: visible; }
.en-completar { flex: none; margin: -30px -6px -14px -8px; filter: drop-shadow(0 8px 12px rgba(0,0,0,.6)); }
.fila-masc { display: flex; align-items: center; gap: 4px; margin: -4px 0 -6px; }
.en-camiones { flex: none; margin-left: -6px; filter: drop-shadow(0 8px 12px rgba(0,0,0,.6)); }
.dice { position: relative; padding: 11px 13px; border-radius: 16px; font-size: 14px; font-weight: 600; line-height: 1.32;
  background: var(--vidrio); border: 1px solid var(--filo); backdrop-filter: blur(16px); box-shadow: 0 14px 30px -14px rgba(0,0,0,.8), inset 0 1px 0 var(--filo); }
.dice::before { content: ""; position: absolute; left: -7px; top: 50%; width: 12px; height: 12px; margin-top: -6px; transform: rotate(45deg);
  background: inherit; border-left: 1px solid var(--filo); border-bottom: 1px solid var(--filo); }
.en-juegos { position: absolute; right: 4px; top: 30px; z-index: 2; filter: drop-shadow(0 14px 16px rgba(0,0,0,.6)) drop-shadow(0 0 20px rgba(180,92,255,.3)); }
.jg-cab .globo-v { width: 196px; }
.jg-cab .globo-v::after { content: ""; position: absolute; right: -7px; top: 50%; width: 12px; height: 12px; margin-top: -6px; transform: rotate(45deg);
  background: rgba(16,25,32,.9); border-right: 1px solid var(--filo); border-top: 1px solid var(--filo); }
[data-dice] { transition: opacity .18s; }
[data-dice].cambia { opacity: 0; }
.modos { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 16px; font-size: 13px; color: var(--ink-2); }
.modos button { font: 600 13px Inter, system-ui; color: var(--ink); background: var(--tenue); border: 1px solid var(--filo); border-radius: 99px; padding: 7px 14px; cursor: pointer; }
.modos button.on { border-color: var(--accion); color: var(--accion); box-shadow: 0 0 12px -4px var(--accion); }
@media (max-width: 420px) { .grilla { padding: 16px; } .tel { transform: scale(.9); transform-origin: top center; margin-bottom: -78px; } }
</style>
</head>
<body>
${defs}
<header class="lienzo">
  <h1>Las mascotas en las pantallas de hoy</h1>
  <p>Las tres pantallas como están hoy (los bocetos aprobados del perfil, de Mis camiones y de Juegos), con las mascotas donde Duolingo pone a su personaje: al lado de lo que piden, hablando con un globo y reaccionando. Cada una en su terreno: el mono pide, el gorila cuida el camión y el nivel, el mandril desafía. Están vivas: hablan, parpadean y de vez en cuando hacen una mueca; tocá una para que reaccione. Nunca en el GPS.</p>
  <div class="modos" id="modos">Reposo: <button data-modo="cabeceo" class="on">A · Cabeceo</button><button data-modo="respiro">B · Respiro</button><button data-modo="quieta">C · Quieta</button></div>
</header>
<main class="grilla">
  ${perfil}
  ${camiones}
  ${juegos}
</main>
<script type="module">
${readFileSync(new URL('vivas.js', aca), 'utf8')}
</script>
</body>
</html>
`;
writeFileSync(new URL('index.html', aca), html);
console.log('index.html', html.length);
