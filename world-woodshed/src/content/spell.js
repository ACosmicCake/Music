/* World Woodshed — Spell it (src/tools/theory.js; test/spell.test.js), as plain functions: the notes inside chords, by
   name. What an item asks: t:<chord>:<place> the 3rd of E♭7, n:<chord> every note of F♯m7♭5, r:<chord>:<place> which chord
   has G as its ♭7, k:<degree> the 6th of A major. The root is new each time, so what is learned is the way of spelling and
   not one answer. A note is [letter from C, alteration]. r: a random source. */

const LETTERS = 'CDEFGAB', LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, n) => ((a % n) + n) % n;
const pickOf = (l, r) => l[Math.floor(r() * l.length)];
export const pcOfNote = ([l, a]) => mod(LETTER_PC[l] + a, 12);
export const noteText = ([l, a]) => LETTERS[l] + ({ '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '♯♯' }[a] ?? '');
export const sameNote = (x, y) => x[0] === y[0] && x[1] === y[1];
export const parseNote = t => [LETTERS.indexOf(t[0]), (t.match(/♯/g) || []).length - (t.match(/♭/g) || []).length];

/* each chord: how its symbol ends, its name, and its tones: place → semitones above the root */
export const SPELL_CHORDS = {
  maj: { q: '', name: 'major', tones: { 3: 4, 5: 7 } }, min: { q: 'm', name: 'minor', tones: { 3: 3, 5: 7 } },
  7: { q: '7', name: 'dominant 7th', tones: { 3: 4, 5: 7, 7: 10, 9: 14, 13: 21 } },
  maj7: { q: 'maj7', name: 'major 7th', tones: { 3: 4, 5: 7, 7: 11, 9: 14 } },
  m7: { q: 'm7', name: 'minor 7th', tones: { 3: 3, 5: 7, 7: 10, 9: 14, 11: 17 } },
  m7b5: { q: 'm7♭5', name: 'half-diminished', tones: { 3: 3, 5: 6, 7: 10 } },
  dim7: { q: 'dim7', name: 'diminished 7th', tones: { 3: 3, 5: 6, 7: 9 } },
  aug: { q: 'aug', name: 'augmented', tones: { 3: 4, 5: 8 } },
  '7alt': { q: '7', name: 'altered dominant', tones: { '♭9': 13, '♯9': 15, '♭13': 20 } }
};
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/* the note at a place above a root: '3' with 4 semitones above E♭ is G. The place gives the letter, the semitones the sign. */
export function spellAbove(root, place, semi) {
  const n = +String(place).replace(/\D/g, ''), l = mod(root[0] + n - 1, 7), want = mod(pcOfNote(root) + semi, 12);
  let a = mod(want - LETTER_PC[l], 12); if (a > 6) a -= 12;
  return [l, a];
}
const LABELS = { 3: '♭3', 4: '3', 6: '♭5', 7: '5', 8: '♯5', 9: '♭♭7', 10: '♭7', 11: '7', 13: '♭9', 14: '9', 15: '♯9', 17: '11', 20: '♭13', 21: '13' };
const TH = p => ({ 2: '2nd', 3: '3rd' }[p] || p + 'th');
/* roots in the order they come in: the open keys first, then the flats and sharps */
const ROOTS = [['C', 'G', 'D', 'A', 'E', 'F'], ['B♭', 'E♭', 'B'], ['A♭', 'D♭', 'F♯', 'C♯', 'G♯']];

export const SPELL_LEVELS = [
  { tier: 1, name: 'Triads', text: 'The 3rd and 5th of major and minor chords.' }, { tier: 2, name: 'Sevenths', text: 'The 3rd, 5th and 7th of the three common seventh chords, with flat roots too.' },
  { tier: 3, name: 'Whole chords', text: 'Every note of a chord, and which chord a note is the 3rd or 7th of.' }, { tier: 4, name: 'Diminished and keys', text: 'Half-diminished, diminished and augmented chords, and the notes of a key.' },
  { tier: 5, name: '9ths and up', text: '9ths, 11ths, 13ths and altered notes.' }
];
export function spellItems() {
  const out = [], add = (id, tier, label) => out.push({ id, tier, label }), nm = k => SPELL_CHORDS[k].name;
  ['maj', 'min'].forEach(k => ['3', '5'].forEach(p => add('t:' + k + ':' + p, 1, 'The ' + TH(p) + ' of a ' + nm(k) + ' chord')));
  ['7', 'maj7', 'm7'].forEach(k => ['3', '7', '5'].forEach(p => add('t:' + k + ':' + p, 2, 'The ' + TH(p) + ' of a ' + nm(k) + ' chord')));
  ['maj', 'min', '7', 'maj7', 'm7'].forEach(k => add('n:' + k, 3, 'Every note of a ' + nm(k) + ' chord'));
  [['maj', '3'], ['min', '3'], ['7', '3'], ['7', '7'], ['maj7', '7'], ['m7', '7']].forEach(([k, p]) => add('r:' + k + ':' + p, 3, 'The ' + nm(k) + ' chord a note is the ' + TH(p) + ' of'));
  ['5', '7'].forEach(p => add('t:m7b5:' + p, 4, 'The ' + TH(p) + ' of a half-diminished chord'));
  ['n:m7b5', 'n:dim7', 'n:aug'].forEach(id => add(id, 4, 'Every note of ' + (id === 'n:aug' ? 'an ' : 'a ') + nm(id.slice(2)) + ' chord'));
  ['4', '6', '7'].forEach(d => add('k:' + d, 4, 'The ' + TH(d) + ' of a major key'));
  [['7', '9'], ['maj7', '9'], ['m7', '11'], ['7', '13'], ['7alt', '♭9'], ['7alt', '♯9'], ['7alt', '♭13']].forEach(([k, p]) => add('t:' + k + ':' + p, 5, 'The ' + p + (/[♭♯]/.test(p) ? '' : 'th') + ' of ' + (k === '7alt' ? 'an ' : 'a ') + nm(k) + ' chord'));
  return out;
}

/* A question: { ask, sub, want: [notes, in order], shown (what the answer is), midis (to hear), focus (the midi asked), why }.
   open: the level reached, which brings in the harder roots. Roots that need double sharps or flats are left out. */
export function spellCard(id, open = 1, r = Math.random) {
  const [kind, k, p] = id.split(':'), simple = ns => ns.every(n => Math.abs(n[1]) < 2 && !['B♯', 'E♯', 'C♭', 'F♭'].includes(noteText(n)));
  const roots = ROOTS.slice(0, open >= 3 ? 3 : open >= 2 ? 2 : 1).flat().map(parseNote);
  const base = root => { let m = 48 + pcOfNote(root); if (m > 56) m -= 12; return m; };
  if (kind === 'k') {
    const semi = MAJOR[+k - 1], root = pickOf(roots.filter(x => simple([spellAbove(x, k, semi)])), r), n = spellAbove(root, k, semi), b = base(root);
    return { id, ask: 'The ' + TH(k) + ' of ' + noteText(root) + ' major', want: [n], shown: noteText(n), midis: MAJOR.concat(12).map(s => b + s), run: true, focus: b + semi, why: 'Count up the letters from ' + noteText(root) + ': ' + Array.from({ length: +k }, (_, i) => noteText(spellAbove(root, i + 1, MAJOR[i]))).join(' ') + '.' };
  }
  const c = SPELL_CHORDS[k], core = Object.entries(c.tones).filter(([x]) => !/9|11|13/.test(x) || x === p);
  const tonesOf = root => core.map(([x, s]) => spellAbove(root, x, s));
  const ok = roots.filter(x => simple(tonesOf(x))), root = pickOf(ok.length ? ok : roots, r), notes = tonesOf(root), sym = noteText(root) + c.q, b = base(root);
  // the chord as it is heard and drawn: an altered note over its 3rd and 7th
  const spelled = [[b, root]].concat((k === '7alt' ? [['3', 4], ['7', 10], [p, c.tones[p]]] : core).map(([x, s]) => [b + s, spellAbove(root, x, s)]).sort((x, y) => x[0] - y[0])), midis = spelled.map(x => x[0]);
  if (kind === 'n') return { id, spelled, ask: 'The notes of ' + sym, sub: 'From the root up: ' + (notes.length + 1) + ' notes', want: [root].concat(notes), shown: [root].concat(notes).map(noteText).join(' '), midis, why: sym + ' is R ' + core.map(([, s]) => LABELS[s]).join(' ') + ', every other letter from ' + LETTERS[root[0]] + '.' };
  const semi = c.tones[p], n = spellAbove(root, p, semi), count = +p.replace(/\D/g, ''), sign = LABELS[semi];
  const size = c.tones[p] % 12, why = 'The letter first: count up with ' + LETTERS[root[0]] + ' as 1, and ' + LETTERS[n[0]] + ' is ' + count + '. Then the size: the ' + sign + ' is ' + size + ' half step' + (size === 1 ? '' : 's') + ' above ' + noteText(root) + (count > 7 ? ', an octave up' : '') + '. That makes ' + noteText(n) + '.';
  if (kind === 'r') return { id, spelled, ask: noteText(n) + ' is the ' + TH(p) + ' of which ' + c.name + ' chord?', sub: 'Name its root', want: [root], shown: noteText(root), midis, focus: b + semi, why: 'It is ' + sym + '. ' + why };
  return { id, spelled, ask: 'The ' + (k === '7alt' ? p : TH(p)) + ' of ' + sym + (k === '7alt' ? '(' + p + ')' : ''), want: [n], shown: noteText(n), midis, focus: b + semi, why };
}
/* three hints that don't say the answer */
export function spellHints(c) {
  const [kind, k, p] = c.id.split(':');
  if (kind === 'n') return ['Say the letters first: every other one from the root. The signs come after.', 'Then the sizes above the root, in half steps: ' + c.midis.slice(1).map(m => m - c.midis[0]).join(', ') + '.', 'The letters are ' + c.want.map(n => LETTERS[n[0]]).join(' ') + '. Now the signs.'];
  if (kind === 'k') return ['Count letters up from the root, the root as 1.', 'A major key goes whole, whole, half, whole, whole, whole, half.', 'It is some kind of ' + LETTERS[c.want[0][0]] + '.'];
  const semi = SPELL_CHORDS[k].tones[p] % 12, n = +p.replace(/\D/g, '');
  if (kind === 'r') return ['Go down from the note you were given, not up.', 'Count ' + n + ' letters down, the note itself as 1.', 'The root is ' + semi + ' half steps below, and some kind of ' + LETTERS[c.want[0][0]] + '.'];
  return ['Count ' + n + ' letters up, the root as 1' + (n > 7 ? '. A ' + n + 'th is a ' + TH(String(n - 7)).replace('8th', 'octave') + ' an octave up' : '') + '.', 'Then the size: ' + semi + ' half step' + (semi === 1 ? '' : 's') + ' above the root.', 'It is some kind of ' + LETTERS[c.want[0][0]] + '.'];
}
/* what an answer was: { ok, res: [right?], enharmonic: the right sounds under other names } */
export function checkSpelling(want, got) {
  const res = want.map((w, i) => !!got[i] && sameNote(w, got[i]));
  return { ok: res.every(Boolean), res, enharmonic: !res.every(Boolean) && want.every((w, i) => got[i] && pcOfNote(w) === pcOfNote(got[i])) };
}
