/* World Woodshed — chord charts to read: plain functions (test/chartgen.test.js).

   makeChart writes a lead-sheet chord chart: bars of chord symbols, four beats a bar, with section letters,
   repeat signs, first and second endings and pushes (a chord played an eighth before its bar, as funk and
   big-band charts mark them). A style gives the harmony and form (pop, jazz standard, blues, funk, or free:
   no key at all), a level the chord vocabulary (triads, sevenths, jazz colours, altered and extended), so a
   funk vamp can be read in plain triads or in 7♯9s and 13♭9s.

   A chart is { title, style, level, key: { pc, minor, name } | null, bars: [{ chords: [{ sym, at, beats, push }] }],
   sections: [{ at, label }], repeats: [[first, last]], endings: [[first, last, n]] }, with bars counted from
   0. playOrder gives the bars as played (through the repeats and endings); parseOwnChart reads one typed
   by the player. Symbols are in the app's spelling (src/chordsym.js), so the band plays them. */
import { parseSym, rootSpelling, pcOf } from './chordsym.js';

export const STYLES = [
  { id: 'pop', name: 'Pop and folk', bpm: 92, groove: 'rock', about: 'Diatonic progressions in a major or minor key, four-bar phrases.' },
  { id: 'jazz', name: 'Jazz standard', bpm: 132, groove: 'swing', about: 'ii–V–Is, turnarounds, secondary dominants and an AABA form with endings.' },
  { id: 'blues', name: 'Blues', bpm: 104, groove: 'shuffle', about: 'Twelve-bar blues, from three chords to the jazz blues, major or minor.' },
  { id: 'funk', name: 'Funk', bpm: 98, groove: 'funk', about: 'One- and two-chord vamps, chromatic slides and pushes on the & of 4.' },
  { id: 'free', name: 'Free (no key)', bpm: 84, groove: 'swing', about: 'No key centre: chords moving by half steps, thirds and tritones, constant structures and triads over a foreign bass.' }
];
export const LEVELS = [
  { id: 1, name: 'Triads', about: 'Major, minor, diminished, sus' },
  { id: 2, name: 'Sevenths', about: 'maj7, m7, 7, m7♭5, dim7, 6' },
  { id: 3, name: 'Jazz colours', about: '9, 11, 13, 6/9, sus' },
  { id: 4, name: 'Altered and extended', about: '7alt, 7♯9, 7♭9♯11, 13♭9…' }
];
/* what the Chord charts skill keeps count of: a style at a level, `jazz:2` */
export const chartItems = () => LEVELS.flatMap(l => STYLES.map(s => ({ id: s.id + ':' + l.id, label: s.name + ' charts, ' + l.name.toLowerCase(), tier: l.id })));
export const LENGTHS = [{ id: 'short', name: 'Short', bars: 8 }, { id: 'medium', name: '16 bars', bars: 16 }, { id: 'long', name: 'Full form', bars: 32 }];

/* One reading kept: { t, id, name, right, of, bpm }, newest first, at most `cap`; and the line that says how it went before */
export const LOG_CAP = 40;
export const keepReading = (log, x, cap = LOG_CAP) => [x].concat(Array.isArray(log) ? log : []).slice(0, cap);
export function pastReadings(log, id) {
  const l = (Array.isArray(log) ? log : []).filter(x => x && x.id === id && x.of > 0);
  if (!l.length) return '';
  const say = x => x.right + ' of ' + x.of + ' at ' + x.bpm + ' bpm', best = l.slice().sort((a, b) => b.right / b.of - a.right / a.of || b.bpm - a.bpm)[0];
  return 'Last time: ' + say(l[0]) + (best !== l[0] ? '. Best: ' + say(best) : '') + '.';
}

/* A small seeded random source, so tests and replays can repeat a chart */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
function weighted(rng, list) {
  const tot = list.reduce((a, [, w]) => a + w, 0);
  let r = rng() * tot;
  for (const [x, w] of list) { r -= w; if (r <= 0) return x; }
  return list[list.length - 1][0];
}

/* Chord classes by function: M major, m minor, D dominant, h half-diminished, o diminished, t tonic minor, s sus
   dominant; F and f are funk's dominant and minor. Each level spells them with its own vocabulary. */
