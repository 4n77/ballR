// Decides whether typed text is a valid answer. Used by the page and by test_bank.mjs.
(function (root) {
  const SPECIAL = { ø: 'o', ł: 'l', ß: 'ss', đ: 'd', æ: 'ae', œ: 'oe', ı: 'i', ð: 'd', þ: 'th' };
  const SUFFIX = /\s+(jr|sr|ii|iii|iv|v)$/;
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[øłßđæœıðþ]/g, c => SPECIAL[c])
    .replace(/[.'’‘`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/ (junior|junor|juniour|jnr)$/, ' jr').replace(/ (senior|snr)$/, ' sr');
  const norm = s => plain(s).replace(SUFFIX, '');
  const tight = s => s.replace(/ /g, '');
  const sorted = s => s.split(' ').sort().join('');

  // Nicknames only add ways to type a name. They never decide who is a valid answer.
  const NICK = {
    nba: { shaq: "Shaquille O'Neal", lebron: 'LeBron James', kd: 'Kevin Durant', steph: 'Stephen Curry', 'steph curry': 'Stephen Curry', giannis: 'Giannis Antetokounmpo', 'greek freak': 'Giannis Antetokounmpo', sga: 'Shai Gilgeous-Alexander', shai: 'Shai Gilgeous-Alexander', luka: 'Luka Doncic', joker: 'Nikola Jokic', cp3: 'Chris Paul', ad: 'Anthony Davis', pg13: 'Paul George', dame: 'Damian Lillard', wemby: 'Victor Wembanyama', kat: 'Karl-Anthony Towns', ant: 'Anthony Edwards', kawhi: 'Kawhi Leonard', kyrie: 'Kyrie Irving', russ: 'Russell Westbrook', melo: 'Carmelo Anthony', kobe: 'Kobe Bryant', draymond: 'Draymond Green', klay: 'Klay Thompson', mj: 'Michael Jordan', 'air jordan': 'Michael Jordan', magic: 'Magic Johnson', 'dr j': 'Julius Erving', 'the dream': 'Hakeem Olajuwon', 'the admiral': 'David Robinson', 'the glove': 'Gary Payton', 'the worm': 'Dennis Rodman', 'the mailman': 'Karl Malone', 'the iceman': 'George Gervin', 'penny hardaway': 'Anfernee Hardaway', 'big o': 'Oscar Robertson', 'the logo': 'Jerry West', 'pistol pete': 'Pete Maravich', 'spud webb': 'Spud Webb', 'nate archibald': 'Tiny Archibald', 'lew alcindor': 'Kareem Abdul-Jabbar', wilt: 'Wilt Chamberlain', kareem: 'Kareem Abdul-Jabbar', hakeem: 'Hakeem Olajuwon', dirk: 'Dirk Nowitzki', manu: 'Manu Ginobili', ai: 'Allen Iverson', 't mac': 'Tracy McGrady', tmac: 'Tracy McGrady', kg: 'Kevin Garnett', cade: 'Cade Cunningham', zion: 'Zion Williamson', bron: 'LeBron James' },
    nfl: { megatron: 'Calvin Johnson', 'big ben': 'Ben Roethlisberger', gronk: 'Rob Gronkowski', beastmode: 'Marshawn Lynch', 'beast mode': 'Marshawn Lynch', cmc: 'Christian McCaffrey', obj: 'Odell Beckham', lt: 'LaDainian Tomlinson', rg3: 'Robert Griffin', jjettas: 'Justin Jefferson', ochocinco: 'Chad Johnson', 'king henry': 'Derrick Henry' },
    football: { cr7: 'Cristiano Ronaldo', pele: 'Pelé', 'fat ronaldo': 'Ronaldo', kaka: 'Kaká' }
  };

  // Edit distance that counts a swapped pair of letters as one slip. Stops once it passes max.
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c[j] = v; if (v < low) low = v;
      }
      if (low > max) return max + 1;
      p2 = p; p = c;
    }
    return p[b.length];
  }
  const slack = n => n < 5 ? 0 : n < 9 ? 1 : n < 14 ? 2 : 3;

  // people: [[name, alias, ...], ...], best known first within each group. groups: where players, coaches, teams,
  // colleges and countries start and end in that list. Builds the lookups once per sport.
  function index(sport, people, groups = { player: [0, people.length] }) {
    const forms = people.map(p => [...new Set(p.map(norm))].filter(Boolean));
    const full = new Map(), tails = new Map();
    const put = (k, i) => { if (!full.has(k)) full.set(k, new Set()); full.get(k).add(i); };
    forms.forEach((fs, i) => fs.forEach(f => {
      put(tight(f), i); put(sorted(f), i);
      const w = f.split(' '); for (let k = 1; k < w.length; k++) { const s = w.slice(k).join(''); if (!tails.has(s)) tails.set(s, [i, w.length - k]); }
    }));
    return { sport, people, forms, full, tails, groups };
  }
  const tailHit = (forms, t) => forms.some(f => { const w = f.split(' '); for (let k = 1; k < w.length; k++) if (w.slice(k).join('') === t) return true; return false; });

  // The closest real name to a misspelling. It looks at everyone in the sport and never at which ones are right,
  // so a suggestion says nothing about the answer. Gives up when the text is not close to anything.
  function suggest(ix, raw, noun) {
    const t = tight(raw), max = slack(t.length); if (!max) return [];
    const spans = (noun ? [noun] : ['player', 'coach']).map(k => ix.groups[k]).filter(Boolean);
    let best = max, hit = [];
    const add = (d, name) => { if (d < best || !hit.length) { if (d > best) return; best = d; hit = [name]; } else if (d === best && !hit.includes(name)) hit.push(name); };
    for (const [a, b] of spans) for (let i = a; i < b; i++) for (const f of ix.forms[i]) { const d = dist(t, tight(f), best); if (d <= best) add(d, ix.people[i][0]); }
    if (!noun) for (const [k, name] of Object.entries(NICK[ix.sport] || {})) if (k.length > 4) { const lim = Math.min(best, slack(k.length)), d = dist(t, tight(k), lim); if (d <= lim) add(d, name); }
    // Only a surname was typed: put the surname right and nothing more.
    if (!noun && !raw.includes(' ')) for (const [s, [i, n]] of ix.tails) {
      const d = dist(t, s, best); if (d > best || !spans.some(([a, b]) => i >= a && i < b)) continue;
      const w = ix.people[i][0].replace(/,? (Jr|Sr|II|III|IV|V)\.?$/, '').split(' '); add(d, tight(plain(w.slice(-n).join(' '))) === s ? w.slice(-n).join(' ') : s);
    }
    // Lakers for Los Angeles Lakers, and so on.
    if (noun) for (const [a, b] of spans) for (let i = a; i < b; i++) for (const f of ix.forms[i]) {
      const w = f.split(' '); for (let k = 1; k < w.length; k++) { const d = dist(t, w.slice(k).join(''), best); if (d <= best) add(d, ix.people[i][0]); }
    }
    return hit.slice(0, 2);
  }

  // Returns {ok: id} | {which: [ids]} | {mean: [names]} | {no: true}. valid is a list of person ids.
  function match(ix, valid, typed, noun) {
    const raw = norm(typed); if (!raw) return { no: true };
    const ok = new Set(valid), typedAsIs = plain(typed); // keeps Jr. and Sr. apart when both are answers
    const nick = NICK[ix.sport]?.[raw];
    const keys = [tight(raw), sorted(raw)]; if (nick) keys.unshift(tight(norm(nick)));
    let known = false;
    for (const k of keys) {
      const hit = ix.full.get(k);
      if (hit) { known = true; const a = [...hit].filter(i => ok.has(i));
        // The shown name wins. After that, two different answers that share a short form (New York) need the full name.
        if (a.length) {
          const exact = a.find(i => plain(ix.people[i][0]) === typedAsIs) ?? a.find(i => norm(ix.people[i][0]) === raw);
          if (exact === undefined && new Set(a.map(i => norm(ix.people[i][0]))).size > 1) return { which: a };
          return { ok: exact ?? a.find(i => ix.people[i].some(n => plain(n) === typedAsIs)) ?? a[0] };
        } }
    }
    const t = tight(raw);
    let bySurname = ix.tails.has(t) ? valid.filter(i => tailHit(ix.forms[i], t)) : [];
    // Hornets means Charlotte today, though New Orleans once used the name.
    if (noun && bySurname.length > 1) { const now = bySurname.filter(i => tailHit([norm(ix.people[i][0])], t)); if (now.length) bySurname = now; }
    if (bySurname.length === 1) return { ok: bySurname[0] };
    if (bySurname.length > 1) return { which: bySurname };
    // The text is exactly some other real name, so there is nothing to correct.
    if (known || ix.tails.has(t)) return { no: true };
    const mean = suggest(ix, raw, noun);
    return mean.length ? { mean } : { no: true };
  }

  // The bank as build_bank.py writes it. The index lists every question; answers come from the file q.f names.
  const tier = (i, n) => { const x = (i + .5) / n; return i === n - 1 ? 4 : x < .15 ? 0 : x < .45 ? 1 : x < .75 ? 2 : 3; };
  const read = d => d.q.map(([id, q, h, w, f, size, ...r]) => ({ id, q, h, w, f, size, t: d.t[r[0]], y: d.y[r[1]], tip: d.tip[r[2]], team: d.team[r[3]], k: d.k[r[4]], e: d.e[r[5]], n: d.n[r[6]] }));
  const answers = (words, [ids, why]) => ids.map((p, i) => [p, tier(i, ids.length), why[i].replace(/[\uE000-\uF8FF]/g, c => words[c.charCodeAt(0) - 0xE000])]);
  root.Matcher = { index, match, norm, read, answers };
})(typeof globalThis !== 'undefined' ? globalThis : this);
