const fs = require("fs");
const M = require("./mapa.json"), X = require("./extra.json");
const HD = "https://panoramax.libre.net.ar/permanent/b7/de/fd/52/da6c-43ff-9009-79da6c6e2fb5.jpg";
const NSE = 'vector-effect="non-scaling-stroke"';

function mapa({ viewBox, ancho = 390, alto = 640, elegida = null, correcta = null, etiquetas = true, escalaTexto = 1 }) {
  const prov = M.prov.map(r => `<path d="${r.d}" fill="none" stroke="#3d5a6b" stroke-width="1.6" stroke-linecap="round" ${NSE}/>`).join("");
  const casing = M.nac.map(r => `<path d="${r.d}" fill="none" stroke="#0a1116" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" ${NSE}/>`).join("");
  const nac = M.nac.map(r => {
    const color = r.ref === correcta ? "#43c98b" : r.ref === elegida ? "#35b8e8" : "#d6e6ef";
    const marcada = r.ref === correcta || r.ref === elegida;
    return `<path d="${r.d}" fill="none" stroke="${color}" stroke-width="${marcada ? 4.2 : 2.4}" stroke-linecap="round" stroke-linejoin="round" ${NSE} ${marcada ? 'filter="url(#brillo)"' : ""}/>`;
  }).join("");
  const pueblos = M.pueblos.map(p => `<g transform="translate(${p.p[0].toFixed(1)} ${p.p[1].toFixed(1)})"><circle r="${(p.city ? 3.2 : 2.2) * escalaTexto}" fill="#eaf1f5" stroke="#0a1116" stroke-width="${1.2 * escalaTexto}"/><text x="${5 * escalaTexto}" y="${3.5 * escalaTexto}" font-size="${(p.city ? 10.5 : 9) * escalaTexto}" font-weight="${p.city ? 900 : 800}" fill="${p.city ? "#eaf1f5" : "#a8bcc7"}" paint-order="stroke" stroke="#0d1418" stroke-width="${3 * escalaTexto}">${p.n}</text></g>`).join("");
  const escudos = !etiquetas ? "" : M.etiquetas.map(e => e.nac
    ? `<g transform="translate(${e.x.toFixed(1)} ${e.y.toFixed(1)})"><path d="M-13 -9h26v11c0 5-6 8-13 10c-7-2-13-5-13-10z" fill="#f4f8fb" stroke="#0a1116" stroke-width="1.5"/><text y="3" text-anchor="middle" font-size="9" font-weight="900" fill="#0d1418">${e.ref.replace("RN ", "")}</text></g>`
    : `<g transform="translate(${e.x.toFixed(1)} ${e.y.toFixed(1)})"><rect x="-12" y="-7" width="24" height="14" rx="4" fill="#1e3442" stroke="#3d5a6b"/><text y="3.5" text-anchor="middle" font-size="8.5" font-weight="900" fill="#a8bcc7">P${e.ref.replace("RP ", "")}</text></g>`).join("");
  return `<svg width="${ancho}" height="${alto}" viewBox="${viewBox || `0 0 ${M.W} ${M.H}`}" style="display:block">
<defs><filter id="brillo" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<radialGradient id="rel" cx="35%" cy="45%" r="60%"><stop offset="0" stop-color="#1a2f3d"/><stop offset="1" stop-color="#111f29"/></radialGradient>
<pattern id="trama" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="#ffffff08" stroke-width="1"/></pattern></defs>
<rect x="-2000" y="-2000" width="5000" height="5000" fill="#0a1015"/>
<path d="${M.limite}" fill="url(#rel)" stroke="#2a6f94" stroke-width="2.2" ${NSE}/>
<path d="${M.limite}" fill="url(#trama)"/>
<path d="${M.lagosD}" fill="#1d5576" stroke="#2f7aa3" stroke-width=".8" ${NSE}/>
${prov}${casing}${nac}${pueblos}${escudos}</svg>`;
}