const COLOUR = {
  1: { M: [['', 1]], m: [['m', 1]], D: [['', 3], ['7', 1]], h: [['dim', 1]], o: [['dim', 1]], t: [['m', 1]], s: [['sus4', 1]], F: [['', 2], ['7', 1], ['sus4', 0.5]], f: [['m', 1]] },
  2: { M: [['maj7', 3], ['6', 1]], m: [['m7', 1]], D: [['7', 1]], h: [['m7b5', 1]], o: [['dim7', 1]], t: [['m7', 1], ['m6', 1]], s: [['7sus4', 1]], F: [['7', 3], ['7sus4', 1]], f: [['m7', 1]] },
  3: { M: [['maj7', 2], ['maj9', 2], ['6/9', 2], ['6', 1], ['maj13', 1]], m: [['m7', 2], ['m9', 2], ['m11', 1]], D: [['7', 1], ['9', 2], ['13', 3]], h: [['m7b5', 1]], o: [['dim7', 1]],
    t: [['m6', 1], ['m9', 2], ['m6/9', 1], ['mmaj7', 1]], s: [['9sus4', 1], ['13sus4', 1]], F: [['9', 3], ['13', 2], ['13sus4', 1], ['7sus4', 1]], f: [['m7', 1], ['m9', 2], ['m11', 2]] },
  4: { M: [['maj7', 2], ['maj9', 2], ['6/9', 2], ['maj13', 1], ['maj7#11', 2], ['maj7#5', 0.4]], m: [['m7', 2], ['m9', 2], ['m11', 1]],
    D: [['7alt', 2], ['7b9', 2], ['7#9', 1.5], ['13b9', 2], ['7b9#11', 1], ['7#9b13', 1], ['7b13', 1], ['13', 1], ['9#11', 1], ['7#5', 0.8], ['13#11', 0.8]],
    h: [['m7b5', 1]], o: [['dim7', 1]], t: [['m6', 1], ['m9', 1], ['m6/9', 1], ['mmaj7', 1], ['mmaj9', 1]], s: [['9sus4', 1], ['13sus4', 1], ['7sus4b9', 1]],
    F: [['7#9', 3], ['13', 2], ['9', 1], ['13b9', 1], ['7#9b13', 1], ['9#11', 1], ['13sus4', 1]], f: [['m9', 2], ['m11', 2], ['m7', 1]] }
};
/* a dominant that doesn't resolve (a blues I7, a vamp) stays plainer than one leading home */
const STATIC_D = { 1: [['', 1], ['7', 1]], 2: [['7', 1]], 3: [['7', 1], ['9', 2], ['13', 2]], 4: [['9', 2], ['13', 2], ['7#9', 1], ['13#11', 1], ['9#11', 1]] };

const FLAT_MAJ = [5, 10, 3, 8, 1, 6], FLAT_MIN = [2, 7, 0, 5, 10, 3];
export const keyPrefersFlats = (pc, minor) => (minor ? FLAT_MIN : FLAT_MAJ).includes(pcOf(pc));
export function keyName(pc, minor) { return rootSpelling(pc, keyPrefersFlats(pc, minor)) + (minor ? 'm' : ''); }

