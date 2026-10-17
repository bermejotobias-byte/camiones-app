const fs=require("fs");
const R=require("./rutas.json").elements, B=require("./base.json").elements;
const W=390,H=640, PAD=18;
// limite: unir los outer de la relacion en anillos
const rel=B.find(e=>e.type==="relation"&&e.tags.boundary);
let segs=rel.members.filter(m=>m.type==="way"&&m.role==="outer").map(m=>m.geometry.map(p=>[p.lon,p.lat]));
const rings=[];while(segs.length){let r=segs.shift();let grew=true;while(grew){grew=false;for(let i=0;i<segs.length;i++){const s=segs[i],a=r[r.length-1];const eq=(p,q)=>Math.abs(p[0]-q[0])<1e-7&&Math.abs(p[1]-q[1])<1e-7;if(eq(a,s[0])){r=r.concat(s.slice(1));}else if(eq(a,s[s.length-1])){r=r.concat(s.slice(0,-1).reverse());}else continue;segs.splice(i,1);grew=true;break}}rings.push(r)}
const all=rings.flat();let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;for(const [x,y] of all){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
const k=Math.cos((minY+maxY)/2*Math.PI/180);const sx=(W-2*PAD)/((maxX-minX)*k),sy=(H-2*PAD)/(maxY-minY);const s=Math.min(sx,sy);
const ox=(W-(maxX-minX)*k*s)/2, oy=(H-(maxY-minY)*s)/2;
const P=([x,y])=>[ox+(x-minX)*k*s, oy+(maxY-y)*s];
function dp(pts,eps){if(pts.length<3)return pts;let dm=0,ix=0;const [a,b]=[pts[0],pts[pts.length-1]];for(let i=1;i<pts.length-1;i++){const p=pts[i];const dx=b[0]-a[0],dy=b[1]-a[1];const d=Math.abs(dy*p[0]-dx*p[1]+b[0]*a[1]-b[1]*a[0])/(Math.hypot(dx,dy)||1);if(d>dm){dm=d;ix=i}}if(dm>eps)return dp(pts.slice(0,ix+1),eps).slice(0,-1).concat(dp(pts.slice(ix),eps));return [a,b]}
const path=(pts,close)=>{const q=dp(pts.map(P),0.6);return "M"+q.map(p=>p[0].toFixed(1)+" "+p[1].toFixed(1)).join("L")+(close?"Z":"")};
const limite=rings.map(r=>path(r,true)).join("");
// rutas por ref
const porRef=new Map();for(const w of R){let ref=(w.tags.ref||"").split(";")[0].trim();if(!/^(RN|RP)\s?\d/i.test(ref))continue;ref=ref.toUpperCase().replace(/^(RN|RP)\s?/,"$1 ");const g=w.geometry.map(p=>[p.lon,p.lat]);if(!porRef.has(ref))porRef.set(ref,[]);porRef.get(ref).push(g)}
const largo=g=>g.reduce((a,p,i)=>i?a+Math.hypot((p[0]-g[i-1][0])*k,p[1]-g[i-1][1]):0,0);
const refs=[...porRef].map(([ref,gs])=>({ref,nac:ref.startsWith("RN"),gs,len:gs.reduce((a,g)=>a+largo(g),0)})).sort((a,b)=>b.len-a.len);
const nac=refs.filter(r=>r.nac&&!/V/.test(r.ref)), prov=refs.filter(r=>!r.nac).slice(0,40);
const dPath=r=>r.gs.map(g=>path(g,false)).join("");
// etiquetas: punto medio del tramo mas largo
const etiqueta=r=>{const g=r.gs.reduce((a,b)=>largo(b)>largo(a)?b:a);const p=P(g[Math.floor(g.length/2)]);return {ref:r.ref,x:p[0],y:p[1],nac:r.nac}};
const etiquetas=nac.slice(0,12).map(etiqueta).concat(prov.slice(0,8).map(etiqueta));
// lagos: los mas grandes
const lagos=B.filter(e=>e.tags&&e.tags.natural==="water").map(e=>{const geoms=e.type==="way"?[e.geometry]:e.members.filter(m=>m.role==="outer"&&m.geometry).map(m=>m.geometry);const pts=geoms.flat().map(p=>[p.lon,p.lat]);let a=0;for(const g of geoms){for(let i=1;i<g.length;i++)a+=(g[i-1].lon*g[i].lat-g[i].lon*g[i-1].lat)}return {name:e.tags.name,geoms,area:Math.abs(a)}}).sort((a,b)=>b.area-a.area).slice(0,6);
const lagosD=lagos.map(l=>l.geoms.map(g=>path(g.map(p=>[p.lon,p.lat]),true)).join("")).join("");
// ciudades
const pueblos=B.filter(e=>e.type==="node").map(e=>({n:e.tags.name,city:e.tags.place==="city",pop:+(e.tags.population||0),p:P([e.lon,e.lat])})).sort((a,b)=>(b.city-a.city)||(b.pop-a.pop)).filter(p=>!["La Calera","Villa Allende","Alta Gracia"].includes(p.n)).slice(0,12);
fs.writeFileSync("mapa.json",JSON.stringify({W,H,limite,nac:nac.map(r=>({ref:r.ref,d:dPath(r)})),prov:prov.map(r=>({ref:r.ref,d:dPath(r)})),etiquetas,lagosD,lagos:lagos.map(l=>l.name),pueblos}));
console.log("nac",nac.map(r=>r.ref).join(" "));console.log("prov",prov.slice(0,15).map(r=>r.ref).join(" "));console.log("lagos",lagos.map(l=>l.name).join(" | "));console.log("pueblos",pueblos.map(p=>p.n).join(", "));console.log("bytes",fs.statSync("mapa.json").size);
const extra={foto:P([-64.47647,-31.16970]),pin:P([-64.4930,-31.1935]),rn38:(porRef.get("RN 38")||[]).map(g=>path(g,false)).join("")};
fs.writeFileSync("extra.json",JSON.stringify(extra));console.log("foto",extra.foto,"pin",extra.pin);
