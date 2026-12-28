// Checks the generated bank and the matcher. Usage: node test_bank.mjs <data dir>
import fs from 'fs'; import './matcher.js';
const M = globalThis.Matcher, dir = process.argv[2]; let bad = 0;
const fail = (...a) => { if (bad++ < 25) console.log('FAIL', ...a); };
let seed = 5; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
for (const s of ['nfl', 'nba', 'football']) {
  const people = JSON.parse(fs.readFileSync(`${dir}/${s}-people.json`)), qs = JSON.parse(fs.readFileSync(`${dir}/${s}-questions.json`));
  const ix = M.index(s, people), t0 = Date.now(); let full = 0, sur = 0, non = 0, slow = 0;
  if (new Set(qs.map(q => q.id)).size !== qs.length) fail(s, 'duplicate question ids');
  if (new Set(qs.map(q => q.t + q.h)).size !== qs.length) fail(s, 'duplicate answer sets in a template');
  for (const q of qs) {
    const ids = q.a.map(a => a[0]);
    if (ids.length < 5 || ids.length > 300) fail(q.q, 'answer count', ids.length);
    if (new Set(ids).size !== ids.length) fail(q.q, 'duplicate answers');
    if (q.a.filter(a => a[1] === 4).length !== 1) fail(q.q, 'needs exactly one top answer');
    if (/\b(undefined|nan|NaT|None)\b/.test(q.a.map(a => a[2]).join())) fail(q.q, 'broken proof');
    if (!q.k) fail(q.q, 'no kind');
    if (/[\r\n\\]|&#|  /.test(q.q + q.tip + q.a.map(a => people[a[0]][0] + a[2]).join('|'))) fail(q.q, 'stray characters', q.a.map(a => people[a[0]][0] + a[2]).find(x => /[\r\n\\]|&#|  /.test(x)));
    // Prompts are about an era, never one season: a year only appears in a range or as a limit.
    const loose = q.q.replace(/\([^)]*\)|(since|up to|from|to|after|before)( the)? (19|20)\d\d(-\d\d)?|(19|20)\d0s/g, '');
    if (/\b(19|20)\d\d/.test(loose)) fail(q.q, 'about a single year');
    for (const i of ids) {
      const r = M.match(ix, ids, people[i][0]); full++;
      if (r.ok !== i && people[r.ok]?.[0] !== people[i][0]) fail(q.q, people[i][0], JSON.stringify(r));
    }
    const sn = M.norm(people[ids[0]][0]).split(' ').pop(); const r = M.match(ix, ids, sn); sur++; if (r.no) fail('surname', q.q, sn);
  }
  // Real players who are not answers must be refused when typed in full.
  const valid = q => new Set(q.a.map(a => M.norm(people[a[0]][0])));
  while (non < 1000) {
    const q = qs[rnd(qs.length)], i = rnd(people.length), v = valid(q), n = M.norm(people[i][0]);
    if (v.has(n) || people[i].some(x => v.has(M.norm(x))) || !n.includes(' ')) continue;
    non++; const a = performance.now(), r = M.match(ix, q.a.map(a => a[0]), people[i][0]); slow = Math.max(slow, performance.now() - a);
    if (!r.no) fail('accepted a non-answer', q.q, people[i][0], '->', people[r.ok ?? r.which[0]]);
  }
  const by = {}; qs.forEach(q => by[q.k] = (by[q.k] || 0) + 1); console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).map(x => x.join(' ')).join(', '));
  console.log(s, qs.length, 'questions;', full, 'full names accepted;', sur, 'surnames;', non, 'non-answers refused; slowest', slow.toFixed(1), 'ms;', Date.now() - t0, 'ms total');
}
const nba = JSON.parse(fs.readFileSync(`${dir}/nba-people.json`)), ix = M.index('nba', nba), id = n => nba.findIndex(p => p[0] === n);
const v = ['Giannis Antetokounmpo', 'Nikola Jokic', 'Jaylen Brown', 'Jalen Brunson', 'Seth Curry', 'Stephen Curry'].map(id); if (v.includes(-1)) fail('test names missing', v);
for (const [t, w] of [['Giannis Antetokumpo', 0], ['jokić', 1], ['Jokci', 1], ['joker', 1], ['jaylen brown', 2], ['Jalen Brown', 2], ['steph', 5], ['curry', 'which'], ['Dell Curry', 'no'], ['Jalen Green', 'no'], ['zzzz', 'no'], ['', 'no']]) {
  const r = M.match(ix, v, t), got = r.no ? 'no' : r.which ? 'which' : v.indexOf(r.ok); if (got !== w) fail('case', t, 'wanted', w, 'got', got);
}
const team = n => nba.findIndex(p => p[0] === n), T = ['Los Angeles Lakers', 'LA Clippers', 'Brooklyn Nets', 'Philadelphia 76ers', 'New Orleans Pelicans'].map(team);
for (const [t, w] of [['Lakers', 0], ['LA Lakers', 0], ['Los Angeles', 'which'], ['clippers', 1], ['New Jersey Nets', 2], ['sixers', 3], ['Pelicans', 4], ['New Orleans Hornets', 4], ['Charlotte Hornets', 'no'], ['Celtics', 'no'], ['Boston', 'no']]) {
  const r = M.match(ix, T, t), got = r.no ? 'no' : r.which ? 'which' : T.indexOf(r.ok); if (got !== w) fail('team case', t, 'wanted', w, 'got', got);
}
console.log(bad ? `${bad} FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