/* ---------- progressions, as bars of [degree in semitones, class] ---------- */
const POP_MAJ = [
  [[[0, 'M']], [[7, 'M']], [[9, 'm']], [[5, 'M']]], [[[0, 'M']], [[9, 'm']], [[5, 'M']], [[7, 'D']]], [[[9, 'm']], [[5, 'M']], [[0, 'M']], [[7, 'M']]],
  [[[0, 'M']], [[5, 'M']], [[0, 'M']], [[7, 'D']]], [[[2, 'm']], [[7, 'D']], [[0, 'M']], [[0, 'M']]], [[[0, 'M']], [[4, 'm']], [[5, 'M']], [[7, 'D']]],
  [[[0, 'M']], [[10, 'M']], [[5, 'M']], [[0, 'M']]], [[[5, 'M']], [[7, 'D']], [[4, 'm']], [[9, 'm']]], [[[0, 'M']], [[2, 'D']], [[5, 'M']], [[0, 'M']]],
  [[[5, 'M']], [[0, 'M']], [[7, 's']], [[7, 'D']]]
];
const POP_MIN = [
  [[[0, 't']], [[8, 'M']], [[3, 'M']], [[10, 'M']]], [[[0, 't']], [[5, 'm']], [[7, 'D']], [[0, 't']]], [[[0, 't']], [[10, 'M']], [[8, 'M']], [[7, 'D']]],
  [[[0, 't']], [[3, 'M']], [[10, 'M']], [[5, 'm']]], [[[2, 'h']], [[7, 'D']], [[0, 't']], [[0, 't']]], [[[8, 'M']], [[10, 'M']], [[0, 't']], [[0, 't']]]
];
const JAZZ_MAJ = [
  [[[2, 'm']], [[7, 'D']], [[0, 'M']], [[0, 'M']]], [[[2, 'm'], [7, 'D']], [[0, 'M']]], [[[0, 'M'], [9, 'D']], [[2, 'm'], [7, 'D']]],
  [[[4, 'm']], [[9, 'D']], [[2, 'm']], [[7, 'D']]], [[[0, 'M']], [[0, 'D']], [[5, 'M']], [[5, 'm'], [10, 'D']]], [[[11, 'h']], [[4, 'D']], [[9, 't']], [[9, 't']]],
  [[[5, 'M']], [[5, 'm'], [10, 'D']], [[0, 'M']], [[9, 'D']]], [[[0, 'M']], [[2, 'D']], [[2, 'm']], [[7, 'D']]],
  [[[0, 'M'], [1, 'o']], [[2, 'm'], [3, 'o']], [[4, 'm'], [9, 'D']], [[2, 'm'], [7, 'D']]], [[[7, 'm']], [[0, 'D']], [[5, 'M']], [[5, 'M']]]
];
const JAZZ_MIN = [
  [[[0, 't']], [[0, 't']], [[2, 'h']], [[7, 'D']]], [[[5, 'm']], [[10, 'D']], [[3, 'M']], [[8, 'M']]], [[[2, 'h'], [7, 'D']], [[0, 't']]],
  [[[0, 't']], [[5, 'm']], [[2, 'h']], [[7, 'D']]], [[[8, 'M']], [[2, 'h'], [7, 'D']], [[0, 't']], [[0, 't']]]
];
const FUNK_A = [
  [[[0, 'f']], [[5, 'F']]], [[[0, 'F']], [[0, 'F']]], [[[0, 'F']], [[10, 'F'], [5, 'F']]], [[[0, 'F']], [[1, 'F'], [0, 'F']]],
  [[[0, 'f']], [[0, 'f'], [5, 'F']]], [[[0, 'f'], [10, 'M']], [[8, 'M'], [7, 'F']]], [[[0, 'F'], [5, 'F']], [[0, 'F'], [5, 'F']]], [[[0, 'f']], [[11, 'F'], [0, 'f']]]
];
const FUNK_B = [
  [[[5, 'F']], [[5, 'F']], [[10, 'F']], [[7, 'D']]], [[[3, 'M']], [[5, 'F']], [[8, 'M']], [[7, 'D']]], [[[5, 'f']], [[10, 'F']], [[3, 'M']], [[6, 'F'], [7, 'D']]],
  [[[8, 'F']], [[7, 'F']], [[6, 'F']], [[7, 'D']]]
];

/* A root's name in a key: flats in flat keys; in sharp keys sharps for the key's own notes and a diminished
   passing chord (C♯°7), the usual names (B♭, E♭, F♯) for the rest, as in C */
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
export function spellIn(pc, tonic, minor, cls) {
  if (keyPrefersFlats(tonic, minor)) return rootSpelling(pc, true);
  const inKey = (minor ? MIN : MAJ).includes(pcOf(pc - tonic));
  return rootSpelling(pc, inKey || cls === 'o' ? false : undefined);
}

/* Spell a bar of [degree, class] in a key at a level */
function spellBar(bar, tonic, minor, level, rng, o = {}) {
  return bar.map(([d, cls], i) => {
    let table = cls === 'B' ? STATIC_D[level] : COLOUR[level][cls];
    if (cls === 'D' && o.staticD && !(o.resolving && o.resolving(i))) table = STATIC_D[level];
    let root = pcOf(tonic + d), q = weighted(rng, table);
    // a tritone substitute now and then for a dominant at the altered level
    if (level >= 4 && cls === 'D' && o.subs && rng() < 0.2) { root = pcOf(root + 6); q = pick(rng, ['7#11', '9#11', '13#11']); }
    return spellIn(root, tonic, minor, cls) + q;
  });
}

