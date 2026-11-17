/**
 * Boceto 4 (15/11/2026): opciones para la cara del globo del gálibo y de la gota de los lugares.
 * NO es código de la app: se inyecta en la página de localhost:5080 para usar su three.js y sus
 * glifos. La gota, el globo, el vidrio, el neón, el barrido y la luz están copiados tal cual de
 * holograma.js; lo único que cambia entre columnas es la cara (y en el globo, su tamaño).
 *
 *   const m = await import(URL.createObjectURL(new Blob([texto], { type: 'text/javascript' })));
 *   await m.montar('galibo' | 'lugares');
 */
const BASE = 'http://localhost:5080';
const THREE = await import(BASE + '/vendor/three/three.module.min.js');
const { partesDelTrazo } = await import(BASE + '/js/mapa/piezas.js');
const { COLOR_DE_LUGAR, COLOR_DE_AVISO, inclinacion } = await import(BASE + '/js/mapa/holograma-reglas.js');

const PITCH = 40;

function lienzo(w, h, pintar) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  pintar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const radial = (paradas, n = 256) => lienzo(n, n, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (const [o, c] of paradas) gr.addColorStop(o, c);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

/* ---------- las formas, copiadas de armarEscena ---------- */
const gota = new THREE.Shape();
{ const r = 1, c = 1.9, a = Math.asin(r / c);
  gota.moveTo(0, 0); gota.lineTo(r * Math.cos(a), c - r * Math.sin(a)); gota.absarc(0, c, r, -a, Math.PI + a, false); gota.lineTo(0, 0); }
const globo = new THREE.Shape();
{ const w = 1.25, y0 = 0.42, y1 = 2.5, r = 0.42, t = 0.32;
  globo.moveTo(0, 0); globo.lineTo(t, y0); globo.lineTo(w - r, y0); globo.quadraticCurveTo(w, y0, w, y0 + r);
  globo.lineTo(w, y1 - r); globo.quadraticCurveTo(w, y1, w - r, y1); globo.lineTo(-w + r, y1); globo.quadraticCurveTo(-w, y1, -w, y1 - r);
  globo.lineTo(-w, y0 + r); globo.quadraticCurveTo(-w, y0, -w + r, y0); globo.lineTo(-t, y0); globo.lineTo(0, 0); }
const extruir = (f) => {
  const g = new THREE.ExtrudeGeometry(f, { depth: 0.34, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.16, bevelSegments: 6, curveSegments: 40 });
  g.translate(0, 0, -0.17); return g;
};
const barrido = lienzo(8, 64, (g, w, h) => {
  for (let y = 0; y < h; y += 8) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y + 2, w, 3); }
});
barrido.wrapS = barrido.wrapT = THREE.RepeatWrapping; barrido.repeat.set(1, 0.6);
const piezas = {
  formas: {
    pin: { forma: gota, geo: extruir(gota), caraY: 1.9, cara: new THREE.CircleGeometry(0.7, 48), brillo: [-0.32, 2.3] },
    globo: { forma: globo, geo: extruir(globo), caraY: 1.46, cara: new THREE.PlaneGeometry(1.86, 1.62), brillo: [-0.75, 2.2] }
  },
  reflejo: lienzo(128, 128, (g) => {
    const gr = g.createRadialGradient(56, 52, 4, 64, 64, 60);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(52, 46, 30, 16, -0.6, 0, Math.PI * 2); g.fill();
  }),
  haloPiso: radial([[0, 'rgba(255,255,255,0.9)'], [0.18, 'rgba(255,255,255,0.55)'], [0.45, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]),
  anilloPiso: radial([[0, 'rgba(255,255,255,0)'], [0.6, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0.95)'], [0.82, 'rgba(255,255,255,0.15)'], [1, 'rgba(255,255,255,0)']]),
  proyeccion: lienzo(32, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0.85)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }),
  haz: new THREE.CylinderGeometry(0.05, 0.3, 1, 20, 1, true)
};

const resplandores = new Map();
function resplandor(hex, tipo) {
  const clave = hex + tipo;
  if (!resplandores.has(clave)) {
    const forma = piezas.formas[tipo].forma;
    const contorno = (g) => {
      const u = 51.2, cy = 1.4;
      g.beginPath();
      forma.getPoints(24).forEach((p, i) => { const X = 128 + p.x * 1.1 * u, Y = 141 - (cy + (p.y - cy) * 1.1 - 1.6) * u; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
      g.closePath();
    };
    resplandores.set(clave, lienzo(256, 282, (g) => {
      g.strokeStyle = hex; g.lineJoin = 'round';
      for (const [blur, ancho, alfa] of [[30, 14, 0.5], [16, 8, 0.7], [6, 4, 0.9]]) { g.shadowColor = hex; g.shadowBlur = blur; g.lineWidth = ancho; g.globalAlpha = alfa; contorno(g); g.stroke(); }
      g.globalAlpha = 1; g.shadowBlur = 4; g.shadowColor = '#ffffff'; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.95)'; contorno(g); g.stroke();
    }));
  }
  return resplandores.get(clave);
}

function plano(w, h, map, { aditivo = false, opacidad = 1, color = 0xffffff } = {}) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    map, color, transparent: true, depthWrite: false, opacity: opacidad, toneMapped: false,
    blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide
  }));
}
function piso(lado, map, o) { const p = plano(lado, lado, map, o); p.rotation.x = -Math.PI / 2; return p; }

