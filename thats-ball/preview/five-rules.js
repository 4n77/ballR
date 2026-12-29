/* Deep Five rules: packs, odds, slots and the ladder. No page code, so the tests can run it on its own.
   A player is [id, first, last, tier 0-4, hidden rating, positions "01", team, number]. */
const FiveRules=(()=>{
  const SPOTS=['PG','SG','SF','PF','C'],TIER=['Bronze','Silver','Gold','Legend',"That's Ball!"];
  // Chance of each tier, in per cent. A mystery card starts out worse than a normal one and ends up much better.
  const ODDS=[38,31,21,8,2],BLIND=[[52,30,13,4,1],[40,30,20,8,2],[28,28,27,13,4],[17,24,31,21,7],[8,18,33,29,12]],MYSTERY=.4,GIFT=.05;
  const roll=(w,rnd)=>{let r=rnd()*w.reduce((a,b)=>a+b,0);for(let i=0;i<w.length;i++)if((r-=w[i])<0)return i;return w.length-1};
  const spots=p=>[...p[5]].map(Number),open=(p,five)=>spots(p).filter(i=>!five[i]);
  /* n is the pack, 0 to 4. five holds the card in each slot. used holds ids already seen this run.
     Every pack has at least two cards you can take: the face-down one always fits an open slot, and one or two face-up cards do too. */
  function pack(players,n,five,used,{gifts=[],rnd=Math.random}={}){
    const taken=new Set(used),out=[],free=[0,1,2,3,4].filter(i=>!five[i]);
    const draw=(w,ok)=>{for(let k=0;k<40;k++){const t=roll(w,rnd),a=players.filter(p=>p[3]===t&&!taken.has(p[0])&&(!ok||ok(p)));if(a.length)return a[Math.floor(rnd()*a.length)]}return players.find(p=>!taken.has(p[0])&&(!ok||ok(p)))};
    const add=(p,x)=>{taken.add(p[0]);out.push({id:p[0],...x})};
    const slot=free[Math.floor(rnd()*free.length)],fits=p=>open(p,five).length>0,there=p=>spots(p).includes(slot);
    const blind=rnd()<MYSTERY;
    if(blind)add(draw(BLIND[n],fits),{m:1});
    add(draw(ODDS,there));if(!blind)add(draw(ODDS,fits));
    while(out.length<5){
      if(gifts.length&&rnd()<GIFT){const g=gifts[Math.floor(rnd()*gifts.length)],p=players.find(q=>q[0]===g[0]);if(p&&!taken.has(p[0])){add(p,{x:1});continue}}
      add(draw(ODDS))}
    for(let i=4;i>0;i--){const j=Math.floor(rnd()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
    return out}
  /* Ladder place, 1 to 184, or 0 while the five is not good enough for the last place. An empty slot counts as a replacement-level player. */
  const EMPTY=22,LOW=32,HIGH=88,BEND=1.2,PLACES=184;
  const power=r=>r.reduce((a,b)=>a+(b||EMPTY),0)/5;
  const mark=place=>LOW+(HIGH-LOW)*((PLACES-place)/(PLACES-1))**(1/BEND);
  function rank(ratings){const v=power(ratings);if(v<LOW)return 0;const k=Math.min(1,(v-LOW)/(HIGH-LOW))**BEND;return Math.max(1,PLACES-Math.floor(k*(PLACES-1)+1e-9))}
  return {SPOTS,TIER,ODDS,BLIND,MYSTERY,PLACES,spots,open,pack,power,mark,rank}})();
