/* Deep Five, the pack mode: open five packs, keep one player from each, and see where your five would rank among 184 real teams. */
const Five=(()=>{
const $=(s,r=root)=>r.querySelector(s),R=FiveRules,root=document.getElementById('five'),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),wait=ms=>new Promise(r=>setTimeout(r,still()?Math.min(ms,ms>900?ms:30):ms));
const mq=matchMedia('(prefers-reduced-motion:reduce)'),still=()=>mq.matches;
const store={get(k,d){try{return JSON.parse(localStorage.getItem('tb-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('tb-'+k,JSON.stringify(v))}catch{}}};
/* Team colours and short codes. No logos. */
const CLUB={'76ers':['PHI','#1d4fa8','#e0354b'],Bobcats:['CHA','#f26532','#2f4a8c'],Braves:['BUF','#1f5fa8','#e8743c'],Bucks:['MIL','#0f5132','#e8dcb8'],Bullets:['WSB','#1d3f94','#e0354b'],Bulls:['CHI','#c8102e','#f4f4f4'],Cavaliers:['CLE','#7a1230','#fdbb30'],Celtics:['BOS','#0b7a3b','#f4f4f4'],Clippers:['LAC','#1d428a','#e0354b'],Grizzlies:['MEM','#33507e','#9cc3ef'],Hawks:['ATL','#d0283a','#f3e04b'],Heat:['MIA','#98002e','#f9a01b'],Hornets:['CHA','#0f7f94','#a895d8'],Jazz:['UTA','#2b2f6b','#f9a01b'],Kings:['SAC','#5a2d81','#c9d2d9'],Knicks:['NYK','#0f6db5','#f58426'],Lakers:['LAL','#552583','#fdb927'],Magic:['ORL','#0b6fc0','#d3dbe2'],Mavericks:['DAL','#0f55a5','#c3ccd4'],Nationals:['SYR','#1d428a','#e0354b'],Nets:['BKN','#22242a','#f4f4f4'],Nuggets:['DEN','#15305c','#fec524'],Pacers:['IND','#0d2c66','#fdbb30'],Packers:['CHP','#2b5fa8','#f4f4f4'],Pelicans:['NOP','#14315e','#d8bd84'],Pistons:['DET','#1d42ba','#e0354b'],Raptors:['TOR','#ce1141','#d8d8d8'],Rockets:['HOU','#c8102e','#fdc52f'],Royals:['CIN','#1f4fa8','#f4f4f4'],Spurs:['SAS','#23262b','#c4ced4'],Suns:['PHX','#3a2070','#f58426'],SuperSonics:['SEA','#0f6b45','#ffc200'],Thunder:['OKC','#0b80c4','#f26a3d'],Timberwolves:['MIN','#123a63','#8fce4a'],'Trail Blazers':['POR','#1f1f24','#e0353c'],Warriors:['GSW','#1d428a','#ffc72c'],Wizards:['WAS','#12315a','#e0354b'],Zephyrs:['CHZ','#2b5fa8','#e0354b']};
const HOME={'New Jersey':'NJN','New York Nets':'NYN','San Francisco':'SFW','Philadelphia Warriors':'PHW','St. Louis':'STL','Milwaukee Hawks':'MLH','Minneapolis':'MNL','Rochester':'ROC','Kansas City':'KCK','San Diego':'SD','Buffalo':'BUF','Vancouver':'VAN','New Orleans Hornets':'NOH','Baltimore':'BAL','Fort Wayne':'FTW','New Orleans Jazz':'NOJ','Cincinnati':'CIN','Capital':'CAP'};
const code=t=>HOME[t[1]+' '+t[2]]||HOME[t[1]]||(CLUB[t[2]]||['NBA'])[0],yr=y=>"'"+String(y%100).padStart(2,'0'),team=t=>`${yr(t[0])} ${t[2]}`;
const nth=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]||'th');
const season=()=>{const d=new Date(),m=d.getMonth()+1;return (m===12&&d.getDate()>=24)||(m===1&&d.getDate()<=4)};

/* ---------- Drawing ---------- */
const poly=(n,r,o=-90,k=1)=>Array.from({length:n},(_,i)=>{const a=(o+360/n*i)*Math.PI/180,q=i%2?r*k:r;return `${(20+Math.cos(a)*q).toFixed(1)},${(20+Math.sin(a)*q).toFixed(1)}`}).join(' ');
const MEDAL=[
  `<circle cx="20" cy="20" r="17" fill="#d98a58" stroke="#ffd9bd" stroke-width="2"/><circle cx="20" cy="20" r="12.5" fill="#a85a2c"/><polygon points="${poly(10,9.5,-90,.45)}" fill="#ffd2b0"/>`,
  `<path d="M20 2 35 7.500V20C35 29 28 35 20 38.500 12 35 5 29 5 20V7.500Z" fill="#eef2f8" stroke="#fff"/><path d="M20 6.500V34C13 31 9 26.500 9 20V10.500Z" fill="#a9b4c6"/><path d="M20 6.500V34C27 31 31 26.500 31 20V10.500Z" fill="#cfd7e3"/>`,
  `<polygon points="${poly(6,18)}" fill="#ffd95e" stroke="#fff3bd" stroke-width="1.500"/><polygon points="${poly(6,12)}" fill="#d9971c"/><polygon points="${poly(6,8)}" fill="#ffe17c"/>`,
  `<path d="M10 6H30L38 16 20 37 2 16Z" fill="#b98af2" stroke="#f3e2ff" stroke-width="1.500"/><path d="M10 6 14 16 20 6 26 16 30 6M2 16H38M14 16 20 37 26 16" fill="none" stroke="#5a2fa8" stroke-width="1.700"/>`,
  `<polygon points="${poly(24,19,-90,.8)}" fill="#ffcf3f"/><circle cx="20" cy="20" r="12.500" fill="#e8743c" stroke="#7a2f10" stroke-width="1.600"/><path d="M7.500 20H32.500M20 7.500V32.500M11.500 11Q18 20 11.500 29M28.500 11Q22 20 28.500 29" fill="none" stroke="#7a2f10" stroke-width="1.600"/>`];
const HOLLY=`<path d="M20 22Q4 26 3 9 13 7 20 22Q36 26 37 9 27 7 20 22Z" fill="#2f9d5d" stroke="#d8ffe6"/><circle cx="16" cy="26" r="5" fill="#ff5a4d"/><circle cx="25" cy="26" r="5" fill="#e23b3b"/><circle cx="20.500" cy="33" r="5" fill="#ff7b6b"/>`;
const svg=(s,b='0 0 40 40')=>`<svg viewBox="${b}" aria-hidden="true">${s}</svg>`;
/* Photos sit ten to a sheet, five across and two down. */
const place=id=>{const [,,,,n,k]=db.faces[id];return `background-image:url(faces/${n}.webp);background-position:${k%5*25}% ${k>4?100:0}%`};
/* A faceless player in team colours, for anyone without a photo. The headband depends only on the player's id. */
function man(p){const [,a,b]=CLUB[p[6]]||['','#444','#ddd'],k=p[0]%4;
  return `<svg class="man" viewBox="0 0 200 214" aria-hidden="true"><path d="M2 214C6 170 34 158 74 146L79 118H121L126 146C166 158 194 170 198 214Z" fill="#141b30" stroke="#ffffff80" stroke-width="1.500"/><path d="M50 153C60 180 54 200 42 214H158C146 200 140 180 150 153L130 146Q100 188 70 146Z" fill="${a}" stroke="${b}" stroke-width="4"/><path d="M60 62C60 28 78 14 100 14S140 28 140 62C141 98 122 126 100 126S59 98 60 62Z" fill="#1b2440" stroke="#ffffff80" stroke-width="1.500"/><path d="M58 64C54 24 76 7 100 7S146 24 142 64L136 46C120 38 80 38 64 46Z" fill="#090c16"/>${k?'':`<path d="M61 46C80 36 120 36 139 46V60C120 50 80 50 61 60Z" fill="${b}"/>`}<path d="M112 20C132 30 136 70 122 104" stroke="#ffffff1f" stroke-width="9" fill="none" stroke-linecap="round"/>${p[7]!==''?`<text x="100" y="203" text-anchor="middle" font-size="35" font-weight="800" fill="${b}" font-family="Big Shoulders Display,Impact,sans-serif">${esc(p[7])}</text>`:''}</svg>`}
const chip=p=>`<span class="ch">${R.spots(p).map(i=>R.SPOTS[i]).join('<i>·</i>')}</span>`;
const BACK=svg('<circle cx="20" cy="20" r="17" fill="none" stroke="#b8f53d" stroke-width="2"/><path d="M3 20H37M20 3V37M8 8Q17 20 8 32M32 8Q23 20 32 32" fill="none" stroke="#b8f53d" stroke-width="2"/>');
const front=(p,x)=>`<span class="fr ft"><span class="pn"><span class="pic">${chip(p)}<span class="md">${svg(x?HOLLY:MEDAL[p[3]])}</span>${db.faces?.[p[0]]?`<i class="ph" data-p="${p[0]}" style="${place(p[0])}"></i>`:man(p)}<span class="nm"><small>${esc(p[1])||'&nbsp;'}</small><b style="--l:${Math.max(6,p[2].length+(p[2].match(/[wm]/gi)||[]).length*.45).toFixed(1)}">${esc(p[2])}</b></span></span><span class="bd">${x?'Christmas':R.TIER[p[3]]}</span></span></span>`;
const kind=(p,c)=>(c.x?'xm':'t'+p[3])+(c.f?' foil':'');
const say=(p,c)=>`${p[1]} ${p[2]}, ${c.x?'Christmas card, ':''}${R.TIER[p[3]]}, ${R.spots(p).map(i=>R.SPOTS[i]).join(' or ')}`;
/* tag is button in a pack and span everywhere else. A face-down card never has its player in the page until it is turned over. */
function card(c,{tag='span',down=0,no=0}={}){const p=by.get(c.id),hid=c.m&&!c.seen;
  return `<${tag} class="fc ${hid?'mm':kind(p,c)}${down||hid?' dn':''}${no?' no':''}" ${tag==='button'?`type="button" ${no?'disabled':''} aria-label="${esc(hid?`Mystery card, ${R.spots(p).map(i=>R.SPOTS[i]).join(' or ')}`:say(p,c)+(no?', no open spot':''))}"`:`role="img" aria-label="${esc(say(p,c))}"`}><span class="fc-in">${hid?'':front(p,c.x)}<span class="fr bk"><span class="pn">${hid?`<span class="pic">${chip(p)}<span class="qm">?</span></span><span class="bd">Mystery</span>`:BACK}</span></span></span></${tag}>`}

/* ---------- State ---------- */
let db=null,by=null,st=null,on=false,busy=false,sel=-1,dustOn=0;
let col=new Set(store.get('five-col',[])),career=store.get('five-log',[]);
const load=()=>load.p??=(async()=>{const f=n=>fetch(n).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}),d=await f('data/five.json');d.faces=await f('data/faces.json').catch(()=>null);by=new Map(d.players.map(p=>[p[0],p]));db=d})().catch(e=>{load.p=null;throw e});
const save=()=>store.set('five',st),snd=(...a)=>{try{Snd.go(...a)}catch{}};
const P=c=>c&&by.get(c.id),rank=()=>R.rank(st.five.map(c=>P(c)?.[4])),label=r=>r?nth(r):'Unranked';
/* A challenge code holds the 25 cards a run was dealt, two characters each, then the finish to beat. */
const AB='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',two=n=>AB[n>>6]+AB[n&63],un=s=>AB.indexOf(s[0])*64+AB.indexOf(s[1]);
const seal=()=>'DF'+two(db.players.length)+st.packs.flat().map(c=>two(db.players.findIndex(p=>p[0]===c.id)+(c.m?1024:0)+(c.x?2048:0))).join('')+two(st.ranks[4]);
function unseal(s){const m=/DF[\w-]{54}(?![\w-])/.exec(s||'');if(!m)return null;const c=m[0].slice(2).match(/../g).map(un);if(c[0]!==db.players.length)return {old:1};const cs=c.slice(1,26).map(v=>({p:db.players[v&1023],m:v&1024,x:v&2048}));if(cs.some(x=>!x.p||(x.x&&!db.xmas.some(g=>g[0]===x.p[0]))))return null;
  return {code:m[0],r:c[26],packs:[0,1,2,3,4].map(n=>cs.slice(n*5,n*5+5).map(x=>({id:x.p[0],...(x.m&&{m:1}),...(x.x&&{x:1})})))}}
const heat=()=>{let n=0;for(let i=career.length-1;i>=0&&career[i].r&&career[i].r<=25;i--)n++;return n};
const sheets={},sheet=n=>sheets[n]??=new Promise((ok,no)=>{const i=new Image;i.onload=ok;i.onerror=()=>{delete sheets[n];no(Error('photo'))};i.src=`faces/${n}.webp`});
/* Fetch the faces before the cards turn over */
const warm=()=>st.cards.forEach(c=>{if(db.faces?.[c.id])sheet(db.faces[c.id][4]).catch(()=>{})});
function deal(own){const ch=st.ch&&!own&&st.ch.packs[st.n].filter(c=>!st.five.some(f=>f?.id===c.id)),stuck=ch&&!ch.some(c=>R.open(P(c),st.five).length);
  const c=ch&&!stuck?structuredClone(ch):R.pack(db.players,st.n,st.five,[...st.used,...(st.ch?st.ch.packs.flat().map(x=>x.id):[])],{gifts:season()?db.xmas:[]});st.packs[st.n]=structuredClone(c);c.forEach(x=>{if(!x.m&&Math.random()<.1)x.f=1});st.cards=c;st.used.push(...c.map(x=>x.id));warm();save()}
const begin=ch=>{st={n:0,five:[null,null,null,null,null],used:[],roll:1,ranks:[],packs:[],...(ch&&{ch})};deal();table(true)};

/* ---------- Screens ---------- */
const scene=()=>`<div class="f-bg" aria-hidden="true"><div class="f-sky"></div><div class="f-floor"><svg viewBox="0 0 900 260" fill="none" stroke="#ffffff30" stroke-width="3"><path d="M20 260Q180 20 450 20T880 260M290 260V4H610V260"/></svg></div><canvas></canvas>${season()?'<div class="f-lights"></div>':''}</div>`;
const page=(h,c='')=>{root.innerHTML=scene()+`<div class="f-in ${c}">${h}</div>`;root.scrollTop=0;dust()};
const exitBtn='<button class="pill" data-go="exit"><span aria-hidden="true">✕</span> Exit</button>';
function intro(){
  const best=career.length?Math.min(...career.map(x=>x.r||185)):0,avg=career.length?Math.round(career.reduce((a,x)=>a+(x.r||185),0)/career.length):0,live=st&&!st.done;
  page(`<div class="f-top"><div class="f-left">${exitBtn}</div><span></span><span></span></div><div class="f-panel" style="margin:auto"><h1>Deep Five</h1><p>Open five packs of all-time NBA players and keep one from each. Fill PG, SG, SF, PF and C, then see where your five would rank among 184 real teams.</p>
  <p>Picks are final. You get one re-roll. A mystery card shows its position but not its player, and the odds on it get better with every pack.</p>
  <div class="f-row"><button class="pill main" data-go="${live?'resume':'new'}">${live?`Back to pack ${st.n+1}`:'Open pack 1'}</button><button class="pill" data-go="col">Collection <b>${col.size}</b></button></div>
  ${career.length?`<div class="f-car"><div><b>${career.length}</b>runs</div><div><b>${best>184?'None':nth(best)}</b>best finish</div><div><b>${avg>184?'None':nth(avg)}</b>average finish</div><div><b>${heat()}</b>hot streak</div></div><p class="f-cr">Hot streak is how many finishes in a row were in the top 25.</p>`:''}<form class="f-row" id="f-ch"><input aria-label="Challenge code" placeholder="Challenge code from a friend" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="pill">Play it</button></form><p class="f-cr" id="f-cs" role="status"></p><button class="f-tx" data-go="cred">Photo credits</button></div>`);
  $('#f-ch').onsubmit=e=>{e.preventDefault();const c=unseal($('#f-ch input').value),out=m=>{$('#f-cs').textContent=m};if(!c)return out('That code is not complete. Paste the whole message.');if(c.old)return out('That code is from an older version of the game.');const did=store.get('five-ch',[]);if(did.includes(c.code))return out('You have already played this one. Each challenge is one try.');store.set('five-ch',[...did,c.code].slice(-300));begin(c)};
  $('.main')?.focus({preventScroll:true})}
function slot(i,fresh){const c=st.five[i];return c?`<div class="sl full" data-i="${i}">${card(c)}</div>`:`<button class="sl" data-i="${i}" disabled aria-label="${R.SPOTS[i]}, open"><b>${R.SPOTS[i]}</b><small>Free agent</small></button>`}
function next(r){const t=r===1?null:db.teams[(r||185)-2],a=CLUB[t?.[2]]||['','#444','#777'];
  return t?`<div class="f-lab">▲ Next up</div><div class="f-tm"><span class="f-ab" style="background:linear-gradient(135deg,${a[1]} 58%,${a[2]} 58%)">${code(t)}</span><span><b>${team(t)}</b><small>${nth((r||185)-1)} · ${t[3]}-${t[4]}${t[5]?' · champions':''}</small></span></div>`:'<div class="f-lab">Top of the ladder</div><div class="f-tm"><b>Nobody left to pass</b></div>'}
async function table(fresh){
  sel=-1;const r=rank();
  page(`<div class="f-top"><div class="f-left">${exitBtn}<div><div class="f-no">Pack ${st.n+1} of 5</div><div class="f-bars" aria-hidden="true">${[0,1,2,3,4].map(i=>`<i class="${i<st.n?'on':i===st.n?'now':''}"></i>`).join('')}</div></div></div><h2>${st.ch?`Beat ${st.ch.r?nth(st.ch.r):'unranked'}. <span>Same packs.</span>`:"Pick one. <span>It's final.</span>"}</h2><button class="pill rr" data-go="roll" ${st.roll?'':'disabled'} aria-label="Re-roll this pack, ${st.roll} left"><span aria-hidden="true">↻</span> Re-roll <b>${st.roll}</b></button></div>
  <div class="f-pack">${st.cards.map(c=>card(c,{tag:'button',down:fresh,no:!R.open(P(c),st.five).length})).join('')}</div>
  <p class="f-hint" role="status"></p>
  <div class="f-low"><div class="f-rk"><div class="f-lab">Rank</div><b id="f-r">${label(r)}</b><small>of 184</small></div><div class="f-mid"><div class="f-lab">Your five</div><div class="f-slots">${[0,1,2,3,4].map(i=>slot(i)).join('')}</div></div><div class="f-nx">${next(r)}</div></div>`);
  hint();if(fresh)await flip()}
const cards=()=>[...root.querySelectorAll('.f-pack .fc')],hint=h=>{const e=$('.f-hint');if(e)e.innerHTML=h||'Tap a card to sign the player'};
/* Cards slide in face down, then turn over one by one, best last. */
async function flip(){
  busy=true;const el=cards(),here=st;
  if(!still())el.forEach((e,i)=>e.animate([{transform:`translate(${(2-i)*60}%,120%) rotate(${(i-2)*9}deg) scale(.6)`,opacity:0},{transform:'none',opacity:1}],{duration:420,delay:i*70,easing:'cubic-bezier(.2,1.1,.4,1)',fill:'backwards'}));
  el.forEach((_,i)=>setTimeout(()=>on&&st===here&&snd('deal',i),still()?0:i*70));
  await wait(720);const order=st.cards.map((c,i)=>i).sort((a,b)=>P(st.cards[a])[3]-P(st.cards[b])[3]);
  for(const i of order){if(!on||st!==here||!el[i].isConnected)return;if(st.cards[i].m)continue;const t=P(st.cards[i])[3];if(t>=3)await wait(260);el[i].classList.remove('dn');snd('turn',t);await wait(t>=3?420:150)}
  busy=false}
function choose(i){
  if(busy||!st?.cards)return;const c=st.cards[i],p=P(c),o=R.open(p,st.five);if(!o.length)return;
  if(o.length===1)return sign(i,o[0]);
  sel=i;cards().forEach((e,k)=>e.classList.toggle('sel',k===i));
  root.querySelectorAll('.sl[data-i]:not(.full)').forEach(e=>{const h=o.includes(+e.dataset.i);e.classList.toggle('hot',h);e.disabled=!h});
  hint(`${c.m?'Play them at':`${esc(p[2])} at`} ${o.map(k=>`<button class="pill" data-put="${k}">${R.SPOTS[k]}</button>`).join('')}`);$('[data-put]').focus({preventScroll:true})}
async function turn(e,c){c.seen=1;const p=P(c),t=document.createElement('div');t.innerHTML=card({...c,m:0},{down:1});const n=t.firstElementChild;e.className=n.className;$('.fc-in',e).prepend($('.fr.ft',n));void e.offsetWidth;await wait(90);e.classList.remove('dn');snd('turn',Math.max(1,p[3]));await wait(620)}
async function sign(i,s){
  busy=true;const here=st,c=st.cards[i],p=P(c),el=cards(),was=rank(),pass=st.cards.find(x=>x.m&&x!==c);
  // Save first, so a refresh in the middle of the animation cannot undo a pick
  const five=st.five.slice();five[s]={id:c.id,...(c.x&&{x:1}),...(c.f&&{f:1})};const now=R.rank(five.map(x=>P(x)?.[4]));
  const keep=st.cards;st.five=five;st.ranks.push(now);st.n++;st.cards=null;if(st.n<5)deal();else end();save();
  el.forEach((e,k)=>{e.disabled=true;e.classList.remove('sel');if(k!==i&&!keep[k].m)e.classList.add('off')});$('.rr').disabled=true;hint('&nbsp;');
  if(c.m)await turn(el[i],c);
  hint(`<b>${esc(p[1])} ${esc(p[2])}</b> joins at ${R.SPOTS[s]}`);
  const to=$(`.sl[data-i="${s}"]`),a=el[i].getBoundingClientRect(),b=to.getBoundingClientRect();snd('sign',p[3]);
  if(!still()){el[i].style.zIndex=9;await el[i].animate([{transform:'none'},{transform:`translate(${(b.left+b.width/2-a.left-a.width/2)*.45}px,${(b.top-a.top)*.2-30}px) scale(1.08)`,offset:.4},{transform:`translate(${b.left+b.width/2-a.left-a.width/2}px,${b.top+b.height/2-a.top-a.height/2}px) scale(${b.width/a.width})`}],{duration:620,easing:'ease-in-out',fill:'forwards'}).finished.catch(()=>{})}
  if(!on||st!==here)return;
  to.outerHTML=`<div class="sl full" data-i="${s}">${card(five[s])}</div>`;el[i].style.visibility='hidden';
  await climb(was,now);
  if(pass){const e=el[keep.indexOf(pass)],q=P(pass);await turn(e,pass);hint(`You passed on <b>${esc(q[1])} ${esc(q[2])}</b>`);await wait(1500)}else await wait(420);
  if(!on||st!==here)return;busy=false;if(st.done)finish();else table(true)}
/* The rank ticks up the ladder rather than jumping. */
async function climb(a,b){const e=$('#f-r'),n=$('.f-nx');if(!e)return;if(b!==a&&!still()){const from=a||185,t0=performance.now();await new Promise(ok=>{const f=()=>{const k=Math.min(1,(performance.now()-t0)/700),v=Math.round(from+(b-from)*(1-(1-k)**3));if(!e.isConnected)return ok();e.textContent=label(v>184?0:v);k<1?requestAnimationFrame(f):ok()};f()})}
  e.textContent=label(b);if(b!==a){e.classList.add('up');snd('climb')}n.innerHTML=next(b)}
function end(){st.done=1;const r=st.ranks[4];st.fresh=st.five.filter(c=>!col.has(c.x?'x'+c.id:c.id)).length;st.five.forEach(c=>{col.add(c.id);if(c.x)col.add('x'+c.id)});store.set('five-col',[...col]);st.best=career.length&&r&&r<Math.min(...career.map(x=>x.r||185))?1:0;career.push({r,five:st.five.map(c=>c.id),at:Date.now()});career=career.slice(-400);store.set('five-log',career)}
function finish(){
  const r=st.ranks[4],T=db.teams,beat=r?T[r-1]:null,rows=T.map((t,i)=>`<div><i>${i+(r&&i>=r-1?2:1)}</i>${team(t)}<span>${t[3]}-${t[4]}</span></div>`),me=`<div class="me"><i>${r||'-'}</i>Your five<span></span></div>`;r?rows.splice(r-1,0,me):rows.push(me);
  const EMO=['🟤','⚪','🟡','🟣','🏀'],text=`THAT'S BALL! Deep Five\n${r?`${nth(r)} of 184, ahead of the ${team(beat)}`:'Unranked'}\n${st.five.map((c,i)=>`${EMO[P(c)[3]]} ${R.SPOTS[i]} ${P(c)[1]} ${P(c)[2]}`).join('\n')}`;
  page(`<div class="f-top"><div class="f-left">${exitBtn}</div><h2>${st.best?'Your best finish yet':'Final rank'}</h2><span></span></div><div class="f-fin"><div class="f-panel"><h1>${r?`${nth(r)}<small>of 184</small>`:'Unranked'}</h1><p>${r?`Your five would finish ahead of the ${team(beat)} (${beat[3]}-${beat[4]}${beat[5]?', champions':''}).`:"Your five couldn't pass the last team on the ladder."}${st.ch?` ${(r||185)<(st.ch.r||185)?'You beat':(r||185)===(st.ch.r||185)?'You tied':'You missed'} the ${st.ch.r?nth(st.ch.r):'unranked'} you were set.`:''}${heat()>1?` Hot streak: ${heat()} top-25 finishes in a row.`:''}${st.fresh?` ${st.fresh} new ${st.fresh>1?'cards':'card'} for your collection.`:''}</p><div class="f-fan">${st.five.map(c=>card(c)).join('')}</div>
  <div class="f-row"><button class="pill main" data-go="new">Go again</button><button class="pill" data-go="copy">Copy result</button><button class="pill" data-go="dare">Challenge a friend</button><button class="pill" data-go="col">Collection <b>${col.size}</b></button></div><p id="f-cp" role="status"></p></div><div class="f-lad" tabindex="0" aria-label="The ladder">${rows.join('')}</div></div>`);
  snd('done',r&&r<=60);const L=$('.f-lad'),goal=Math.max(0,((r||185)-1)*38-L.clientHeight/2+19);
  if(still())L.scrollTop=goal;else{L.scrollTop=L.scrollHeight;const a=L.scrollTop,t0=performance.now(),f=()=>{if(!L.isConnected)return;const k=Math.min(1,(performance.now()-t0)/1800);L.scrollTop=a+(goal-a)*(1-(1-k)**3);if(k<1)requestAnimationFrame(f)};f()}
  const give=async(t,ok)=>{try{await navigator.clipboard.writeText(t);$('#f-cp').textContent=ok}catch{$('#f-cp').innerHTML=esc(t).replace(/\n/g,'<br>')}};$('[data-go=copy]').onclick=()=>give(text,'Copied.');$('[data-go=dare]').onclick=()=>give(`I finished ${r?nth(r):'unranked'} in Deep Five on that's ball! Beat me with the same packs. Code:\n${seal()}`,'Copied. Send it to a friend. They paste it on the Deep Five start screen.');$('.main').focus({preventScroll:true})}
let tab=4;
function shelf(){
  const xs=season()||db.xmas.some(x=>col.has('x'+x[0])),alpha=(a,b)=>a[2].localeCompare(b[2]),of=t=>t===5?db.xmas.map(x=>by.get(x[0])).sort(alpha):db.players.filter(p=>p[3]===t).sort(alpha),got=(t,p)=>col.has(t===5?'x'+p[0]:p[0]);
  const A=of(tab).sort((a,b)=>got(tab,b)-got(tab,a)),line=tab===5?Object.fromEntries(db.xmas.map(x=>[x[0],x])):null;
  page(`<div class="f-top"><div class="f-left"><button class="pill" data-go="menu">Back</button></div><h2>Collection</h2><span></span></div><div class="f-tabs" role="group" aria-label="Card tier">${[4,3,2,1,0,...(xs?[5]:[])].map(t=>{const a=of(t);return `<button data-tab="${t}" aria-pressed="${t===tab}">${t===5?'Christmas':R.TIER[t]} ${a.filter(p=>got(t,p)).length}/${a.length}</button>`}).join('')}</div>
  ${tab===5?'<p style="text-align:center;margin:auto">Twelve of the best Christmas Day games. In packs from 24 December to 4 January.</p>':''}
  <div class="f-col">${A.map(p=>got(tab,p)?card({id:p[0],x:tab===5}).replace('role="img"',`role="img"${line?` title="${line[p[0]][1]}: ${line[p[0]][2]} against the ${line[p[0]][3]}"`:''}`):'<span class="un" role="img" aria-label="Not found yet">?</span>').join('')}</div>`,'f-st')}
function credits(){const f=db.faces||{},L=Object.entries(f).filter(([i])=>by.has(+i)).sort((a,b)=>by.get(+a[0])[2].localeCompare(by.get(+b[0])[2]));
  page(`<div class="f-top"><div class="f-left"><button class="pill" data-go="menu">Back</button></div><h2>Photo credits</h2><span></span></div><p class="f-cr">Photos are from Wikimedia Commons, cropped with the background removed. Each edited photo is shared under the same licence as the original. Players with no free photo are drawn. Not affiliated with the NBA, its teams or its players.</p><ul class="f-cl">${L.map(([i,[a,l,u,n]])=>`<li><b>${esc(by.get(+i)[1])} ${esc(by.get(+i)[2])}</b> <a target="_blank" rel="noopener" href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(n)}">photo</a> by ${esc(a)}, ${u?`<a target="_blank" rel="noopener" href="${esc(u)}">${esc(l)}</a>`:esc(l)}</li>`).join('')}</ul>`,'f-st')}

/* ---------- Controls ---------- */
root.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.tab){tab=+b.dataset.tab;return shelf()}
  if(b.dataset.put!==undefined&&sel>=0&&!busy)return sign(sel,+b.dataset.put);
  if(b.classList.contains('hot')&&sel>=0&&!busy)return sign(sel,+b.dataset.i);
  if(b.classList.contains('fc'))return choose(cards().indexOf(b));
  const go=b.dataset.go;if(go==='exit')close();else if(go==='menu')st?.done&&st.view?finish():intro();else if(go==='col'){if(st)st.view=st.done&&!!$('.f-fin');shelf()}
  else if(go==='cred')credits();else if(go==='new')begin()
  else if(go==='resume'){busy=false;table(false)}
  else if(go==='roll'&&!busy&&st.roll){st.roll=0;deal(1);table(true)}});