/* ---------- forms ---------- */
function emptyChart() { return { bars: [], sections: [], repeats: [], endings: [] }; }
function addBars(ch, rows) { rows.forEach(r => ch.bars.push(r)); }
/* rows: bars of symbols. o: { label, repeat, endings: [rows1, rows2] } */
function addSection(ch, rows, o = {}) {
  const at = ch.bars.length;
  if (o.label) ch.sections.push({ at, label: o.label });
  addBars(ch, rows);
  if (o.endings) {
    const e1 = ch.bars.length; addBars(ch, o.endings[0]);
    ch.repeats.push([at, ch.bars.length - 1]); ch.endings.push([e1, ch.bars.length - 1, 1]);
    const e2 = ch.bars.length; addBars(ch, o.endings[1]); ch.endings.push([e2, ch.bars.length - 1, 2]);
  } else if (o.repeat) ch.repeats.push([at, ch.bars.length - 1]);
}

/* Fill n bars from a list of progressions, compressing some into two chords a bar when the chart is busy */
function fillBars(n, progs, rng, density) {
  const out = [];
  while (out.length < n) {
    let p = pick(rng, progs).map(b => b.slice());
    if (density !== 'one' && p.length >= 4 && p.every(b => b.length === 1) && rng() < (density === 'four' ? 0.6 : 0.4)) {
      const q = []; for (let i = 0; i < p.length; i += 2) q.push(p[i].concat(p[i + 1] || [])); p = q;
    }
    if (density === 'four' && rng() < 0.3 && p.length >= 2 && p[0].length === 2 && p[1].length === 2) p = [p[0].concat(p[1])].concat(p.slice(2));
    if (density === 'one') p = p.flatMap(b => (b.length > 1 && rng() < 0.6 ? b.map(x => [x]) : [b]));
    // one chord function twice in a bar (I | I squeezed together) is one chord
    out.push(...p.map(b => b.filter((x, i) => i === 0 || x[0] !== b[i - 1][0] || x[1] !== b[i - 1][1])));
  }
  return out.slice(0, n);
}

/* bars of [degree, class] → bars of chord objects { sym, at, beats } */
function toRows(bars, tonic, minor, level, rng, o = {}) {
  return bars.map((b, bi) => {
    const next = bars[bi + 1] && bars[bi + 1][0];
    const syms = spellBar(b, tonic, minor, level, rng, Object.assign({}, o, {
      resolving: i => { const nx = i + 1 < b.length ? b[i + 1] : next; return nx && pcOf(nx[0] - b[i][0]) === 5; }
    }));
    return row(syms);
  });
}
function row(syms, bpb = 4) {
  const merged = syms.filter((s, i) => i === 0 || s !== syms[i - 1]).slice(0, 4);
  // three chords: the first takes half the bar (two beats, then one and one)
  if (merged.length === 3 && bpb === 4) return { chords: [{ sym: merged[0], at: 0, beats: 2, push: false }, { sym: merged[1], at: 2, beats: 1, push: false }, { sym: merged[2], at: 3, beats: 1, push: false }] };
  const n = merged.length, beats = bpb / n;
  return { chords: merged.map((sym, i) => ({ sym, at: i * beats, beats, push: false })) };
}

/* Pushes: a change of chord on the bar line (or on beat 3) is played an eighth early now and then */
function addPushes(ch, rng, rate) {
  ch.bars.forEach((b, bi) => b.chords.forEach((c, i) => {
    const prev = i > 0 ? b.chords[i - 1] : bi > 0 ? ch.bars[bi - 1].chords[ch.bars[bi - 1].chords.length - 1] : null;
    if (!prev || prev.sym === c.sym || (bi === 0 && i === 0)) return;
    if (c.at === 0 || c.at === 2) if (rng() < rate) c.push = true;
  }));
  // the first bar of an ending or a section is not pushed: where would it come from on the repeat?
  ch.endings.forEach(([s]) => ch.bars[s].chords[0].push = false);
  ch.sections.forEach(({ at }) => { if (ch.bars[at]) ch.bars[at].chords[0].push = false; });
}

