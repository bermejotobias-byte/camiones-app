// El perfil arcade: los globos de alambre,
// las estrellas, el degradé pixelado y las mascotas con el motor aprobado.
const [MON, GOR, MOT] = await Promise.all(['./js/mono-sf2.js', './js/gorila-sf2.js', './js/motor-v9.js'].map(u => import(u)));
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;


// ---------------------------------------------------------------- globos de alambre
const globos = [...document.querySelectorAll('canvas[data-globo]')].map(cv => {
  const n = +cv.dataset.tam, dpr = Math.min(2, devicePixelRatio || 1); cv.width = n * dpr; cv.height = n * dpr; cv.style.width = cv.style.height = n + 'px';
  return { cv, x: cv.getContext('2d'), n, dpr, color: cv.dataset.globo, relleno: cv.dataset.relleno, vel: +cv.dataset.vel || 1 };
});
function globo(g, t) {
  const { x, n, dpr, color } = g, R = n * 0.46, c = n / 2, incl = 0.42, gir = t * 0.00018 * g.vel;
  x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, n, n);
  if (g.relleno) { const gr = x.createRadialGradient(c - R * .3, c - R * .35, R * .1, c, c, R); gr.addColorStop(0, g.relleno); gr.addColorStop(1, '#2a0408'); x.fillStyle = gr; x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.fill(); } x.lineWidth = 0.7; x.strokeStyle = color; x.shadowColor = color;
  const proy = (la, lo) => { const cl = Math.cos(la), X = cl * Math.sin(lo), Y = Math.sin(la), Z = cl * Math.cos(lo);
    const y2 = Y * Math.cos(incl) - Z * Math.sin(incl), z2 = Y * Math.sin(incl) + Z * Math.cos(incl); return [c + X * R, c - y2 * R, z2]; };
  const trazo = (puntos) => { for (const delante of [false, true]) { x.globalAlpha = delante ? 1 : 0.12; x.shadowBlur = delante ? 3 : 0; x.beginPath(); let abierto = false;
    for (const [px, py, pz] of puntos) { if ((pz >= 0) === delante) { abierto ? x.lineTo(px, py) : x.moveTo(px, py); abierto = true; } else abierto = false; } x.stroke(); } };
  for (let la = -75; la <= 75; la += 15) { const p = []; for (let lo = 0; lo <= 360; lo += 6) p.push(proy(la * Math.PI / 180, lo * Math.PI / 180)); trazo(p); }
  for (let lo = 0; lo < 180; lo += 15) { const p = []; for (let la = -90; la <= 270; la += 6) p.push(proy(la * Math.PI / 180, lo * Math.PI / 180 + gir)); trazo(p); }
  x.globalAlpha = 1; x.shadowBlur = 8; x.lineWidth = 1; x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.stroke();
}

// ---------------------------------------------------------------- estrellas de pixel y degradé pixelado (Bayer 4x4)
for (const el of document.querySelectorAll('[data-estrellas]')) {
  const n = +el.dataset.estrellas, cols = ['rgba(200,230,255,.55)', 'rgba(207,162,255,.45)', 'rgba(255,255,255,.7)', 'rgba(127,230,255,.4)'];
  el.style.boxShadow = Array.from({ length: n }, () => `${Math.round(Math.random() * 360)}px ${Math.round(Math.random() * 520)}px 0 ${cols[Math.floor(Math.random() * 4)]}`).join(',');
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
for (const el of document.querySelectorAll('[data-dither]')) {
  const [color, alto] = el.dataset.dither.split(','), h = +alto / 3, w = 120, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d'); x.fillStyle = color;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((j / h) * 16 > BAYER[(j % 4) * 4 + (i % 4)]) x.fillRect(i, j, 1, 1);
  el.style.backgroundImage = `url(${cv.toDataURL()})`; el.style.backgroundSize = `${w * 3}px ${h * 3}px`;
}

// ---------------------------------------------------------------- mascotas
const { decodificar, Busto, pintar } = MOT;
const b64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const ANTES = { 5: 14, 6: 15, 7: 16, 8: 17, 9: 18 };
const SERES = {
  mono: { hoja: MON.MUECAS, op: { parpadeoConCuadro: false, anteojos: true, densidad: 26, margen: 2, cabeza: [[28,0],[92,0],[98,25],[104,38],[108,40],[108,66],[96,66],[92,78],[84,85],[72,89],[52,89],[44,84],[40,78],[36,66],[20,66],[17,40],[28,36],[30,25]] }, toque: [5, 9],
    frases: [['Te falta la fecha de nacimiento y la nacionalidad.', 1], ['Son dos datos y listo. Sólo los ves vos.', 9], ['¡Con eso tu pase queda completo!', 5]] },
  gorila: { hoja: GOR.MUECAS, op: { cabeza: [[38,0],[92,0],[94,28],[103,30],[103,58],[96,66],[90,72],[82,80],[76,84],[52,84],[44,78],[36,70],[28,62],[24,30],[36,28]] }, toque: [9, 5],
    frases: [['Llevás 1.260 km. Te faltan 1.240 para Repartidor.', 1], ['¡Cinco metas de diez! Vamos por la sexta.', 5], ['La de Nocturnos está floja. ¿Un viaje de noche?', 9]] },
};
// el avatar del carnet: la cara del mono, sin globo ni voz, que cambia de mueca cada tanto
SERES.avatar = { ...SERES.mono, muecas: [5, 9, 6, 7, 8] };
const vivos = [];
for (const raiz of document.querySelectorAll('[data-masc]')) {
  const id = raiz.dataset.masc, S = SERES[id], h = decodificar(S.hoja, b64), cv = raiz.querySelector('canvas');
  cv.width = h.W; cv.height = h.H; cv.style.width = h.W + 'px'; cv.style.height = h.H + 'px';
  const ser = new Busto(h, { ...S.op, quieto: true, vaiven: true, antes: ANTES }), globo = raiz.closest('.tel')?.querySelector(`[data-dice="${id}"]`); // el globo de su teléfono
  const v = { ser, h, ctx: cv.getContext('2d'), img: null, i: 0, prox: 1800 + Math.random() * 2000, espera: S.muecas ? [3800, 1500] : [7000, 4000] }; v.img = v.ctx.createImageData(h.W, h.H);
  if (S.muecas) v.decir = k => ser.poner(S.muecas[k % S.muecas.length], 2200);
  else v.decir = k => { const [txt, cara] = S.frases[k % S.frases.length];
    if (globo) { globo.classList.add('cambia'); setTimeout(() => { globo.textContent = txt; globo.classList.remove('cambia'); }, 180); }
    if (cara !== 1) ser.poner(cara, 1800); setTimeout(() => ser.hablar(txt), cara !== 1 ? 900 : 200); };
  const toque = S.muecas || S.toque;
  cv.addEventListener('click', () => { ser.poner(toque[Math.floor(Math.random() * toque.length)]); v.prox = ser.t + 4000; });
  vivos.push(v);
}

let antes = performance.now();
function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  const dt = Math.max(0, Math.min(250, ahora - antes)); antes = ahora;
  for (const g of globos) try { globo(g, quieto ? 0 : ahora); } catch (e) { console.error(e); }
  for (const v of vivos) try { v.ser.paso(dt);
    if (v.ser.t > v.prox) { v.decir(v.i++); v.prox = v.ser.t + v.espera[0] + Math.random() * v.espera[1]; }
    pintar(v.h, v.ser.dibujar(), v.img, 0); v.ctx.putImageData(v.img, 0, 0); } catch (e) { console.error(e); }
}
requestAnimationFrame(cuadro);
