/* World Woodshed — Rhythm dictation: hear a bar, write it down on a grid. The bars are made of beats ("cells"), each a
   little figure on four sixteenths or three triplet eighths, and one beat of every bar is the figure that is asked about,
   so the figures you miss come back in new bars. The last level is real rhythms from the Rhythm atlas. Plain data and
   functions, test/rhythmdict.test.js. A cell is a mask, 'x..x' or 'x.x'; an item's id is 's:x..x', 't:x.x' or 'r:son32'. */

export const RD_LEVELS = [
  { tier: 1, name: 'Quarters and eighths', text: 'A note on every beat, one or two to a beat, and a silent beat now and then.' },
  { tier: 2, name: 'Off-beats', text: 'The “&” without the beat before it.' },
  { tier: 3, name: 'Sixteenths', text: 'Four to a beat, and the gallop both ways round: x.xx and xxx.' },
  { tier: 4, name: 'Dotted and snapped', text: 'A long and a short in one beat: x..x and xx..' },
  { tier: 5, name: 'Off-beat sixteenths', text: 'Beats that start on the “e”, the “&” or the “a”.' },
  { tier: 6, name: 'Triplets', text: 'Three to a beat: full, swung, and with the first one missing.' },
  { tier: 7, name: 'Real rhythms', text: 'Clave, bell and timeline patterns from the Rhythm atlas, a whole bar at once.' }
];
const CELLS = {
  s: { 1: ['x...', 'x.x.', '....'], 2: ['..x.'], 3: ['xxxx', 'x.xx', 'xxx.'], 4: ['x..x', 'xx..', 'xx.x'], 5: ['..xx', '.xx.', '...x', '.x..', '.xxx', '.x.x'] },
  t: { 6: ['xxx', 'x..', 'x.x', 'xx.', '.xx', '..x', '...'] }
};
const SAID = {
  'x...': 'on the beat', 'x.x.': 'two eighths', '....': 'a silent beat', '..x.': 'only the “&”', xxxx: 'four sixteenths', 'x.xx': 'long, short, short', 'xxx.': 'short, short, long', 'x..x': 'the beat and the “a”', 'xx..': 'a snap: the beat and the “e”',
  'xx.x': 'short, long, short', '..xx': 'the “&” and the “a”', '.xx.': 'the “e” and the “&”', '...x': 'only the “a”', '.x..': 'only the “e”', '.xxx': 'everything but the beat', '.x.x': 'the “e” and the “a”',
  xxx: 'three triplets', 'x..': 'on the beat', 'x.x': 'swing: the first and the last', 'xx.': 'the first and the middle', '.xx': 'the last two', '..x': 'only the last', '...': 'a silent beat'
};
/* the whole bars: name, the grid (steps a beat) and the atlas rhythm they come from */
export const REAL_BARS = {
  tresillo: { name: 'Tresillo, twice', per: 4, mask: 'x..x..x.x..x..x.', from: '3 + 3 + 2, the root of habanera, son and reggaeton' },
  son32: { name: 'Son clave, 3-2', per: 4, mask: 'x..x..x...x.x...', from: 'Cuba: the key of son and salsa', atlas: 'son32' },
  rumba32: { name: 'Rumba clave, 3-2', per: 4, mask: 'x..x...x..x.x...', from: 'Cuba: the third stroke comes one sixteenth later than in son', atlas: 'rumba32' },
  son23: { name: 'Son clave, 2-3', per: 4, mask: '..x.x...x..x..x.', from: 'the same clave, entered from its other half', atlas: 'son23' },
  bossa: { name: 'Bossa nova rim', per: 4, mask: 'x..x..x...x..x..', from: 'Brazil: the rim click of bossa nova', atlas: 'bossa' },
  cinquillo: { name: 'Cinquillo, twice', per: 4, mask: 'x.xx.xx.x.xx.xx.', from: 'Haiti and Cuba: the heart of the danzón' },
  habanera: { name: 'Habanera, twice', per: 4, mask: 'x..xx.x.x..xx.x.', from: 'Cuba, then the tango: long, short, then two even' },
  bell: { name: 'The 12/8 bell', per: 3, mask: 'x.x.xx.x.x.x', from: 'West Africa and Afro-Cuban music: seven strokes over four beats', atlas: 'bembe' },
  shuffle: { name: 'Shuffle', per: 3, mask: 'x.xx.xx.xx.x', from: 'the blues: every beat long, short' },
  sesqui: { name: '6/8 then 3/4', per: 3, mask: 'x..x..x.x.x.', from: 'sesquiáltera: two big beats, then three smaller ones' }
};
export const rhythmDictItems = () => Object.entries(CELLS).flatMap(([g, tiers]) => Object.entries(tiers).flatMap(([t, list]) => list.filter(c => /x/.test(c) || c === '....').map(c => ({ id: g + ':' + c, label: c.replace(/x/g, '●').replace(/\./g, '·') + ', ' + SAID[c], tier: +t }))))
  .concat(Object.entries(REAL_BARS).map(([id, r]) => ({ id: 'r:' + id, label: r.name, tier: 7 })));