/* ---------- styles ---------- */
function popChart(o, rng) {
  const minor = o.minor != null ? o.minor : rng() < 0.3;
  const tonic = o.key != null ? o.key : Math.floor(rng() * 12);
  const progs = minor ? POP_MIN : POP_MAJ;
  const ch = emptyChart();
  const len = o.length === 'long' ? 32 : o.length === 'medium' ? 16 : 8;
  const sec = n => toRows(fillBars(n, progs, rng, o.density), tonic, minor, o.level, rng, { staticD: true });
  if (len === 8) addSection(ch, sec(8), { label: 'A', repeat: rng() < 0.5 });
  else if (len === 16) { addSection(ch, sec(8), { label: 'Verse' }); addSection(ch, sec(8), { label: 'Chorus' }); }
  else { const v = sec(8), c = sec(8); addSection(ch, v, { label: 'Verse', repeat: true }); addSection(ch, c, { label: 'Chorus' }); addSection(ch, sec(4), { label: 'Bridge' }); addSection(ch, c.slice(0, 4).concat(sec(4)), { label: 'Chorus' }); }
  return finish(ch, o, rng, tonic, minor);
}

function jazzChart(o, rng) {
  const minor = o.minor != null ? o.minor : rng() < 0.25;
  const tonic = o.key != null ? o.key : Math.floor(rng() * 12);
  const progs = minor ? JAZZ_MIN : JAZZ_MAJ;
  const I = minor ? [[0, 't']] : [[0, 'M']];
  const turn = minor ? [[[0, 't']], [[2, 'h'], [7, 'D']]] : [[[0, 'M'], [9, 'D']], [[2, 'm'], [7, 'D']]];
  const home = minor ? [[[2, 'h'], [7, 'D']], [I[0]]] : [[[2, 'm'], [7, 'D']], [I[0]]];
  const rows = bars => toRows(bars, tonic, minor, o.level, rng, { subs: true });
  // an A section ends home; its last two bars become the endings when it repeats
  // a standard starts at home or on its ii: the first progression is one that begins there
  const starts = progs.filter(p => [0, 2, 5].includes(p[0][0][0]));
  const aBody = n => { const first = pick(rng, starts); return fillBars(n, [first], rng, o.density).slice(0, Math.min(n, first.length)).concat(fillBars(n, progs, rng, o.density)).slice(0, n); };
  const ch = emptyChart();
  if (o.length === 'short') {
    const b = aBody(6).concat(turn);
    addSection(ch, rows(b), { label: 'A', repeat: true });
  } else if (o.length === 'medium') {
    const b = aBody(6);
    addSection(ch, rows(b), { label: 'A', endings: [rows(turn), rows(home)] });
  } else {
    const b = aBody(6), endings = [rows(turn), rows(home)], body = rows(b);
    addSection(ch, body, { label: 'A', endings });
    // the bridge moves to the IV (or the relative major in minor) and back
    const bt = pcOf(tonic + (minor ? 3 : 5));
    const bridge = toRows(fillBars(6, JAZZ_MAJ, rng, o.density), bt, false, o.level, rng, { subs: true }).concat(rows(minor ? [[[2, 'h']], [[7, 'D']]] : [[[2, 'm']], [[7, 'D']]]));
    addSection(ch, bridge, { label: 'B' });
    addSection(ch, body.concat(endings[1]), { label: 'A' });
  }
  return finish(ch, o, rng, tonic, minor);
}

function bluesChart(o, rng) {
  const minor = o.minor != null ? o.minor : rng() < 0.3;
  const tonic = o.key != null ? o.key : pick(rng, [4, 9, 2, 7, 0, 5, 10]);
  const L = o.level;
  let form;
  if (minor) form = [[[0, 't']], [[0, 't']], [[0, 't']], [[0, 't']], [[5, 'm']], [[5, 'm']], [[0, 't']], [[0, 't']], [[8, 'D']], [[7, 'D']], [[0, 't']], [[2, 'h'], [7, 'D']]];
  else if (L === 1) form = [[[0, 'B']], [[5, 'B']], [[0, 'B']], [[0, 'B']], [[5, 'B']], [[5, 'B']], [[0, 'B']], [[0, 'B']], [[7, 'B']], [[5, 'B']], [[0, 'B']], [[7, 'B']]];
  else form = [[[0, 'B']], [[5, 'B']], [[0, 'B']], [[7, 'm'], [0, 'D']], [[5, 'B']], [[6, 'o']], [[0, 'B']], [[9, 'D']], [[2, 'm']], [[7, 'D']], [[0, 'B'], [9, 'D']], [[2, 'm'], [7, 'D']]];
  const rows = () => toRows(form, tonic, minor, L, rng, { subs: L >= 4 });
  const ch = emptyChart();
  if (o.length === 'short') addSection(ch, rows(), { label: '12-bar' });
  else if (o.length === 'medium') addSection(ch, rows(), { label: '12-bar', repeat: true });
  else { addSection(ch, rows(), { label: 'Chorus 1' }); addSection(ch, rows(), { label: 'Chorus 2' }); }
  return finish(ch, o, rng, tonic, minor);
}