const PIN = `<svg width="26" height="26" viewBox="0 0 26 26"><path d="M13 25C13 25 3 15 3 9a10 10 0 0 1 20 0c0 6-10 16-10 16z" fill="#c9a8ff" stroke="#0d1418" stroke-width="2"/><circle cx="13" cy="9" r="3.5" fill="#0d1418"/></svg>`;
const FONT = `<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&display=swap" rel="stylesheet">`;
const CSS = `<style>
.dz-fila{display:flex;gap:26px;flex-wrap:wrap;align-items:flex-start}
.dz-paso{width:273px;display:flex;flex-direction:column;gap:10px}
.dz-paso b.t{font:900 14px Nunito,sans-serif}
.dz-paso small{font:600 12px/1.4 Nunito,sans-serif;color:#8aa0bd}
.dz-marco{width:273px;height:591px;border-radius:34px;overflow:hidden;border:3px solid #1f2b33;box-shadow:0 20px 40px #0006;background:#0d1418}
.dz-tel{width:390px;height:844px;transform:scale(.7);transform-origin:0 0;position:relative;overflow:hidden;background:#0d1418;color:#eaf1f5;font-family:Nunito,sans-serif}
.dz-vidrio{background:rgba(9,15,19,.62);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.14);border-radius:14px}
.dz-btn{height:58px;border-radius:16px;display:flex;align-items:center;justify-content:center;gap:10px;font-weight:900;font-size:17px;letter-spacing:.06em}
.dz-celeste{background:linear-gradient(180deg,#7fd6f7 0%,#35b8e8 48%,#2aa3d3 100%);border-bottom:5px solid #176e91;color:#06263a}
.dz-donde{background:linear-gradient(180deg,#4d9dc6 0%,#2a6f94 55%,#245f80 100%);border-bottom:5px solid #163f57;color:#eaf6ff;box-shadow:0 0 22px rgba(42,111,148,.55)}
.dz-lbl{font-size:11px;font-weight:900;letter-spacing:.16em;color:#8fa3b0}
.dz-escudo{display:inline-flex;align-items:center;justify-content:center;width:34px;height:30px;flex:none;background:#f4f8fb;color:#0d1418;font-weight:900;font-size:13px;clip-path:path('M0 0H34V16C34 23 26 27 17 30C8 27 0 23 0 16Z');padding-bottom:4px;box-sizing:border-box}
.dz-pin{position:absolute;width:26px;height:26px;transform:translate(-50%,-100%)}
</style>`;

const p1 = `<div class="dz-tel">
<div style="position:absolute;inset:0;background:url('${HD}') -2442px -854px/5275px 2637px no-repeat"></div>
<div style="position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.45),transparent 18%,transparent 72%,rgba(0,0,0,.55))"></div>
<div style="position:absolute;top:14px;left:14px;right:14px;display:flex;align-items:center;gap:10px">
 <div class="dz-vidrio" style="width:46px;height:46px;display:flex;align-items:center;justify-content:center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eaf1f5" stroke-width="2.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></div>
 <div class="dz-vidrio" style="flex:1;height:46px;display:flex;align-items:center;justify-content:center;gap:10px;font-weight:900;font-size:14px;letter-spacing:.08em">FOTO 2 DE 5
  <span style="display:flex;gap:4px">${[0, 1, 2, 3, 4].map(i => `<i style="width:8px;height:8px;border-radius:50%;background:${i === 0 ? "#43c98b" : i === 1 ? "#eaf1f5" : "rgba(255,255,255,.25)"}"></i>`).join("")}</span></div>
 <div class="dz-vidrio" style="height:46px;padding:0 12px;display:flex;align-items:center;gap:6px;font-weight:900;font-size:12px;letter-spacing:.1em"><svg width="16" height="20" viewBox="0 0 16 20"><path d="M3 1L12 2L14 7L15 12L13 17L8 19L4 18L2 13L1 7Z" fill="#2a6f94" stroke="#8fdcf7" stroke-width="1"/></svg>CÓRDOBA</div>
