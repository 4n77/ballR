/* Usage: node test_five.cjs data. Checks the pack mode's data and rules over thousands of runs. */
const fs=require('fs'),R=new Function(fs.readFileSync(__dirname+'/five-rules.js','utf8')+';return FiveRules')(),D=JSON.parse(fs.readFileSync(process.argv[2]+'/five.json')),P=D.players,by=new Map(P.map(p=>[p[0],p]));
let bad=0;const ok=(c,m)=>{if(!c){bad++;if(bad<20)console.log('FAIL',m)}};
let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)%4294967296;return seed/4294967296};
ok(new Set(P.map(p=>p[0])).size===P.length,'ids repeat');ok(P.filter(p=>p[3]===4).length===15,'15 top cards');ok(D.teams.length===184,'184 teams');ok(D.xmas.length===12&&D.xmas.every(x=>by.has(x[0])),'12 holiday cards');
for(const p of P){ok(p[1]!==undefined&&p[2]&&/^[0-4]{1,2}$/.test(p[5])&&p[4]>=30&&p[4]<=100,'player '+p);ok(p[5].length<2||p[5][0]<p[5][1],'spots '+p)}
for(let t=0;t<5;t++)for(let s=0;s<5;s++)ok(P.some(p=>p[3]===t&&p[5].includes(s)),`tier ${t} has a ${R.SPOTS[s]}`);
for(let i=1;i<184;i++)ok(R.mark(i)>R.mark(i+1),'marks fall');
ok(R.rank([])===0,'empty is unranked');ok(R.rank([100,100,100,100,100])===1,'perfect is first');
const run=(choose)=>{const five=[],used=[];let live=[];for(let n=0;n<5;n++){const c=R.pack(P,n,five,used,{gifts:D.xmas,rnd});ok(c.length===5&&new Set(c.map(x=>x.id)).size===5,'five different cards');ok(c.every(x=>!used.includes(x.id)),'no repeat in a run');used.push(...c.map(x=>x.id));
  const can=c.filter(x=>R.open(by.get(x.id),five).length);ok(can.length>=2,'two cards fit');ok(can.some(x=>!x.m),'a face-up card fits');ok(c.filter(x=>x.m).length<=1,'one mystery');ok(c.every(x=>!x.m||can.includes(x)),'mystery fits');
  const x=choose(can,five),p=by.get(x.id),o=R.open(p,five).sort((a,b)=>p[5].length-1&&rnd()-.5);five[o[0]]=p;const r=R.rank([0,1,2,3,4].map(i=>five[i]?.[4]));live.push(r);if(n)ok(!live[n-1]||(r&&r<=live[n-1]),'a pick never drops you')}
  return live};
const N=4000,q=(a,f)=>a.sort((x,y)=>x-y)[Math.floor(a.length*f)];
for(const [name,f] of [['random',c=>c[Math.floor(rnd()*c.length)]],['best tier showing',c=>c.filter(x=>!x.m).sort((a,b)=>by.get(b.id)[3]-by.get(a.id)[3])[0]],['knows every rating',c=>c.filter(x=>!x.m).sort((a,b)=>by.get(b.id)[4]-by.get(a.id)[4])[0]],['always blind',c=>c.find(x=>x.m)||c.sort((a,b)=>by.get(b.id)[3]-by.get(a.id)[3])[0]]]){
  const L=Array.from({length:N},()=>run(f)),e=L.map(l=>l[4]);console.log(name.padEnd(20),'finish 1% 10% 50% 90%:',[.01,.1,.5,.9].map(x=>q(e,x)).join(' '),'| firsts',e.filter(x=>x===1).length,'| middle rank after each pick',[0,1,2,3,4].map(i=>q(L.map(l=>l[i]||185),.5)).join(' '))}
console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0);
