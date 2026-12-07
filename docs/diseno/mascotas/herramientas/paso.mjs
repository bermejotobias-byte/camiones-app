import { leerRaw } from './pixelar.mjs'; import { paso } from './recortar.mjs';
for (const f of process.argv.slice(2)) { const img = leerRaw(f);
  // también vertical
  const t = { w: img.h, h: img.w, px: new Uint8ClampedArray(img.px.length) };
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) t.px.set(img.px.subarray((y*img.w+x)*4,(y*img.w+x)*4+4), (x*img.h+y)*4);
  console.log(f, paso(img).toFixed(2), paso(t).toFixed(2)); }
