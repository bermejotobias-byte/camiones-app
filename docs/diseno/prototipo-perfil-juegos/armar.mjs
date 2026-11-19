// Arma bocetos.html: el perfil y Juegos con la línea del rebranding (19/11/2026).
// Toma las piezas de verdad para no dibujarlas de memoria: el CSS y las definiciones del boceto
// del rebranding, el CSS del pase de app.css y el frente del pase de pase.js, tal cual.
//   node docs/diseno/prototipo-perfil-juegos/armar.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const aca = dirname(fileURLToPath(import.meta.url));
const raiz = join(aca, '..', '..', '..');
const web = join(raiz, 'src', 'TruckNavigator.Api', 'wwwroot');

const { pase } = await import(pathToFileURL(join(web, 'js', 'social', 'pase.js')).href);

const rebranding = readFileSync(join(aca, '..', 'prototipo-rebranding', 'bocetos.html'), 'utf8');
const estiloBase = rebranding.slice(rebranding.indexOf('<style>') + 7, rebranding.indexOf('</style>'))
  .replaceAll("url('../../../src", "url('../../../src");
const definiciones = rebranding.slice(rebranding.indexOf('<svg width="0"'), rebranding.indexOf('</svg>', rebranding.indexOf('z-mas')) + 6);

const appCss = readFileSync(join(web, 'app.css'), 'utf8').split('\n');
const desde = appCss.findIndex((l) => l.startsWith('.pase {'));
const hasta = appCss.findIndex((l, i) => i > desde && l.startsWith('/* --- el pase: reducir movimiento'));
const estiloPase = appCss.slice(desde, hasta).join('\n');

const perfil = {
  alias: 'tobiass', nombreAMostrar: 'Tobías Bermejo', nivel: 1, nivelNombre: 'Novato', desde: 2026,
  numeroDeSocio: '0012', siguiendo: 3, seguidores: 5, viajes: 7, logros: 6, kilometros: 1260, esVos: true,
  camion: { nombre: 'Mercedes Atego 1726', patente: 'AB 123 CD' }
};

// El pase de hoy, entero, y su frente suelto para la figura de las caras.
const paseEntero = pase(perfil);
const frente = paseEntero.slice(paseEntero.indexOf('<div class="pase-cara pase-frente">'), paseEntero.indexOf('<div class="pase-cara pase-dorso">'));
const variables = paseEntero.match(/<div class="pase" style="([^"]+)"/)[1];

const CAMIONES = {
  liviano: { img: 'img/camion-liviano.webp', color: '#19d3ff', nombre: 'Liviano', ancho: 150 },
  pesado: { img: 'img/camion-pesado.webp', color: '#b45cff', nombre: 'Pesado', ancho: 178 },
  semi: { img: 'img/camion-semi.webp', color: '#5c7cff', nombre: 'Semirremolque', ancho: 214 }
};

const mrz = 'ARG&lt;&lt;TOBIASS&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;\n0012&lt;&lt;NOVATO&lt;&lt;2026&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;';

/** El dorso nuevo: el camión elegido en su vitrina, arriba; abajo, lo de siempre en menos lugar. */
function dorso(tipo, nombre, { patente = 'AB 123 CD' } = {}) {
  const c = tipo ? CAMIONES[tipo] : null;
  const vitrina = c
    ? `<span class="pd-tipo"><i></i>${c.nombre}</span>
       <img class="pd-foto" src="${c.img}" alt="" style="width:${c.ancho}px">`
    : `<img class="pd-foto pd-sombra" src="img/camion-liviano.webp" alt="" style="width:150px">
       <span class="pd-falta">Elegí tu camión en<br>Datos de la cuenta</span>`;

  return `
    <div class="pase-cara pase-dorso pd" style="--c:${c?.color ?? '#5f7486'}">
      <div class="pase-ranura"></div>
      <div class="pd-vitrina">${vitrina}</div>
      <div class="pd-camion"><b>${nombre}</b>${patente ? `<span class="pase-mono">${patente}</span>` : ''}</div>
      <div class="pd-cifras">
        <div><b>3</b><span>SIGUE</span></div><div><b>5</b><span>SEGUIDORES</span></div>
        <div><b>7</b><span>VIAJES</span></div><div><b>6</b><span>LOGROS</span></div>
      </div>
      <div class="pd-km"><span>KILÓMETROS</span><b>1.260</b></div>
      <p class="pase-mrz" aria-hidden="true">${mrz}</p>
    </div>`;
}

const zocalo = (activo) => `
  <div class="zocalo-barra">${['gps', 'juegos', 'perfil', 'chat', 'mas']
    .map((z) => `<span class="ic ${z === activo ? 'on' : ''}"><svg><use href="#z-${z}"/></svg></span>`).join('')}</div>`;

