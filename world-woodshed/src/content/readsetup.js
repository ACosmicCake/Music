/* World Woodshed — Sight-reading's switchboard: what every switch is, the rules that keep them true together, a
   sentence and a name for a setup, and the ready-made setups. Pure (no DOM); test/readsetup.test.js.
   A setup's switches are one plain object (`cfg`, see DEFAULTS). Three rules, Pan's plan:
   - what is on turns up, and what is off never does (src/content/readgen.js writes to this, its test checks it);
   - nothing is slipped in: when the switches can't fill a bar the page says so and offers a fix (problems, there);
   - nothing is locked.
   A rhythm figure brings the note values it is made of: `setFig` turns those on, and `setVal` (and the rest and tie
   switches) turn off the figures that can't be written without what was just turned off. `clean` makes any object,
   from an older app or another device, a whole and consistent cfg. */
import { FIGS, FAMILIES, FIRST_FIG, GROUPINGS, timeOk } from './readfigures.js';
import { KEYS, keyName } from '../notation.js';

export const EXERCISES = [
  { id: 'notes', name: 'Notes', long: 'Single notes to name' }, { id: 'rhythm', name: 'Rhythm', long: 'Rhythm only' },
  { id: 'melody', name: 'Melody', long: 'Melody' }, { id: 'chords', name: 'Chords', long: 'Chords' },
  { id: 'chart', name: 'Chart', long: 'Chord chart' }, { id: 'sigs', name: 'Signatures', long: 'Key signatures' }
];
export const VALUES = [['w', 'Whole'], ['h', 'Half'], ['q', 'Quarter'], ['8', 'Eighth'], ['16', 'Sixteenth']];
export const DOTTED = [['h', 'Dotted half'], ['q', 'Dotted quarter'], ['8', 'Dotted eighth']];
export const TRIPLETS = [['16', 'Sixteenth triplets'], ['8', 'Eighth triplets'], ['q', 'Quarter triplets'], ['h', 'Half-note triplets']];
export const AMOUNT = ['Off', 'Few', 'Some', 'Many'];
export const LENGTHS = [1, 2, 4, 8, 16, 32];
export const JUMPS = [['0', 'Repeats'], ['1', '2nds'], ['2', '3rds'], ['3', '4ths'], ['4', '5ths'], ['5', '6ths'], ['6', '7ths'], ['7', 'Octaves']];
export const TWO = [['3', '3rds'], ['4', '4ths'], ['5', '5ths'], ['6', '6ths'], ['8', 'Octaves'], ['10', '10ths']];
export const THREE = [['root', 'Root position'], ['inv1', '1st inversion'], ['inv2', '2nd inversion']];
export const PLACES = [
  { id: 'open', name: 'Open position', short: 'open position', lo: 0, hi: 4 }, { id: '2', name: '2nd position', lo: 1, hi: 6 }, { id: '5', name: '5th position', lo: 4, hi: 9 },
  { id: '7', name: '7th position', lo: 6, hi: 11 }, { id: '9', name: '9th position', lo: 8, hi: 13 }, { id: '12', name: '12th position', lo: 11, hi: 16 },
  { id: 'all', name: 'Whole neck', lo: 0, hi: 17 }
];
export const placeOf = id => PLACES.find(p => p.id === id) || PLACES[0];
export const MAJORS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];
export const MINORS = ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'];
export const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
/* the open strings in standard tuning as guitar music writes them, an octave above where they sound */
export const OPEN = [52, 57, 62, 67, 71, 76];

