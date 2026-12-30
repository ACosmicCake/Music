/* World Woodshed — the Pocket neck: exercises for a portable practice neck with six strings and five frets
   (src/tools/pocket.js, content in src/content/pocket.js; test/pocket.test.js). Plain functions.

   The neck is always frets 1 to 5 in standard tuning, whatever tuning and capo the app's own guitar has.
   - shapeFor and shapesOf give chord shapes that fit it, moves says which fingers stay and which go;
   - fingerSteps, scaleSteps and arpSteps give one-note-at-a-time exercises: { s, f, k, m, label, hold }, with s the string
     (0 the low E), f the fret, k the finger (0 for an open string), hold what stays pressed meanwhile;
   - raceResult scores a round of changes timed by taps. */
import { parseSym } from './chordsym.js';
import { shapesFor, planShapes } from './chordshapes.js';
import { fingering, handAt } from './hand.js';
import { windowNotes, arpSeq, changesLine, toneLabel } from './arpeggios.js';
import { BOOK, CLOSED, LEVELS, pairId } from './content/pocket.js';

export const TUNING = [40, 45, 50, 55, 59, 64], FRETS = 5;
const pc = m => ((m % 12) + 12) % 12;
export const fretsOf = text => [...text].map(x => (x === 'x' ? null : +x));

/* a written shape as src/chordshapes.js has them, so the diagrams and the planner take it. c: the parsed chord, or null for a barre alone */
export function shapeOf(text, c) {
  const [shape, given] = text.split('/'), frets = fretsOf(shape), on = frets.filter(f => f > 0);
  const hold = Object.assign({ fingers: null, effort: Infinity, barre: null }, fingering(frets));
  if (given) Object.assign(hold, { fingers: [...given].map(Number), barre: null });
  // a barre by itself is the index alone, however few strings
  if (!c && new Set(on).size === 1) { const at = frets.map((f, s) => (f ? s : -1)).filter(s => s >= 0); Object.assign(hold, { fingers: frets.map(f => (f ? 1 : 0)), barre: { finger: 1, fret: on[0], from: at[0], to: at[at.length - 1] } }); }
  const notes = frets.map((f, s) => {
    if (f === null) return null;
    const midi = TUNING[s] + f, i = c ? c.iv.findIndex(x => pc(c.root + x) === pc(midi)) : -1;
    return { s, f, midi, deg: i >= 0 ? c.degs[i] : c && c.bass === pc(midi) ? 'bass' : '', root: !!c && pc(midi) === c.root };
  }).filter(Boolean);
  return { fam: 'grip', frets, notes, midis: notes.map(n => n.midi), strings: notes.map(n => n.s), pos: on.length ? Math.min(...on) : 0,
    fingers: hold.fingers, effort: hold.effort, barre: hold.barre, hand: hold.fingers ? handAt(frets, hold.fingers) : null };
}

/* the written shapes, found by what the chord is and not by how it was spelled */
const keyOf = c => c.root + '|' + [...new Set(c.iv.map(pc))].sort((a, b) => a - b).join() + '|' + (c.bass ?? '');
const index = list => new Map(Object.entries(list).map(([sym, text]) => { const c = parseSym(sym); return [keyOf(c), shapeOf(text, c)]; }));
let books = null;
const written = (c, closed) => { books = books || [index(BOOK), index(CLOSED)]; const k = keyOf(c); return (closed && books[1].get(k)) || books[0].get(k) || books[1].get(k) || null; };

/* every shape of a chord that fits: the written one alone when there is one, otherwise what the app's chord finder gives below fret 6 */
export function shapesOf(c, closed = false) {
  const w = written(c, closed);
  if (w) return { grip: [w] };
  const out = {};
  Object.entries(shapesFor(c, TUNING)).forEach(([fam, list]) => {
    const fit = list.filter(x => x.frets.every(f => f === null || f <= FRETS));
    if (fit.length) out[fam] = fit;
  });
  return out;
}

/* A run of chords with its shapes: { list: [{ sym, c, shape }], bad: [what couldn't be read], none: [what has no shape here] } */
export function chordRun(text, closed = false) {
  const words = String(text || '').replace(/[|,;–—]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 32), bad = [], cs = [];
  words.forEach(w => { const c = parseSym(w); if (c) cs.push(c); else if (!bad.includes(w)) bad.push(w); });
  const shapes = planShapes(cs.map(c => ({ c, beats: 4 })), c => shapesOf(c, closed), ['grip', 'drop2', 'shell', 'drop3', 'rootless', 'triad']);
  const all = cs.map((c, i) => ({ sym: c.sym, c, shape: shapes[i] }));
  return { list: all.filter(x => x.shape), bad, none: [...new Set(all.filter(x => !x.shape).map(x => x.sym))] };
}

/* ---------- what the fingers do ---------- */
const NAMES = ['', 'index', 'middle', 'ring', 'little finger'];
const listed = l => l.map(k => NAMES[k]).join(', ').replace(/, ([^,]*)$/, ' and $1');
/* from shape x to shape y: { stay, slide, go }, fingers by number */
export function moves(x, y) {
  const out = { stay: [], slide: [], go: [] };
  if (!x || !y || !x.fingers || !y.fingers) return out;
  for (let k = 1; k <= 4; k++) {
    const t = y.fingers.indexOf(k); if (t < 0) continue;
    const s = x.fingers.indexOf(k);
    if (s === t && x.fingers.lastIndexOf(k) === y.fingers.lastIndexOf(k)) (x.frets[s] === y.frets[t] ? out.stay : out.slide).push(k);
    else out.go.push(k);
  }
  return out;
}
export function movesText(x, y) {
  const m = moves(x, y), cap = t => t[0].toUpperCase() + t.slice(1);
  if (m.stay.length && !m.slide.length && !m.go.length) return 'Only lift: what is left of the shape is already down.';
  if (m.stay.length) return cap(listed(m.stay)) + (m.stay.length > 1 ? ' stay' : ' stays') + ' down.' + (m.slide.length ? ' ' + cap(listed(m.slide)) + (m.slide.length > 1 ? ' slide.' : ' slides.') : '');
  if (m.slide.length) return cap(listed(m.slide)) + (m.slide.length > 1 ? ' slide' : ' slides') + ' along the same string: keep touching it.';
  return 'Every finger moves: see the whole shape first, then land it at once.';
}