export const cellText = c => SAID[c] || '';

/* A question for an item: { id, per (steps a beat), beats, cells: [mask per beat], focus (the beat asked about) or null
   for a whole pattern, name, from }. bars: 1 or 2. */
export function rhythmCard(id, r = Math.random, bars = 1) {
  const g = id.slice(0, 1), key = id.slice(2);
  if (g === 'r') {
    const p = REAL_BARS[key]; if (!p) return null;
    return { id, per: p.per, beats: 4, cells: p.mask.match(p.per === 4 ? /.{4}/g : /.{3}/g), focus: null, name: p.name, from: p.from, atlas: p.atlas };
  }
  const set = CELLS[g]; if (!set) return null;
  const tier = +Object.keys(set).find(t => set[t].includes(key)); if (!tier) return null;
  const n = bars * 4, easy = Object.keys(set).filter(t => +t < tier || g === 't').flatMap(t => set[t]), same = set[tier].filter(c => c !== key), pick = a => a[Math.floor(r() * a.length)];
  // the beat asked about, one more figure of its level, and easier ones around them; the bar starts on 1, so it can be felt
  for (let tries = 0; tries < 200; tries++) {
    const cells = Array.from({ length: n }, () => pick(easy.length ? easy : same)), focus = key[0] === 'x' && r() < 0.3 ? 0 : 1 + Math.floor(r() * (n - 1));
    cells[focus] = key; if (same.length && r() < 0.6) { const o = Math.floor(r() * n); if (o !== focus) cells[o] = pick(same); }
    const hits = cells.join('').replace(/\./g, '').length, kinds = new Set(cells).size;
    if (cells[0][0] !== 'x' || kinds < 2 || kinds === 1 || hits < n * 0.75 || cells.filter(c => !/x/.test(c)).length > n / 4) continue;
    return { id, per: g === 's' ? 4 : 3, beats: n, cells, focus };
  }
  return null;
}
export const maskOf = q => q.cells.join('');
/* what was written against what was played: which beats are right, how many, and the first difference in words */
export function checkRhythm(q, mask) {
  const mine = Array.from({ length: q.beats }, (_, b) => mask.slice(b * q.per, (b + 1) * q.per)), beats = mine.map((c, b) => c === q.cells[b]), k = beats.indexOf(false);
  return { beats, right: beats.filter(Boolean).length, ok: k < 0, first: k < 0 ? null : { beat: k, had: mine[k], was: q.cells[k] }, focus: q.focus === null ? k < 0 : beats[q.focus] };
}
/* hints that never say the answer: how many notes, which beats begin with silence, how many in the first wrong beat */
export function rhythmHints(q) {
  const m = maskOf(q), n = m.replace(/\./g, '').length, off = q.cells.map((c, b) => (c[0] === 'x' ? 0 : b + 1)).filter(Boolean), most = Math.max(...q.cells.map(c => c.replace(/\./g, '').length)), full = q.cells.map((c, b) => (c.replace(/\./g, '').length === most ? b + 1 : 0)).filter(Boolean);
  const list = a => a.join(', ').replace(/, (\d+)$/, ' and $1');
  return ['Count the notes first, then place them: there are ' + n + '.', off.length ? (off.length === 1 ? 'Beat ' + off[0] + ' begins' : 'Beats ' + list(off) + ' begin') + ' with silence. Every other beat has a note right on it.' : 'Every beat has a note right on it, so listen only for what comes between them.',
    'The busiest ' + (full.length === 1 ? 'beat is ' + full[0] : 'beats are ' + list(full)) + ', with ' + most + (most === 1 ? ' note.' : ' notes.')];
}
/* the bar as notation.js notes, on one line; 12/8 when real compound music is written in three, triplets otherwise */
export function rhythmBars(cells, per, compound = false) {
  const midi = 71, ev = cells.map(c => {
    const out = [], hits = [...c].map((x, i) => (x === 'x' ? i : -1)).filter(i => i >= 0), len = (n, rest) => {
      if (per === 4) return [{ dur: n >= 4 ? 'q' : n >= 2 ? '8' : '16', dot: n === 3 }];
      if (compound) return n === 3 ? [{ dur: 'q', dot: true }] : [{ dur: n === 2 ? 'q' : '8' }];
      return n === 3 ? [{ dur: 'q' }] : n === 2 && rest ? [{ dur: '8', tup: 3 }, { dur: '8', tup: 3 }] : [{ dur: n === 2 ? 'q' : '8', tup: 3 }];
    };
    if (!hits.length) return len(per, true).map(e => Object.assign({ midi: null }, e));
    if (hits[0] > 0) out.push(...len(hits[0], true).map(e => Object.assign({ midi: null }, e)));
    hits.forEach((h, i) => out.push(...len((i + 1 < hits.length ? hits[i + 1] : per) - h, false).map(e => Object.assign({ midi }, e))));
    return out;
  });
  const bars = []; for (let b = 0; b < cells.length; b += 4) bars.push(ev.slice(b, b + 4).flat());
  return bars;
}
