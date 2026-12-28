// Small parquet to CSV converter, no packages needed. Covers what the hoopR files use (zstd, dictionary,
// plain, delta). Replace with DuckDB read_parquet once the pipeline moves to DuckDB in phase 2.
// Usage: node parquet_to_csv.mjs <out dir> <col,col,...> <file.parquet> [...]
import fs from 'fs';import z from 'zlib';import path from 'path';
class T{constructor(b,p=0){this.b=b;this.p=p}
 uv(){let r=0n,s=0n,c;do{c=this.b[this.p++];r|=BigInt(c&127)<<s;s+=7n}while(c&128);return r}
 n(){return Number(this.uv())}
 zz(){const v=this.uv();return Number((v>>1n)^-(v&1n))}
 val(t){switch(t){case 1:return true;case 2:return false;case 3:return this.b.readInt8(this.p++);case 4:case 5:case 6:return this.zz();
  case 7:{const v=this.b.readDoubleLE(this.p);this.p+=8;return v}
  case 8:{const l=this.n();const v=this.b.subarray(this.p,this.p+l);this.p+=l;return v}
  case 9:case 10:{const h=this.b[this.p++];let l=h>>4;const et=h&15;if(l==15)l=this.n();const a=[];for(let i=0;i<l;i++)a.push(et<=2?this.b[this.p++]==1:this.val(et));return a}
  case 11:{const l=this.n();if(!l)return[];const kt=this.b[this.p++];const a=[];for(let i=0;i<l;i++)a.push([this.val(kt>>4),this.val(kt&15)]);return a}
  case 12:return this.st();default:throw Error('t'+t)}}
 st(){const o={};let id=0;for(;;){const h=this.b[this.p++];if(h==0)return o;const d=h>>4;id=d?id+d:this.zz();o[id]=this.val(h&15)}}}
function rle(b,p,end,bw,n){const o=[];if(bw==0){return Array(n).fill(0)}const by=(bw+7)>>3;const t=new T(b,p);
 while(o.length<n&&t.p<end){const h=t.n();if(h&1){const cnt=(h>>1)*8;let bit=t.p*8;for(let i=0;i<cnt;i++){let v=0;for(let k=0;k<bw;k++,bit++)if(b[bit>>3]>>(bit&7)&1)v+=2**k;if(o.length<n)o.push(v)}t.p+=(h>>1)*bw}
  else{let v=0;for(let k=0;k<by;k++)v+=b[t.p++]*2**(8*k);for(let i=0;i<h>>1&&o.length<n;i++)o.push(v)}}return o}
function delta(b,p){const t=new T(b,p);const bs=t.n(),mb=t.n(),tot=t.n();let v=t.zz();const o=tot?[v]:[];const per=bs/mb;
 while(o.length<tot){const min=t.zz();const w=[...b.subarray(t.p,t.p+mb)];t.p+=mb;for(let m=0;m<mb&&o.length<tot;m++){let bit=t.p*8;for(let i=0;i<per;i++){let d=0;for(let k=0;k<w[m];k++,bit++)if(b[bit>>3]>>(bit&7)&1)d+=2**k;if(o.length<tot){v+=min+d;o.push(v)}}t.p+=w[m]*per/8}}return[o,t.p]}
function plain(b,p,ty,n){const o=[];for(let i=0;i<n;i++){switch(ty){case 0:o.push(b[p+(i>>3)]>>(i&7)&1);break;case 1:o.push(b.readInt32LE(p));p+=4;break;case 2:o.push(Number(b.readBigInt64LE(p)));p+=8;break;case 4:o.push(b.readFloatLE(p));p+=4;break;case 5:o.push(b.readDoubleLE(p));p+=8;break;case 6:{const l=b.readUInt32LE(p);o.push(b.toString('utf8',p+4,p+4+l));p+=4+l;break}default:throw Error('ty'+ty)}}return o}
const dec=(b,c,sz)=>c==0?b:c==6?z.zstdDecompressSync(b):c==2?z.gunzipSync(b):(()=>{throw Error('codec '+c)})();
export function read(f,cols){const b=fs.readFileSync(f);const ml=b.readUInt32LE(b.length-8);const m=new T(b,b.length-8-ml).st();const out={};const sch=m[2].slice(1);
 for(const rg of m[4])for(const cc of rg[1]){const c=cc[3],nm=c[3].map(String).join('.');if(cols&&!cols.includes(nm))continue;
  const opt=sch.find(s=>String(s[4])==nm)?.[3]==1;const a=out[nm]??=[];let p=Math.min(c[9],c[11]??c[9]),got=0,dict;
  while(got<c[5]){const t=new T(b,p);const h=t.st();const raw=b.subarray(t.p,t.p+h[3]);p=t.p+h[3];
   if(h[1]==2){dict=plain(dec(raw,c[4]),0,c[1],h[7][1]);continue}
   let d,n,enc,defs,q=0;
   if(h[1]==0){d=dec(raw,c[4]);n=h[5][1];enc=h[5][2];if(opt){const l=d.readUInt32LE(0);defs=rle(d,4,4+l,1,n);q=4+l}}
   else{const v=h[8];n=v[1];enc=v[4];const dl=v[5]+v[6];if(opt)defs=rle(raw,v[6],dl,1,n);d=v[7]===false?raw.subarray(dl):dec(raw.subarray(dl),c[4])}
   const nn=defs?defs.reduce((x,y)=>x+y,0):n;let vals;
   if(enc==0)vals=plain(d,q,c[1],nn);else if(enc==2||enc==8){vals=nn?rle(d,q+1,d.length,d[q],nn).map(i=>dict[i]):[]}
   else if(enc==5)vals=nn?delta(d,q)[0]:[];else if(enc==3){const l=d.readUInt32LE(q);vals=rle(d,q+4,q+4+l,1,nn)}
   else if(enc==6){const[ls,e]=delta(d,q);let r=e;vals=ls.map(l=>{const s=d.toString('utf8',r,r+l);r+=l;return s})}else throw Error('enc'+enc+nm);
   if(vals.length!=nn)throw Error(`len ${nm} ${vals.length} ${nn}`);
   let k=0;for(let i=0;i<n;i++)a.push(defs&&!defs[i]?null:vals[k++]);got+=n}}
 return{rows:m[3],cols:out,schema:sch.map(s=>String(s[4]))}}
// Only when run directly, so merge_parquet.mjs can use read().
const direct=process.argv[1]&&path.basename(process.argv[1])==='parquet_to_csv.mjs';
const [out,cols,...fsx]=direct?process.argv.slice(2):[];
for(const f of fsx){const r=read(f,cols.split(','));const K=cols.split(',');const q=v=>v==null?'':/[",\n]/.test(v)?'"'+String(v).replace(/"/g,'""')+'"':v;
 const L=[K.join(',')];for(let i=0;i<r.rows;i++)L.push(K.map(k=>q(r.cols[k]?.[i])).join(','));fs.writeFileSync(path.join(out,path.basename(f,'.parquet')+'.csv'),L.join('\n')+'\n')}