/* the skill's item for a change between two chords, either way round, or null when no level has it */
export function itemFor(a, b, closed) {
  const L = LEVELS.find(x => !!x.closed === !!closed && x.pairs.some(p => p === a + ' ' + b || p === b + ' ' + a));
  if (!L) return null;
  return pairId(L.pairs.find(p => p === a + ' ' + b || p === b + ' ' + a), L.closed);
}
export const parseItem = id => ({ pair: id.replace(' closed', ''), closed: id.endsWith(' closed') });

/* ---------- Quick switch ---------- */
export const RACE = 8, GOOD_SECS = 2, FAST_SECS = 1.2, LOST_SECS = 12;
/* secs: how long each change of the round took. The middle one counts, so one slip doesn't; longer than LOST_SECS you were
   doing something else. { secs, ok, score }, or null when nothing is left to count */
export function raceResult(secs) {
  const xs = secs.filter(x => x > 0 && x <= LOST_SECS).sort((a, b) => a - b);
  if (!xs.length) return null;
  const n = xs.length, mid = n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2;
  const score = mid <= FAST_SECS ? 1 : mid <= GOOD_SECS ? 1 - 0.2 * (mid - FAST_SECS) / (GOOD_SECS - FAST_SECS) : Math.max(0, 0.7 - 0.25 * (mid - GOOD_SECS));
  return { secs: Math.round(mid * 10) / 10, ok: mid <= GOOD_SECS, score };
}

/* ---------- one note at a time ---------- */
const step = (s, f, k, more) => Object.assign({ s, f, k, m: TUNING[s] + f, label: k ? String(k) : '0' }, more);
/* pos: the fret under the index, 1 or 2, so the hand stays on frets 1 to 4 or 2 to 5 */
export function fingerSteps(kind, { order = '1234', pos = 1, pair = '12', mover = 4 } = {}) {
  const at = k => pos + k - 1, out = [], across = [0, 1, 2, 3, 4, 5], round = across.concat([4, 3, 2, 1]);
  if (kind === 'walk') round.forEach(s => [...order].forEach(k => out.push(step(s, at(+k), +k))));
  else if (kind === 'cross') [0, 1, 2, 3, 4, 3, 2, 1].forEach(s => [[s, 1], [s + 1, 2], [s, 3], [s + 1, 4]].forEach(([si, k]) => out.push(step(si, at(k), k))));
  else if (kind === 'hold') {
    const home = 3, hold = [1, 2, 3, 4].filter(k => k !== mover).map(k => ({ s: home, f: at(k), k }));
    [3, 2, 1, 0, 1, 2, 3, 4, 5, 4].forEach(s => out.push(step(s, at(mover), mover, { hold })));
  } else {
    const [a, b] = [...pair].map(Number);
    round.forEach(s => { const hold = [{ s, f: at(a), k: a }]; for (let i = 0; i < 2; i++) out.push(step(s, at(a), a, i ? { how: 'pull' } : {}), step(s, at(b), b, { how: 'hammer', hold })); });
  }
  return out;
}

/* fingers for notes on frets 0 to 4 (start 0) or 1 to 5 (start 1): one to a fret from the index, and where a string needs
   fret 5 and not fret 1, the hand is one fret up for it */
function withFingers(notes, start) {
  const up = s => start === 1 && notes.some(n => n.s === s && n.f === 5) && !notes.some(n => n.s === s && n.f === 1);
  return notes.map(n => Object.assign({}, n, { k: n.f === 0 ? 0 : up(n.s) ? n.f - 1 : Math.min(4, n.f) }));
}
/* steps: semitones above the tonic (a scale's own); start 0 with open strings, 1 without */
export function scaleSteps(steps, tonic, start = 0, pattern = 'updown') {
  const L = withFingers(windowNotes(steps, tonic, start, TUNING), start);
  return arpSeq(L, pattern).map(n => ({ s: n.s, f: n.f, k: n.k, m: n.m, iv: n.iv, root: n.iv === 0 }));
}
/* chords: [{ iv, root, name, id }], each for `len` notes, joined at the nearest note */
export function arpSteps(chords, start = 0, len = 8) {
  const wins = chords.map(c => withFingers(windowNotes(c.iv, c.root, start, TUNING, false), start));
  return changesLine(wins, len).flatMap((seg, i) => seg.map((n, j) => ({ s: n.s, f: n.f, k: n.k, m: n.m, iv: n.iv, root: n.iv === 0, chord: i, first: j === 0, label: toneLabel(n.iv, chords[i].id) })));
}

/* every place of a pitch class on the neck, open strings included */
export const placesOf = p => TUNING.flatMap((o, s) => Array.from({ length: FRETS + 1 }, (_, f) => ({ s, f })).filter(x => pc(o + x.f) === p));
