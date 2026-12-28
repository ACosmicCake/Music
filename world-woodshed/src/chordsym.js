/* World Woodshed — chord symbols as they are written on a chart: plain functions (test/chordsym.test.js).

   parseSym reads any common chord symbol, from triads to altered dominants (C, Cm7, C-7, CΔ, Cø, C°7, C6/9,
   C13sus4, C7(♭9,♯11), C7alt, C13♭9, Cmaj7♯11, Cm(maj7), C/E), and gives its tones as semitones above the
   root, with extensions in their own octave (a 9th is 14, a ♯11 is 18, a 13th is 21), the degree each one is
   (R, ♭3, ♯9…), a slash bass, a name in words and the symbol in the app's spelling (ASCII b and #, as
   src/theory.js writes them). theory.parseChord falls back on it for symbols outside its short list, so the
   band and the chord demos play these chords too.

   CHORD_BOOK is the chord lookup's list, grouped from plain triads to altered dominants. */

export const pcOf = m => ((Math.round(m) % 12) + 12) % 12;
const ROOTS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/* Degree names for each semitone; the 9, 11 and 13 sit an octave up */
const DEG = { 0: 'R', 2: '2', 3: '♭3', 4: '3', 5: '4', 6: '♭5', 7: '5', 8: '♯5', 9: '6', 10: '♭7', 11: '7', 13: '♭9', 14: '9', 15: '♯9', 17: '11', 18: '♯11', 20: '♭13', 21: '13' };
const ALT_ORDER = ['b5', '#5', 'b9', '#9', '#11', 'b13'];