function funkChart(o, rng) {
  const tonic = o.key != null ? o.key : pick(rng, [4, 9, 2, 7, 0, 5]);
  const rows = bars => toRows(bars, tonic, false, o.level, rng);
  // a vamp is spelled once and played again as it was: the same 2 bars, the same colours
  const copy = rs => rs.map(r => ({ chords: r.chords.map(c => Object.assign({}, c)) }));
  const vamp = () => { const v = rows(pick(rng, FUNK_A)); return v.concat(copy(v)); };
  const ch = emptyChart();
  if (o.length === 'short') { addSection(ch, vamp(), { label: 'Vamp', repeat: true }); addSection(ch, rows(pick(rng, FUNK_B)), { label: 'B' }); }
  else if (o.length === 'medium') { const a = vamp(); addSection(ch, a, { label: 'A', repeat: true }); addSection(ch, rows(pick(rng, FUNK_B)), { label: 'B' }); addSection(ch, copy(a), { label: 'A' }); }
  else { const a = vamp().concat(vamp()); addSection(ch, a, { label: 'A', repeat: true }); addSection(ch, rows(pick(rng, FUNK_B).concat(pick(rng, FUNK_B))), { label: 'B' }); addSection(ch, copy(a), { label: 'A' }); }
  addPushes(ch, rng, 0.45); // funk always pushes
  return finish(ch, Object.assign({}, o, { pushes: false }), rng, tonic, false);
}

/* No key: roots move by anything but a 4th or 5th, in three ways that keep it musical */
const FREE_Q = {
  1: ['', 'm', 'aug', 'dim', 'sus4', 'sus2'],
  2: ['maj7', 'm7', '7', 'm7b5', 'dim7', 'mmaj7', '7sus4', '', 'm'],
  3: ['maj7#11', 'm11', '13sus4', '6/9', 'm9', 'maj9', 'maj7#5', 'm7', 'maj7'],
  4: ['7alt', '7b9#11', '13b9', '7#9', '7#9b13', 'mmaj9', 'maj7#11', 'm11', '13sus4']
};
const FREE_STEPS = [[1, 3], [11, 3], [3, 2], [9, 2], [4, 2], [8, 2], [6, 2], [2, 1], [10, 1]];
function freeBars(n, level, rng, density) {
  const out = [];
  let root = Math.floor(rng() * 12);
  const pool = FREE_Q[level].concat(level > 1 ? FREE_Q[level - 1].slice(0, 3) : []);
  while (out.length < n) {
    const way = rng();
    const len = Math.min(4, n - out.length);
    let syms = [];
    if (way < 0.4) { // a walk, a new quality each time
      for (let i = 0; i < len; i++) { syms.push(rootSpelling(root) + pick(rng, pool)); root = pcOf(root + weighted(rng, FREE_STEPS)); }
    } else if (way < 0.75) { // a constant structure: one quality moving by one interval
      const q = pick(rng, pool), step = pick(rng, [1, 11, 3, 4, 6, 8, 9]);
      for (let i = 0; i < len; i++) { syms.push(rootSpelling(root) + q); root = pcOf(root + step); }
    } else { // triads over one foreign bass note
      const bass = root;
      for (let i = 0; i < len; i++) { const up = pcOf(bass + pick(rng, [1, 2, 6, 8, 10, 11, 4])); syms.push(rootSpelling(up) + pick(rng, ['', 'm', '', 'sus4']) + '/' + rootSpelling(bass)); }
      root = pcOf(root + weighted(rng, FREE_STEPS));
    }
    const bars = syms.map(s => [s]);
    if (density !== 'one' && rng() < (density === 'four' ? 0.6 : 0.35)) { for (let i = 0; i + 1 < bars.length; i += 2) { bars[i] = bars[i].concat(bars[i + 1]); bars[i + 1] = null; } }
    out.push(...bars.filter(Boolean));
  }
  return out.slice(0, n).map(r => row(r));
}
function freeChart(o, rng) {
  const ch = emptyChart();
  if (o.length === 'short') addSection(ch, freeBars(8, o.level, rng, o.density), { label: 'A' });
  else if (o.length === 'medium') { addSection(ch, freeBars(8, o.level, rng, o.density), { label: 'A', repeat: true }); addSection(ch, freeBars(8, o.level, rng, o.density), { label: 'B' }); }
  else { const a = freeBars(8, o.level, rng, o.density); addSection(ch, a, { label: 'A', repeat: true }); addSection(ch, freeBars(8, o.level, rng, o.density), { label: 'B' }); addSection(ch, a, { label: 'A' }); }
  return finish(ch, o, rng, null, false);
}