</div>
<div class="dz-vidrio" style="position:absolute;top:74px;left:50%;transform:translateX(-50%);width:210px;height:30px;display:flex;align-items:center;justify-content:space-around;font-size:11px;font-weight:900;letter-spacing:.1em;color:#a8bcc7;border-radius:10px"><span>O</span><span>·</span><span>NO</span><span style="color:#fff;font-size:13px">N</span><span>NE</span><span>·</span><span>E</span><i style="position:absolute;left:50%;top:-1px;width:2px;height:8px;background:#35b8e8;transform:translateX(-50%)"></i></div>
<div class="dz-vidrio" style="position:absolute;top:120px;right:14px;padding:8px 12px;border-radius:12px;text-align:right"><div class="dz-lbl" style="font-size:9px">EXP HOY</div><div style="font-weight:900;color:#c9a8ff;font-size:18px">3.480</div></div>
<div style="position:absolute;bottom:118px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;font-weight:800;font-size:13px;white-space:nowrap;background:rgba(0,0,0,.45);padding:8px 14px;border-radius:999px"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#eaf1f5" stroke-width="2" stroke-linecap="round"><path d="M4 12h16M4 12l4-4M4 12l4 4M20 12l-4-4M20 12l-4 4"/></svg>Arrastrá para mirar alrededor</div>
<div class="dz-btn dz-donde" style="position:absolute;left:16px;right:16px;bottom:28px"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></svg>¿QUÉ RUTA ES?</div>
</div>`;

const p2 = `<div class="dz-tel">
<div style="position:absolute;left:0;top:96px">${mapa({ elegida: "RN 38", alto: 640 })}</div>
<div class="dz-pin" style="left:${X.pin[0].toFixed(0)}px;top:${(96 + X.pin[1]).toFixed(0)}px">${PIN}</div>
<div style="position:absolute;top:0;left:0;right:0;height:100px;background:linear-gradient(#0d1418 70%,transparent);padding:14px 14px 0;display:flex;gap:12px;align-items:flex-start;box-sizing:border-box">
 <div class="dz-vidrio" style="height:46px;padding:0 14px;display:flex;align-items:center;gap:8px;font-weight:900;font-size:13px;letter-spacing:.06em"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#eaf1f5" stroke-width="2.6" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>FOTO</div>
 <div style="flex:1;padding-top:2px"><div style="font-weight:900;font-size:20px">¿Qué ruta es?</div><div style="font-size:13px;color:#a8bcc7;font-weight:700">Tocá la ruta donde creés que estás</div></div>
</div>
<div style="position:absolute;right:14px;top:120px;display:flex;flex-direction:column;gap:8px">${["+", "−"].map(s => `<div class="dz-vidrio" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:22px">${s}</div>`).join("")}</div>
<div class="dz-vidrio" style="position:absolute;left:14px;top:112px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;font-size:10px;font-weight:800;color:#a8bcc7"><span style="display:flex;align-items:center;gap:6px"><i style="width:18px;height:3px;background:#d6e6ef;border-radius:2px"></i>NACIONAL</span><span style="display:flex;align-items:center;gap:6px"><i style="width:18px;height:2px;background:#3d5a6b;border-radius:2px"></i>PROVINCIAL</span></div>
<div style="position:absolute;left:0;right:0;bottom:0;padding:24px 16px 28px;background:linear-gradient(transparent,#0d1418 26%);display:flex;flex-direction:column;gap:12px">
 <div class="dz-vidrio" style="display:flex;align-items:center;gap:12px;padding:10px 14px;border-color:rgba(53,184,232,.45)"><span class="dz-escudo">38</span><div><div style="font-weight:900;font-size:16px">Ruta Nacional 38</div><div style="font-size:12px;color:#a8bcc7;font-weight:700">Tu pin está sobre esta ruta</div></div></div>
 <div class="dz-btn dz-celeste">CONFIRMAR</div>
