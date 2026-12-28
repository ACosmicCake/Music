/* World Woodshed — keys, Roman numerals and cadences: where home is, how far each chord is from it, and how a phrase comes
   to rest. Used by Name the numeral (src/content/composing2.js), Guided score study and the writing exercises. A key is
   { L, alter, minor, fifths } (its tonic's letter and sign). Chords are { rootNote: { L, alter }, q, inv } as
   src/analysis.js gives them. The words for hints and answers are here too. Plain functions, test/composing2.test.js. */
import { CHORDS, chordAt } from './analysis.js';
import { noteName, notesIn, midiOf } from './score.js';
import { keyAlters } from './notation.js';

const PC = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, n) => ((a % n) + n) % n;
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/* The key with a signature: the major one, or its relative minor */
export function keyWith(fifths, minor = false) {
  const f = fifths + (minor ? 3 : 0); // the tonic's place on the circle of fifths, C = 0
  return { L: mod(f * 4, 7), alter: Math.floor((f + 1) / 7), minor, fifths };
}
export const keyText = k => noteName(k) + (k.minor ? ' minor' : ' major');
export const keyId = k => 'CDEFGAB'[k.L] + ['b', '', '#'][k.alter + 1] + (k.minor ? 'm' : ''); // as src/notation.js names keys
export const pcOfKey = k => mod(PC[k.L] + k.alter, 12);
/* The note on a degree of the key (0 is the tonic), as the signature writes it; raise: the 6th or 7th of a minor key made a
   half step higher */
