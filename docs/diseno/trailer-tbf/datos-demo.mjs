/**
 * Los datos de demostración del chat del tráiler: un segundo camionero que le
 * escribe a la cuenta de prueba. Corre contra la API de demostración (:5081, su
 * propia base), nunca contra la de desarrollo.
 *
 *   node docs/diseno/trailer-tbf/datos-demo.mjs registrar
 *   node docs/diseno/trailer-tbf/datos-demo.mjs charlar "<enlace de confirmación del log>"
 */

const API = 'http://localhost:5081';
const OTRO = { email: 'ruta14@camiones.test', password: 'Ruta14-demo!' };
const DEMO = { email: 'demo@camiones.test', password: 'camion2026' };

async function pedir(metodo, ruta, { cuerpo, token } = {}) {
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* sin cuerpo */ }
  if (!r.ok) console.log(`  ${metodo} ${ruta} → ${r.status} ${texto.slice(0, 300)}`);
  return { ok: r.ok, status: r.status, json };
}

const entrar = async (c) => (await pedir('POST', '/api/auth/login', { cuerpo: c })).json?.accessToken;

const [, , paso, enlace] = process.argv;

if (paso === 'registrar') {
  const r = await pedir('POST', '/api/auth/register', { cuerpo: OTRO });
  console.log('registro:', r.status, '— el enlace de confirmación está en el log de la API');
} else if (paso === 'charlar') {
  if (enlace) {
    const u = new URL(enlace.replace(/&amp;/g, '&'));
    const r = await fetch(API + u.pathname + u.search);
    console.log('confirmación:', r.status);
  }
  const otro = await entrar(OTRO);
  const demo = await entrar(DEMO);
  if (!otro || !demo) throw new Error('no se pudo entrar');

  const perfil = await pedir('GET', '/api/profile', { token: demo });
  const mio = await pedir('PUT', '/api/profile', {
    token: otro,
    cuerpo: { ...perfil.json, alias: 'ruta14', fullName: 'Camionero de prueba', name: 'Camionero de prueba' }
  });
  console.log('perfil del otro:', mio.status);

  const inv = await pedir('POST', '/api/chat/invitaciones', { token: otro, cuerpo: { alias: 'demo', saludo: '¡Buenas! ¿Cómo viene la 14?' } });
  console.log('invitación:', inv.status, JSON.stringify(inv.json)?.slice(0, 200));
  const bandeja = await pedir('GET', '/api/chat', { token: demo });
  console.log('bandeja de demo:', JSON.stringify(bandeja.json)?.slice(0, 600));
} else if (paso === 'mensajes') {
  // Los mensajes que llegan "en vivo" mientras se graba: `enlace` es el id de la charla.
  const otro = await entrar(OTRO);
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const lineas = [
    [4000, { tipo: 'texto', texto: 'Pasé recién por Paso de los Libres, todo tranquilo.' }],
    [4500, { tipo: 'texto', texto: 'Ojo que en Concordia hay control de cargas.' }],
    [11000, { tipo: 'texto', texto: 'Dale, nos vemos en la parada. ¡Buen viaje!' }]
  ];
  for (const [antes, cuerpo] of lineas) {
    await espera(antes);
    const r = await pedir('POST', `/api/chat/${enlace}/mensajes`, { token: otro, cuerpo: { idDelTelefono: crypto.randomUUID(), ...cuerpo } });
    console.log('mensaje:', r.status);
  }
} else {
  console.log('uso: registrar | charlar "<enlace>" | mensajes <charla>');
}