export const DEFAULTS = {
  ex: 'melody', bars: 8, on: true, tune: 'tuneful', same: 0,
  vals: { w: 0, h: 1, q: 1, 8: 1, 16: 0 }, dots: { h: 0, q: 0, 8: 0 }, trips: { 16: 0, 8: 0, q: 0, h: 0 },
  figs: {}, sync: 0, starts: { 1: 1, e: 1, '&': 1, a: 1 }, busy: 1,
  rests: 0, restLens: { w: 0, h: 1, q: 1, 8: 1, 16: 0 }, restAt: { one: 1, beat: 1, off: 1 },
  ties: 0, tieOver: { beat: 1, mid: 1, bar: 1 },
  times: ['4/4'], group: { 5: '3+2', 7: '2+2+3' },
  keys: ['C'], noSig: false, acc: 0, signs: { '#': 1, b: 1, n: 1 }, move: 'into', minor: 'harmonic', lean: false,
  place: 'open', lo: null, hi: null, strings: [0, 1, 2, 3, 4, 5], tones: {}, jumps: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 0, 6: 0, 7: 0 }, shape: 'mixed', ledger: 1, missed: true,
  chord: 0, voices: { 2: 1, 3: 0 }, chordAt: 'strong', two: { 3: 1, 4: 0, 5: 0, 6: 1, 8: 0, 10: 0 }, three: { root: 1, inv1: 1, inv2: 1 }, open: 'close', names: false,
  marks: { acc: 0, stac: 0, rep: 0, tab: 0 },
  bpm: 66, cursor: 'note', click: 'accent', clickBars: 1
};
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const copy = x => JSON.parse(JSON.stringify(x));
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const int = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' && typeof v !== 'object' ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);

/* a whole, safe cfg from anything */
export function clean(x) {
  const s = isObj(x) ? x : {}, d = DEFAULTS, c = {};
  const group = (k, max) => Object.fromEntries(Object.keys(d[k]).map(i => [i, isObj(s[k]) && i in s[k] ? int(s[k][i], 0, max, d[k][i]) : d[k][i]]));
  c.ex = oneOf(s.ex, EXERCISES.map(e => e.id), d.ex);
  c.bars = oneOf(+s.bars, LENGTHS, d.bars); c.on = s.on !== false;
  c.tune = oneOf(s.tune, ['tuneful', 'mixed', 'random'], d.tune); c.same = int(s.same, 0, 2, 0);
  ['vals', 'dots', 'trips', 'starts', 'jumps'].forEach(k => { c[k] = group(k, 2); });
  ['restLens', 'restAt', 'tieOver', 'signs', 'voices', 'two', 'three', 'marks'].forEach(k => { c[k] = group(k, 1); });
  c.figs = {};
  Object.entries(isObj(s.figs) ? s.figs : {}).forEach(([id, v]) => { const n = int(v, 0, 2, 0); if (FIGS[id] && n) c.figs[id] = n; });
  ['sync', 'rests', 'ties', 'acc', 'chord'].forEach(k => { c[k] = int(s[k], 0, 3, d[k]); });
  c.busy = int(s.busy, 0, 2, 1); c.ledger = int(s.ledger, 0, 2, 1);
  c.times = [...new Set((Array.isArray(s.times) ? s.times : d.times).filter(timeOk))]; if (!c.times.length) c.times = ['4/4'];
  c.group = { 5: oneOf(isObj(s.group) && s.group[5], GROUPINGS[5], '3+2'), 7: oneOf(isObj(s.group) && s.group[7], GROUPINGS[7], '2+2+3') };
  c.keys = [...new Set((Array.isArray(s.keys) ? s.keys : d.keys).filter(k => KEYS[k]))]; if (!c.keys.length) c.keys = ['C'];
  c.noSig = !!s.noSig; c.move = oneOf(s.move, ['into', 'any'], 'into'); c.minor = oneOf(s.minor, ['natural', 'harmonic', 'melodic'], d.minor); c.lean = !!s.lean;
  c.place = placeOf(s.place).id;
  c.lo = s.lo == null ? null : int(s.lo, 40, 96, null); c.hi = s.hi == null ? null : int(s.hi, 40, 96, null);
  if (c.lo !== null && c.hi !== null && c.lo > c.hi) [c.lo, c.hi] = [c.hi, c.lo];
  c.strings = [...new Set((Array.isArray(s.strings) ? s.strings : d.strings).filter(i => Number.isInteger(i) && i >= 0 && i < 6))].sort(); if (!c.strings.length) c.strings = d.strings.slice();
  c.tones = {};
  Object.entries(isObj(s.tones) ? s.tones : {}).forEach(([m, v]) => { if (+m >= 40 && +m <= 96 && (v === 0 || v === 2)) c.tones[+m] = v; });
  c.shape = oneOf(s.shape, ['mixed', 'steps', 'broken', 'zigzag'], 'mixed'); c.missed = s.missed !== false;
  c.chordAt = oneOf(s.chordAt, ['strong', 'long', 'any'], 'strong'); c.open = oneOf(s.open, ['close', 'spread', 'both'], 'close'); c.names = !!s.names;
  c.bpm = int(s.bpm, 30, 220, d.bpm); c.cursor = /^(note|off|bar[2-8]?)$/.test(s.cursor) ? s.cursor : 'note'; c.click = oneOf(s.click, ['accent', 'plain'], 'accent'); c.clickBars = oneOf(+s.clickBars, [1, 2, 4], 1);
  return settle(c);
}

