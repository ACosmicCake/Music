/* World Woodshed — the neck, asked the other way round (src/tools/neck.js; test/neckdrills.test.js), as plain functions:
   - Name this spot (skill neckname): a dot on the neck, and you say its note, or what it is over a chord. Its note items
     are the Fretboard notes trainer's own (string:pitch class), with degrees (d:<place>) after them.
   - Chord tones nearby (skill nearby): a chord and five frets, and you find its 3rd, 5th or 7th there.
   strings: open strings as { id, midi }, low to high. r: a random source. */

const pc = m => ((m % 12) + 12) % 12;
const pickOf = (l, r) => l[Math.floor(r() * l.length)];
/* each chord: its tones by place, and the symbol's ending */
export const NEAR_CHORDS = {
  maj: { q: '', name: 'major', tones: { R: 0, 3: 4, 5: 7 } }, min: { q: 'm', name: 'minor', tones: { R: 0, 3: 3, 5: 7 } },
  dom7: { q: '7', name: 'dominant 7th', tones: { R: 0, 3: 4, 5: 7, 7: 10 } }, maj7: { q: 'maj7', name: 'major 7th', tones: { R: 0, 3: 4, 5: 7, 7: 11 } },
  m7: { q: 'm7', name: 'minor 7th', tones: { R: 0, 3: 3, 5: 7, 7: 10 } }, m7b5: { q: 'm7♭5', name: 'half-diminished', tones: { R: 0, 3: 3, 5: 6, 7: 10 } }
};
const LABEL = { 0: 'R', 1: '♭9', 2: '9', 3: '♭3', 4: '3', 5: '11', 6: '♭5', 7: '5', 8: '♭13', 9: '13', 10: '♭7', 11: '7' };
export const toneName = semi => LABEL[semi];
export const longName = semi => ({ R: 'the root' }[LABEL[semi]] || 'the ' + LABEL[semi]);
const ROOTS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], MINOR_ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
export const chordSym = (type, root) => (/^m(?!aj)/.test(NEAR_CHORDS[type].q) ? MINOR_ROOTS : ROOTS)[root] + NEAR_CHORDS[type].q;

/* ---------- chord tones nearby ---------- */
const NEAR_TIER = { maj: 1, min: 1, dom7: 2, m7: 3, maj7: 3, m7b5: 4 };
export const nearbyItems = () => Object.entries(NEAR_CHORDS).flatMap(([type, c]) => Object.entries(c.tones).filter(([k]) => k !== 'R').map(([k, semi]) => ({ id: type + ':' + k, label: longName(semi) + ' of a ' + c.name + ' chord', tier: NEAR_TIER[type] + (k === '7' ? 1 : 0) })));
/* every place of a pitch class on frets lo to hi */
export const placesOf = (p, strings, lo, hi) => strings.flatMap((s, si) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter(f => pc(s.midi + f) === p).map(f => ({ s: si, f })));
/* { type, root, semi, lo, hi, places, roots }; keep: the last question's chord and place, so its other tones follow */
export function nearbyCard(id, strings, r = Math.random, keep = null) {
  const [type, k] = id.split(':'), semi = NEAR_CHORDS[type].tones[k];
  for (let tries = 0; ; tries++) {
    const same = keep && !tries, root = same ? keep.root : Math.floor(r() * 12), lo = same ? keep.lo : Math.floor(r() * 9), hi = lo + 4;
    const places = placesOf(pc(root + semi), strings, lo, hi), roots = placesOf(root, strings, lo, hi);
    if ((places.length && roots.length) || tries > 40) return { id, type, k, root, semi, lo, hi, places, roots, sym: chordSym(type, root) };
  }
}

/* ---------- name this spot ---------- */
const DEG = { R: 2, 3: 2, 5: 2, 7: 3, 9: 4, 11: 5, 13: 5 };
export const spotDegreeItems = () => Object.entries(DEG).map(([k, tier]) => ({ id: 'd:' + k, label: (k === 'R' ? 'The root' : 'The ' + k + (k === '3' ? 'rd' : 'th')) + ' over a chord, by sight', tier })).sort((a, b) => a.tier - b.tier);
/* a note item: { note: true, si, f, pc }. A degree item: { si, f, type, root, semi, choices (semitones), near (a root close by) } */
export function spotCard(id, strings, open = 5, r = Math.random) {
  const [a, b] = id.split(':');
  if (a !== 'd') {
    const si = strings.findIndex(s => s.id === a), at = Array.from({ length: 13 }, (_, f) => f).filter(f => pc(strings[si].midi + f) === +b);
    return { id, note: true, si, f: pickOf(at, r), pc: +b };
  }
  const type = pickOf(b === '7' || open >= 3 ? ['dom7', 'maj7', 'm7'] : ['maj', 'min'], r), tones = NEAR_CHORDS[type].tones, ext = { 9: 2, 11: 5, 13: 9 };
  const root = Math.floor(r() * 12), semi = b in tones ? tones[b] : ext[b];
  const spots = placesOf(pc(root + semi), strings, 0, 12), at = pickOf(spots, r);
  const near = placesOf(root, strings, 0, 12).filter(x => x.s !== at.s || x.f !== at.f).sort((x, y) => Math.abs(x.f - at.f) + Math.abs(x.s - at.s) - Math.abs(y.f - at.f) - Math.abs(y.s - at.s))[0];
  const choices = Object.values(tones).concat(Object.entries(ext).filter(([k]) => DEG[k] <= open || k === b).map(([, s]) => s));
  return { id, note: false, si: at.s, f: at.f, type, root, semi, choices, near, sym: chordSym(type, root) };
}

/* ---------- sing, then play ---------- */
/* a sung pitch against the note asked for, any octave: cents off, -600 to 600 */
export const sungOff = (midi, want) => { let d = (midi - want) % 12; if (d > 6) d -= 12; if (d < -6) d += 12; return Math.round(d * 100); };
/* listens for one held note: feed({ midi, t }) gives null, or { ok, off } once a note has been held long enough.
   A wrong note must be held longer than a right one, as a voice slides into its note. */
export function Holder(want, { near = 40, right = 0.45, wrong = 0.9 } = {}) {
  let from = 0, at = null, last = 0;
  return { feed({ midi, t }) {
    const off = sungOff(midi, want);
    if (at === null || t - last > 0.3 || Math.abs(off - at) > 60) { from = t; at = off; }
    last = t; at += (off - at) * 0.3;
    const ok = Math.abs(at) <= near;
    return t - from >= (ok ? right : wrong) ? { ok, off: Math.round(at) } : null;
  }, reset() { at = null; } };
}
