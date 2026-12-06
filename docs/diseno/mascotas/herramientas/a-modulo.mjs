// Pasa la salida de cortar2.mjs (out/g-<nombre>.json) al módulo que lee la página.
// node a-modulo.mjs out/g-m-junto.json ../pagina/js/mono-sf2.js "Hojas del Mono TBF"
import fs from 'node:fs'; const [, , f, o, t = 'Hojas'] = process.argv;
fs.writeFileSync(o, `// ${t} (ChatGPT): 1-9 muecas, 10-13 reposo, 14-18 anticipación. Índices de paleta en base64, 255 = vacío\nexport const MUECAS = ${fs.readFileSync(f, 'utf8')};\n`);
console.log(o, fs.statSync(o).size);
