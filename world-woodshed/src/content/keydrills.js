/* World Woodshed — key signature drills (Sight-reading → Keys). Pure data and functions (no DOM).
   One key at a time, picked by the player: its notes on cards, melodies written in it alone, and a quiz on the
   signatures themselves. How each key goes is kept as an item of the reading skill (key:<key>, sig:<key>);
   these are not on the level path, so drilling a key neither opens nor holds back a level. */
import { KEYS, keyScale, keyAlters, keyName } from '../notation.js';
import { LEVELS } from './reading.js';

/* round the circle: no signature, the sharps, then the flats */
export const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];
export const MINOR_KEYS = ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'];
export const relativeOf = key => { const a = MAJOR_KEYS.indexOf(key); return a >= 0 ? MINOR_KEYS[a] : MAJOR_KEYS[MINOR_KEYS.indexOf(key)]; };
const ORDER = { 1: ['F', 'C', 'G', 'D', 'A', 'E', 'B'], '-1': ['B', 'E', 'A', 'D', 'G', 'C', 'F'] };
/* the letters a signature changes, in the order they are written */
export const changedLetters = key => { const f = KEYS[key].fifths; return ORDER[f < 0 ? -1 : 1].slice(0, Math.abs(f)); };
export const signOf = key => (KEYS[key].fifths > 0 ? '♯' : KEYS[key].fifths < 0 ? '♭' : '');
export const countText = key => (KEYS[key].fifths ? Math.abs(KEYS[key].fifths) + signOf(key) : '♮');
/* the pitch classes a signature changes (F♯ is 6), as they sound */
export const changedPcs = key => { const a = keyAlters(KEYS[key].fifths); return [0, 2, 4, 5, 7, 9, 11].map((pc, i) => (a[i] ? (pc + a[i] + 12) % 12 : -1)).filter(pc => pc >= 0); };

/* where on the neck: the written range, and the position named on the card */
export const PLACES = [
  { id: 'first', name: 'First position', lo: 52, hi: 80 },
  { id: 'p2', name: '2nd position', lo: 53, hi: 82, position: 2 },
  { id: 'p5', name: '5th position', lo: 56, hi: 85, position: 5 },
  { id: 'p7', name: '7th position', lo: 58, hi: 87, position: 7 },
  { id: 'p9', name: '9th position', lo: 60, hi: 89, position: 9 }
];
/* the rhythm of the melodies: kept simple while the key is new, or as hard as the level the player is on */
export const RHYTHMS = [
  { id: 'long', name: 'Quarters and halves', from: 2 },
  { id: 'eighths', name: 'With eighths', from: 10 },
  { id: 'level', name: 'As on my level' }
];
/* How much more often a melody goes to a note the signature changes (Pan's request: more of them to drill), by how
   many it changes: with one or two they would hardly come up, with six almost every note is one already */
const LEAN = [1, 8, 6, 4, 3, 2, 1];
/* The level a key is drilled at, in the shape the Notes and Melody modes read: the key's own notes in the place
   picked, that key alone. A minor key's 7th is raised on the way home where that needs no double sharp. */
export function keyLevel(key, { place = 'first', rhythm = 'long', level = 1 } = {}) {
  const P = PLACES.find(p => p.id === place) || PLACES[0], K = KEYS[key], R = RHYTHMS.find(r => r.id === rhythm) || RHYTHMS[0];
  // "my level": the nearest level at or below it with single notes, and not the first, which has no quarters
  const base = LEVELS[(R.from || Math.max(2, level)) - 1] || LEVELS[1];
  const L = base.chords ? LEVELS.filter(l => l.id < base.id && !l.chords).pop() : base;
  const lead = !!K.minor && K.fifths < 5, scale = keyScale(key), notes = [], raised = (K.tonic + 11) % 12;
  for (let m = P.lo; m <= P.hi; m++) if (scale.includes(m % 12) || (lead && m % 12 === raised)) notes.push(m);
  return Object.assign({}, L, {
    id: 'k' + key, drill: key, item: 'key:' + key, libName: 'in ' + keyName(key), name: keyName(key), keys: [key], notes, lead, position: P.position || null,
    chromatic: 0, chords: null, tab: false, repeats: false, arts: false, maxLeap: 7, leaps: 0.3, focus: [],
    hot: changedPcs(key), hotW: LEAN[Math.abs(K.fifths)]
  });
}
/* the cards for a key: its own notes, those the signature changes at least four times as likely, and about as many
   of them as of all the others together when there are only one or two */
export function keyCards(key, place) {
  const P = PLACES.find(p => p.id === place) || PLACES[0], scale = keyScale(key), hot = changedPcs(key), own = [];
  for (let m = P.lo; m <= P.hi; m++) if (scale.includes(m % 12)) own.push(m);
  const n = own.filter(m => hot.includes(m % 12)).length, times = n ? Math.max(4, Math.ceil((own.length - n) / n)) : 1;
  return own.flatMap(m => (hot.includes(m % 12) ? Array(times).fill(m) : [m]));
}

/* ---------- the signature quiz ---------- */
export const SIG_RANGES = [[3, 'Up to 3'], [4, 'Up to 4'], [6, 'All']];
/* A question: 'name' (a signature is shown: which key?) or 'letters' (a key is named: which notes does it change?).
   Keys missed lately come more often; never the same key twice running. seen(key) gives its item or null */
export function sigQuestion({ most = 3, minor = false, last = null, seen = () => null, rng = Math.random } = {}) {
  const all = minor ? MINOR_KEYS : MAJOR_KEYS, pool = all.filter(k => Math.abs(KEYS[k].fifths) <= most), from = pool.filter(k => k !== last);
  const w = from.map(k => { const it = seen(k); return it ? 0.4 + 2 * (1 - it.ema) : 1.6; });
  let r = rng() * w.reduce((a, b) => a + b, 0), i = 0;
  while (i < from.length - 1 && (r -= w[i]) > 0) i++;
  const key = from[i], kind = KEYS[key].fifths && rng() < 0.45 ? 'letters' : 'name';
  if (kind === 'letters') return { kind, key };
  // the choices: the key and three near it on the circle, in the circle's order
  const f = KEYS[key].fifths, near = pool.filter(k => k !== key).sort((a, b) => Math.abs(KEYS[a].fifths - f) - Math.abs(KEYS[b].fifths - f) || rng() - 0.5);
  const pick = near.slice(0, 2).concat(near.slice(2).sort(() => rng() - 0.5).slice(0, 1));
  return { kind, key, choices: pick.concat(key).sort((a, b) => KEYS[a].fifths - KEYS[b].fifths) };
}
export const lettersRight = (key, picked) => { const want = changedLetters(key); return want.length === picked.length && want.every(l => picked.includes(l)); };