/* ---------- switches that belong together ---------- */
const on = o => Object.keys(o).filter(k => o[k]);
const usesVal = (f, v) => f.need.vals.includes(v), usesDot = (f, v) => f.need.dots.includes(v);
const canWrite = (f, c) => f.need.vals.every(v => c.vals[v]) && f.need.dots.every(v => c.dots[v]) && (!f.need.trip || c.trips[f.need.trip])
  && (!f.need.rests.length || (c.rests && f.need.rests.every(v => c.restLens[v]))) && (!f.need.restIn || c.rests) && (!f.need.tie || c.ties);
/* turn on what a figure is written with */
function bring(c, f) {
  f.need.vals.forEach(v => { c.vals[v] = c.vals[v] || 1; }); f.need.dots.forEach(v => { c.dots[v] = c.dots[v] || 1; });
  if (f.need.trip) c.trips[f.need.trip] = c.trips[f.need.trip] || 1;
  if (f.need.rests.length) f.need.rests.forEach(v => { c.restLens[v] = 1; });
  if (f.need.rests.length || f.need.restIn) c.rests = c.rests || 1;
  if (f.need.tie) c.ties = c.ties || 1;
  if (f.sync) c.sync = c.sync || 1;
}
const anyFig = (c, test) => Object.keys(c.figs).some(id => test(FIGS[id]));
/* The last word on a cfg: figures without their note values go; a sixteenth, a dotted eighth or a triplet that no
   figure is left for goes too (they are only ever written in a figure); no syncopation without a figure for it. */
function settle(c) {
  Object.keys(c.figs).forEach(id => { if (!canWrite(FIGS[id], c) || (FIGS[id].sync && !c.sync)) delete c.figs[id]; });
  if (c.vals[16] && !anyFig(c, f => usesVal(f, '16'))) c.figs[FIRST_FIG.val16] = 1;
  if (c.dots[8] && !anyFig(c, f => usesDot(f, '8'))) { if (c.vals[16]) c.figs[FIRST_FIG.dot8] = 1; else c.dots[8] = 0; }
  on(c.trips).forEach(v => { if (!anyFig(c, f => f.need.trip === v)) c.figs[FIRST_FIG['trip' + v]] = 1; });
  if (c.sync && !anyFig(c, f => f.sync)) c.sync = 0;
  if (!on(c.voices).length) c.voices[2] = 1;
  if (!on(c.two).length) c.two[3] = 1;
  if (!on(c.three).length) c.three.root = 1;
  if (!on(c.jumps).length) c.jumps[1] = 1;
  if (!on(c.signs).length) { c.signs['#'] = 1; }
  if (!on(c.restLens).length) c.restLens.q = 1;
  if (!on(c.restAt).length) c.restAt.beat = 1;
  if (!on(c.tieOver).length) c.tieOver.beat = 1;
  return c;
}
/* A switch turned to v (0 off, 1 on, 2 more). Each gives a new cfg. */
export function setFig(cfg, id, v) {
  const c = copy(cfg), f = FIGS[id]; if (!f) return c;
  if (v) { c.figs[id] = v; bring(c, f); return settle(c); }
  delete c.figs[id];
  // the last figure with sixteenths (a dotted eighth, a triplet) takes them with it
  if (usesVal(f, '16') && !anyFig(c, x => usesVal(x, '16'))) c.vals[16] = 0;
  if (usesDot(f, '8') && !anyFig(c, x => usesDot(x, '8'))) c.dots[8] = 0;
  if (f.need.trip && !anyFig(c, x => x.need.trip === f.need.trip)) c.trips[f.need.trip] = 0;
  return settle(c);
}
/* part: 'vals', 'dots' or 'trips'; k its key */
export function setVal(cfg, part, k, v) {
  const c = copy(cfg); c[part][k] = v;
  if (v && part === 'dots' && k === '8') { c.vals[16] = c.vals[16] || 1; if (!anyFig(c, f => usesDot(f, '8'))) c.figs[FIRST_FIG.dot8] = 1; }
  if (v && part === 'dots' && k === 'q' && c.times.some(t => !t.endsWith('/8'))) c.vals[8] = c.vals[8] || 1; // a dotted quarter needs an eighth to finish its beat
  if (!v && part === 'vals' && k === '16') c.dots[8] = 0;
  return settle(c);
}
/* a whole family of figures on or off */
export function setFamily(cfg, fam, v) {
  let c = copy(cfg);
  FAMILIES.find(f => f.id === fam).figs.forEach(f => { c = setFig(c, f.id, v); });
  return c;
}
/* Syncopation, rests or ties turned to an amount: turning syncopation on starts with the first figure */
export function setAmount(cfg, k, v) {
  let c = copy(cfg);
  if (k === 'sync' && v && !anyFig(c, f => f.sync)) c = setFig(c, 'e1', 1);
  c[k] = v;
  return settle(c);
}
export function setRestLen(cfg, k, v) { const c = copy(cfg); c.restLens[k] = v; return settle(c); }
/* the figures lost between two cfgs, to say so when a note value takes them with it */
export const lostFigs = (a, b) => Object.keys(a.figs).filter(id => !b.figs[id]).map(id => FIGS[id].name);