/* The cards tilt towards a mouse. Touch screens skip this. */
root.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'||still())return;const c=e.target.closest('.f-pack .fc:not(.dn)');root.querySelectorAll('.fc[data-t]').forEach(x=>x!==c&&(x.removeAttribute('data-t'),x.style.cssText=''));if(!c)return;const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;c.dataset.t=1;c.style.cssText=`--ry:${(x*16).toFixed(1)}deg;--rx:${(-y*12).toFixed(1)}deg;--gx:${(50-x*140).toFixed(0)}%`});
/* A photo that will not load turns into the drawn player. */
new MutationObserver(()=>root.querySelectorAll('.ph:not([data-w])').forEach(e=>{e.dataset.w=1;const p=by.get(+e.dataset.p);sheet(db.faces[p[0]][4]).catch(()=>{e.outerHTML=man(p)})})).observe(root,{childList:true,subtree:true});
document.addEventListener('keydown',e=>{if(on&&e.key==='Escape')close()});
function dust(){const cv=$('.f-bg canvas');if(!cv||still())return;const id=++dustOn,cx=cv.getContext('2d'),k=Math.min(devicePixelRatio||1,1.5),W=cv.width=innerWidth*k,H=cv.height=innerHeight*k,C=season()?['#fff','#dfe9ff','#ffe9b8']:['#ffe9b8','#fff','#cfc2ff'];
  const D=Array.from({length:innerWidth<760?26:54},()=>({x:Math.random()*W,y:Math.random()*H,r:(1+Math.random()**3*6)*k,v:(5+Math.random()*14)*k,a:.15+Math.random()*.45,p:Math.random()*9,c:C[Math.floor(Math.random()*3)]}));let was=performance.now();
  const f=now=>{if(id!==dustOn||!on||!cv.isConnected)return;const dt=Math.min(.05,(now-was)/1000);was=now;cx.clearRect(0,0,W,H);for(const d of D){d.y+=d.v*dt;d.x+=Math.sin(now/1700+d.p)*8*dt*k;if(d.y>H+9)d.y=-9;cx.globalAlpha=d.a*(.7+.3*Math.sin(now/900+d.p));cx.fillStyle=d.c;cx.beginPath();cx.arc(d.x,d.y,d.r,0,7);cx.fill();}requestAnimationFrame(f)};requestAnimationFrame(f)}
async function open(){
  on=true;busy=false;root.hidden=false;document.body.classList.add('in5');history.scrollRestoration='manual';
  page(`<div class="f-panel"><p role="status">Shuffling the packs</p>${exitBtn}</div>`);
  try{await load()}catch{if(on){page(`<div class="f-panel"><p>The cards did not load. Check your connection.</p><div class="f-row"><button class="pill main" id="f-try">Try again</button>${exitBtn}</div></div>`);$('#f-try').onclick=open}return}
  if(!on)return;const old=st||store.get('five',null);
  // Drop a saved run if the players have changed since
  st=old&&Array.isArray(old.used)&&Array.isArray(old.packs)&&old.used.every(i=>by.has(i))&&(old.done||old.cards?.length===5)?old:null;intro()}
function close(){on=false;busy=false;dustOn++;root.hidden=true;root.innerHTML='';document.body.classList.remove('in5');document.getElementById('m-five')?.focus({preventScroll:true})}
return {open,close,get on(){return on},get state(){return st},db:()=>db,card}})();