export function degreeNote(k, d, oct = 4, raise = 0) {
  const step = k.L + d, L = mod(step, 7), alter = keyAlters(k.fifths)[L] + raise, o = oct + Math.floor(step / 7);
  return { L, alter, oct: o, midi: midiOf(L, alter, o) };
}
/* half steps above the tonic that belong to the key; a minor key has its raised 6th and 7th too */
const inKey = (k, pc) => (k.minor ? [0, 2, 3, 5, 7, 8, 9, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).includes(mod(pc - pcOfKey(k), 12));

/* ---------- numerals ---------- */
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const LOW = new Set(['min', 'dim', 'm7', 'm7b5', 'dim7', 'mMaj7']);
const TAIL = { dim: '°', aug: '+', 7: '7', maj7: 'maj7', m7: '7', m7b5: 'ø7', dim7: '°7', mMaj7: '(maj7)' };
const FIGURE = [['', '6', '6/4'], ['7', '6/5', '4/3', '4/2']];
export const JOB_OF = ['home', 'away', 'between', 'away', 'tension', 'away', 'tension'];
const pcsOf = c => { const r = mod(PC[c.rootNote.L] + c.rootNote.alter, 12); return [r].concat(CHORDS[c.q].t.map(t => (r + t) % 12)); };
const small = (k, d) => (k.minor ? [1, 0, 0, 1, 0, 0, 0] : [0, 1, 1, 0, 0, 1, 1])[d] ? ROMAN[d].toLowerCase() : ROMAN[d];
/* { text ('V7', 'ii', 'V7/vi'), deg (0–6), figure (its inversion as figured bass), own (every note in the key), to (the degree
   a borrowed dominant points at, or null), job } */
export function numeralOf(c, k) {
  const pcs = pcsOf(c), deg = mod(c.rootNote.L - k.L, 7), plain = keyAlters(k.fifths)[c.rootNote.L], off = c.rootNote.alter - plain;
  const lead = k.minor && off === 1 && (deg === 6 || deg === 5), own = pcs.every(p => inKey(k, p)) && (off === 0 || lead);
  const seven = CHORDS[c.q].t.length > 2, figure = c.inv === null || c.inv === undefined ? '' : FIGURE[+seven][c.inv] || '';
  // a dominant borrowed from another degree: a major or dominant seventh chord a fifth above one of the key's own chords
  const target = mod(deg + 3, 7), third = mod(pcs[0] + 5, 12);
  const usual = k.minor ? (deg === 4 || (c.q === 'maj' && own)) : deg === 4 && off === 0;
  if ((c.q === '7' || (c.q === 'maj' && !own)) && !usual && target !== 0 && mod(PC[mod(k.L + target, 7)] + keyAlters(k.fifths)[mod(k.L + target, 7)], 12) === third) {
    return { text: 'V' + (seven ? '7' : '') + '/' + small(k, target), deg: 4, figure, own: false, to: target, job: 'tension' };
  }
  // a diminished chord a half step under one of the key's own chords leans on it the same way
  const under = mod(deg + 1, 7), next = mod(PC[mod(k.L + under, 7)] + keyAlters(k.fifths)[mod(k.L + under, 7)], 12);
  if (['dim', 'dim7', 'm7b5'].includes(c.q) && !own && under !== 0 && next === mod(pcs[0] + 1, 12)) return { text: 'vii' + TAIL[c.q] + '/' + small(k, under), deg: 6, figure, own: false, to: under, job: 'tension' };
  const r = LOW.has(c.q) ? ROMAN[deg].toLowerCase() : ROMAN[deg];
  return { text: (off && !lead ? (off > 0 ? '♯' : '♭') : '') + r + (TAIL[c.q] || ''), deg, figure, own, to: null, job: JOB_OF[deg] };
}
/* The key's own triads as numerals, in order: I ii iii IV V vi vii°; in minor the V and vii° take the raised 7th */
export const OWN = { major: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'], minor: ['i', 'ii°', 'III', 'iv', 'V', 'VI', 'vii°'] };
const DIA_Q = { major: ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'], minor: ['min', 'dim', 'maj', 'min', 'maj', 'maj', 'dim'] };
const DIA_7 = { major: ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5'], minor: ['m7', 'm7b5', 'maj7', 'm7', '7', 'maj7', 'dim7'] };
/* A chord of the key: { rootNote, q, tones (root position, spelled), sym } */
export function chordOn(k, d, seven = false, oct = 4) {
  const mode = k.minor ? 'minor' : 'major', q = (seven ? DIA_7 : DIA_Q)[mode][d];
  return chordFrom(degreeNote(k, d, oct, k.minor && d === 6 ? 1 : 0), q);
}
/* the dominant (seventh) of a degree of the key: V7/ii */
export function dominantOf(k, d, seven = true, oct = 4) { return chordFrom(degreeNote(k, d + 4, oct), seven ? '7' : 'maj'); }
export function chordFrom(root, q) {
  const step = root.oct * 7 + root.L, tones = [root].concat(CHORDS[q].t.map((t, i) => { const s = step + (i + 1) * 2, L = mod(s, 7), oct = Math.floor(s / 7), midi = root.midi + t; return { L, oct, midi, alter: midi - midiOf(L, 0, oct) }; }));
  return { rootNote: root, q, tones, inv: 0, pcs: tones.map(t => mod(t.midi, 12)), sym: noteName(root) + CHORDS[q].sym };
}

/* ---------- which key? ----------
   A stretch of a score is matched against every major and minor key by the notes that sound longest, with help from the key
   signature, from where it starts and ends, and from dominants falling home. → { key, sure, why: [reasons] } */
export function keyOf(score, from, to, segs) {
  const w = new Array(12).fill(0); let tot = 0;
  notesIn(score, from, to).forEach(n => { const l = Math.min(n.e, to) - Math.max(n.s, from); w[mod(n.midi, 12)] += l; tot += l; });
  if (!tot) return null;
  const bar = score.bars.find(b => b.s + b.len > from + 1e-6) || score.bars[0], known = segs.filter(g => g.rootNote), first = known[0], last = known[known.length - 1], out = [];
  for (let f = -6; f <= 6; f++) [false, true].forEach(minor => {
    const k = keyWith(f, minor), t = pcOfKey(k), scale = minor ? [0, 2, 3, 5, 7, 8, 11] : [0, 2, 4, 5, 7, 9, 11];
    let v = scale.reduce((a, x) => a + w[(t + x) % 12], 0) / tot * 4 + (w[t] + w[(t + 7) % 12] * 0.6 + w[(t + (minor ? 3 : 4)) % 12] * 0.6) / tot;
    if (minor) v += Math.min(0.12, w[(t + 10) % 12] / tot); // the natural 7th is no stranger there
    if (f === bar.fifths) v += 0.45;
    if (first && first.root === t && LOW.has(first.q) === minor) v += 0.25;
    if (last && last.root === t && LOW.has(last.q) === minor) v += 0.35;
    known.forEach((g, i) => { const p = known[i - 1]; if (p && g.root === t && LOW.has(g.q) === minor && p.root === (t + 7) % 12 && !LOW.has(p.q)) v += 0.12; });
    out.push({ key: k, v });
  });
  out.sort((a, b) => b.v - a.v);
  const k = out[0].key, sure = out[0].v - out[1].v > 0.2 && scaleShare(w, k) / tot > 0.9;
  return { key: k, sure, second: out[1].key, ends: !!last && last.root === pcOfKey(k), starts: !!first && first.root === pcOfKey(k), lead: w[mod(pcOfKey(k) - 1, 12)] > 0, signature: bar.fifths === k.fifths };
}
const scaleShare = (w, k) => w.reduce((a, x, pc) => a + (inKey(k, pc) ? x : 0), 0);

/* ---------- cadences ---------- */
export const CADENCES = {
  authentic: { name: 'Authentic', small: 'V to I', text: 'the dominant goes home, as a full stop does' },
  half: { name: 'Half', small: 'stops on V', text: 'it stops on the dominant, as a comma does: something has to follow' },
  plagal: { name: 'Plagal', small: 'IV to I', text: 'it comes home from the fourth degree, softly, the “Amen”' },
  deceptive: { name: 'Deceptive', small: 'V to vi', text: 'the dominant promises home and another chord comes instead' }
};
/* how the last two of a list of chords come to rest, or null */
export function cadenceOf(chords, k) {
  if (chords.length < 2) return null;
  const [a, b] = chords.slice(-2).map(c => numeralOf(c, k));
  const dom = a.deg === 4 && a.to === null && !/[a-z]/.test(a.text.replace(/maj7/, ''));
  if (b.deg === 0 && b.own) return dom || (a.deg === 6 && a.to === null && /°|ø/.test(a.text)) ? 'authentic' : a.deg === 3 ? 'plagal' : null;
  if (b.deg === 4 && b.to === null && b.own && a.deg !== 4) return 'half';
  if (dom && b.deg === 5 && b.own) return 'deceptive';
  return null;
}

/* ---------- the words ---------- */
const signs = f => (!f ? 'no sharps or flats' : Math.abs(f) + (f > 0 ? ' sharp' : ' flat') + (Math.abs(f) > 1 ? 's' : ''));
export function keyHints(k, o = {}) {
  const maj = keyWith(k.fifths), min = keyWith(k.fifths, true);
  return [
    o.signature === false ? 'The signature has moved on from the notes here. Look at which sharps and flats are written in, and which note it comes to rest on.' : 'The signature has ' + signs(k.fifths) + '. Two keys share it: a major one and a minor one three half steps lower.',
    k.fifths > 0 ? 'With sharps, the last one is a half step under the major key’s home note.' : k.fifths < -1 ? 'With flats, the last flat but one is the major key’s home note.' : k.fifths === -1 ? 'One flat is a signature to know by heart: F major or D minor.' : 'No signs: C major or A minor.',
    'It is ' + keyText(maj) + ' or ' + keyText(min) + '. Look at the last bass note and the first chord, and for ' + noteName(degreeNote(min, 6, 4, 1)) + ', the raised 7th that ' + keyText(min) + ' would use.'
  ];
}
export const keyWhy = (k, o = {}) => (o.signature === false ? 'The notes here fit ' + keyText(k) + ', whatever the signature says' : signs(k.fifths)[0].toUpperCase() + signs(k.fifths).slice(1) + (k.fifths && Math.abs(k.fifths) < 2 ? ' is' : k.fifths ? ' are' : ' is') + ' the signature of ' + keyText(keyWith(k.fifths)) + ' and ' + keyText(keyWith(k.fifths, true))) +
  (o.ends ? '. The music comes to rest on ' + noteName(k) : '') + (k.minor && o.lead ? (o.ends ? ', with ' : '. ') + noteName(degreeNote(k, 6, 4, 1)) + (o.ends ? ' leading into it' : ' leads to ' + noteName(k)) : '') + ': ' + keyText(k) + '.';
export function numeralHints(c, k, n = numeralOf(c, k)) {
  return [
    'Name the chord first: its root and its kind. The numeral is the root’s place in the key; capitals are for major, small letters for minor and diminished.',
    'The chord is ' + c.sym + ' and the key ' + keyText(k) + '. Count from ' + noteName(k) + ' as 1 up to ' + noteName(c.rootNote) + '.',
    n.to !== null ? c.sym + ' has a note from outside the key, and its root is ' + (n.deg === 4 ? 'a fifth above ' : 'a half step under ') + noteName(degreeNote(k, n.to)) + '. Which chord of the key does it lead to? It is that chord’s own ' + (n.deg === 4 ? 'V.' : 'vii°.')
      : noteName(c.rootNote) + ' is ' + ['the 1st', 'the 2nd', 'the 3rd', 'the 4th', 'the 5th', 'the 6th', 'the 7th'][n.deg] + ' note of ' + keyText(k) + '. ' + (LOW.has(c.q) ? 'The chord is minor or diminished, so small letters.' : 'The chord is major, so capitals.')
  ];
}
const FEEL = { home: 'It is home.', away: 'It moves away from home and usually leads to the dominant.', tension: 'It wants to go home.', between: 'It shares notes with home and the dominant and sits between them.' };
export const numeralWhy = (c, k, n = numeralOf(c, k)) => c.sym + ' is ' + n.text + ' in ' + keyText(k) + ': ' + (n.to !== null ? (n.deg === 4 ? 'the dominant of ' : 'the leading-note chord of ') + noteName(degreeNote(k, n.to)) + ', borrowed to point at it.' : noteName(c.rootNote) + ' is its ' + ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th'][n.deg] + ' note. ' + FEEL[n.job]) +
  (n.figure && c.inv > 0 ? ' With its ' + ['root', '3rd', '5th', '7th'][c.inv] + ' in the bass it is written ' + n.text.replace(/7$/, '') + ' with ' + n.figure.replace('/', ' over ') + '.' : '');
export const cadenceHints = (chords, k) => { const [a, b] = chords.slice(-2); return [
  'Only the last two chords matter. Is the very last one home, or somewhere else?',
  'They are ' + a.sym + ' and ' + b.sym + ', in ' + keyText(k) + '.',
  'As numerals: ' + numeralOf(a, k).text + ' and ' + numeralOf(b, k).text + '. Does it sound finished, or does it wait?']; };
export const cadenceWhy = (id, chords, k) => { const [a, b] = chords.slice(-2); return a.sym + ' to ' + b.sym + ' is ' + numeralOf(a, k).text + ' to ' + numeralOf(b, k).text + ' in ' + keyText(k) + ', ' + (id === 'authentic' ? 'an ' : 'a ') + CADENCES[id].name.toLowerCase() + ' cadence: ' + CADENCES[id].text + '.'; };
export { chordAt, list as listText };
