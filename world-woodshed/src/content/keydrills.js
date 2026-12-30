/* World Woodshed — key signatures (Sight-reading → Exercise: Signatures). Pure data and functions (no DOM): the keys
   round the circle, the letters a signature changes, and a quiz on the signatures switched on. How each one goes is
   kept as an item of the reading skill, sig:<key>. */
import { KEYS, keyAlters } from '../notation.js';
import { MAJORS, MINORS } from './readsetup.js';

/* round the circle: no signature, the sharps, then the flats */
export const MAJOR_KEYS = MAJORS;
export const MINOR_KEYS = MINORS;
export const relativeOf = key => { const a = MAJOR_KEYS.indexOf(key); return a >= 0 ? MINOR_KEYS[a] : MAJOR_KEYS[MINOR_KEYS.indexOf(key)]; };
const ORDER = { 1: ['F', 'C', 'G', 'D', 'A', 'E', 'B'], '-1': ['B', 'E', 'A', 'D', 'G', 'C', 'F'] };
/* the letters a signature changes, in the order they are written */
export const changedLetters = key => { const f = KEYS[key].fifths; return ORDER[f < 0 ? -1 : 1].slice(0, Math.abs(f)); };
export const signOf = key => (KEYS[key].fifths > 0 ? '♯' : KEYS[key].fifths < 0 ? '♭' : '');
export const countText = key => (KEYS[key].fifths ? Math.abs(KEYS[key].fifths) + signOf(key) : '♮');
/* the pitch classes a signature changes (F♯ is 6), as they sound */
export const changedPcs = key => { const a = keyAlters(KEYS[key].fifths); return [0, 2, 4, 5, 7, 9, 11].map((pc, i) => (a[i] ? (pc + a[i] + 12) % 12 : -1)).filter(pc => pc >= 0); };

/* ---------- the signature quiz ---------- */
/* A question about one of `keys`: 'name' (a signature is shown: which key?) or 'letters' (a key is named: which notes
   does it change?). Keys missed lately come more often; never the same key twice running. seen(key) gives its item or null */
export function sigQuestion({ keys = MAJOR_KEYS, last = null, seen = () => null, rng = Math.random } = {}) {
  const from = keys.length > 1 ? keys.filter(k => k !== last) : keys;
  const w = from.map(k => { const it = seen(k); return it ? 0.4 + 2 * (1 - it.ema) : 1.6; });
  let r = rng() * w.reduce((a, b) => a + b, 0), i = 0;
  while (i < from.length - 1 && (r -= w[i]) > 0) i++;
  const key = from[i], kind = KEYS[key].fifths && rng() < 0.45 ? 'letters' : 'name';
  if (kind === 'letters') return { kind, key };
  // the choices: the key and three near it on the circle (of the same kind, major or minor), in the circle's order
  const f = KEYS[key].fifths, near = (KEYS[key].minor ? MINOR_KEYS : MAJOR_KEYS).filter(k => k !== key).sort((a, b) => Math.abs(KEYS[a].fifths - f) - Math.abs(KEYS[b].fifths - f) || rng() - 0.5);
  const pick = near.slice(0, 2).concat(near.slice(2).sort(() => rng() - 0.5).slice(0, 1));
  return { kind, key, choices: pick.concat(key).sort((a, b) => KEYS[a].fifths - KEYS[b].fifths) };
}
export const lettersRight = (key, picked) => { const want = changedLetters(key); return want.length === picked.length && want.every(l => picked.includes(l)); };
