// Las mascotas vivas en los teléfonos: el motor aprobado (docs/diseno/mascotas/pagina) a escala 1,
// hablando con su globo, con alguna mueca de vez en cuando y una al tocarlas.
const [MON, MAN, GOR, MOT] = await Promise.all(['./js/mono-sf2.js', './js/mandril-sf2.js', './js/gorila-sf2.js', './js/motor-v9.js'].map(u => import(u)));
const { decodificar, Busto, pintar } = MOT;
const b64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const ANTES = { 5: 14, 6: 15, 7: 16, 8: 17, 9: 18 };
const CAB = {
  mono: [[28,0],[92,0],[98,25],[104,38],[108,40],[108,66],[96,66],[92,78],[84,85],[72,89],[52,89],[44,84],[40,78],[36,66],[20,66],[17,40],[28,36],[30,25]],
  mandril: [[45,0],[75,0],[86,20],[86,38],[96,38],[97,62],[88,66],[80,76],[74,84],[66,89],[50,89],[42,84],[36,76],[28,66],[20,62],[20,38],[30,38],[32,20]],
  gorila: [[38,0],[92,0],[94,28],[103,30],[103,58],[96,66],[90,72],[82,80],[76,84],[52,84],[44,78],[36,70],[28,62],[24,30],[36,28]],
};
const anteojos = { parpadeoConCuadro: false, anteojos: true, densidad: 26, margen: 2 };
// [frase, mueca con la que la dice (1 = neutral)]
const SERES = {
  mono: { hoja: MON.MUECAS, op: { ...anteojos, cabeza: CAB.mono }, toque: [5, 9],
    frases: [['Te falta la fecha de nacimiento y la nacionalidad.', 1], ['Son dos datos y listo. Sólo los ves vos.', 9], ['¡Con eso tu pase queda completo!', 5]] },
  mandril: { hoja: MAN.MUECAS, op: { cabeza: CAB.mandril, ropa: 90 }, toque: [7, 9, 5],
    frases: [['¿Duelo? Dale, a ver quién sabe más.', 9], ['Esta semana la liga es mía, avisá.', 5], ['Te desafío a la trivia. ¿Te animás?', 7]] },
  gorila2: { hoja: GOR.MUECAS, op: { cabeza: CAB.gorila }, toque: [9, 5],
    frases: [['Revisé el Scania: 4,2 m de alto. Si un puente es más bajo, la ruta lo esquiva.', 1], ['40 toneladas: los puentes por peso ya los tengo en cuenta.', 7], ['¿Hoy salís con el Iveco? Tocalo y lo dejo listo.', 9]] },
};

const vivos = [];
for (const raiz of document.querySelectorAll('[data-masc]')) {
  const id = raiz.dataset.masc, S = SERES[id]; if (!S) continue;
  const h = decodificar(S.hoja, b64), cv = raiz.querySelector('canvas');
  cv.width = h.W; cv.height = h.H; cv.style.width = h.W + 'px'; cv.style.height = h.H + 'px';
  const ctx = cv.getContext('2d'), img = ctx.createImageData(h.W, h.H);
  const ser = new Busto(h, { ...S.op, quieto: true, vaiven: true, antes: ANTES });
  const globo = document.querySelector(`[data-dice="${id}"]`);
  const v = { ser, h, ctx, img, i: 0, prox: 1500 + Math.random() * 2500 };
  v.decir = (k) => { const [txt, cara] = S.frases[k % S.frases.length];
    if (globo) { globo.classList.add('cambia'); setTimeout(() => { globo.textContent = txt; globo.classList.remove('cambia'); }, 180); }
    if (cara !== 1) ser.poner(cara, 1800); setTimeout(() => ser.hablar(txt), cara !== 1 ? 900 : 200); };
  cv.addEventListener('click', () => { ser.poner(S.toque[Math.floor(Math.random() * S.toque.length)]); v.prox = ser.t + 4000; });
  vivos.push(v);
}

let antes = performance.now();
function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  const dt = Math.max(0, Math.min(250, ahora - antes)); antes = ahora;
  for (const v of vivos) try { // cada una en su try: si una falla, las otras siguen
    v.ser.paso(dt);
    // cada 7 a 11 s, la frase que sigue (con su mueca); arranca diciendo la primera
    if (v.ser.t > v.prox) { v.decir(v.i++); v.prox = v.ser.t + 7000 + Math.random() * 4000; }
    pintar(v.h, v.ser.dibujar(), v.img, 0); v.ctx.putImageData(v.img, 0, 0); } catch (e) { console.error(e); }
}
requestAnimationFrame(cuadro);

document.getElementById('modos').addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return;
  for (const x of document.querySelectorAll('#modos button')) x.classList.toggle('on', x === b);
  for (const v of vivos) v.ser.modo = b.dataset.modo; });