/** armar() de holograma.js, con la cara y su tamaño como parámetros. */
function armar({ tipo, color: hex, cara, caraGeo = null, opacidad = 0.8 }) {
  const F = piezas.formas[tipo];
  const color = new THREE.Color(hex);
  const E = 5 * (tipo === 'globo' ? 1.05 : 1), alto = tipo === 'globo' ? 1.1 : 0.75;
  const g = new THREE.Group();
  const cuerpo = new THREE.Group();
  cuerpo.scale.setScalar(E); cuerpo.rotation.order = 'YXZ'; g.add(cuerpo);
  cuerpo.add(new THREE.Mesh(F.geo, new THREE.MeshStandardMaterial({
    color, metalness: 0.85, roughness: 0.1, emissive: color, emissiveIntensity: 0.42, envMapIntensity: 1.6, transparent: true, opacity: opacidad, toneMapped: false
  })));
  const b = barrido.clone(); b.needsUpdate = true; b.offset.y = Math.random();
  const lineas = new THREE.Mesh(F.geo, new THREE.MeshBasicMaterial({ map: b, color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  lineas.scale.setScalar(1.012); cuerpo.add(lineas);
  for (const lado of [1, -1]) {
    const ico = new THREE.Mesh(caraGeo ?? F.cara, new THREE.MeshBasicMaterial({ map: cara, transparent: true, toneMapped: false }));
    ico.position.set(0, F.caraY, lado * 0.37); if (lado < 0) ico.rotation.y = Math.PI; cuerpo.add(ico);
  }
  const neon = plano(5, 5.5, resplandor(hex, tipo), { aditivo: true }); neon.position.set(0, 1.6, -0.2); cuerpo.add(neon);
  const brillo = plano(1.5, 1.5, piezas.reflejo, { opacidad: 0.7 }); brillo.position.set(F.brillo[0], F.brillo[1], 0.4); cuerpo.add(brillo);
  const halo = piso(E * 1.5, piezas.haloPiso, { aditivo: true, color, opacidad: 0.8 }); halo.position.y = 0.04; g.add(halo);
  const anillo = piso(E * 1.1, piezas.anilloPiso, { aditivo: true, color, opacidad: 0.9 }); anillo.position.y = 0.05; anillo.scale.setScalar(1.05); anillo.material.opacity = 0.5; g.add(anillo);
  const haz = new THREE.Mesh(piezas.haz, new THREE.MeshBasicMaterial({ map: piezas.proyeccion, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, side: THREE.DoubleSide, toneMapped: false }));
  haz.scale.set(E, alto * E, E); haz.position.y = alto * E / 2; g.add(haz);
  cuerpo.position.y = alto * E;
  cuerpo.rotation.set(-(90 - PITCH) * Math.PI / 180 * inclinacion(PITCH), 0.22, 0);
  return g;
}

/* ---------- las caras ---------- */
const oscuro = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getStyle();

/** trazo() de holograma.js, con color, contorno y brillo a elección. */
function glifo(g, nombre, x0, y0, tam, { relleno, contorno = null, ancho = 0, brillo = null, blur = 0 }) {
  const p = partesDelTrazo(nombre);
  const k = (tam / 24) * 1.2 * p.escala;
  const path = new Path2D(p.glifo);
  g.save();
  g.translate(x0, y0); g.scale(tam / 24, tam / 24);
  g.translate(12, 12); g.scale(1.2, 1.2); g.translate(-12, -12);
  g.scale(p.escala, p.escala);
  g.lineJoin = 'round';
  if (contorno) { g.strokeStyle = contorno; g.lineWidth = ancho / k; if (brillo) { g.shadowColor = brillo; g.shadowBlur = blur; } g.stroke(path); g.shadowBlur = 0; }
  if (brillo && !contorno) { g.shadowColor = brillo; g.shadowBlur = blur; }
  g.fillStyle = relleno; g.fill(path);
  g.restore();
}

const ANILLO = '#eaf1f5';
const LUGARES = {
  hoy: (n, hex) => lienzo(256, 256, (g, w) => {
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
    g.lineWidth = 12; g.strokeStyle = ANILLO; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
    glifo(g, n, 52, 52, 152, { relleno: oscuro(hex, 0.72) });
  }),
  contorno: (n, hex) => lienzo(256, 256, (g, w) => {
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
    g.lineWidth = 12; g.strokeStyle = ANILLO; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
    glifo(g, n, 52, 52, 152, { relleno: hex, contorno: '#0d1722', ancho: 10 });
  }),
  vidrio: (n, hex) => lienzo(256, 256, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2 - 30, 10, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(24,36,50,0.97)'); gr.addColorStop(1, 'rgba(8,13,20,0.97)');
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fillStyle = gr; g.fill();
    g.lineWidth = 12; g.strokeStyle = ANILLO; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
    glifo(g, n, 52, 52, 152, { relleno: hex, contorno: '#ffffff', ancho: 6, brillo: hex, blur: 18 });
  }),
  grande: (n, hex) => lienzo(256, 256, (g, w) => {
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
    g.lineWidth = 12; g.strokeStyle = ANILLO; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 5; g.strokeStyle = hex; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 19, 0, Math.PI * 2); g.stroke();
    glifo(g, n, 40, 40, 176, { relleno: oscuro(hex, 0.6), contorno: oscuro(hex, 0.3), ancho: 5 });
  })
,
  // A con el tamaño de C: el ícono en su color pleno, contorno fino oscuro, más grande, con el aro de su color.
  final: (n, hex) => lienzo(256, 256, (g, w) => {
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
    g.lineWidth = 12; g.strokeStyle = ANILLO; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 5; g.strokeStyle = hex; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 19, 0, Math.PI * 2); g.stroke();
    // La P de la playa va sin contorno: el borde negro la ensuciaba.
    glifo(g, n, 40, 40, 176, n === 'playa' ? { relleno: hex } : { relleno: hex, contorno: '#0d1722', ancho: 10 });
  })
};