/* A symbol as typed → its parts, or null when it is not a chord symbol */
function tokens(text) {
  let raw = String(text == null ? '' : text).trim().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/\s+/g, '');
  const m = /^([A-Ga-g])([#b]?)(.*)$/.exec(raw);
  if (!m) return null;
  const rootName = m[1].toUpperCase() + m[2];
  let rest = m[3], bassName = null;
  const sl = /\/([A-Ga-g][#b]?)$/.exec(rest);
  if (sl && !/6\/9$/.test(rest.slice(0, sl.index + 2))) { bassName = sl[1][0].toUpperCase() + sl[1].slice(1); rest = rest.slice(0, sl.index); }
  // spellings that mean the same: Δ maj, - min, ø half-diminished, ° dim, + aug
  rest = rest.replace(/[(),]/g, '')
    .replace(/^ø7?/, 'm7b5').replace(/^Ø7?/, 'm7b5')
    .replace(/^(°|o)(?=7|$)/, 'dim')
    .replace(/^(Δ|\^)$/, 'maj7').replace(/^m(Δ|\^)$/, 'mmaj7').replace(/Δ/g, 'maj').replace(/\^/g, 'maj')
    .replace(/^-(?!\d)/, 'm').replace(/^-(?=\d)/, 'm')
    .replace(/^(min|mi)(?!n)/, 'm')
    .replace(/^(Maj|MA|Ma|ma|M)(?=\d|$)/, 'maj')
    .replace(/^m(maj|Maj|MA|Ma|ma|M)/, 'mmaj')
    .replace(/^\+/, 'aug').replace(/^aug(?=\d)/, 'aug')
    .replace(/69/, '6/9');
  const t = { rootName, bassName, minor: false, mmaj: false, maj: false, dim: false, aug: false, half: false, num: 0, six9: false, sus: null, alt: false, alts: new Set(), adds: new Set(), power: false, no3: false };
  let s = rest;
  const eat = re => { const x = re.exec(s); if (!x) return null; s = s.slice(x[0].length); return x; };
  if (eat(/^m7b5/)) { t.minor = true; t.num = 7; t.half = true; }
  else if (eat(/^mmaj/)) { t.minor = true; t.mmaj = true; }
  else if (eat(/^maj/)) t.maj = true;
  else if (eat(/^m(?!aj)/)) t.minor = true;
  else if (eat(/^dim/)) t.dim = true;
  else if (eat(/^aug/)) t.aug = true;
  let x;
  if ((x = eat(/^6\/9/))) { t.num = 6; t.six9 = true; }
  else if (!t.num && (x = eat(/^(13|11|9|7|6|5)/))) {
    t.num = +x[1];
    if (t.num === 5) { if (t.minor || t.maj || t.dim || t.aug) return null; t.power = true; }
  }
  if (t.mmaj && !t.num) t.num = 7;
  if (t.maj && t.num === 6) t.maj = false;
  if (t.maj && !t.num) t.maj = false; // Cmaj is just C
  // what follows: sus, alterations, adds, alt, no3 in any order
  while (s.length) {
    if ((x = eat(/^sus(2|4)?/))) { t.sus = x[1] === '2' ? 2 : 4; continue; }
    if ((x = eat(/^alt/))) { t.alt = true; continue; }
    if ((x = eat(/^add(2|4|9|11|13)/))) { t.adds.add(+x[1]); continue; }
    if ((x = eat(/^(b5|#5|b9|#9|#11|b13|-5|\+5|-9|\+9|\+11|-13)/))) { t.alts.add(x[1].replace('-', 'b').replace('+', '#')); continue; }
    if ((x = eat(/^(no3|omit3)/))) { t.no3 = true; continue; }
    if ((x = eat(/^(no5|omit5)/))) { continue; }
    if (eat(/^m7b5/) && !t.num) { t.minor = true; t.num = 7; t.half = true; continue; }
    return null;
  }
  if (t.power && (t.sus || t.alt || t.alts.size || t.adds.size)) return null;
  if (t.alt && t.num !== 7) { if (t.num === 0) t.num = 7; else return null; }
  if (t.alt && (t.minor || t.maj || t.dim)) return null;
  if (t.dim && t.num && t.num !== 7) return null;
  if (t.six9 && (t.alts.size || t.alt)) return null;
  return t;
}

/* The tones (semitones above the root, extensions in their own octave) of parsed parts */
function tonesOf(t) {
  if (t.power) return [0, 7];
  const set = new Set([0]);
  const dom = !t.minor && !t.maj && !t.dim && !t.mmaj;
  let third = t.minor || t.dim ? 3 : 4;
  if (t.sus) third = t.sus === 2 ? 2 : 5;
  const eleven = t.num === 11 && dom && !t.sus; // C11 is played as a 9sus4: R 5 ♭7 9 11, no 3rd
  if (!t.no3 && !eleven) set.add(third);
  let fifth = t.dim || t.half ? 6 : t.aug ? 8 : 7;
  if (t.alts.has('b5')) fifth = 6;
  if (t.alts.has('#5')) fifth = 8;
  if (!t.alt) set.add(fifth);
  if (t.num === 6) set.add(9);
  if (t.num >= 7) set.add(t.dim ? 9 : t.maj || t.mmaj ? 11 : 10);
  if (t.mmaj && t.num === 7 && t.adds.size === 0) { /* m(maj7) */ }
  const ext = t.num;
  if (t.six9 || ext >= 9) set.add(14);
  if (ext >= 11 && (t.minor || eleven) && !set.has(5)) set.add(17); // an 11th; a sus chord's 4th already is one
  if (ext === 11 && t.maj) set.add(17);
  if (ext >= 13) set.add(21);
  if (t.alt) { set.delete(14); [13, 15, 18, 20].forEach(x => set.add(x)); }
  t.alts.forEach(a => {
    if (a === 'b9') { set.delete(14); set.add(13); }
    if (a === '#9') { set.delete(14); set.add(15); }
    if (a === '#11') { set.delete(17); set.add(18); }
    if (a === 'b13') { set.delete(21); set.add(20); }
  });
  // a b9 and a #9 together: both stay
  if (t.alts.has('b9') && t.alts.has('#9')) { set.add(13); set.add(15); }
  t.adds.forEach(a => set.add({ 2: 2, 4: 5, 9: 14, 11: 17, 13: 21 }[a]));
  return [...set].sort((a, b) => a - b);
}

/* The quality in the app's spelling, rebuilt from the parts so C-7, Cmin7 and Cmi7 all come out Cm7 */
function qualityOf(t) {
  if (t.power) return '5';
  let q = '';
  if (t.dim) return t.num === 7 ? 'dim7' : 'dim';
  if (t.half) q = 'm7b5';
  else if (t.mmaj) q = 'mmaj' + (t.num || 7);
  else if (t.minor) q = 'm' + (t.six9 ? '6/9' : t.num ? t.num : '');
  else if (t.aug && !t.num) q = 'aug';
  else if (t.maj) q = 'maj' + t.num;
  else q = t.six9 ? '6/9' : t.num ? String(t.num) : '';
  if (t.sus) q += 'sus' + t.sus;
  if (t.alt) q += 'alt';
  const alts = new Set(t.alts);
  if (t.aug && t.num) alts.add('#5');
  ALT_ORDER.forEach(a => { if (alts.has(a)) q += a; });
  [2, 4, 9, 11, 13].forEach(a => { if (t.adds.has(a)) q += 'add' + a; });
  if (t.no3) q += 'no3';
  return q;
}

/* A long name in words, e.g. "dominant 13th, flat 9" */
function nameOf(t) {
  if (t.power) return 'power chord (root and 5th)';
  const ord = n => ({ 6: '6th', 7: '7th', 9: '9th', 11: '11th', 13: '13th' }[n]);
  let base;
  if (t.dim) base = t.num === 7 ? 'diminished 7th' : 'diminished';
  else if (t.half) base = 'half-diminished (minor 7th flat 5)';
  else if (t.mmaj) base = 'minor-major ' + ord(t.num);
  else if (t.minor) base = t.six9 ? 'minor six-nine' : t.num ? 'minor ' + ord(t.num) : 'minor';
  else if (t.aug && !t.num) base = 'augmented';
  else if (t.maj) base = 'major ' + ord(t.num);
  else if (t.six9) base = 'six-nine';
  else if (t.num === 6) base = 'major 6th';
  else if (t.num) base = 'dominant ' + ord(t.num);
  else base = 'major';
  const more = [];
  if (t.sus) more.push('suspended ' + (t.sus === 2 ? '2nd' : '4th'));
  if (t.alt) more.push('altered (♭9, ♯9, ♯11, ♭13)');
  const words = { b5: 'flat 5', '#5': 'sharp 5', b9: 'flat 9', '#9': 'sharp 9', '#11': 'sharp 11', b13: 'flat 13' };
  const alts = new Set(t.alts); if (t.aug && t.num) alts.add('#5');
  ALT_ORDER.forEach(a => { if (alts.has(a)) more.push(words[a]); });
  [2, 4, 9, 11, 13].forEach(a => { if (t.adds.has(a)) more.push('add ' + a); });
  if (t.no3) more.push('no 3rd');
  return [base].concat(more).join(', ');
}

/* Any chord symbol → { sym, q, root, rootName, bass, bassName, iv, degs, third, fifth, seventh, label7, triad, kind, name }
   or null. sym and q are in the app's spelling (Bbm7b5); pretty(sym) shows it with ♭ and ♯. */
export function parseSym(text) {
  const t = tokens(text);
  if (!t) return null;
  const root = pcOf(ROOTS[t.rootName[0]] + (t.rootName[1] === '#' ? 1 : t.rootName[1] === 'b' ? -1 : 0));
  const bass = t.bassName ? pcOf(ROOTS[t.bassName[0]] + (t.bassName[1] === '#' ? 1 : t.bassName[1] === 'b' ? -1 : 0)) : null;
  const iv = tonesOf(t);
  const q = qualityOf(t);
  const has = x => iv.includes(x);
  const third = has(4) ? 4 : has(3) ? 3 : has(5) || has(17) ? 5 : has(2) ? 2 : null;
  const seventh = has(10) ? 10 : has(11) ? 11 : has(9) && (t.dim || t.num === 6) ? 9 : null;
  const fifth = has(7) ? 7 : has(6) ? 6 : has(8) ? 8 : 7;
  const degs = iv.map(x => (x === 9 && t.dim && t.num === 7 ? '𝄫7' : x === 5 ? (t.sus ? '4' : t.num >= 11 ? '11' : '4') : x === 2 && t.six9 ? '9' : DEG[x]));
  const kind = t.power ? 'power' : t.dim ? 'dim' : t.half ? 'half' : t.mmaj ? 'minor' : t.minor ? 'minor' : t.aug && !t.num ? 'aug'
    : t.sus || third === 5 ? (seventh === 10 ? 'dominant' : 'sus') : seventh === 10 ? 'dominant' : 'major';
  return {
    sym: t.rootName + q + (t.bassName ? '/' + t.bassName : ''), q, root, rootName: t.rootName, bass, bassName: t.bassName,
    iv, degs, third: third === null ? 4 : third, fifth, seventh, label7: seventh === 9 ? (t.dim ? '♭♭7' : '6') : '7',
    triad: seventh === null, kind, name: nameOf(t), alt: t.alt
  };
}

/* A symbol with ♭ and ♯, as printed on a chart: Bbm7b5 → B♭m7♭5, C7#9 → C7♯9 */
export function pretty(sym) {
  const s = String(sym || '');
  const m = /^([A-G])([#b]?)(.*)$/.exec(s);
  if (!m) return s;
  const acc = a => a.replace(/b/g, '♭').replace(/#/g, '♯');
  const [q, bass] = m[3].split('/');
  return m[1] + acc(m[2]) + q.replace(/b(?=\d)/g, '♭').replace(/#/g, '♯') + (bass ? '/' + bass[0] + acc(bass.slice(1)) : '');
}

/* Root names as a chart writes them in a key: flats in flat keys, sharps in sharp keys */
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PLAIN = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export function rootSpelling(pc, flats) { return (flats === true ? FLAT : flats === false ? SHARP : PLAIN)[pcOf(pc)]; }

/* A symbol moved by k semitones, roots spelled flat, sharp or as guitarists usually write them */
export function transposeSym(sym, k, flats) {
  const c = parseSym(sym);
  if (!c) return sym;
  return rootSpelling(c.root + k, flats) + c.q + (c.bass === null ? '' : '/' + rootSpelling(c.bass + k, flats));
}

/* The chord lookup's list: [group, [[quality, short name]]] from triads to altered dominants */
export const CHORD_BOOK = [
  ['Triads', [['', 'major'], ['m', 'minor'], ['dim', 'diminished'], ['aug', 'augmented'], ['sus4', 'sus4'], ['sus2', 'sus2'], ['5', 'power chord']]],
  ['Sixths and sevenths', [['6', 'major 6th'], ['m6', 'minor 6th'], ['maj7', 'major 7th'], ['7', 'dominant 7th'], ['m7', 'minor 7th'], ['m7b5', 'half-diminished'], ['dim7', 'diminished 7th'], ['mmaj7', 'minor-major 7th'], ['7sus4', '7th sus4']]],
  ['Jazz colours', [['6/9', 'six-nine'], ['m6/9', 'minor six-nine'], ['add9', 'add 9'], ['maj9', 'major 9th'], ['maj13', 'major 13th'], ['maj7#11', 'major 7th ♯11'], ['maj7#5', 'major 7th ♯5'], ['9', 'dominant 9th'], ['13', 'dominant 13th'], ['m9', 'minor 9th'], ['m11', 'minor 11th'], ['m13', 'minor 13th'], ['mmaj9', 'minor-major 9th'], ['9sus4', '9th sus4'], ['13sus4', '13th sus4']]],
  ['Altered and extended dominants', [['7b9', '7♭9'], ['7#9', '7♯9'], ['7#11', '7♯11'], ['7b5', '7♭5'], ['7#5', '7♯5 (augmented 7th)'], ['7b13', '7♭13'], ['9#11', '9♯11'], ['9b13', '9♭13'], ['13b9', '13♭9'], ['13#11', '13♯11'], ['7b9#11', '7♭9♯11'], ['7b9b13', '7♭9♭13'], ['7#9b13', '7♯9♭13'], ['7#9#11', '7♯9♯11'], ['7b9#9', '7♭9♯9'], ['7alt', 'altered']]]
];

/* Do these heard notes play this chord rather than that one? The two may share most of their notes (C and Am, G and Em):
   the 3rd must be there, and the notes must fit this chord better than the other. For counting chord changes. */
export function isChord(heard, chord, other) {
  const pcs = [...new Set([...heard].map(pcOf))], fit = c => { const mine = new Set(c.iv.map(x => pcOf(c.root + x))), hit = pcs.filter(p => mine.has(p)).length; return hit / pcs.length + hit / mine.size; };
  return heardFits(chord, heard).ok && fit(chord) > fit(other) + 0.01;
}
/* Did the notes the mic heard play this chord? heard: pitch classes (or MIDI notes). A guitar leaves out the
   root and the 5th as often as not, and a pianist's 9th or 13th on a plain 7th chord is no mistake, so: the 3rd
   (or the sus note) and the 7th or 6th must sound, at least two of the chord's notes in all, and at most one
   note that is neither in the chord nor a tension it allows. → { ok, hits, missing: [degree], wrong: [pc] } */
export function heardFits(c, heard) {
  const pcs = new Set([...heard].map(pcOf));
  const mine = new Map(c.iv.map((x, i) => [pcOf(c.root + x), c.degs[i]]));
  if (c.bass !== null && c.bass !== undefined) mine.set(c.bass, 'bass');
  const free = new Set();
  const altered = c.iv.some(x => [13, 15, 18, 20, 8].includes(x)) || c.kind === 'half' || c.kind === 'dim';
  if (!altered && c.seventh !== null) {
    [14].forEach(x => free.add(pcOf(c.root + x)));
    if (c.kind === 'dominant') free.add(pcOf(c.root + 21));
    if (c.kind === 'minor') free.add(pcOf(c.root + 17));
  }
  const need = [];
  const g3 = c.iv.find(x => [4, 3, 5, 2, 17].includes(x));
  if (g3 !== undefined) need.push(g3);
  if (c.seventh !== null) need.push(c.seventh);
  if (c.kind === 'power') need.push(0, 7);
  const missing = need.filter(x => !pcs.has(pcOf(c.root + x))).map(x => c.degs[c.iv.indexOf(x)]);
  const hits = [...pcs].filter(p => mine.has(p)).length;
  const wrong = [...pcs].filter(p => !mine.has(p) && !free.has(p));
  return { ok: !missing.length && hits >= 2 && wrong.length <= 1, hits, missing, wrong };
}