const fondo = (op = 0.55) => `<div class="fondo" style="--op:${op}"><svg viewBox="0 0 360 780" preserveAspectRatio="xMidYMid slice"><use href="#red"/></svg></div>`;
const estado = '<div class="estado"><span>9:41</span><span>●●● ▮</span></div>';
const g = (id) => `<svg viewBox="0 0 24 24"><use href="#g-${id}"/></svg>`;
const teja = (id, color, chica = true) => `<span class="teja ${chica ? 'chica' : ''}" style="--c:${color}">${g(id)}</span>`;

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Perfil y Juegos: bocetos</title>
<style>
@font-face { font-family: 'Nunito'; src: url('../../../src/TruckNavigator.Api/wwwroot/fonts/nunito/nunito-latin.woff2') format('woff2'); font-weight: 200 1000; }
@font-face { font-family: 'Space Mono'; src: url('../../../src/TruckNavigator.Api/wwwroot/fonts/space-mono/space-mono-400-latin.woff2') format('woff2'); font-weight: 400; }
@font-face { font-family: 'Space Mono'; src: url('../../../src/TruckNavigator.Api/wwwroot/fonts/space-mono/space-mono-700-latin.woff2') format('woff2'); font-weight: 700; }
${estiloBase}
:root { --ui: 'Nunito', system-ui, sans-serif; }

/* ===== el pase de hoy, copiado de app.css ===== */
${estiloPase}
.pase-colgado, .pase-frente::after { animation: none !important; }
.pase-frente::after { display: none; }

/* ===== lo nuevo ===== */
.tel .pantalla { overflow: hidden; }
.tel .pantalla.sin-gap { gap: 12px; }
.corte { position: absolute; left: 0; right: 0; top: 30px; height: 18px; z-index: 6; background: linear-gradient(var(--noche), transparent); }

/* el zócalo, de vuelta a su tamaño: barra de borde a borde, 64 px, con la línea de luz arriba */
.zocalo-barra { position: absolute; left: 0; right: 0; bottom: 0; height: 64px; z-index: 6; display: flex; justify-content: space-around; align-items: center; padding: 0 6px;
  background: rgba(10,18,26,.82); border-top: 1px solid var(--filo); backdrop-filter: blur(16px) saturate(150%); }
.zocalo-barra::before { content: ""; position: absolute; left: 28px; right: 28px; top: -1px; height: 1.5px;
  background: linear-gradient(90deg, transparent, var(--accion) 26%, var(--luz) 50%, var(--accion) 74%, transparent); filter: drop-shadow(0 0 4px var(--accion)); opacity: .6; }
.zocalo-barra .ic { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; }
.zocalo-barra .ic.on { background: rgba(50,204,254,.12); box-shadow: 0 0 0 1.5px rgba(50,204,254,.55) inset, 0 0 18px -4px var(--accion); }
.zocalo-barra svg { width: 30px; height: 30px; }

/* cabecera del perfil */
.cab-perfil { display: flex; align-items: center; gap: 10px; }
.cab-perfil h2 { flex: 1; margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -.02em; }
.redondo { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--vidrio); border: 1px solid var(--filo); backdrop-filter: blur(16px); }
.redondo svg { width: 20px; height: 20px; fill: var(--ink); }
.pase-en-tel { margin: -6px auto -4px; transform: scale(.92); transform-origin: top center; height: 418px; }

.social { display: grid; grid-template-columns: 1fr 1px 1fr; align-items: center; padding: 10px 0; }
.social i { height: 34px; background: var(--filo); }
.social div { text-align: center; }
.social b { display: block; font-size: 22px; font-weight: 800; }
.social small { font-size: 12px; color: var(--ink-2); }
.fila-btn { display: flex; gap: 10px; }
.fila-btn .btn-dos { display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--accion); }
.fila-btn .btn-dos svg { width: 20px; height: 20px; fill: var(--accion); }
.cuadro { width: 52px; height: 52px; flex: none; border-radius: 14px; display: grid; place-items: center; background: var(--tenue); border: 1px solid var(--filo); }
.cuadro svg { width: 22px; height: 22px; fill: var(--ink); }

.titulo-sec { display: flex; align-items: center; justify-content: space-between; margin-top: 2px; }
.titulo-sec a { font-size: 12px; font-weight: 700; color: var(--accion); letter-spacing: .06em; }

/* el resumen: cuatro vidrios con su teja de color */
.resumen { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.res { padding: 12px; display: flex; align-items: center; gap: 10px; --acento: var(--c); }
.res small { display: block; font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--ink-2); font-weight: 700; }
.res b { display: block; font-size: 19px; font-weight: 800; margin-top: 1px; }

/* logros en vitrina, con el reflejo */
.logros { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 12px 8px 10px; }
.logro { text-align: center; }
.logro img { width: 84px; height: 84px; display: block; margin: 0 auto; filter: drop-shadow(0 8px 12px rgba(0,0,0,.6));
  -webkit-box-reflect: below -2px linear-gradient(transparent 70%, rgba(255,255,255,.25)); }
.logro small { display: block; margin-top: 14px; font-size: 11.5px; font-weight: 600; color: var(--ink-2); line-height: 1.25; }
.logro .barrita { height: 4px; border-radius: 2px; background: rgba(255,255,255,.1); margin: 6px 10px 0; overflow: hidden; }
.logro .barrita i { display: block; height: 100%; background: var(--c); box-shadow: 0 0 8px var(--c); }

.amigos-vacio { display: flex; align-items: center; gap: 12px; padding: 12px 14px; }
.amigos-vacio .caras { display: flex; }
.amigos-vacio .caras span { width: 34px; height: 34px; border-radius: 50%; margin-left: -8px; border: 2px solid #0b1520; display: grid; place-items: center; font-size: 13px; font-weight: 700;
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--c) 80%, #fff), color-mix(in srgb, var(--c) 40%, #000)); }
.amigos-vacio .caras span:first-child { margin-left: 0; }
.amigos-vacio p { margin: 0; font-size: 13.5px; color: var(--ink-2); line-height: 1.35; flex: 1; }

