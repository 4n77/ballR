// Checks the generated bank and the matcher. Usage: node test_bank.mjs <data dir> [nfl] [nba] [football]
// Naming a sport checks only that one, so the three can run side by side.
import fs from 'fs'; import './matcher.js';
const M = globalThis.Matcher, dir = process.argv[2], only = process.argv.slice(3); let bad = 0;
const fail = (...a) => { if (bad++ < 25) console.log('FAIL', ...a); };
let seed = 5; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
for (const s of ['nfl', 'nba', 'football'].filter(s => !only.length || only.includes(s))) {
  const get = n => JSON.parse(fs.readFileSync(`${dir}/${s}-${n}.json`)), people = get('people'), d = get('index'), qs = M.read(d);
  let file = -1, part; for (const q of qs) { if (q.f !== file) part = get('a' + (file = q.f)); if (!part[q.id]) fail('no answers for', q.q); q.a = M.answers(d.words, part[q.id]); if (q.a.length !== q.size) fail(q.q, 'index says', q.size, 'answers, file has', q.a.length); }
  const ix = M.index(s, people, d.groups), t0 = Date.now(); let full = 0, sur = 0, non = 0, slow = 0;
  if (new Set(qs.map(q => q.id)).size !== qs.length) fail(s, 'duplicate question ids');
  if (new Set(qs.map(q => q.q + q.y)).size !== qs.length) fail(s, 'two prompts with the same words');
  if (new Set(qs.map(q => q.t + q.h)).size !== qs.length) fail(s, 'duplicate answer sets in a template');
  for (const q of qs) {
    const ids = q.a.map(a => a[0]);
    if (ids.length < 5 || ids.length > 2500) fail(q.q, 'answer count', ids.length);
    if (new Set(ids).size !== ids.length) fail(q.q, 'duplicate answers');
    if (q.a.filter(a => a[1] === 4).length !== 1) fail(q.q, 'needs exactly one top answer');
    if (/\b(undefined|nan|NaT|None)\b/.test(q.a.map(a => a[2]).join())) fail(q.q, 'broken proof');
    if (!q.k) fail(q.q, 'no kind');
    if (/[\r\n\\]|&#|  /.test(q.q + q.tip + q.a.map(a => people[a[0]][0] + a[2]).join('|'))) fail(q.q, 'stray characters', q.a.map(a => people[a[0]][0] + a[2]).find(x => /[\r\n\\]|&#|  /.test(x)));
    // Prompts are short and about an era or all time. Years sit on their own line (q.y), never in the prompt.
    if (/\b(18|19|20)\d\d(?!s)/.test(q.q)) fail(q.q, 'year in the prompt');
    if (q.q.length > 110) fail(q.q, 'too long', q.q.length);
    if (/\(|\)|  |,$| $/.test(q.q)) fail(q.q, 'untidy prompt');
    if (q.y && !/^(Since \d{4}(-\d\d)?|Up to \d{4}|\d{4}|\d{4}.*\d{2}( seasons)?)$/.test(q.y)) fail(q.q, 'odd years line', q.y);
    // An all-time prompt from data with a start date must say so.
    if (s !== 'football' && !q.y && !/ in the (late )?\d{4}s/.test(q.q) && !/^(which_team|mate.*|one_club|team_long|mate_team)$/.test(q.t)) fail(q.q, 'does not say which years count');
    if (/ in the (19[0-8]\d|18\d\d)s/.test(q.q) || /^(1980s|old)$/.test(q.e)) fail(q.q, 'too old');
    if (q.n === 'team' && ids.length > 14) fail(q.q, 'nearly any team fits', ids.length);
    // Long lists: every full name up to 300, then an even spread.
    const step = Math.max(1, Math.floor(ids.length / 300));
    for (let j = 0; j < ids.length; j += step) {
      const i = ids[j], r = M.match(ix, ids, people[i][0], q.n); full++;
      if (r.ok !== i && (r.ok == null || M.norm(people[r.ok][0]) !== M.norm(people[i][0]))) fail(q.q, people[i][0], JSON.stringify(r));
    }
    const sn = M.norm(people[ids[0]][0]).split(' ').pop(); const r = M.match(ix, ids, sn, q.n); sur++; if (r.no) fail('surname', q.q, sn);
  }
  // Real players who are not answers must be refused when typed in full.
  const valid = q => new Set(q.a.map(a => M.norm(people[a[0]][0])));
  while (non < 1000) {
    const q = qs[rnd(qs.length)], i = rnd(people.length), v = valid(q), n = M.norm(people[i][0]);
    if (v.has(n) || people[i].some(x => v.has(M.norm(x))) || !n.includes(' ')) continue;
    non++; const a = performance.now(), r = M.match(ix, q.a.map(a => a[0]), people[i][0], q.n); slow = Math.max(slow, performance.now() - a);
    if (!r.no) fail('accepted a non-answer', q.q, people[i][0], '->', people[r.ok ?? r.which[0]]);
  }
  const by = {}; qs.forEach(q => by[q.k] = (by[q.k] || 0) + 1); console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).map(x => x.join(' ')).join(', '));
  console.log(s, qs.length, 'questions;', full, 'full names accepted;', sur, 'surnames;', non, 'non-answers refused; slowest', slow.toFixed(1), 'ms;', Date.now() - t0, 'ms total');
}
// Typing. A misspelling is never accepted or refused outright: the game asks "Did you mean ...?" with the closest real name.
if (!only.length || only.includes('nba')) {
  const nba = JSON.parse(fs.readFileSync(`${dir}/nba-people.json`)), ix = M.index('nba', nba, JSON.parse(fs.readFileSync(`${dir}/nba-index.json`)).groups), id = n => nba.findIndex(p => p[0] === n);
  const run = (valid, cases, noun) => { const v = valid.map(id); if (v.includes(-1)) fail('test names missing', valid.filter((_, i) => v[i] < 0));
    for (const [t, w] of cases) { const r = M.match(ix, v, t, noun), got = r.no ? 'no' : r.mean ? 'mean ' + r.mean.join('/') : r.which ? 'which' : v.indexOf(r.ok); if (got !== w) fail('case', t, 'wanted', w, 'got', got); } };
  const six = ['Giannis Antetokounmpo', 'Nikola Jokic', 'Jaylen Brown', 'Jalen Brunson', 'Seth Curry', 'Stephen Curry'];
  run(six, [['jokić', 1], ['joker', 1], ['jaylen brown', 2], ['steph', 5], ['curry', 'which'], ['Dell Curry', 'no'], ['Jalen Green', 'no'], ['zzzz', 'no'], ['qwertyuiop', 'no'], ['', 'no'],
    ['Giannis Antetokumpo', 'mean Giannis Antetokounmpo'], ['Jokci', 'mean Jokic'], ['Antetokumpo', 'mean Antetokounmpo'], ['Stephen Cury', 'mean Stephen Curry'],
    // Not one of the answers here, and the game still asks the same way, so asking gives nothing away.
    ['Nich Smith Junior', 'mean Nick Smith Jr.'], ['Nich Smith Jnr', 'mean Nick Smith Jr.'], ['Lebron Jamse', 'mean LeBron James'], ['Shaquile Oneil', "mean Shaquille O'Neal"], ['Micheal Jordan', 'mean Michael Jordan']]);
  run(['Nick Smith Jr.'], [['Nick Smith Junior', 0], ['nick smith', 0], ['Smith', 0]]);
  run(['Los Angeles Lakers', 'LA Clippers', 'Brooklyn Nets', 'Philadelphia 76ers', 'New Orleans Pelicans', 'Charlotte Hornets'], [['Lakers', 0], ['LA Lakers', 0], ['Los Angeles', 'which'], ['clippers', 1], ['New Jersey Nets', 2], ['sixers', 3], ['Pelicans', 4], ['New Orleans Hornets', 4], ['Hornets', 5],
    ['Charlotte Bobcats', 5], ['Celtics', 'no'], ['Boston', 'no'], ['Celtcis', 'mean Boston Celtics']], 'team');
}
console.log(bad ? `${bad} FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