/* what each exercise reads: which groups of switches change anything there */
export const HAS = {
  notes: ['key', 'neck'], sigs: ['key'], rhythm: ['rhythm', 'figures', 'rests', 'time', 'marks'],
  melody: ['rhythm', 'figures', 'rests', 'time', 'key', 'neck', 'chords', 'marks'],
  chords: ['rhythm', 'figures', 'rests', 'time', 'key', 'neck', 'chords', 'marks'],
  chart: ['rhythm', 'figures', 'rests', 'time', 'key', 'marks']
};
export const hasGroup = (c, g) => g === 'read' || g === 'how' || (HAS[c.ex] || []).includes(g);

/* ---------- a setup in words ---------- */
const joinAnd = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const keyShort = k => k.replace('b', '♭').replace('#', '♯').replace(/m$/, ' minor');
export function rhythmWords(c) {
  const v = [];
  const plain = { w: 'whole notes', h: 'halves', q: 'quarters', 8: 'eighths', 16: 'sixteenths' };
  ['w', 'h', 'q', '8', '16'].forEach(k => { if (c.vals[k]) v.push(plain[k]); });
  if (on(c.dots).length) v.push('dotted notes');
  if (on(c.trips).length) v.push('triplets');
  return v.length > 3 && c.vals.w && c.vals.h && c.vals.q && c.vals[8] ? [c.vals[16] ? 'whole notes to sixteenths' : 'whole notes to eighths'].concat(v.filter(x => /dotted|triplet/.test(x))) : v;
}
export const figureCount = c => Object.keys(c.figs).length;
export function keyWords(c) {
  if (c.noSig) return 'no key signature';
  return c.keys.length > 4 ? c.keys.length + ' keys' : joinAnd(c.keys.map(keyShort));
}
export const timeWords = c => (c.times.length > 4 ? c.times.length + ' time signatures' : joinAnd(c.times));
const AMT = ['', 'a few ', 'some ', 'many '];
/* One line that says what you will get */
export function words(c) {
  const bars = c.bars + (c.bars === 1 ? ' bar' : ' bars');
  if (c.ex === 'sigs') return 'Name key signatures, and the notes they change.';
  if (c.ex === 'notes') return 'One note at a time to name, in ' + keyWords(c) + (c.acc ? ', with sharps and flats beside the notes' : '') + ', ' + (placeOf(c.place).short || placeOf(c.place).name) + '.';
  const extra = [];
  if (c.sync) extra.push(['', 'a little syncopation', 'some syncopation', 'a lot of syncopation'][c.sync]);
  if (c.rests) extra.push(AMT[c.rests] + 'rests'); if (c.ties) extra.push(AMT[c.ties] + 'ties');
  if (c.ex !== 'rhythm' && c.ex !== 'chart') {
    if (c.acc) extra.push(AMT[c.acc] + (c.signs['#'] && c.signs.b ? 'sharps and flats' : c.signs['#'] ? 'sharps' : c.signs.b ? 'flats' : 'naturals'));
    if (c.ex === 'melody' && c.chord) extra.push(AMT[c.chord] + 'chords');
  }
  const what = { rhythm: 'of rhythm', melody: c.tune === 'random' ? 'of unpredictable melody' : 'of melody', chords: 'of chords', chart: 'of chord chart' }[c.ex];
  return bars + ' ' + what + ' in ' + timeWords(c) + (c.ex === 'rhythm' ? '' : ', ' + keyWords(c)) + ': ' + joinAnd(rhythmWords(c)) + (extra.length ? ', with ' + joinAnd(extra) : '') + '.';
}
/* A name to save it under, from what stands out */
export function suggestName(c, taken = []) {
  const end = c.ex === 'rhythm' ? '' : ' in ' + (c.noSig ? 'no key' : c.keys.length === 1 ? keyShort(c.keys[0]) : c.keys.length <= 3 ? joinAnd(c.keys.map(keyShort)) : 'many keys');
  let n;
  if (c.ex === 'sigs') n = 'Key signatures';
  else if (c.ex === 'notes') n = 'Naming notes' + end;
  else {
    const figs = Object.keys(c.figs), fam = FAMILIES.map(f => [f, f.figs.filter(x => c.figs[x.id]).reduce((a, x) => a + c.figs[x.id], 0)]).filter(x => x[1]).sort((a, b) => b[1] - a[1])[0];
    const short = { e8: 'Eighth syncopation', push: 'Pushes', s16: 'Sixteenths', sy16: 'Sixteenth syncopation', t8: 'Triplets', x32: 'Three against two', grp: 'Groups across the beat', wor: 'World rhythms' };
    const odd = c.times.filter(t => t !== '4/4');
    if (figs.length === 1) n = FIGS[figs[0]].name;
    else if (fam) n = short[fam[0].id];
    else if (c.ex === 'chords' || c.chord > 1) n = 'Chords';
    else if (c.ex === 'chart') n = 'Chord chart';
    else if (c.acc > 1) n = 'Sharps and flats';
    else if (c.vals[8]) n = 'Eighths'; else n = 'Long notes';
    if (odd.length && odd.length === c.times.length && c.times.length <= 2) n += ', ' + joinAnd(odd);
    n += end;
  }
  if (!taken.includes(n)) return n;
  let k = 2; while (taken.includes(n + ' ' + k)) k++;
  return n + ' ' + k;
}

