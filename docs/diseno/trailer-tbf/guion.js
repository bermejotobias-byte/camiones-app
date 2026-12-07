/**
 * El guion del tráiler de TBF: una entrada por toma.
 *
 * `titulo` es el nombre corto de la función y `globo` la frase que la vende (90
 * caracteres como mucho, y sólo lo que la app hace hoy). `corto` dice si la toma
 * entra en el corte corto, y `duraCorta` cuánto dura ahí.
 *
 * Desde el 17/11/2026 las tomas son videos grabados en el teléfono de verdad
 * (`adb shell screenrecord`, en `telefono/`): `desde` y `hasta` son el tramo del
 * video en milisegundos, y ese tramo entra justo en `dura`. Una toma muestra UNA
 * cosa, con tiempo para leer su globo. Las tomas de texto (apertura, gancho,
 * ecosistema y cierre) muestran `grande` en lugar del teléfono.
 */

export const ACTOS = [
  { id: 'apertura', titulo: 'TBF' },
  { id: 'gps', titulo: 'El GPS que piensa como camión' },
  { id: 'comunidad', titulo: 'Del camionero para los camioneros' },
  { id: 'lugar', titulo: 'Tu lugar en la ruta' },
  { id: 'juegos', titulo: 'Las paradas también se disfrutan' },
  { id: 'cierre', titulo: 'TBF' }
];

const video = (archivo, desde, hasta) => ({ tipo: 'video', src: `telefono/${archivo}.mp4`, desde, hasta });

export const TOMAS = [
  {
    id: 'apertura', acto: 'apertura',
    titulo: 'Trucker Best Friend',
    grande: 'TBF',
    globo: 'Del camionero para los camioneros.',
    medio: { tipo: 'texto' },
    dura: 4000, corto: true, duraCorta: 4000
  },
  {
    id: 'gancho', acto: 'apertura',
    titulo: 'El problema',
    grande: 'Un camión no es un auto.',
    globo: 'Los navegadores de siempre te mandan por donde tu camión no pasa.',
    medio: { tipo: 'texto' },
    dura: 4500, corto: true, duraCorta: 4500
  },
  {
    id: 'ciudad', acto: 'gps',
    titulo: 'Un mapa para camiones',
    globo: 'La Red de Tránsito Pesado en neón, los gálibos y los lugares para tu camión.',
    medio: video('tbf-ciudad', 0, 10500),
    dura: 7000, corto: true, duraCorta: 7000
  },
  {
    id: 'galibos', acto: 'gps',
    titulo: 'Gálibos a color',
    globo: 'Cada puente con su altura. Verde: tu camión pasa. Rojo: no pasa.',
    medio: video('tbf-galibos', 0, 8250),
    dura: 5500, corto: true, duraCorta: 5500
  },
  {
    id: 'ruta', acto: 'gps',
    titulo: 'La ruta de tu camión',
    globo: 'Elegís el destino y la ruta sale calculada con el alto, el largo y el peso de tu camión.',
    medio: video('tbf-gps-1', 63000, 76000),
    dura: 8000, corto: true, duraCorta: 8000
  },
  {
    id: 'arrancar', acto: 'gps',
    titulo: 'Arrancás',
    globo: 'Un toque y la vista se pone detrás del camión. Tu ruta en turquesa.',
    medio: video('tbf-gps-1', 101000, 116000),
    dura: 9000, corto: true, duraCorta: 9000
  },
  {
    id: 'viaje', acto: 'gps',
    titulo: 'El viaje',
    globo: 'Cada giro con su calle y su distancia, antes de llegar. Sin sorpresas.',
    medio: video('tbf-gps-2', 13000, 25000),
    dura: 8000, corto: true, duraCorta: 8000
  },
  {
    id: 'lugares', acto: 'comunidad',
    titulo: 'Lugares para tu camión',
    globo: 'Gomerías, talleres, estaciones y dónde comer. Tocás uno y ves su ficha.',
    medio: video('tbf-lugar', 1000, 9000),
    dura: 5500, corto: true, duraCorta: 5500
  },
  {
    id: 'valorar', acto: 'comunidad',
    titulo: '¿Es apto para tu camión?',
    globo: 'Lo votan los camioneros: ves cuántos con un camión como el tuyo lo recomiendan.',
    medio: video('tbf-lugar', 16000, 25000),
    dura: 6000, corto: true, duraCorta: 6000
  },
  {
    id: 'experiencia', acto: 'comunidad',
    titulo: 'Tu experiencia',
    globo: 'Baños, atención, duchas: lo que importa en una parada, contado por quien paró.',
    medio: video('tbf-lugar', 40000, 48000),
    dura: 5500, corto: true, duraCorta: 5500
  },
  {
    id: 'ecosistema', acto: 'lugar',
    titulo: 'Un ecosistema',
    grande: 'Mucho más que un GPS.',
    globo: 'Seguís a otros camioneros, chateás, competís en rankings y ligas, y los retás a duelo.',
    medio: { tipo: 'texto' },
    dura: 5000, corto: true, duraCorta: 5000
  },
  {
    id: 'chat', acto: 'lugar',
    titulo: 'Chat en vivo',
    globo: 'Entre camioneros: texto, audio, foto y tu ubicación para armar la ruta.',
    medio: video('tbf-chat', 11000, 29000),
    dura: 11000, corto: true, duraCorta: 11000
  },
  {
    id: 'trivia-elegir', acto: 'juegos',
    titulo: 'La Trivia del camionero',
    globo: 'Elegís la dificultad y las categorías, o dejás que decida el azar.',
    medio: video('tbf-trivia', 0, 15000),
    dura: 9500, corto: true, duraCorta: 9500
  },
  {
    id: 'trivia', acto: 'juegos',
    titulo: 'Rutas, camiones y oficio',
    globo: 'Escribís la respuesta y sumás el doble. Si te trabás, pedís las opciones.',
    medio: video('tbf-trivia', 15000, 29000),
    dura: 9000, corto: true, duraCorta: 9000
  },
  {
    id: 'donde', acto: 'juegos',
    titulo: '¿Dónde estoy?',
    globo: 'Una foto en 360° de una ruta argentina. Mirás alrededor…',
    medio: video('tbf-donde', 8000, 27000),
    dura: 9500, corto: true, duraCorta: 9500
  },
  {
    id: 'donde-pin', acto: 'juegos',
    titulo: '¿Qué ruta es?',
    globo: '…y marcás en el mapa. Cuanto más cerca, más EXP.',
    medio: video('tbf-donde', 36500, 47000),
    dura: 6500, corto: true, duraCorta: 6500
  },
  {
    id: 'cruza', acto: 'juegos',
    titulo: 'Cruzá, Mono',
    globo: 'Un arcade porteño para la espera en la descarga.',
    medio: video('tbf-cruza', 2000, 11750),
    dura: 6500, corto: true, duraCorta: 6500
  },
  {
    id: 'cierre', acto: 'cierre',
    titulo: 'Trucker Best Friend',
    grande: 'TBF',
    globo: 'Del camionero para los camioneros. Trabajemos juntos.',
    medio: { tipo: 'texto' },
    dura: 6000, corto: true, duraCorta: 6000
  }
];