/* completá tu perfil */
.completar { display: flex; gap: 10px; align-items: center; padding: 14px; --acento: var(--aqua); }
.completar img { width: 92px; flex: none; margin: -8px -4px -14px -6px; filter: drop-shadow(0 8px 12px rgba(0,0,0,.6)); }
.completar b { display: block; font-size: 17px; font-weight: 700; }
.completar p { margin: 3px 0 10px; font-size: 13px; color: var(--ink-2); line-height: 1.35; }
.completar .btn-uno { height: 42px; font-size: 15px; }

/* el nivel, con la barra de cromo */
.nivel { padding: 14px; --acento: var(--violeta); }
.nivel-cab { display: flex; align-items: center; gap: 10px; }
.nivel-cab .num { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-weight: 800; font-size: 18px;
  background: linear-gradient(180deg, #ffffff 0%, #d7ecf8 42%, #6d8aa4 50%, #a9c6dc 62%, #f2fbff 100%); color: #10202e; box-shadow: 0 0 16px -2px rgba(180,92,255,.7); }
.nivel-cab b { display: block; font-size: 17px; font-weight: 700; }
.nivel-cab small { font-size: 12.5px; color: var(--ink-2); }
.cromo-pie { display: flex; justify-content: space-between; margin-top: 12px; font-size: 12px; color: var(--ink-2); font-weight: 600; }
.cromo-pie b { color: var(--ink); }
.cromo-barra { position: relative; height: 18px; border-radius: 9px; margin-top: 6px; background: rgba(0,0,0,.35); border: 1px solid var(--filo); overflow: hidden; }
.cromo-barra i { position: absolute; inset: 0 auto 0 0; border-radius: 11px;
  background: linear-gradient(180deg, #ffffff 0%, #d7ecf8 30%, #7d98b2 52%, #b8d3e8 68%, #f2fbff 100%); box-shadow: 0 0 14px rgba(143,220,247,.6); }
.cromo-barra span { position: absolute; inset: 0; display: grid; place-items: center; font-size: 12px; font-weight: 800; color: var(--ink); text-shadow: 0 1px 2px #000; }

/* metas */
.metas { padding: 4px 0; }
.meta { display: flex; align-items: center; gap: 12px; padding: 10px 14px; }
.meta + .meta { border-top: 1px solid rgba(255,255,255,.08); }
.meta .txt { flex: 1; min-width: 0; }
.meta .txt b { display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; }
.meta .txt b em { font-style: normal; font-size: 12px; color: var(--ink-2); font-weight: 600; }
.barra-neon { position: relative; height: 16px; border-radius: 8px; margin-top: 6px; background: rgba(0,0,0,.35); border: 1px solid rgba(255,255,255,.08); overflow: hidden; }
.barra-neon i { position: absolute; inset: 0 auto 0 0; border-radius: 8px; background: linear-gradient(180deg, color-mix(in srgb, var(--c) 70%, #fff), var(--c)); box-shadow: 0 0 10px var(--c); }
.barra-neon span { position: absolute; inset: 0; display: grid; place-items: center; font-size: 10.5px; font-weight: 800; text-shadow: 0 1px 2px #000; }

/* datos de la cuenta */
.form { padding: 14px; display: flex; flex-direction: column; gap: 12px; --acento: var(--indigo); }
.form .dos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form .campo .input { height: 46px; font-size: 15px; }
.exhibir { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.exhibir div { border-radius: 14px; padding: 8px 4px 6px; text-align: center; background: rgba(0,0,0,.28); border: 1px solid var(--filo); }
.exhibir div.on { border-color: var(--accion); box-shadow: 0 0 0 3px rgba(50,204,254,.16), 0 0 18px -4px var(--accion); }
.exhibir img { height: 38px; width: 100%; object-fit: contain; filter: drop-shadow(0 4px 6px rgba(0,0,0,.6)); }
.exhibir small { display: block; font-size: 11px; font-weight: 600; margin-top: 4px; color: var(--ink-2); }
.exhibir div.on small { color: var(--ink); }
.caras-avatar { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; }
.caras-avatar span { aspect-ratio: 1; border-radius: 10px; display: grid; place-items: center; font-size: 17px; background: rgba(0,0,0,.28); border: 1px solid var(--filo); }
.caras-avatar span.on { border-color: var(--accion); box-shadow: 0 0 12px -2px var(--accion); }
.cuenta-pie { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; color: var(--ink-2); padding: 0 4px; }
.verif { color: var(--ok); font-weight: 600; }

/* nivel: el anillo y los diez tramos */
.nv { padding: 16px; --acento: var(--violeta); }
.nv-arriba { position: relative; display: flex; align-items: center; gap: 16px; }
.anillo { width: 104px; height: 104px; flex: none; transform: rotate(-90deg); }
.anillo .pista { fill: none; stroke: rgba(255,255,255,.08); stroke-width: 8; }
.anillo .arco { fill: none; stroke: url(#anillo-g); stroke-width: 8; stroke-linecap: round; filter: drop-shadow(0 0 4px rgba(25,211,255,.6)); }
.anillo-centro { position: absolute; left: 0; top: 0; width: 104px; height: 104px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.anillo-centro small { font-size: 9px; letter-spacing: .18em; color: var(--ink-3); font-weight: 700; }
.anillo-centro b { font-size: 34px; font-weight: 800; line-height: 1; letter-spacing: -.03em; }
.anillo-centro span { font-size: 11px; color: var(--ink-2); font-weight: 600; margin-top: 2px; }
.nv-datos small { display: block; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); font-weight: 700; }
.nv-datos > b { display: block; font-size: 20px; font-weight: 700; letter-spacing: -.01em; margin-top: 1px; }
.nv-cifra { margin-top: 8px; font-size: 13px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.nv-cifra strong { color: var(--ink); font-weight: 700; font-size: 15px; }
.nv-falta { margin-top: 2px; font-size: 12.5px; color: var(--accion); font-weight: 600; }
.nv-tramos { margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.08); }
.nv-tramos-cab { display: flex; justify-content: space-between; font-size: 12.5px; color: var(--ink-2); font-weight: 600; }
.nv-tramos-cab b { color: var(--ink); font-variant-numeric: tabular-nums; }
.tramos { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; margin-top: 8px; }
.tramos i { height: 6px; border-radius: 3px; background: rgba(255,255,255,.1); }
.tramos i.on { background: linear-gradient(90deg, #19d3ff, #8fdcf7); box-shadow: 0 0 6px rgba(25,211,255,.6); }

/* metas: filas limpias */
.metas2 { padding: 2px 0; }
.m2 { display: flex; align-items: center; gap: 12px; padding: 11px 14px; }
.m2 + .m2 { border-top: 1px solid rgba(255,255,255,.07); }
.m2-txt { flex: 1; min-width: 0; }
.m2-fila { display: flex; justify-content: space-between; align-items: baseline; }
.m2-fila b { font-size: 15px; font-weight: 600; }
.m2-fila span { font-size: 12.5px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.m2-fila strong { color: var(--ink); font-size: 14px; font-weight: 700; }
.m2-txt small { display: block; font-size: 12px; color: var(--ink-2); margin-top: 1px; }
.m2-barra { height: 4px; border-radius: 2px; margin-top: 7px; background: rgba(255,255,255,.08); overflow: hidden; }
.m2-barra i { display: block; height: 100%; border-radius: 2px; background: var(--c); box-shadow: 0 0 6px var(--c); }

/* ajustes: grupos con etiqueta y valor */
.ajustes-cab { display: flex; align-items: center; justify-content: space-between; }
.ajustes-cab h2 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -.02em; }
.guardar { font-size: 14px; font-weight: 700; color: #062030; padding: 7px 14px; border-radius: 99px; background: linear-gradient(180deg, #52c8f4, #24a8e2); box-shadow: 0 0 14px -4px var(--accion); }
.tel .pantalla:has(.grupo) { gap: 12px; }
.grupo { display: flex; flex-direction: column; gap: 6px; }
.grupo .etiqueta { padding-left: 4px; }
.lista { border-radius: 16px; }
.aj { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 6px 14px; font-size: 15px; }
.aj + .aj { border-top: 1px solid rgba(255,255,255,.07); }
.aj-et { flex: 1; color: var(--ink-2); }
.aj-val { color: var(--ink); font-weight: 500; }
.aj-val.tenue { color: var(--ink-2); }
.aj-agregar { color: var(--accion); font-weight: 600; }
.aj-txt { flex: 1; min-width: 0; }
.aj-txt small { display: block; font-size: 11.5px; color: var(--ink-2); }
.aj-txt b { display: block; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.aj-mini { width: 52px; height: 38px; flex: none; border-radius: 10px; display: grid; place-items: center; background: radial-gradient(circle at 50% 60%, rgba(180,92,255,.35), rgba(0,0,0,.3) 70%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
.aj-mini img { width: 46px; filter: drop-shadow(0 3px 4px rgba(0,0,0,.6)); }
.aj-cara { width: 38px; height: 38px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 20px; margin: 0 7px; background: rgba(0,0,0,.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
.aj-edita { box-shadow: inset 3px 0 0 var(--accion); background: rgba(50,204,254,.06); }
.cursor { display: inline-block; width: 2px; height: 17px; margin-left: 1px; vertical-align: -3px; background: var(--accion); }
.aj-ok { font-size: 12px; font-weight: 600; color: var(--ok); }
.aj-verif { width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 800; color: #04210f; background: var(--ok); }
.aj-centro { justify-content: center; color: var(--ink); font-weight: 600; }
.aj-nota { margin: 0; padding: 0 4px; font-size: 12px; color: var(--ink-3); line-height: 1.4; }

/* ===== el dorso nuevo ===== */
.caras-pase { display: flex; gap: 22px; justify-content: center; flex-wrap: wrap; ${variables} ; font-family: var(--ui); color: #eaf1f5; line-height: 1.35;
  --pase-mono: 'Space Mono', ui-monospace, monospace; }
.caras-pase .pase-cara { flex: none; }
.caras-pase .pase-dorso { transform: none; }
.cara-con-pie { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.cara-con-pie small { font-size: 12px; color: var(--ink-2); }

.pd-vitrina { position: absolute; left: 12px; right: 12px; top: 30px; height: 142px; border-radius: 14px; overflow: hidden;
  background: radial-gradient(60% 55% at 50% 72%, color-mix(in srgb, var(--c) 42%, transparent), transparent 72%), linear-gradient(180deg, rgba(3,10,18,.45), rgba(3,10,18,.88));
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.14), inset 0 1px 0 rgba(255,255,255,.28), 0 0 22px -8px var(--c); }
.pd-vitrina::before { content: ""; position: absolute; left: -30%; right: -30%; bottom: 0; height: 46%;
  background: repeating-linear-gradient(90deg, color-mix(in srgb, var(--c) 30%, transparent) 0 1px, transparent 1px 22px),
              repeating-linear-gradient(0deg, color-mix(in srgb, var(--c) 22%, transparent) 0 1px, transparent 1px 14px);
  transform: perspective(120px) rotateX(55deg); transform-origin: top; -webkit-mask: linear-gradient(transparent, #000 35%); }
.pd-vitrina::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(115deg, rgba(255,255,255,.12) 0%, rgba(255,255,255,.02) 26%, transparent 27%); }
.pd-foto { position: absolute; left: 50%; bottom: 34px; transform: translateX(-50%); filter: drop-shadow(0 8px 10px rgba(0,0,0,.7));
  -webkit-box-reflect: below -6px linear-gradient(transparent 62%, rgba(255,255,255,.3)); }
.pd-sombra { filter: brightness(0) opacity(.45); -webkit-box-reflect: none; bottom: 46px; }
.pd-tipo { position: absolute; left: 8px; top: 8px; z-index: 2; display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px 3px 5px; border-radius: 99px;
  font-size: 8.5px; font-weight: 900; letter-spacing: .14em; text-transform: uppercase; background: rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.18); }
.pd-tipo i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); box-shadow: 0 0 8px var(--c); }
.pd-falta { position: absolute; left: 0; right: 0; bottom: 14px; text-align: center; font-size: 11px; font-weight: 800; color: rgba(234,241,245,.8); line-height: 1.3; }
.pd-camion { position: absolute; left: 14px; right: 14px; top: 180px; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.pd-camion b { font-size: 14px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pd-camion span { font-size: 10px; font-weight: 700; color: rgba(234,241,245,.8); flex: none; }
.pd-cifras { position: absolute; left: 14px; right: 14px; top: 206px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.pd-cifras div { padding: 6px 0 5px; border-radius: 10px; background: rgba(255,255,255,.09); border: 1px solid rgba(255,255,255,.16); text-align: center; }
.pd-cifras b { display: block; font-size: 16px; font-weight: 900; line-height: 1.1; }
.pd-cifras span { display: block; font-size: 6.5px; font-weight: 900; letter-spacing: .1em; color: rgba(234,241,245,.65); }
.pd-km { position: absolute; left: 14px; right: 14px; top: 256px; display: flex; justify-content: space-between; align-items: baseline; }
.pd-km span { font-size: 8.5px; font-weight: 900; letter-spacing: .16em; color: rgba(234,241,245,.62); }
.pd-km b { font-size: 13px; font-weight: 800; }

/* ===== juegos ===== */
.jg-cab { position: relative; height: 196px; margin: -14px -16px 0; padding: 18px 16px 0; overflow: hidden; }
.jg-cab .piso { height: 60%; }
.jg-cab .marca { color: #b9a4ff; letter-spacing: .24em; font-size: 11px; font-weight: 800; }
.jg-cab h1 { margin: 2px 0 12px; font-size: 40px; font-weight: 800; letter-spacing: -.03em; line-height: 1; }
.jg-cab .globo-v { position: relative; width: 178px; padding: 10px 13px; border-radius: 16px; font-size: 14px; font-weight: 600; line-height: 1.3; z-index: 2; --acento: var(--violeta); }
.jg-logro { position: absolute; right: -6px; top: 4px; width: 182px; z-index: 2; filter: drop-shadow(0 16px 18px rgba(0,0,0,.6)) drop-shadow(0 0 22px rgba(25,150,255,.35));
  -webkit-box-reflect: below -18px linear-gradient(transparent 74%, rgba(255,255,255,.22)); }
.tarjetas { display: flex; flex-direction: column; gap: 12px; }
.tj { position: relative; border-radius: 18px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 12px 24px -14px #000, 0 0 22px -10px var(--c); }
.tj img { display: block; width: 100%; height: 80px; object-fit: cover; }
.tj::before { content: ""; position: absolute; left: 22px; right: 22px; top: 0; height: 1.5px; z-index: 2;
  background: linear-gradient(90deg, transparent, var(--c) 26%, #fff 50%, var(--c) 74%, transparent); filter: drop-shadow(0 0 4px var(--c)); opacity: .85; }
.tj::after { content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: 18px; box-shadow: inset 0 1px 0 rgba(255,255,255,.22);
  background: linear-gradient(115deg, rgba(255,255,255,.10) 0%, rgba(255,255,255,.02) 24%, transparent 25%); }
.tel img.captura { position: absolute; inset: 0; width: 100%; height: auto; z-index: 1; }
.marca-hoy { position: absolute; left: 14px; top: 40px; z-index: 7; font-size: 11px; font-weight: 800; letter-spacing: .16em; padding: 4px 9px; border-radius: 8px; background: rgba(0,0,0,.6); color: var(--ink-2); border: 1px solid var(--filo); }

.nota { max-width: 1600px; margin: 0 auto; padding: 0 24px 40px; color: var(--ink-2); font-size: 13.5px; line-height: 1.55; }
.nota h3 { color: var(--ink); font-size: 16px; margin: 0 0 6px; }
.nota ul { margin: 6px 0 0; padding-left: 18px; }
h2.seccion { max-width: 1600px; margin: 18px auto 0; padding: 0 24px; font-size: 20px; letter-spacing: -.01em; }
</style>
</head>
<body>
${definiciones.replace('</defs>', `
    <symbol id="g-compartir" viewBox="0 0 24 24"><path d="M12 2l5 5h-3.5v8h-3V7H7zM4 13h3v6h10v-6h3v9H4z"/></symbol>
    <symbol id="g-mira" viewBox="0 0 24 24"><path d="M11 2h2v3.1A7 7 0 0 1 18.9 11H22v2h-3.1A7 7 0 0 1 13 18.9V22h-2v-3.1A7 7 0 0 1 5.1 13H2v-2h3.1A7 7 0 0 1 11 5.1zm1 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></symbol>
    <symbol id="g-sumar" viewBox="0 0 24 24"><path d="M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm-7 9c0-3.9 3.1-7 7-7s7 3.1 7 7zm16-11V6h2v3h3v2h-3v3h-2v-3h-3V9z"/></symbol>
    <symbol id="g-qr" viewBox="0 0 24 24"><path d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3zm-2.5-2.5h3v3h-3z"/></symbol>
    <symbol id="g-medalla" viewBox="0 0 24 24"><path d="M7 2h10l-3 7h-4zm5 8a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 2.5-1.2 2.4-2.6.4 1.9 1.8-.5 2.6 2.4-1.2 2.4 1.2-.5-2.6 1.9-1.8-2.6-.4z"/></symbol>
    <symbol id="g-velocimetro" viewBox="0 0 24 24"><path d="M12 4a10 10 0 0 1 10 10c0 2.2-.7 4.2-1.9 5.8H3.9A9.9 9.9 0 0 1 2 14 10 10 0 0 1 12 4zm4.6 4.4-5.7 4.7a1.6 1.6 0 1 0 2.2 2.2z"/></symbol>
    <symbol id="g-rayo" viewBox="0 0 24 24"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></symbol>
    <symbol id="g-bandera" viewBox="0 0 24 24"><path d="M5 2h2v20H5zm3 1h12l-3 5 3 5H8z"/></symbol>
  </defs>`)}

<header class="lienzo">
  <h1>Perfil y Juegos: bocetos</h1>
  <p>El perfil toma la línea del rebranding: vidrio, Inter, un solo botón celeste y los colores de los hologramas. El pase de conductor no cambia por delante; por detrás muestra el camión que eligió el camionero, en 3D y sobre su reflejo. Juegos queda como está: sólo cambia la cabecera, donde el logro de Kilómetros reemplaza al mono, y las tarjetas suman el filo de luz del vidrio. El zócalo volvió a su tamaño de siempre.</p>
  <div class="paleta"><i style="--c:#19d3ff">cian · liviano</i><i style="--c:#b45cff">violeta · pesado</i><i style="--c:#5c7cff">índigo · semi</i><i style="--c:#14ffd2">aqua</i><i style="--c:#ff2bd6">magenta</i></div>
</header>

<h2 class="seccion">El pase: el frente igual, el dorso con tu camión</h2>
<main class="grilla" style="grid-template-columns: 1fr">
  <figure>
    <div class="caras-pase">
      <div class="cara-con-pie">${frente}<small>Frente · el de hoy, sin tocar</small></div>
      <div class="cara-con-pie">${dorso('pesado', perfil.camion.nombre)}<small>Dorso · rígido pesado (violeta)</small></div>
      <div class="cara-con-pie">${dorso('liviano', 'Ford Cargo 815')}<small>Dorso · liviano (cian)</small></div>
      <div class="cara-con-pie">${dorso('semi', 'Scania R450 + semi')}<small>Dorso · semirremolque (índigo)</small></div>
      <div class="cara-con-pie">${dorso(null, 'Sin camión', { patente: '' })}<small>Dorso · sin camión elegido</small></div>
    </div>
    <figcaption style="max-width:900px"><b>El dorso nuevo</b>Arriba, la vitrina: el camión que exhibís, en 3D, sobre un piso con su grilla y su reflejo, prendido en el color de su tipo, con el tipo en una chapita. Abajo, lo que ya estaba en menos lugar: el modelo y la patente en una línea (la patente sólo en tu pase), las cuatro cifras en una fila, los kilómetros y la línea tipo pasaporte. En el pase de otro camionero se ve su camión igual, sin patente.</figcaption>
  </figure>
</main>

<h2 class="seccion">Tu perfil, de arriba abajo</h2>
<main class="grilla">
  <figure>
    <div class="tel">
      ${fondo(0.4)}${estado}
      <div class="pantalla">
        <div class="cab-perfil"><h2 class="cromo">tobiass</h2><span class="redondo">${g('compartir')}</span><span class="redondo">${g('mira')}</span></div>
        <div class="pase-en-tel">${paseEntero}</div>
        <div class="vidrio social"><div><b>3</b><small>Siguiendo</small></div><i></i><div><b>5</b><small>Seguidores</small></div></div>
        <div class="fila-btn"><button class="btn-dos">${g('sumar')}Agregar amigos</button><span class="cuadro">${g('qr')}</span></div>
      </div>
      ${zocalo('perfil')}
    </div>
    <figcaption><b>1 · Arriba</b>El alias en cromo y los dos botones redondos de vidrio. El pase cuelga igual que hoy. Siguiendo y Seguidores van en una hoja de vidrio; Agregar amigos es el segundo botón, con el celeste en la letra.</figcaption>
  </figure>

  <figure>
    <div class="tel">
      ${fondo(0.3)}${estado}<div class="corte"></div>
      <div class="pantalla">
        <div class="etiqueta">Resumen</div>
        <div class="resumen">
          <div class="vidrio res" style="--c:var(--magenta)">${teja('medalla', '#ff2bd6')}<div><small>Nivel</small><b>Novato</b></div></div>
          <div class="vidrio res" style="--c:var(--cian)">${teja('velocimetro', '#19d3ff')}<div><small>Kilómetros</small><b>1.260</b></div></div>
          <div class="vidrio res" style="--c:var(--violeta)">${teja('rayo', '#b45cff')}<div><small>EXP</small><b>340</b></div></div>
          <div class="vidrio res" style="--c:var(--aqua)">${teja('bandera', '#14ffd2')}<div><small>Viajes</small><b>7</b></div></div>
        </div>
        <div class="titulo-sec"><span class="etiqueta">Amigos · 0</span><a>VER TODOS</a></div>
        <div class="vidrio amigos-vacio"><div class="caras"><span style="--c:#19d3ff">?</span><span style="--c:#b45cff">?</span><span style="--c:#14ffd2">?</span></div><p>Cuando dos se siguen, son amigos. Buscá a los que conocés.</p></div>
        <div class="titulo-sec"><span class="etiqueta">Logros</span><a>VER TODOS</a></div>
        <div class="vidrio logros">
          <div class="logro" style="--c:#19d3ff"><img src="img/kilometraje.webp" alt=""><small>Rey del Asfalto</small><div class="barrita"><i style="width:50%"></i></div></div>
          <div class="logro" style="--c:#b45cff"><img src="img/nocturnos.webp" alt=""><small>Repartidor Nocturno</small><div class="barrita"><i style="width:20%"></i></div></div>
          <div class="logro" style="--c:#ff2bd6"><img src="img/reportes.webp" alt=""><small>Reportador Estrella</small><div class="barrita"><i style="width:70%"></i></div></div>
        </div>
        <button class="btn-dos">Ver mis viajes</button>
      </div>
      ${zocalo('perfil')}
    </div>
    <figcaption><b>2 · Resumen, amigos y logros</b>Las cuatro fichas pasan a vidrio, cada una con su teja del color de los hologramas. Los logros quedan en una vitrina con su reflejo y una rayita del avance hacia el próximo escalón. Ver mis viajes, segundo botón.</figcaption>
  </figure>

  <figure>
    <div class="tel">
      ${fondo(0.3)}${estado}<div class="corte"></div>
      <div class="pantalla">
        <div class="vidrio completar"><img src="img/mono-mapa.webp" alt=""><div><b>¡Completá tu perfil!</b><p>Te falta la fecha de nacimiento y la nacionalidad.</p><button class="btn-uno">Continuar</button></div></div>
        <div class="vidrio nv">
          <div class="nv-arriba">
            <svg class="anillo" viewBox="0 0 100 100"><defs><linearGradient id="anillo-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#19d3ff"/><stop offset="1" stop-color="#b45cff"/></linearGradient></defs>
              <circle cx="50" cy="50" r="42" class="pista"/><circle cx="50" cy="50" r="42" class="arco" stroke-dasharray="132 264"/></svg>
            <div class="anillo-centro"><small>NIVEL</small><b>1</b><span>Novato</span></div>
            <div class="nv-datos">
              <small>Próximo nivel</small>
              <b>Repartidor</b>
              <div class="nv-cifra"><strong>1.260</strong> / 2.500 km</div>
              <div class="nv-falta">Faltan 1.240 km</div>
            </div>
          </div>
          <div class="nv-tramos"><div class="nv-tramos-cab"><span>Metas del nivel</span><b>5 de 10</b></div>
            <div class="tramos">${Array.from({ length: 10 }, (_, i) => `<i class="${i < 5 ? 'on' : ''}"></i>`).join('')}</div></div>
        </div>
        <div class="titulo-sec"><span class="etiqueta">Metas</span></div>
        <div class="vidrio metas2">
          ${[['velocimetro', '#19d3ff', 'Kilómetros', 'Meta 6 · 250 km', '100', '250', 40],
             ['bandera', '#14ffd2', 'Viajes', '10 viajes cerrados', '7', '10', 70],
             ['mapa', '#5c7cff', 'Repartos', '5 repartos de 3 paradas', '1', '5', 20],
             ['rayo', '#b45cff', 'Nocturnos', '5 viajes de noche', '0', '5', 0]]
            .map(([gl, c, t, sub, v, de, p]) => `<div class="m2" style="--c:${c}">${teja(gl, c)}<div class="m2-txt"><div class="m2-fila"><b>${t}</b><span><strong>${v}</strong> / ${de}</span></div><small>${sub}</small><div class="m2-barra"><i style="width:${p}%"></i></div></div></div>`).join('')}
        </div>
      </div>
      ${zocalo('perfil')}
    </div>
    <figcaption><b>3 · Completar, nivel y metas</b>El nivel se lee de un vistazo: un anillo con el avance de kilómetros hacia el próximo, el número adentro, y al lado cuánto llevás y cuánto falta. Debajo, las diez metas del nivel como diez tramos. Cada meta es una fila limpia: el número a la derecha en cifras alineadas, qué pide abajo y una barra fina de su color, sin texto encima.</figcaption>
  </figure>

  <figure>
    <div class="tel">
      ${fondo(0.25)}${estado}<div class="corte"></div>
      <div class="pantalla">
        <div class="ajustes-cab"><h2>Datos de la cuenta</h2><span class="guardar">Guardar</span></div>
        <div class="grupo">
          <div class="etiqueta">Tu pase</div>
          <div class="vidrio lista">
            <div class="aj"><span class="aj-mini"><img src="img/camion-pesado.webp" alt=""></span><div class="aj-txt"><small>Camión que exhibís</small><b>Mercedes Atego 1726</b></div><i class="chev"></i></div>
            <div class="aj"><span class="aj-cara">🧔</span><div class="aj-txt"><small>Tu cara</small><b>Barba</b></div><i class="chev"></i></div>
          </div>
        </div>
        <div class="grupo">
          <div class="etiqueta">Identidad</div>
          <div class="vidrio lista">
            <div class="aj aj-edita"><div class="aj-txt"><small>Alias</small><b>@tobiass<span class="cursor"></span></b></div><span class="aj-ok">Disponible</span></div>
            <div class="aj"><span class="aj-et">Nombre</span><span class="aj-val">Tobías</span></div>
            <div class="aj"><span class="aj-et">Apellido</span><span class="aj-val">Bermejo</span></div>
          </div>
        </div>
        <div class="grupo">
          <div class="etiqueta">Datos personales</div>
          <div class="vidrio lista">
            <div class="aj"><span class="aj-et">Nacimiento</span><span class="aj-agregar">Agregar</span><i class="chev"></i></div>
            <div class="aj"><span class="aj-et">Nacionalidad</span><span class="aj-agregar">Agregar</span><i class="chev"></i></div>
          </div>
          <p class="aj-nota">Sólo los ves vos. No salen en tu pase ni en tu enlace.</p>
        </div>
        <div class="grupo">
          <div class="etiqueta">Cuenta</div>
          <div class="vidrio lista">
            <div class="aj"><span class="aj-et">Correo</span><span class="aj-val">tob…@gmail.com</span><span class="aj-verif">✓</span></div>
            <div class="aj"><span class="aj-et">Contraseña</span><span class="aj-val tenue">Cambiar</span><i class="chev"></i></div>
            <div class="aj aj-centro">Cerrar sesión</div>
          </div>
        </div>
      </div>
      ${zocalo('perfil')}
    </div>
    <figcaption><b>4 · Datos de la cuenta</b>Como los ajustes de una app grande: grupos con su título, filas de etiqueta y valor, y lo que falta dice Agregar en celeste. Lo del pase va primero, cada uno con su miniatura; el camión y la cara se eligen en una hoja aparte. El campo que se edita se abre en su fila, y Guardar va arriba, prendido sólo cuando cambiaste algo. Una nota dice qué datos no se muestran.</figcaption>
  </figure>
</main>

<h2 class="seccion">Juegos: la misma pantalla, con el logro arriba</h2>
<main class="grilla">
  <figure>
    <div class="tel">
      <img class="captura" src="img/hoy-juegos.png" alt="">
      <span class="marca-hoy">HOY</span>
    </div>
    <figcaption><b>Hoy</b>Captura del teléfono.</figcaption>
  </figure>

  <figure>
    <div class="tel">
      ${fondo(0.5)}${estado}
      <div class="pantalla">
        <div class="jg-cab">
          <div class="piso"></div>
          <div class="marca">Mientras descansás</div>
          <h1 class="cromo">Juegos</h1>
          <div class="vidrio globo-v">¡Tocá uno para ver de qué se trata!</div>
          <img class="jg-logro" src="img/kilometraje.webp" alt="">
        </div>
        <div class="tarjetas">
          <div class="tj" style="--c:#c6f06a"><img src="img/tarjeta1.png" alt=""></div>
          <div class="tj" style="--c:#19d3ff"><img src="img/tarjeta2.png" alt=""></div>
          <div class="tj" style="--c:#b45cff"><img src="img/tarjeta3.png" alt=""></div>
          <div class="tj" style="--c:#5c7cff"><img src="img/tarjeta4.png" alt=""></div>
        </div>
        <button class="btn-dos">Ver mi progreso</button>
      </div>
      ${zocalo('juegos')}
    </div>
    <figcaption><b>Boceto</b>Sin el mono de arriba: en su lugar, la imagen del logro de Kilómetros, con su reflejo en el piso de grilla. El título en cromo y el globo naranja pasa a vidrio. Las cuatro tarjetas quedan como están; sólo suman el filo de luz arriba y un halo de su color. Ver mi progreso va de vidrio.</figcaption>
  </figure>
</main>

<section class="nota">
  <h3>Lo que pide el servidor</h3>
  Para dibujar el camión del dorso hace falta saber su tipo: hoy el perfil social trae sólo el nombre y la patente del camión. Se suma el tipo (liviano, pesado o semi, la misma regla de <code>tipoDeCamion</code>), que no dice nada de nadie: de otro camionero ya viaja el modelo.
</section>
</body>
</html>`;

writeFileSync(join(aca, 'bocetos.html'), html);
console.log('bocetos.html', html.length);
