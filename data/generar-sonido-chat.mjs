/**
 * El sonido del chat (spec 2026-10-26-lo-social-parte-3-chat §7 y §12): dos notas cortas, la segunda
 * más aguda —un "tin-ton" que sube—, de ~0,35 s en total, en un WAV PCM de 16 bits, mono, 44,1 kHz.
 *
 * Suena cuando llega un mensaje con la app abierta, y durante el viaje, donde no se muestra nada en la
 * pantalla. Por eso es corto y no se parece a nada del viaje: los avisos de la ruta hablan y vibran, no
 * suenan, y una campanita que sube no se confunde con una voz.
 *
 * Es SINTETIZADO, no grabado: no hay nada que licenciar, es el mismo archivo cada vez que se corre, y
 * los dos destinos reciben bytes idénticos. Cada nota entra con un ataque de 6 ms y sale con una
 * caída exponencial que termina en cero —sin escalón al empezar ni al cortar, que es lo que se oye como
 * un clic—, y el volumen queda en 0,6 de la escala para que no sature el parlante del teléfono.
 *
 * Escribe, y se commitean los dos:
 *   src/TruckNavigator.Api/wwwroot/sonidos/chat.wav        (lo reproduce la web, en el navegador)
 *   src/TruckNavigator.Mobile/Resources/Raw/chat.wav       (lo reproduce la cáscara Android)
 *
 * Correr con:  node data/generar-sonido-chat.mjs
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FRECUENCIA_DE_MUESTREO = 44_100;

/** Las dos notas: E5 y B5 (una quinta arriba), con lo que dura cada una. */
export const NOTAS = [
  { hz: 659.25, segundos: 0.14 },
  { hz: 987.77, segundos: 0.21 }
];

const VOLUMEN = 0.6;
const ATAQUE_S = 0.006;
const CAIDA_POR_SEGUNDO = 9;     // e^-9 por segundo: a los 0,2 s queda en ~16 %
const FUNDIDO_FINAL_S = 0.02;

/** Una nota: seno con su segundo armónico (le da algo de campana), ataque, caída y fundido al final. */
function nota({ hz, segundos }) {
  const n = Math.round(segundos * FRECUENCIA_DE_MUESTREO);
  const muestras = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const t = i / FRECUENCIA_DE_MUESTREO;
    const tono = Math.sin(2 * Math.PI * hz * t) + 0.25 * Math.sin(2 * Math.PI * 2 * hz * t);
    const ataque = Math.min(1, t / ATAQUE_S);
    const caida = Math.exp(-CAIDA_POR_SEGUNDO * t);
    const fundido = Math.min(1, (segundos - t) / FUNDIDO_FINAL_S);
    muestras[i] = tono / 1.25 * ataque * caida * fundido * VOLUMEN;
  }

  return muestras;
}

/** El WAV completo (cabecera de 44 bytes y las muestras de 16 bits), como Buffer. */
export function generarSonidoChat() {
  const partes = NOTAS.map(nota);
  const total = partes.reduce((suma, p) => suma + p.length, 0);
  const datos = Buffer.alloc(total * 2);

  let escritas = 0;
  for (const parte of partes) {
    for (const muestra of parte) {
      datos.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(muestra * 32767))), escritas * 2);
      escritas++;
    }
  }

  const cabecera = Buffer.alloc(44);
  cabecera.write('RIFF', 0, 'ascii');
  cabecera.writeUInt32LE(36 + datos.length, 4);
  cabecera.write('WAVE', 8, 'ascii');
  cabecera.write('fmt ', 12, 'ascii');
  cabecera.writeUInt32LE(16, 16);                            // tamaño del bloque fmt
  cabecera.writeUInt16LE(1, 20);                             // PCM
  cabecera.writeUInt16LE(1, 22);                             // mono
  cabecera.writeUInt32LE(FRECUENCIA_DE_MUESTREO, 24);
  cabecera.writeUInt32LE(FRECUENCIA_DE_MUESTREO * 2, 28);    // bytes por segundo
  cabecera.writeUInt16LE(2, 32);                             // bytes por muestra
  cabecera.writeUInt16LE(16, 34);                            // bits por muestra
  cabecera.write('data', 36, 'ascii');
  cabecera.writeUInt32LE(datos.length, 40);

  return Buffer.concat([cabecera, datos]);
}

/** Dónde se escribe, desde la raíz del repositorio. */
export const DESTINOS = [
  'src/TruckNavigator.Api/wwwroot/sonidos/chat.wav',
  'src/TruckNavigator.Mobile/Resources/Raw/chat.wav'
];

/** Escribe el WAV en los dos destinos. Devuelve las rutas escritas. */
export function escribirSonidoChat(raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  const wav = generarSonidoChat();

  return DESTINOS.map((destino) => {
    const ruta = resolve(raiz, destino);
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, wav);
    return ruta;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const ruta of escribirSonidoChat()) console.log(`escrito ${ruta}`);
}
