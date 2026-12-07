/**
 * La música del tráiler: una base instrumental de publicidad, generada con Web Audio
 * (sin archivos ni licencias). Do – Sol – La menor – Fa a 104 BPM: colchón de acordes,
 * un arpegio de pulsos, bajo y un pulso suave de bombo y platillo.
 *
 *   const m = crearMusica();  m.empezar();  …  m.terminar(3);   m.salida  →  MediaStream
 */

const BPM = 104;
const NEGRA = 60 / BPM;
// Cada acorde dura un compás (4 negras). Notas MIDI.
const ACORDES = [
  [48, 55, 60, 64, 67],   // Do
  [43, 55, 59, 62, 67],   // Sol
  [45, 57, 60, 64, 69],   // La menor
  [41, 53, 57, 60, 65]    // Fa
];
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export function crearMusica() {
  const ctx = new AudioContext();
  const general = ctx.createGain();
  general.gain.value = 0;
  const destino = ctx.createMediaStreamDestination();
  // Un poco de espacio: un eco suave que realimenta, filtrado.
  const eco = ctx.createDelay(1);
  eco.delayTime.value = NEGRA * 0.75;
  const vuelta = ctx.createGain(); vuelta.gain.value = 0.28;
  const filtroEco = ctx.createBiquadFilter(); filtroEco.type = 'lowpass'; filtroEco.frequency.value = 2400;
  eco.connect(filtroEco).connect(vuelta).connect(eco);
  vuelta.connect(general);
  general.connect(ctx.destination);
  general.connect(destino);

  const ruido = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
  ruido.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });

  function colchon(notas, t, dur) {
    const filtro = ctx.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = 1300; filtro.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.6);
    g.gain.setValueAtTime(0.06, t + dur - 0.4);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.3);
    filtro.connect(g).connect(general);
    for (const n of notas.slice(1)) for (const des of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = des;
      o.connect(filtro); o.start(t); o.stop(t + dur + 0.4);
    }
  }
  function pulso(n, t, vol = 0.09) {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(n);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + NEGRA * 1.4);
    o.connect(g); g.connect(general); g.connect(eco);
    o.start(t); o.stop(t + NEGRA * 1.5);
  }
  function bajo(n, t, dur) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = hz(n - 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(general); o.start(t); o.stop(t + dur + 0.05);
  }
  function bombo(t) {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);
    o.connect(g).connect(general); o.start(t); o.stop(t + 0.32);
  }
  function platillo(t, vol = 0.035) {
    const s = ctx.createBufferSource(); s.buffer = ruido;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.07);
    s.connect(f).connect(g).connect(general); s.start(t); s.stop(t + 0.08);
  }

  let proximo = 0, compas = 0, reloj = null;
  // Los primeros dos compases sólo colchón y arpegio; después entra el ritmo.
  function programar() {
    while (proximo < ctx.currentTime + 1.5) {
      const notas = ACORDES[compas % 4];
      const t = proximo, dur = NEGRA * 4;
      colchon(notas, t, dur);
      bajo(notas[0], t, NEGRA * 1.8); bajo(notas[0], t + NEGRA * 2.5, NEGRA * 1.3);
      const arpegio = [notas[2], notas[3], notas[4], notas[3] + 12 - 12, notas[2] + 12, notas[4], notas[3], notas[4]];
      arpegio.forEach((n, i) => pulso(n + 12, t + i * NEGRA / 2, i % 2 ? 0.05 : 0.08));
      if (compas >= 2) for (let b = 0; b < 4; b++) {
        bombo(t + b * NEGRA);
        platillo(t + b * NEGRA + NEGRA / 2);
        if (b % 2) platillo(t + b * NEGRA + NEGRA * 0.75, 0.02);
      }
      proximo += dur; compas++;
    }
  }

  return {
    salida: destino.stream,
    async empezar() {
      await ctx.resume();
      proximo = ctx.currentTime + 0.1; compas = 0;
      general.gain.cancelScheduledValues(ctx.currentTime);
      general.gain.setValueAtTime(0, ctx.currentTime);
      general.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 2.5);
      programar();
      reloj = setInterval(programar, 300);
    },
    terminar(segundos = 3) {
      general.gain.cancelScheduledValues(ctx.currentTime);
      general.gain.setValueAtTime(general.gain.value, ctx.currentTime);
      general.gain.linearRampToValueAtTime(0, ctx.currentTime + segundos);
      setTimeout(() => clearInterval(reloj), segundos * 1000 + 200);
    }
  };
}