</div>
</div>`;

const z = 14, x0 = X.foto[0] - z * 0.62, y0 = X.foto[1] - z * 0.9, vw = z * 1.24, vh = z * 1.8;
const vb = `${x0.toFixed(2)} ${y0.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`;
const scr = p => [(p[0] - x0) / vw * 390, (p[1] - y0) / vh * 564];
const F = scr(X.foto), Pn = scr(X.pin);
const p3 = `<div class="dz-tel">
<div style="position:absolute;left:0;top:0">${mapa({ viewBox: vb, alto: 564, correcta: "RN 38", etiquetas: false, escalaTexto: .09 })}</div>
<svg style="position:absolute;left:0;top:0" width="390" height="564"><line x1="${Pn[0].toFixed(1)}" y1="${Pn[1].toFixed(1)}" x2="${F[0].toFixed(1)}" y2="${F[1].toFixed(1)}" stroke="#eaf1f5" stroke-width="2.5" stroke-dasharray="6 6"/></svg>
<div class="dz-pin" style="left:${Pn[0].toFixed(0)}px;top:${Pn[1].toFixed(0)}px">${PIN}</div>
<div style="position:absolute;left:${F[0].toFixed(0)}px;top:${F[1].toFixed(0)}px;transform:translate(-50%,-50%);width:48px;height:48px;border-radius:50%;background:url('${HD}') 50% 40%/200px 100px;border:3px solid #43c98b;box-shadow:0 0 16px rgba(67,201,139,.6)"></div>
<div class="dz-vidrio" style="position:absolute;top:14px;left:50%;transform:translateX(-50%);padding:8px 16px;font-weight:900;font-size:13px;letter-spacing:.08em">FOTO 2 DE 5</div>
<div style="position:absolute;left:0;right:0;bottom:0;background:#0d1418;border-radius:26px 26px 0 0;padding:22px 18px 28px;display:flex;flex-direction:column;gap:14px;box-shadow:0 -10px 30px rgba(0,0,0,.5)">
 <div style="display:flex;align-items:center;gap:12px"><span class="dz-escudo" style="background:#43c98b">38</span><div><div style="font-weight:900;font-size:19px;color:#43c98b">¡Es la Ruta 38!</div><div style="font-size:13px;color:#a8bcc7;font-weight:700">Valle de Punilla, cerca de Cosquín</div></div></div>
 <div style="display:flex;gap:10px">
  <div style="flex:1;border:2px solid #35b8e8;border-radius:16px;padding:10px 12px"><div class="dz-lbl" style="color:#8fdcf7">DISTANCIA</div><div style="font-size:24px;font-weight:900">3,1 km</div></div>
  <div style="flex:1;border:2px solid #a97bf0;border-radius:16px;padding:10px 12px;box-shadow:0 0 16px rgba(169,123,240,.35)"><div class="dz-lbl" style="color:#c9a8ff">EXP</div><div style="font-size:24px;font-weight:900;color:#c9a8ff">+ 4.212</div></div>
 </div>
 <div style="font-size:11px;color:#8fa3b0;font-weight:700">Foto 360: Bastian Greshake Tzovaras · Panoramax · CC BY-SA 4.0</div>
 <div class="dz-btn dz-celeste">SIGUIENTE FOTO</div>
</div>
</div>`;

const filas = [["🥇", "Ruso_TBF", "21.840"], ["🥈", "LaChata", "19.203"], ["🥉", "Fierrero", "18.770"], ["7", "vos", "15.391", 1], ["8", "Tano_RN5", "14.980"]];
const p4 = `<div class="dz-tel" style="background:radial-gradient(120% 60% at 50% 0%,#17405a,#0d1418 60%)">
<div style="padding:26px 18px 0;text-align:center">
 <div class="dz-lbl" style="color:#8fdcf7">LAS 5 DE HOY</div>
 <div style="display:flex;gap:8px;justify-content:center;margin-top:14px">${[1, 1, 0, 1, 1].map((ok, i) => `<div style="width:56px;height:56px;border-radius:14px;background:url('${HD}') ${20 + i * 15}% 40%/240px 120px;border:3px solid ${ok ? "#43c98b" : "#f0736a"};position:relative"><span style="position:absolute;right:-6px;bottom:-6px;width:20px;height:20px;border-radius:50%;background:${ok ? "#43c98b" : "#f0736a"};color:#0d1418;font-weight:900;font-size:12px;display:flex;align-items:center;justify-content:center">${ok ? "✓" : "✕"}</span></div>`).join("")}</div>
 <div style="font-size:40px;font-weight:900;margin-top:18px;line-height:1">4 de 5</div>
 <div style="font-size:14px;color:#a8bcc7;font-weight:700">rutas acertadas</div>
 <div style="display:inline-block;margin-top:14px;padding:10px 18px;border:2px solid #a97bf0;border-radius:16px;box-shadow:0 0 16px rgba(169,123,240,.35)"><span class="dz-lbl" style="color:#c9a8ff">EXP DEL DÍA</span><div style="font-size:30px;font-weight:900;color:#c9a8ff">15.391</div></div>
</div>
<div style="margin:18px 16px 0;background:#13202a;border-radius:20px;padding:12px 14px">
 <div style="display:flex;gap:8px;margin-bottom:10px">${["HOY", "SEMANA"].map((t, i) => `<div style="flex:1;text-align:center;padding:8px;border-radius:12px;font-weight:900;font-size:12px;letter-spacing:.12em;${i === 0 ? "background:#2a6f94;color:#eaf6ff" : "color:#8fa3b0;border:1px solid #2c3a44"}">${t}</div>`).join("")}</div>
 ${filas.map(f => `<div style="display:flex;align-items:center;gap:10px;padding:7px 8px;${f[3] ? "background:#1b3a4d;border-radius:12px" : ""}"><span style="width:24px;text-align:center;font-weight:900">${f[0]}</span><span style="flex:1;font-weight:800;${f[3] ? "color:#8fdcf7" : ""}">${f[1]}</span><b style="color:#c9a8ff">${f[2]}</b></div>`).join("")}
</div>
<div style="position:absolute;left:0;right:0;bottom:104px;text-align:center;font-weight:800;font-size:13px;color:#a8bcc7">Mañana hay 5 fotos nuevas · en <span style="color:#eaf1f5">7 h 12 min</span></div>
<div class="dz-btn dz-celeste" style="position:absolute;left:16px;right:16px;bottom:28px">VOLVER A JUEGOS</div>
</div>`;

const paso = (n, t, txt, inner) => `<div class="dz-paso"><div class="dz-marco">${inner}</div><b class="t">${n} · ${t}</b><small>${txt}</small></div>`;
const out = `${FONT}${CSS}<h2>¿DÓNDE ESTOY? · la partida, con el mapa real</h2>
<p class="subtitle">Córdoba con datos reales de OpenStreetMap (límite, rutas nacionales y provinciales, ciudades y lagos) y una foto 360 real de Panoramax sobre la RN 38. Los números de EXP son de ejemplo.</p>
<div class="dz-fila">
${paso(1, "La foto 360", "A pantalla completa, sin reloj. Arriba: salir, qué foto del día es (los puntos dicen cuáles acertaste) y la provincia. La brújula dice hacia dónde mirás. La vista arranca mirando la ruta y no deja bajar hasta el capó del auto que sacó la foto.", p1)}
${paso(2, "El mapa a pantalla completa", "La provincia real con su red: nacionales en blanco con su escudo, provinciales finas. Tocás y el pin se pega a la ruta más cercana, que se enciende en celeste; abajo dice cuál elegiste antes de confirmar.", p2)}
${paso(3, "El resultado", "El mapa se acerca al lugar: la ruta correcta en verde, tu pin, la foto en su punto exacto y la línea entre los dos. Distancia y EXP con las fichas de la trivia; el lugar y el crédito de la foto, recién acá.", p3)}
${paso(4, "El final del día", "Las 5 fotos con su acierto, la EXP del día y el ranking de hoy o de la semana, con tu fila resaltada. Y cuándo vuelven las fotos.", p4)}
</div>`;
fs.writeFileSync(process.argv[2], out);
console.log("ok", out.length);