const texto = (m) => m.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const flechas = (g, cx, cy, d, a, color) => {
  g.fillStyle = color;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx - a, cy + s * d); g.lineTo(cx + a, cy + s * d); g.lineTo(cx, cy + s * (d - a)); g.closePath(); g.fill(); }
};
const GALIBO = {
  hoy: (m) => lienzo(256, 224, (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = 100;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 18; g.strokeStyle = '#e2231a'; g.beginPath(); g.arc(cx, cy, R - 9, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#111111'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const t = `${m.toLocaleString('es-AR', { maximumFractionDigits: 2 })} m`;
    g.font = `800 ${t.length > 6 ? 44 : 54}px Inter, system-ui, sans-serif`; g.fillText(t, cx, cy + 2);
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx - 20, cy + s * 58); g.lineTo(cx + 20, cy + s * 58); g.lineTo(cx, cy + s * 38); g.closePath(); g.fill(); }
  }),
  medida: (m) => lienzo(256, 224, (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = 108;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 11; g.strokeStyle = '#e2231a'; g.beginPath(); g.arc(cx, cy, R - 6, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#0b0b0b'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = '900 78px Inter, system-ui, sans-serif'; g.fillText(texto(m), cx, cy + 22);
    g.font = '800 30px Inter, system-ui, sans-serif'; g.fillText('m', cx, cy + 56);
    flechas(g, cx, cy, 80, 13, '#0b0b0b');
  }),
  oscura: (m) => lienzo(256, 224, (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = 108;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = 'rgba(8,13,20,0.96)'; g.fill();
    g.shadowColor = '#ff2d55'; g.shadowBlur = 16;
    g.lineWidth = 10; g.strokeStyle = '#ff3b4a'; g.beginPath(); g.arc(cx, cy, R - 7, 0, Math.PI * 2); g.stroke();
    g.shadowColor = 'rgba(255,255,255,0.8)'; g.shadowBlur = 10;
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = '900 78px Inter, system-ui, sans-serif'; g.fillText(texto(m), cx, cy + 22);
    g.shadowBlur = 0;
    g.fillStyle = '#c9d4e0'; g.font = '800 30px Inter, system-ui, sans-serif'; g.fillText('m', cx, cy + 56);
    flechas(g, cx, cy, 80, 13, '#ffffff');
  }),
  sola: (m, f = { familia: 'Inter', peso: 900 }) => lienzo(256, 224, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    const fam = `"${f.familia}", system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    // El número tan grande como entre en 232 px de ancho, con tope de 96.
    g.font = `${f.peso} 96px ${fam}`;
    const t = Math.min(96, 96 * 232 / g.measureText(texto(m)).width);
    g.font = `${f.peso} ${t}px ${fam}`;
    g.lineWidth = 14; g.strokeStyle = 'rgba(6,10,16,0.92)'; g.strokeText(texto(m), cx, cy + 30);
    g.fillStyle = '#ffffff'; g.fillText(texto(m), cx, cy + 30);
    g.font = `${f.peso} 32px ${fam}`; g.letterSpacing = '3px';
    g.lineWidth = 9; g.strokeText('METROS', cx, cy + 72); g.fillText('METROS', cx, cy + 72);
    g.letterSpacing = '0px';
    g.lineWidth = 8; g.strokeStyle = 'rgba(6,10,16,0.92)';
    g.beginPath(); g.moveTo(cx - 22, cy - 66); g.lineTo(cx + 22, cy - 66); g.lineTo(cx, cy - 90); g.closePath(); g.stroke(); g.fillStyle = '#ffffff'; g.fill();
  })
};

/**
 * El gálibo sin señal, más elegante: sin el contorno grueso, con aire alrededor del número.
 * estilo: 'placa' (vidrio oscuro detrás), 'sombra' (blanco con sombra suave), 'tinta' (oscuro sobre el color).
 */
function galiboElegante(m, f, estilo) {
  return lienzo(256, 224, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    const fam = `"${f.familia}", system-ui, sans-serif`;
    const tinta = estilo === 'tinta' ? 'rgba(20,6,12,0.88)' : '#ffffff';
    const segunda = estilo === 'tinta' ? 'rgba(20,6,12,0.62)' : 'rgba(255,255,255,0.78)';
    if (estilo === 'placa') {
      g.fillStyle = 'rgba(8,12,18,0.62)';
      g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 30); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2;
      g.beginPath(); g.roundRect(23, 23, w - 46, h - 46, 29); g.stroke();
    }
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `${f.peso} 80px ${fam}`;
    const t = Math.min(76, 76 * 184 / g.measureText(texto(m)).width);
    g.font = `${f.peso} ${t}px ${fam}`;
    if (estilo === 'sombra') { g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 14; g.shadowOffsetY = 3; }
    g.fillStyle = tinta; g.fillText(texto(m), cx, cy + 32);
    g.font = `600 22px ${fam}`; g.letterSpacing = '6px';
    g.fillStyle = segunda; g.fillText('METROS', cx + 3, cy + 66);
    g.letterSpacing = '0px';
    // La flecha: un chevrón fino, no un triángulo lleno.
    g.strokeStyle = tinta; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(cx - 16, cy - 58); g.lineTo(cx, cy - 72); g.lineTo(cx + 16, cy - 58); g.stroke();
    g.shadowBlur = 0; g.shadowOffsetY = 0;
  });
}
export const ELEGANTES = [
  { nombre: 'Vidrio · Sora', estilo: 'placa', f: { familia: 'Sora', peso: 700 } },
  { nombre: 'Sombra · Sora', estilo: 'sombra', f: { familia: 'Sora', peso: 700 } },
  { nombre: 'Tinta · Sora', estilo: 'tinta', f: { familia: 'Sora', peso: 700 } },
  { nombre: 'Vidrio · Inter', estilo: 'placa', f: { familia: 'Inter', peso: 700 } }
];

/** Las fuentes candidatas para el gálibo C (Google Fonts, OFL), sólo para el boceto. */
export const FUENTES = [
  { familia: 'Inter', peso: 900, nombre: 'Inter (hoy)' },
  { familia: 'Sora', peso: 800, nombre: 'Sora' },
  { familia: 'Outfit', peso: 800, nombre: 'Outfit' },
  { familia: 'Exo 2', peso: 800, nombre: 'Exo 2' },
  { familia: 'Saira', peso: 800, nombre: 'Saira' },
  { familia: 'Oxanium', peso: 800, nombre: 'Oxanium' },
  { familia: 'Rajdhani', peso: 700, nombre: 'Rajdhani' },
  { familia: 'Chakra Petch', peso: 700, nombre: 'Chakra Petch' }
];
async function cargarFuentes() {
  if (!document.getElementById('boceto-fuentes')) {
    const l = document.createElement('link'); l.id = 'boceto-fuentes'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Outfit:wght@800&family=Exo+2:wght@800&family=Saira:wght@800&family=Oxanium:wght@800&family=Rajdhani:wght@700&family=Chakra+Petch:wght@700&display=block';
    document.head.appendChild(l);
    await new Promise((r) => { l.onload = r; l.onerror = r; });
  }
  await Promise.all(FUENTES.map((f) => document.fonts.load(`${f.peso} 40px "${f.familia}"`, '0123456789,METROS')));
}

const NOMBRES = {
  galibo: { hoy: 'Hoy', medida: 'A · Medida grande', oscura: 'B · Señal oscura', sola: 'C · Sin señal' },
  lugares: { hoy: 'Hoy', contorno: 'A · Contorno oscuro', grande: 'C · Grande con aro', final: 'A + tamaño y aro de C' }
};

/* ---------- el lienzo del boceto ---------- */
function mapaDeFondo() {
  return lienzo(1024, 1024, (g, w, h) => {
    g.fillStyle = '#262c37'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2b323e';
    for (let i = 0; i < 40; i++) g.fillRect((i * 173) % w, (i * 311) % h, 60 + (i % 5) * 18, 40 + (i % 3) * 22);
    g.strokeStyle = '#3a4352'; g.lineWidth = 10;
    for (let x = 60; x < w; x += 190) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 40, h); g.stroke(); }
    for (let y = 90; y < h; y += 170) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 25); g.stroke(); }
  });
}

export async function montar(cual, solo = null, fuentes = null) {
  document.getElementById('boceto-caras')?.remove();
  await document.fonts.load('900 80px Inter');
  if (fuentes) await cargarFuentes();
  const capa = document.createElement('div');
  capa.id = 'boceto-caras';
  Object.assign(capa.style, { position: 'fixed', inset: '0', zIndex: 99999, background: '#0b1117', fontFamily: 'Inter, system-ui, sans-serif', color: '#e8eef4' });
  document.body.appendChild(capa);
  const W = 1100, H = 720;
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { width: '100%', height: 'auto', display: 'block' });
  capa.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(2); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;

  const escena = new THREE.Scene();
  escena.add(new THREE.HemisphereLight(0xcfe0ff, 0x16202c, 1.1));
  const sol = new THREE.DirectionalLight(0xffffff, 2.0); sol.position.set(-45, 70, -30);
  const contra = new THREE.DirectionalLight(0x7fd6ff, 1.6); contra.position.set(40, 30, -70);
  escena.add(sol, contra);
  const pm = new THREE.PMREMGenerator(renderer);
  const cielo = new THREE.Scene();
  cielo.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: lienzo(16, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#9fdcff'); gr.addColorStop(0.45, '#2a3b52'); gr.addColorStop(0.55, '#24384c'); gr.addColorStop(1, '#152230');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }) })));
  escena.environment = pm.fromScene(cielo, 0.02).texture; escena.environmentIntensity = 0.7;
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ map: mapaDeFondo(), toneMapped: false }));
  suelo.rotation.x = -Math.PI / 2; escena.add(suelo);

  const camara = new THREE.PerspectiveCamera(30, W / H, 1, 2000);
  const d = 150, p = PITCH * Math.PI / 180;
  camara.position.set(0, d * Math.cos(p), d * Math.sin(p)); camara.lookAt(0, 0, 0);

  const variantes = fuentes ? fuentes.map((_, i) => i) : solo ? [solo] : Object.keys(NOMBRES[cual]);
  const zoom = solo ? 1.55 : 1;
  const filas = cual === 'galibo'
    ? [{ color: COLOR_DE_AVISO.noPasa, dato: 3.9, titulo: 'No pasás' }, { color: COLOR_DE_AVISO.justo, dato: 4.25, titulo: 'Justo' }]
    : [['gomeria', 'auxilio', 'comer'], ['taller', 'estacion', 'playa']];
  const sep = 17;
  const etiquetas = [];
  variantes.forEach((v, c) => {
    const x0 = (c - (variantes.length - 1) / 2) * sep * (cual === 'galibo' ? 1.32 : 1.42);
    if (cual === 'galibo') {
      filas.forEach((f, r) => {
        const caraGeo = v === 'hoy' ? null : new THREE.PlaneGeometry(2.08, 1.82);
        const cara = () => fuentes ? (fuentes[v].estilo ? galiboElegante(f.dato, fuentes[v].f, fuentes[v].estilo) : GALIBO.sola(f.dato, fuentes[v])) : GALIBO[v](f.dato);
        const g = armar({ tipo: 'globo', color: f.color, cara: cara(), caraGeo });
        g.position.set(x0, 0, -20 + r * 21); escena.add(g);
        const chico = armar({ tipo: 'globo', color: f.color, cara: cara(), caraGeo });
        chico.scale.setScalar(0.42); chico.position.set(x0 - 3.4 + r * 6.8, 0, 24); escena.add(chico);
      });
    } else {
      [...filas[0], ...filas[1]].forEach((n, i) => {
        const g = armar({ tipo: 'pin', color: COLOR_DE_LUGAR[n], cara: LUGARES[v](n, COLOR_DE_LUGAR[n]) });
        g.scale.setScalar(0.74 * zoom);
        g.position.set(x0 + ((i % 3) - 1) * (solo ? 13.5 : 7.7), 0, (-24 + Math.floor(i / 3) * 20) * (solo ? 1.2 : 1) + (solo ? 10 : 0)); escena.add(g);
        const chico = armar({ tipo: 'pin', color: COLOR_DE_LUGAR[n], cara: LUGARES[v](n, COLOR_DE_LUGAR[n]) });
        chico.scale.setScalar(0.3); chico.position.set(x0 + ((i % 3) - 1) * 3.6 + (Math.floor(i / 3) - 0.5) * 1.6, 0, 19 + Math.floor(i / 3) * 4 + (solo ? 8 : 0)); escena.add(chico);
      });
    }
    etiquetas.push({ x: x0, texto: fuentes ? fuentes[v].nombre : NOMBRES[cual][v] });
  });
  renderer.render(escena, camara);

  // La imagen del boceto: el 3D más los títulos, a tamaño fijo.
  const k = 2;
  const out = document.createElement('canvas'); out.width = W * k; out.height = H * k;
  const g = out.getContext('2d');
  g.drawImage(canvas, 0, 0);
  g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const e of etiquetas) {
    const s = new THREE.Vector3(e.x, 0, -40).project(camara);
    const x = (s.x + 1) / 2 * W;
    g.font = '700 17px Inter, system-ui'; const ancho = g.measureText(e.texto).width + 22;
    g.fillStyle = 'rgba(11,17,23,0.85)'; g.beginPath(); g.roundRect(x - ancho / 2, 14, ancho, 32, 10); g.fill();
    g.fillStyle = '#e8eef4'; g.fillText(e.texto, x, 31);
  }
  g.textAlign = 'left'; g.font = '600 15px Inter, system-ui'; g.fillStyle = '#9aaabb';
  g.fillText(cual === 'galibo' ? 'Arriba, de cerca (rojo: no pasás · ámbar: justo). Abajo, a tamaño de teléfono.' : 'Arriba, de cerca. Abajo, a tamaño de teléfono.', 16, H - 20);
  const datos = out.toDataURL('image/png');
  capa.replaceChildren(Object.assign(new Image(), { src: datos, style: 'width:100%;display:block' }));
  renderer.dispose();
  return datos;
}
