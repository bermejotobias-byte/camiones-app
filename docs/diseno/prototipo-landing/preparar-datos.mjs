/**
 * Boceto de la landing: arma `datos.json` con la Red de Transito Pesado y los lugares de la app,
 * proyectados a un plano local (1 unidad = 100 m, el norte hacia -z).
 *
 *   node docs/diseno/prototipo-landing/preparar-datos.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const raiz = new URL('../../../', import.meta.url);
const leer = (ruta) => JSON.parse(readFileSync(new URL(ruta, raiz), 'utf8'));

const LON0 = -58.4418;
const LAT0 = -34.6199;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320 / 100;
const KZ = 110540 / 100;
const r2 = (n) => Math.round(n * 100) / 100;
const proyectar = (lon, lat) => [r2((lon - LON0) * KX), r2(-(lat - LAT0) * KZ)];

const red = leer('src/TruckNavigator.Api/wwwroot/data/red-transito-pesado.geojson').features.map((f) => {
  const nombre = f.properties?.name ?? '';
  return {
    a: /^(Autopista|Avenida General Paz|Avenida Lugones|Avenida Cantilo)/.test(nombre) ? 1 : 0,
    p: f.geometry.coordinates.flatMap(([lon, lat]) => proyectar(lon, lat))
  };
});

const CATEGORIA = {
  FuelStation: 'estacion',
  TyreShop: 'gomeria',
  RepairShop: 'taller',
  TruckFriendlyEatery: 'parador',
  TruckParking: 'parador',
  HeavyRoadsideAssistance: 'taller'
};

const pois = ['pois-caba-curados.json', 'pois-caba-relevamiento-2026-09.json', 'pois-caba-osm.json']
  .flatMap((archivo) => leer(`src/TruckNavigator.Infrastructure/Data/${archivo}`).pois)
  .filter((p) => CATEGORIA[p.category])
  .map((p) => {
    const [x, z] = proyectar(p.longitude, p.latitude);
    return { x, z, c: CATEGORIA[p.category] };
  });

// El contorno de la Ciudad (IGN, el mismo anillo que usa el ruteo). La costa viene cerrada con una caja
// rio adentro: se recorta a 1,5 km del puerto para que el tablero no sea medio rio.
const RIO = -58.335;
const anillo = readFileSync(new URL('src/TruckNavigator.Domain/Routing/LimiteDeCaba.Anillo.cs', raiz), 'utf8');
const borde = [...anillo.matchAll(/\((-?\d+\.\d+),\s*(-?\d+\.\d+)\)/g)]
  .map(([, lon, lat]) => proyectar(Math.min(Number(lon), RIO), Number(lat)))
  .filter((p, i, todos) => i === 0 || p[0] !== todos[i - 1][0] || p[1] !== todos[i - 1][1]);

writeFileSync(new URL('./datos.json', import.meta.url), JSON.stringify({ red, pois, borde }));
console.log(`borde: ${borde.length} puntos`);

// Donde hay mas Red y mas lugares: para elegir adonde mira la camara.
const celda = 14;
const cuenta = new Map();
const sumar = (x, z, peso) => {
  const k = `${Math.floor(x / celda)},${Math.floor(z / celda)}`;
  cuenta.set(k, (cuenta.get(k) ?? 0) + peso);
};
for (const l of red) for (let i = 0; i < l.p.length; i += 2) sumar(l.p[i], l.p[i + 1], 1);
for (const p of pois) sumar(p.x, p.z, 25);
const mejores = [...cuenta].sort((a, b) => b[1] - a[1]).slice(0, 6)
  .map(([k, v]) => `${k.split(',').map((n) => (Number(n) + 0.5) * celda).join(' , ')} -> ${v}`);
console.log(`red: ${red.length} tramos, ${red.reduce((s, l) => s + l.p.length / 2, 0)} puntos; lugares: ${pois.length}`);
console.log(mejores.join('\n'));