function finish(ch, o, rng, tonic, minor) {
  if (o.pushes) addPushes(ch, rng, 0.25);
  const st = STYLES.find(s => s.id === o.style) || STYLES[0], lv = LEVELS.find(l => l.id === o.level) || LEVELS[0];
  ch.style = st.id; ch.level = lv.id;
  ch.key = tonic === null ? null : { pc: tonic, minor, name: keyName(tonic, minor) };
  ch.title = st.name + (ch.key ? ' in ' + ch.key.name.replace(/b/g, '♭').replace(/#/g, '♯') : '') + ' · ' + lv.name;
  ch.bpm = st.bpm; ch.groove = st.groove;
  return ch;
}

/* o: { style, level (1–4), length: 'short' | 'medium' | 'long', density: 'one' | 'two' | 'four', pushes, key (pitch class) , minor, rng } */
export function makeChart(o = {}) {
  const rng = o.rng || Math.random;
  const opts = Object.assign({ style: 'jazz', level: 2, length: 'medium', density: 'two', pushes: false }, o);
  opts.level = Math.max(1, Math.min(4, opts.level | 0 || 2));
  const f = { pop: popChart, jazz: jazzChart, blues: bluesChart, funk: funkChart, free: freeChart }[opts.style] || jazzChart;
  return f(opts, rng);
}

/* The bars in the order they are played: through each repeat once, taking the ending for that time through */
export function playOrder(ch) {
  const out = [], n = ch.bars.length, reps = ch.repeats || [], ends = ch.endings || [];
  const done = new Set();
  let i = 0, pass = 1, guard = 0;
  while (i < n && guard++ < 4096) {
    const e = ends.find(x => i >= x[0] && i <= x[1]);
    if (e && e[2] !== pass) { i = e[1] + 1; continue; }
    out.push(i);
    if (!e && !reps.some(r => i >= r[0] && i <= r[1])) pass = 1;
    const r = reps.find(x => x[1] === i);
    if (r && !done.has(r)) { done.add(r); pass = 2; i = r[0]; continue; }
    if (e && e[2] === 2 && i === e[1]) pass = 1;
    i++;
  }
  return out;
}

/* Every chord symbol in the chart, once each, in order of appearance */
export function chordsIn(ch) {
  const seen = new Set(), out = [];
  ch.bars.forEach(b => b.chords.forEach(c => { if (!seen.has(c.sym)) { seen.add(c.sym); out.push(c.sym); } }));
  return out;
}

/* A chart moved by k semitones (a tune in another key) */
export function transposeChart(ch, k, flats) {
  if (!k) return ch;
  const move = sym => { const c = parseSym(sym); return c ? rootSpelling(c.root + k, flats) + c.q + (c.bass === null ? '' : '/' + rootSpelling(c.bass + k, flats)) : sym; };
  return Object.assign({}, ch, { bars: ch.bars.map(b => ({ chords: b.chords.map(c => Object.assign({}, c, { sym: move(c.sym) })) })) });
}

/* A chart from bars of symbols ('Dm7 G7') and a form ([[label, bars]]), e.g. a Repertoire tune, with bpb beats in a bar */
export function fromBars(bars, form, title, bpb = 4) {
  const ch = emptyChart();
  ch.bpb = bpb;
  ch.bars = bars.map(b => row(String(b).split(/\s+/).filter(Boolean), bpb));
  let at = 0; (form || []).forEach(([label, n]) => { ch.sections.push({ at, label }); at += n; });
  ch.title = title || 'Chart'; ch.key = null; ch.style = 'tune'; ch.level = 0;
  return ch;
}

/* A chart typed by the player:
   bars split by | or new lines, chords in a bar by spaces (one to four: two or four share it evenly, three are 2 + 1 + 1 beats), % repeats the bar before,
   |: and :| repeat signs, 1. and 2. before a bar start the first and second endings, [A] or [Verse] names a
   section, and > before a chord pushes it (played an eighth early). Any chord parseSym reads, slash chords too.
   → { chart, errors } */
export function parseOwnChart(text, title) {
  const ch = emptyChart(), errors = [];
  let repStart = null, endN = 0, endStart = null, pendingLabel = null, end1Len = 1;
  const src = String(text || '').replace(/\|\|/g, '|').replace(/\|:/g, ' |: ').replace(/:\|/g, ' :| ').replace(/\[([^\]]{1,16})\]/g, ' [$1] ');
  const cells = []; // tokens with bar breaks
  src.split(/\n/).forEach(line => { line.split(/(\|:|:\||\|)/).forEach(tok => cells.push(tok)); cells.push('|'); });
  let cur = [];
  const closeEnding = last => {
    if (!endN || endStart === null || last < endStart) return;
    ch.endings.push([endStart, last, endN]); if (endN === 1) end1Len = last - endStart + 1;
    endN = 0; endStart = null;
  };
  const flush = () => {
    if (!cur.length) return;
    const bi = ch.bars.length;
    if (cur.length === 1 && cur[0] === '%') {
      if (!bi) errors.push('% repeats the bar before, so it cannot start the chart.');
      else ch.bars.push({ chords: ch.bars[bi - 1].chords.map(c => Object.assign({}, c, { push: false })) });
      cur = [];
      if (endN === 2 && ch.bars.length - endStart >= end1Len) closeEnding(ch.bars.length - 1);
      return;
    }
    const syms = [], pushes = [];
    cur.forEach(t => {
      const push = t.startsWith('>'); const raw = push ? t.slice(1) : t;
      const c = parseSym(raw);
      if (!c) errors.push('Bar ' + (bi + 1) + ': ' + raw + ' is not a chord symbol the app can read.');
      else { syms.push(c.sym); pushes.push(push); }
    });
    if (syms.length > 4) errors.push('Bar ' + (bi + 1) + ' has ' + syms.length + ' chords; a bar holds up to 4.');
    if (syms.length && syms.length <= 4) {
      const beats = syms.length === 3 ? [2, 1, 1] : syms.map(() => 4 / syms.length);
      let at = 0;
      ch.bars.push({ chords: syms.map((sym, i) => { const c = { sym, at, beats: beats[i], push: pushes[i] }; at += beats[i]; return c; }) });
    }
    cur = [];
    if (endN === 2 && ch.bars.length - endStart >= end1Len) closeEnding(ch.bars.length - 1); // a 2nd ending as long as the 1st
  };
  cells.forEach(cell => {
    const t = cell.trim();
    if (t === '|') { flush(); return; }
    if (t === '|:') { flush(); repStart = ch.bars.length; return; }
    if (t === ':|') {
      flush();
      const last = ch.bars.length - 1;
      if (last < 0) { errors.push(':| needs bars before it.'); return; }
      ch.repeats.push([repStart === null ? 0 : repStart, last]);
      closeEnding(last); repStart = null; return;
    }
    t.split(/\s+/).filter(Boolean).forEach(tok => {
      const lab = /^\[(.+)\]$/.exec(tok);
      if (lab) { flush(); pendingLabel = lab[1]; return; }
      if (/^[12]\.$/.test(tok)) { flush(); closeEnding(ch.bars.length - 1); endN = +tok[0]; endStart = ch.bars.length; return; }
      if (pendingLabel !== null) { ch.sections.push({ at: ch.bars.length, label: pendingLabel }); pendingLabel = null; }
      cur.push(tok);
    });
  });
  flush();
  closeEnding(ch.bars.length - 1);
  if (!ch.bars.length) errors.push('Type some chords: bars split by |, for example |: Dm7 | G7 | Cmaj7 | A7alt :|');
  if (ch.bars.length > 128) errors.push('That is ' + ch.bars.length + ' bars; a chart can have up to 128.');
  ch.title = title || 'Your chart'; ch.key = null; ch.style = 'own'; ch.level = 0;
  return { chart: ch, errors };
}
