// Decides whether typed text is a valid answer. Used by the page and by test_bank.mjs.
(function (root) {
  const SPECIAL = { ø: 'o', ł: 'l', ß: 'ss', đ: 'd', æ: 'ae', œ: 'oe', ı: 'i', ð: 'd', þ: 'th' };
  const SUFFIX = /\s+(jr|sr|ii|iii|iv|v)$/;
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[øłßđæœıðþ]/g, c => SPECIAL[c])
    .replace(/[.'’‘`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const norm = s => plain(s).replace(SUFFIX, '');
  const tight = s => s.replace(/ /g, '');
  const sorted = s => s.split(' ').sort().join('');

  // Nicknames only add ways to type a name. They never decide who is a valid answer.
  const NICK = {
    nba: { shaq: "Shaquille O'Neal", lebron: 'LeBron James', kd: 'Kevin Durant', steph: 'Stephen Curry', 'steph curry': 'Stephen Curry', giannis: 'Giannis Antetokounmpo', 'greek freak': 'Giannis Antetokounmpo', sga: 'Shai Gilgeous-Alexander', shai: 'Shai Gilgeous-Alexander', luka: 'Luka Doncic', joker: 'Nikola Jokic', cp3: 'Chris Paul', ad: 'Anthony Davis', pg13: 'Paul George', dame: 'Damian Lillard', wemby: 'Victor Wembanyama', kat: 'Karl-Anthony Towns', ant: 'Anthony Edwards', kawhi: 'Kawhi Leonard', kyrie: 'Kyrie Irving', russ: 'Russell Westbrook', melo: 'Carmelo Anthony', kobe: 'Kobe Bryant', draymond: 'Draymond Green', klay: 'Klay Thompson' },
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

  // people: [[name, alias, ...], ...]. Builds the lookups once per sport.
  function index(sport, people) {
    const forms = people.map(p => [...new Set(p.map(norm))].filter(Boolean));
    const full = new Map(), tails = new Set();
    const put = (k, i) => { if (!full.has(k)) full.set(k, new Set()); full.get(k).add(i); };
    forms.forEach((fs, i) => fs.forEach(f => {
      put(tight(f), i); put(sorted(f), i);
      const w = f.split(' '); for (let k = 1; k < w.length; k++) tails.add(w.slice(k).join(''));
    }));
    return { sport, people, forms, full, tails };
  }
  const tailHit = (forms, t) => forms.some(f => { const w = f.split(' '); for (let k = 1; k < w.length; k++) if (w.slice(k).join('') === t) return true; return false; });

  // Returns {ok: id} | {which: [ids]} | {no: true}. valid is a list of person ids.
  function match(ix, valid, typed) {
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
    const bySurname = valid.filter(i => tailHit(ix.forms[i], t));
    if (bySurname.length === 1) return { ok: bySurname[0] };
    if (bySurname.length > 1) return { which: bySurname };
    // The text is exactly some other real player, so it must not be bent into a valid one.
    if (known || ix.tails.has(t)) return { no: true };
    const max = slack(t.length); if (!max) return { no: true };
    let best = max + 1, who = [];
    for (const i of valid) for (const f of ix.forms[i]) {
      const d = dist(t, tight(f), max);
      if (d < best) { best = d; who = [i]; } else if (d === best && d <= max && !who.includes(i)) who.push(i);
    }
    if (best <= max) {
      // A different real player is at least as close to what was typed.
      for (let i = 0; i < ix.forms.length; i++) if (!ok.has(i)) for (const f of ix.forms[i]) if (dist(t, tight(f), best) <= best) return { no: true };
      return who.length === 1 ? { ok: who[0] } : { which: who };
    }
    if (raw.includes(' ')) return { no: true };
    who = valid.filter(i => ix.forms[i].some(f => { const w = f.split(' '); return w.length > 1 && dist(t, w[w.length - 1], max) <= max; }));
    return who.length === 1 ? { ok: who[0] } : who.length ? { which: who } : { no: true };
  }
  root.Matcher = { index, match, norm };
})(typeof globalThis !== 'undefined' ? globalThis : this);
