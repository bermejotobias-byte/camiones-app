import fs from 'node:fs'; const [, , a, b, o] = process.argv; const A = fs.readFileSync(a), B = fs.readFileSync(b);
const w = A.readUInt32LE(0), h = A.readUInt32LE(4); if (w !== B.readUInt32LE(0)) throw 'ancho'; const hd = Buffer.alloc(8); hd.writeUInt32LE(w, 0); hd.writeUInt32LE(h + B.readUInt32LE(4), 4);
fs.writeFileSync(o, Buffer.concat([hd, A.subarray(8), B.subarray(8)])); console.log(o, w, h + B.readUInt32LE(4));