/* ---------- ready-made setups ----------
   patch: what differs from DEFAULTS; figs may name whole families with 'family:<id>'. */
const V = (w, h, q, e, s = 0) => ({ w, h, q, 8: e, 16: s });
const J = list => Object.fromEntries(JUMPS.map(([k]) => [k, list.includes(+k) ? 1 : 0]));
const R = (id, name, about, patch, figs = []) => ({ id, name, about, patch, figs });
const READY_LIST = [
  R('first', 'First notes', 'Whole, half and quarter notes on the top three strings, in C.', { vals: V(1, 1, 1, 0), keys: ['C'], bars: 4, strings: [3, 4, 5], jumps: J([0, 1, 2]), bpm: 56 }),
  R('open', 'Open position, eighths', 'All six strings in C and G, quarters and eighths, a few rests.', { vals: V(0, 1, 1, 1), keys: ['C', 'G'], rests: 1, bpm: 60 }),
  R('pushes', 'Rhythm only: pushes', 'Beats 1 and 3 played early and held.', { ex: 'rhythm', vals: V(0, 1, 1, 1), sync: 2, ties: 1, bpm: 76 }, ['p1', 'p3', 'e1', 'e4']),
  R('funk', 'Funk sixteenths', 'One pitch, sixteenth syncopation and single hits.', { ex: 'rhythm', vals: V(0, 0, 1, 1, 1), sync: 3, rests: 2, restLens: { w: 0, h: 0, q: 1, 8: 1, 16: 1 }, bpm: 60 }, ['family:sy16', 'family:s16']),
  R('three2', 'Three against two', 'Quarter and half-note triplets in 4/4, and 3/2 against 6/4.', { ex: 'rhythm', vals: V(0, 1, 1, 0), times: ['4/4', '3/2'], bpm: 72 }, ['tq', 'tq2', 'th', 'hem', 't3']),
  R('pitch', 'Pitch only', 'The same rhythm in every bar and notes you can’t guess.', { vals: V(0, 1, 1, 0), same: 1, tune: 'random', keys: ['C', 'G', 'F'], bpm: 60 }),
  R('jumps', 'Big jumps', 'Sixths, sevenths and octaves in C, slowly.', { vals: V(0, 1, 1, 0), keys: ['C'], jumps: J([1, 5, 6, 7]), bpm: 50 }),
  R('ledger', 'Ledger lines', 'Low notes under the staff and high ones above it.', { vals: V(0, 1, 1, 0), place: 'all', ledger: 2, jumps: J([0, 1, 2, 3, 4]), keys: ['C', 'G', 'F'], bpm: 50 }),
  R('flats', 'Flat keys, jazz eighths', 'F, B♭, E♭ and A♭ with pushes, triplets and chromatic notes.', { vals: V(0, 1, 1, 2), dots: { h: 0, q: 1, 8: 0 }, keys: ['F', 'Bb', 'Eb', 'Ab'], sync: 1, ties: 1, rests: 1, acc: 1, bpm: 72 }, ['e1', 'p1', 'p3', 't3']),
  R('nokey', 'No key at all', 'Sharps and flats beside the notes, no home note to lean on.', { vals: V(0, 1, 1, 1), noSig: true, keys: ['C'], acc: 3, move: 'any', tune: 'random', bpm: 50 }),
  R('odd', 'Odd times', '5/4, 5/8 and 7/8.', { vals: V(0, 1, 1, 1), times: ['5/4', '5/8', '7/8'], keys: ['C', 'G', 'Am'], bpm: 66 }),
  R('clave', 'Clave reader', 'Son, rumba and bossa clave, tresillo and habanera on one pitch.', { ex: 'rhythm', vals: V(0, 0, 1, 1, 0), sync: 3, bpm: 84 }, ['son32', 'son23', 'rumba', 'bossa', 'g332', 'haba', 'cinq']),
  R('thirds', 'Thirds and sixths', 'Two notes at once in G, D and A.', { ex: 'chords', vals: V(0, 1, 1, 0), keys: ['G', 'D', 'A'], voices: { 2: 1, 3: 0 }, two: { 3: 1, 4: 0, 5: 0, 6: 1, 8: 0, 10: 0 }, bpm: 54 }),
  R('chordmel', 'Chord melody', 'A tune with chords under the strong beats.', { vals: V(0, 1, 1, 1), keys: ['C', 'G', 'F', 'Am'], chord: 2, voices: { 2: 1, 3: 1 }, chordAt: 'strong', bpm: 52 }),
  R('minor', 'Minor keys', 'A, E and D minor with the raised 7th.', { vals: V(0, 1, 1, 1), keys: ['Am', 'Em', 'Dm'], minor: 'harmonic', bpm: 60 }),
  R('six8', '6/8 and 12/8', 'Lilting threes, jigs and slow blues.', { vals: V(0, 0, 1, 1), dots: { h: 0, q: 1, 8: 0 }, times: ['6/8', '12/8'], keys: ['G', 'D', 'Em'], bpm: 50 }),
  R('chart', 'Chord chart', 'Slashes and chord names, with the band’s pushes.', { ex: 'chart', vals: V(1, 1, 1, 1), keys: ['C', 'G', 'F', 'Bb', 'Am'], sync: 1, ties: 1, rests: 1, bpm: 72 }, ['e1', 'p3']),
  R('names', 'Name the notes', 'One note at a time in open position.', { ex: 'notes', keys: ['C'] })
];
export const READY = READY_LIST.map(r => {
  let c = Object.assign(copy(DEFAULTS), copy(r.patch));
  r.figs.forEach(f => { c = f.startsWith('family:') ? setFamily(c, f.slice(7), 1) : setFig(c, f, 1); });
  return { id: 'r:' + r.id, name: r.name, about: r.about, ready: true, cfg: clean(c) };
});
export const readyOf = id => READY.find(r => r.id === id) || null;
export const sameCfg = (a, b) => stable(a) === stable(b);
const stable = x => (Array.isArray(x) ? '[' + x.map(stable).join() + ']' : isObj(x) ? '{' + Object.keys(x).sort().map(k => k + ':' + stable(x[k])).join() + '}' : JSON.stringify(x));
/* a new player starts on the first one; someone who had read far up the old levels a little further on
   (`skills.reading.top`, from before the switchboard) */
export const startWith = top => 'r:' + (!top || top < 8 ? 'first' : top < 17 ? 'open' : top < 25 ? 'minor' : 'flats');

/* ---------- several setups mixed ----------
   Each piece comes from one of them in turn, so nothing gets louder or lost by joining their switches. */
export const nextOf = (ids, last) => { const i = ids.indexOf(last); return ids[(i + 1) % ids.length]; };

/* ---------- Surprise me ----------
   A new mix; the groups in `keep` stay as they are. Never everything at once: a few of the harder things. */
export function surprise(cfg, keep = [], rng = Math.random) {
  let c = copy(cfg);
  const pick = a => a[Math.floor(rng() * a.length)], some = (a, n) => a.slice().sort(() => rng() - 0.5).slice(0, n), chance = p => rng() < p, free = g => !keep.includes(g);
  if (free('read') && !['rhythm', 'melody', 'chords'].includes(c.ex)) c.ex = 'melody';
  if (free('read')) { c.tune = pick(['tuneful', 'tuneful', 'mixed', 'random']); c.same = pick([0, 0, 0, 1, 2]); }
  if (free('time')) c.times = some(['4/4', '4/4', '3/4', '2/4', '6/8', '5/4', '3/2', '2/2', '7/8', '12/8', '9/8'], chance(0.3) ? 2 : 1).filter((t, i, a) => a.indexOf(t) === i);
  const eighths = c.times.every(t => t.endsWith('/8'));
  if (free('rhythm')) { c.vals = { w: +chance(0.3), h: +chance(0.8), q: 1, 8: +chance(0.8), 16: 0 }; c.dots = { h: +chance(0.4), q: +(eighths || chance(0.4)), 8: 0 }; c.trips = { 16: 0, 8: 0, q: 0, h: 0 }; if (c.dots.q || eighths) c.vals[8] = 1; c.busy = pick([0, 1, 1, 2]); c.starts = copy(DEFAULTS.starts); }
  if (free('rests')) { c.rests = pick([0, 1, 1, 2]); c.ties = pick([0, 0, 1, 2]); }
  if (free('figures')) {
    const amount = pick([1, 1, 2]);
    c.figs = {}; c.sync = 0; if (free('rhythm')) { c.vals[16] = 0; } else { c.vals[16] = 0; c.dots[8] = 0; c.trips = { 16: 0, 8: 0, q: 0, h: 0 }; }
    const fams = some(FAMILIES.filter(f => (eighths ? ['s16', 'sy16'].includes(f.id) : true)), pick([0, 1, 1, 2]));
    fams.forEach(f => some(f.figs.filter(x => (!eighths || x.in) && (!x.times || x.times.some(t => c.times.includes(t)))), pick([1, 2, 3])).forEach(x => { c = setFig(c, x.id, 1); }));
    if (c.sync) c.sync = amount;
  }
  if (free('key')) { c.noSig = chance(0.08); c.keys = some([...MAJORS.filter(k => Math.abs(KEYS[k].fifths) < 5), ...MINORS.filter(k => Math.abs(KEYS[k].fifths) < 4)], pick([1, 1, 2, 3])); c.acc = c.noSig ? 2 : pick([0, 0, 1, 2]); }
  if (free('neck')) { c.place = pick(['open', 'open', '2', '5', '7', '9']); c.lo = c.hi = null; c.strings = DEFAULTS.strings.slice(); c.tones = {}; c.jumps = J(pick([[0, 1, 2], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7]])); c.shape = pick(['mixed', 'mixed', 'steps', 'broken', 'zigzag']); }
  if (free('chords')) c.chord = pick([0, 0, 0, 1, 2]);
  return clean(c);
}
export { keyShort, joinAnd, keyName };
