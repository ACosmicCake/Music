/* World Woodshed — the Composing quizzes about how music works, after the three on what is written (composing.js):
     numeral    Name the numeral: the key, a chord's Roman numeral, how a phrase comes to rest
     lines      Line against line: how two parts move, the interval between them, parallel fifths and clashes
     motif      Motif detective: what happened to an idea, and where it comes back
     phrasemap  Phrase map: where a phrase ends, which phrases are alike, question and answer or sentence
     nokey      Without a key: half steps, cells and twelve-note rows, moved, upside down, backwards
   Plain functions that make a question from an item id and a random source (test/composing2.test.js); what is right comes
   from src/tonal.js and src/shapes.js, the same as in Guided score study. */
import { mk, fromStep } from './composing.js';
import { stepOf, midiOf } from '../score.js';
import { keyAlters } from '../notation.js';
import { keyWith, keyId, degreeNote, chordOn, dominantOf, numeralOf, cadenceOf, CADENCES, keyText } from '../tonal.js';
import { MOTIONS, motionOf, between, clash, parallelsAt, CHANGES, changeOf, change, ROW_FORMS, formsOf, makeForm } from '../shapes.js';

const mod = (a, n) => ((a % n) + n) % n;
const pick = (r, a) => a[Math.floor(r() * a.length)];
const shuffle = (r, a) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const retry = (n, make) => { for (let i = 0; i < n; i++) { const q = make(); if (q) return q; } return null; };

/* ---------- name the numeral ---------- */
export const NUM_LEVELS = [
  { tier: 1, name: 'Which key?', text: 'The signature gives two keys. The chords say which one it is.' },
  { tier: 2, name: 'The main chords', text: 'I, ii, IV, V and vi in a major key. The key is given.' },
  { tier: 3, name: 'Every chord, minor too', text: 'All seven chords of a key, in major and minor.' },
  { tier: 4, name: 'How it comes to rest', text: 'The last two chords of a phrase: authentic, half, plagal or deceptive.' },
  { tier: 5, name: 'Sevenths, turned over', text: 'Four-note chords, and the bass may not be the root.' },
  { tier: 6, name: 'Borrowed dominants', text: 'Chords with a note from outside the key that point at one of its own chords: V7/ii, V7/V.' }
];
export const DEG = { major: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'], minor: ['i', 'ii°', 'III', 'iv', 'V', 'VI', 'vii°'] };
export const DEG7 = { major: ['Imaj7', 'ii7', 'iii7', 'IVmaj7', 'V7', 'vi7', 'viiø7'], minor: ['i7', 'iiø7', 'IIImaj7', 'iv7', 'V7', 'VImaj7', 'vii°7'] };
export const BORROWED = [['V7/ii', 1], ['V7/iii', 2], ['V7/IV', 3], ['V7/V', 4], ['V7/vi', 5]];
export function numeralItems() {
  const out = [];
  for (let f = -4; f <= 4; f++) ['M', 'm'].forEach(m => out.push({ id: 'k:' + m + ':' + f, label: 'Key: ' + keyText(keyWith(f, m === 'm')), tier: 1 }));
  [0, 1, 3, 4, 5].forEach(d => out.push({ id: 'n:M:' + d, label: DEG.major[d] + ' in a major key', tier: 2 }));
  [2, 6].forEach(d => out.push({ id: 'n:M:' + d, label: DEG.major[d] + ' in a major key', tier: 3 }));
  DEG.minor.forEach((t, d) => out.push({ id: 'n:m:' + d, label: t + ' in a minor key', tier: 3 }));
  Object.keys(CADENCES).forEach(c => ['M', 'm'].forEach(m => out.push({ id: 'c:' + m + ':' + c, label: CADENCES[c].name + ' cadence, ' + (m === 'M' ? 'major' : 'minor'), tier: 4 })));
  ['M', 'm'].forEach(m => DEG7[m === 'M' ? 'major' : 'minor'].forEach((t, d) => out.push({ id: 's:' + m + ':' + d, label: t + ' in ' + (m === 'M' ? 'a major' : 'a minor') + ' key', tier: 5 })));
  BORROWED.forEach(([t, d]) => out.push({ id: 'b:M:' + d, label: t + ' in a major key', tier: 6 }));
  return out;
}
/* where a chord usually goes next, to make a progression that sounds like one */
const GOES = { 0: [3, 4, 5, 1], 1: [4, 6], 2: [5, 3], 3: [4, 1, 0], 4: [0, 5], 5: [1, 3], 6: [0] };
const COMES = { 0: [4, 3], 1: [5, 3, 0], 2: [0, 5], 3: [0, 5], 4: [1, 3, 0], 5: [4, 0, 2], 6: [3, 1] };
const CAD = { authentic: [[3, 4, 0], [1, 4, 0]], half: [[0, 3, 4], [5, 1, 4], [0, 1, 4]], plagal: [[4, 3, 0], [5, 3, 0]], deceptive: [[3, 4, 5], [1, 4, 5]] };
/* Four half-note chords over a bass: { key, bars (2), treble: [{ notes, q }], bass, chords, mark (the one asked about, or
   null), ask: 'key' | 'numeral' | 'cadence', right, options: [[id, text, small]] } */
export function numeralCard(id, r = Math.random) {
  const [kind, mode, ref] = id.split(':'), minor = mode === 'm';
  const key = kind === 'k' ? keyWith(+ref, minor) : keyWith(Math.floor(r() * 7) - 3, minor), on = (d, seven) => chordOn(key, d, seven, 3);
  let degs, mark = null, chords;
  if (kind === 'k') { degs = pick(r, [[0, 3, 4, 0], [3, 0, 4, 0], [5, 3, 4, 0], [1, 4, 0, 0]].slice(0, minor ? 3 : 4)); chords = degs.map(d => on(d)); if (degs[3] === degs[2]) chords[3] = on(0); } else if (kind === 'c') { const c = pick(r, CAD[ref]); degs = [pick(r, COMES[c[0]].filter(d => d !== 6)), ...c]; chords = degs.map((d, i) => on(d, d === 4 && i === 2 && r() < 0.5)); } else if (kind === 'b') {
    const d = +ref; degs = [0, pick(r, [0, 3, 5].filter(x => x !== d)), null, d]; mark = 2;
    chords = degs.map((x, i) => (i === 2 ? dominantOf(key, d, true, 3) : on(x))); if (chords[1].sym === chords[0].sym) chords[1] = on(5 === d ? 3 : 5);
  } else {
    const d = +ref; mark = 1 + Math.floor(r() * 2); degs = [0, 0, 0, 0]; degs[mark] = d;
    const before = pick(r, COMES[d]), after = pick(r, GOES[d]);
    if (mark === 1) { degs[0] = before; degs[2] = after; degs[3] = pick(r, GOES[after]); } else { degs[1] = before; degs[3] = after; degs[0] = pick(r, COMES[before]); }
    chords = degs.map((x, i) => on(x, kind === 's' && i === mark));
    if (kind === 's' && r() < 0.6) chords[mark].inv = 1 + Math.floor(r() * 3);
  }
  // a bass around the bottom of its staff, and the upper notes moving as little as they can
  let prev = null, low = null;
  const treble = [], bass = [];
  chords.forEach(c => {
    const near = (n, m) => { const o = [2, 3, 4, 5, 6].map(oct => mk(n.L, n.alter, oct)); return o.reduce((a, x) => (Math.abs(x.midi - m) < Math.abs(a.midi - m) ? x : a)); };
    const b = near(c.tones[c.inv], low === null ? 47 : Math.min(54, Math.max(43, low))); low = b.midi;
    const best = c.tones.map((_, i) => { let m = 57; return c.tones.map((__, k) => c.tones[(i + k) % c.tones.length]).map(t => { let x = mk(t.L, t.alter, 2); while (x.midi < m) x = mk(x.L, x.alter, x.oct + 1); m = x.midi + 1; return x; }); }).flatMap(v => [v, v.map(n => mk(n.L, n.alter, n.oct + 1))]).filter(v => v[0].midi >= 57 && v[v.length - 1].midi <= 79);
    const mid = v => v.reduce((a, n) => a + n.midi, 0) / v.length, v = best.reduce((a, x) => (Math.abs(mid(x) - (prev || 67)) < Math.abs(mid(a) - (prev || 67)) ? x : a)); prev = mid(v);
    c.bass = b; treble.push({ notes: v, q: 2 }); bass.push({ notes: [b], q: 2 });
  });
  const base = { id, key, keyId: keyId(key), treble, bass, chords, mark, minor };
  if (kind === 'k') {
    const f = key.fifths, opts = [keyWith(f), keyWith(f, true), keyWith(f + (f >= 0 ? 1 : -1)), keyWith(f + (f > 0 ? -1 : 1), true)];
    return Object.assign(base, { ask: 'key', right: keyId(key), options: opts.map(k => [keyId(k), keyText(k)]) });
  }
  if (kind === 'c') return cadenceOf(chords, key) === ref ? Object.assign(base, { ask: 'cadence', right: ref, options: Object.keys(CADENCES).map(c => [c, CADENCES[c].name, CADENCES[c].small]) }) : null;
  const n = numeralOf(chords[mark], key), names = kind === 's' ? DEG7[minor ? 'minor' : 'major'] : kind === 'b' ? BORROWED.map(b => b[0]).concat('V7') : DEG[minor ? 'minor' : 'major'];
  return Object.assign(base, { ask: 'numeral', right: n.text, numeral: n, options: names.map(t => [t, t]) });
}

/* ---------- line against line ---------- */
export const LINE_LEVELS = [
  { tier: 1, name: 'How they move', text: 'Two parts go from one note to the next: together, apart, or one stays.' },
  { tier: 2, name: 'The space between', text: 'The interval between the two notes first, then how they move on.' },
  { tier: 3, name: 'Fifths and octaves', text: 'Find where two parts move in parallel fifths or octaves, which makes them sound like one.' },
  { tier: 4, name: 'Clashes', text: 'Find the place where the two parts clash: a second, a fourth from the bass, a seventh.' }
];
export function lineItems() {
  const m = Object.keys(MOTIONS), out = m.map(k => ({ id: 'm:' + k, label: MOTIONS[k].small[0].toUpperCase() + MOTIONS[k].small.slice(1) + ' motion', tier: 1 }));
  [3, 5, 6, 8].forEach(n => out.push({ id: 'i:' + n, label: { 3: 'A third', 5: 'A fifth', 6: 'A sixth', 8: 'An octave' }[n] + ' between two parts, and the motion after', tier: 2 }));
  [[5, 'Parallel fifths'], [8, 'Parallel octaves'], [0, 'No parallels']].forEach(([n, t]) => out.push({ id: 'p:' + n, label: t, tier: 3 }));
  [[2, 'A clash of a second'], [4, 'A clash of a fourth'], [7, 'A clash of a seventh']].forEach(([n, t]) => out.push({ id: 'c:' + n, label: t, tier: 4 }));
  return out;
}
/* { key, upper, lower (notes, one against one, all the same length), at (the first of the pair asked about), ask: 'motion' |
   'both' | 'parallel' | 'clash', right: [answers], pair: [i, i + 1] } */
export function lineCard(id, r = Math.random) {
  const [kind, ref] = id.split(':'), n = kind === 'm' || kind === 'i' ? 2 : 6;
  return retry(3000, () => {
    const key = keyWith(Math.floor(r() * 5) - 2), alt = keyAlters(key.fifths), note = s => fromStep(s, alt[mod(s, 7)]);
    const walk = (from, lo, hi) => { const x = [from]; while (x.length < n) { const d = pick(r, [-1, 1, -1, 1, -2, 2, n === 2 ? 0 : 1, n === 2 ? 0 : -1, 3, -3]); const y = x[x.length - 1] + d; if (y < lo || y > hi) return null; x.push(y); } return x; };
    const u = walk(30 + Math.floor(r() * 7), 28, 39), l = walk(17 + Math.floor(r() * 7), 16, 27);
    if (!u || !l) return null;
    const upper = u.map(note), lower = l.map(note), iv = upper.map((x, i) => between(x, lower[i])), base = { id, key, keyId: keyId(key), upper, lower, iv };
    if (kind === 'm') { if (iv.some(clash) || motionOf(upper[0], lower[0], upper[1], lower[1]) !== ref) return null; return Object.assign(base, { ask: 'motion', pair: [0, 1], right: [ref] }); }
    if (kind === 'i') { const m = motionOf(upper[0], lower[0], upper[1], lower[1]); if (!m || iv.some(clash) || iv[0].num !== +ref) return null; return Object.assign(base, { ask: 'both', pair: [0, 1], right: [iv[0].num, m] }); }
    const par = upper.slice(1).map((x, i) => parallelsAt(upper[i], lower[i], x, lower[i + 1])), bad = iv.map((b, i) => (clash(b) ? i : -1)).filter(i => i >= 0), places = par.map((p, i) => (p ? i : -1)).filter(i => i >= 0);
    if (kind === 'p') { if (bad.length || places.length !== (+ref ? 1 : 0) || (+ref && par[places[0]] !== +ref)) return null; return Object.assign(base, { ask: 'parallel', size: +ref, pair: +ref ? [places[0], places[0] + 1] : null, right: [+ref ? places[0] : 'none'] }); }
    if (bad.length !== 1 || places.length || iv[bad[0]].num !== +ref || bad[0] === 0) return null;
    return Object.assign(base, { ask: 'clash', pair: [bad[0], bad[0]], right: [bad[0]] });
  });
}
export const lineHints = q => (q.ask === 'parallel' ? ['Write the interval between the parts under each number, inside one octave. Only fifths and octaves matter here.', 'The intervals are ' + q.iv.map(b => b.num).join(' ') + '. Where does a 5 follow a 5, or an 8 an 8?', 'Both parts have to move, and the same way. If no 5 or 8 comes twice running, there are none.']
  : ['Name the interval between the parts at each number. Thirds, fifths, sixths and octaves agree.', 'The intervals are ' + q.iv.map(b => b.num).join(' ') + '. Which one is a 2, a 4 or a 7?', 'Hear it: listen to each pair. One of them wants to move on.']);
export const lineWhy = q => (q.ask === 'parallel' ? (q.pair ? 'From ' + (q.pair[0] + 1) + ' to ' + (q.pair[1] + 1) + ' both parts go the same way and stay ' + (q.size === 5 ? 'a fifth' : 'an octave') + ' apart. For a moment they sound like one part, which is why composers who want two lines avoid it, and why a power chord or a doubled riff uses it on purpose.' : 'The intervals are ' + q.iv.map(b => b.num).join(' ') + ': no fifth or octave moves on to another in the same direction.')
  : 'Number ' + (q.pair[0] + 1) + ' has a ' + { 2: 'second', 4: 'fourth', 7: 'seventh' }[q.iv[q.pair[0]].num] + ' between the parts; the others agree. A clash isn’t a mistake: on a weak beat, or with a step out of it, it is what moves the music on.');

/* ---------- motif detective ---------- */
export const MOTIF_LEVELS = [
  { tier: 1, name: 'Moved, turned, reversed', text: 'The same idea on another note, upside down, or backwards.' },
  { tier: 2, name: 'Longer, shorter, new notes', text: 'The lengths change, or only the rhythm is kept.' },
  { tier: 3, name: 'Decorated or cut', text: 'Notes added between the old ones, or only the start left.' },
  { tier: 4, name: 'Two at once', text: 'Turned upside down and twice as fast, moved and stretched.' },
  { tier: 5, name: 'Find it', text: 'The idea comes back somewhere in the next bars. Which bar, and how?' }
];
const T_MOTIF = { moved: 1, inverted: 1, backwards: 1, longer: 2, shorter: 2, rhythm: 2, decorated: 3, cut: 3 };
const TWO = ['moved+longer', 'moved+shorter', 'inverted+longer', 'inverted+shorter'];
export function motifItems() {
  const cap = t => t[0].toUpperCase() + t.slice(1), n = k => CHANGES[k].name.toLowerCase();
  return Object.keys(T_MOTIF).map(k => ({ id: 'x:' + k, label: CHANGES[k].name + ' (' + CHANGES[k].small + ')', tier: T_MOTIF[k] }))
    .concat(TWO.map(k => ({ id: 'y:' + k, label: cap(k.split('+').map(n).join(' and ')), tier: 4 })), ['moved', 'inverted', 'backwards', 'rhythm'].map(k => ({ id: 'f:' + k, label: 'Find it ' + n(k), tier: 5 })));
}
export const motifChoices = tier => Object.keys(T_MOTIF).filter(k => T_MOTIF[k] <= tier);
const RHY = [[1, 0.5, 0.5, 2], [1.5, 0.5, 2], [0.5, 0.5, 1, 2], [1, 1, 0.5, 0.5, 1], [0.5, 1, 0.5, 2], [1.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 2]];
/* an idea of one bar in a key: steps with a leap in it, not the same read from either end */
export function ideaIn(r, key, rhythm = pick(r, RHY), at = 0) {
  const alt = keyAlters(key.fifths);
  return retry(60, () => {
    let step = 31 + Math.floor(r() * 5), s = at; const ds = [];
    const notes = rhythm.map((len, i) => { if (i) { const d = pick(r, [1, 1, -1, -1, 2, -2, 3, -3, 4]); ds.push(d); step += d; } const n = Object.assign(fromStep(step, alt[mod(step, 7)]), { s, e: s + len }); s += len; return n; });
    const st = notes.map(stepOf);
    if (Math.min(...st) < 28 || Math.max(...st) > 38 || !ds.some(d => Math.abs(d) > 1) || ds.every(d => d > 0) || new Set(ds).size < 2) return null;
    return notes;
  });
}
const shiftTo = (notes, s) => { const d = s - notes[0].s; return notes.map(n => Object.assign({}, n, { s: n.s + d, e: n.e + d })); };
const fits = notes => notes && notes.every(n => stepOf(n) >= 26 && stepOf(n) <= 40 && Math.abs(n.alter) < 2);
function changed(r, idea, how, key) {
  const alt = keyAlters(key.fifths), by = pick(r, [1, -1, 2, -2, 3]);
  if (how === 'rhythm') { const other = ideaIn(r, key, idea.map(n => n.e - n.s)); return other && shiftTo(other, idea[0].s); }
  if (how === 'decorated') { // each longer note split with a step beside it
    const out = []; idea.forEach((n, i) => { const len = n.e - n.s, nx = idea[i + 1]; if (len >= 1 && nx) { const half = len / 2, st = stepOf(n) + (stepOf(nx) >= stepOf(n) ? 1 : -1); out.push(Object.assign({}, n, { e: n.s + half }), Object.assign(fromStep(st, alt[mod(st, 7)]), { s: n.s + half, e: n.e })); } else out.push(Object.assign({}, n)); });
    return out.length > idea.length ? change(out, 'moved', alt, r() < 0.5 ? 0 : by) : null;
  }
  if (how === 'cut') { const x = change(idea, 'cut', alt); const y = change(x, 'moved', alt, by); y[y.length - 1].e = idea[idea.length - 1].e; return y; }
  if (how === 'inverted' && r() < 0.4) return change(change(idea, 'inverted', alt), 'moved', alt, by);
  return change(idea, how, alt, by);
}
/* { key, idea, other, bars, ask: 'change' | 'two' | 'find', right: [answers], change } with idea in bar 1 */
export function motifCard(id, r = Math.random) {
  const kind = id[0], ref = id.slice(2);
  return retry(400, () => {
    const key = keyWith(Math.floor(r() * 5) - 2), idea = ideaIn(r, key);
    if (!idea) return null;
    const how = ref.split('+'); let other = idea;
    for (const k of how) { other = changed(r, other, k, key); if (!other) return null; }
    if (kind === 'f') {
      const bar = 2 + Math.floor(r() * 3), line = idea.slice();
      for (let b = 2; b <= 4; b++) {
        if (b === bar) { line.push(...shiftTo(other, (b - 1) * 4)); continue; }
        const fill = retry(80, () => { const x = ideaIn(r, key, pick(r, RHY.filter(h => h.join() !== idea.map(n => n.e - n.s).join()))); return x && !changeOf(idea, x) ? x : null; });
        if (!fill) return null; line.push(...shiftTo(fill, (b - 1) * 4));
      }
      const back = line.filter(n => n.s >= (bar - 1) * 4 - 1e-6 && n.s < bar * 4 - 1e-6), c = changeOf(idea, back);
      if (!fits(line) || !c || c.how.join() !== ref || line.some((n, i) => i && Math.abs(stepOf(n) - stepOf(line[i - 1])) > 7)) return null;
      return { id, key, keyId: keyId(key), idea, other: back, line, bars: 4, ask: 'find', right: [bar, ref], change: c };
    }
    other = shiftTo(other, 4);
    const c = changeOf(idea, other), end = other[other.length - 1].e;
    if (!fits(other) || !c || c.how.join('+') !== ref || (ref !== 'backwards' && changeOf(idea, other).how[0] === 'backwards')) return null;
    // turned round it must not also read as moved or upside down
    if (ref === 'backwards' && idea.map(n => n.e - n.s).join() === idea.map(n => n.e - n.s).reverse().join() && r() < 0.5) return null;
    return { id, key, keyId: keyId(key), idea, other, line: idea.concat(other), bars: Math.ceil(end / 4 - 1e-6), ask: kind === 'y' ? 'two' : 'change', right: how, change: c };
  });
}

/* ---------- phrase map ---------- */
export const PHRASE_LEVELS = [
  { tier: 1, name: 'Where it breathes', text: 'Find the bar where the first phrase ends: a long note, a rest, a place to breathe.' },
  { tier: 2, name: 'Letter the phrases', text: 'Four short phrases. The same music gets the same letter.' },
  { tier: 3, name: 'Letters, with changes', text: 'A phrase that comes back with a new ending or a few new notes keeps its letter.' },
  { tier: 4, name: 'Question or sentence', text: 'Two ways to build eight bars, and halves that don’t match.' }
];
const FORMS = ['aaba', 'abab', 'abac', 'aabb', 'abca', 'aabc'];
export const BUILDS = {
  period: { name: 'Question and answer', small: 'a period', text: 'both halves start the same; the first stops open, the second comes home' },
  sentence: { name: 'Sentence', small: 'idea, idea, run', text: 'a short idea, the idea again (often moved), then twice that length running to the end' },
  contrast: { name: 'Two different halves', small: 'a then b', text: 'the second half starts with new music' }
};
export function phraseItems() {
  return [2, 3, 4, 5].map(b => ({ id: 'e:' + b, label: 'A phrase of ' + b + ' bars', tier: 1 })).concat(FORMS.map(f => ({ id: 'f:' + f, label: 'The form ' + f, tier: 2 })), FORMS.map(f => ({ id: 'v:' + f, label: 'The form ' + f + ', changed on return', tier: 3 })), Object.keys(BUILDS).map(b => ({ id: 'b:' + b, label: BUILDS[b].name, tier: 4 })));
}
const HEADS = [[1, 1, 1, 1], [1.5, 0.5, 1, 1], [1, 0.5, 0.5, 1, 1], [0.5, 0.5, 1, 1, 1], [1.5, 0.5, 1.5, 0.5], [1, 1, 0.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 1, 1]];
const TAILS = [[1, 3], [2, 2], [1, 1, 2], [0.5, 0.5, 3], [1.5, 0.5, 2]];
/* a line of degrees over bars of rhythm, ending on a degree; steps of the scale from the tonic */
function run(r, rhythms, from, end) {
  return retry(200, () => {
    const n = rhythms.reduce((a, b) => a + b.length, 0), d = [from];
    while (d.length < n) d.push(d[d.length - 1] + pick(r, [1, -1, 1, -1, 1, -1, 2, -2, 0]));
    const off = d[n - 1] - end; if (Math.abs(off) > 1) return null; d[n - 1] = end;
    if (Math.max(...d) > 7 || Math.min(...d) < -3 || d.some((x, i) => i > 1 && x === d[i - 1] && x === d[i - 2])) return null;
    let i = 0; return rhythms.map(b => b.map(len => ({ d: d[i++], len })));
  });
}
const asLine = (bars, key) => { const alt = keyAlters(key.fifths), base = stepOf(degreeNote(key, 0, 4)), home = base > 32 ? base - 7 : base < 28 ? base + 7 : base; let s = 0; return bars.flat().map(({ d, len }) => { const n = Object.assign(fromStep(home + d, alt[mod(home + d, 7)]), { s, e: s + len }); s += len; return n; }); };
/* { key, line, bars, ask: 'end' | 'form' | 'build', right, parts: [[from bar, to bar, letter]] } */
export function phraseCard(id, r = Math.random) {
  const kind = id[0], ref = id.slice(2), key = keyWith(Math.floor(r() * 7) - 3), head = () => pick(r, HEADS), tail = () => pick(r, kind === 'e' ? TAILS.filter(t => t[0] < 2) : TAILS), open = () => pick(r, [1, 4, 6]);
  const made = retry(200, () => {
    if (kind === 'e') {
      const n = +ref, a = run(r, Array.from({ length: n - 1 }, head).concat([tail()]), pick(r, [0, 2, 4]), open()), m = 8 - n, b = a && run(r, Array.from({ length: m - 1 }, head).concat([tail()]), pick(r, [0, 2, 4]), 0);
      return b && { bars: a.concat(b), ask: 'end', right: n, parts: [[0, n], [n, 8]] };
    }
    if (kind === 'b') {
      const x = [head(), head()], idea = run(r, x, pick(r, [0, 2, 4]), pick(r, [1, 2, 3, 4]));
      if (!idea) return null;
      const joins = (a, rhythms, end) => run(r, rhythms, Math.max(-1, Math.min(5, a + pick(r, [1, -1]))), end), at = b => b[b.length - 1][b[b.length - 1].length - 1].d;
      if (ref === 'period') { const q = joins(at(idea), [head(), tail()], open()), z = q && joins(at(idea), [head(), tail()], 0); return z && { bars: [].concat(idea, q, idea, z), ask: 'build', right: ref, parts: [[0, 4], [4, 8]] }; }
      if (ref === 'sentence') { const by = pick(r, [1, -1, 2]), two = idea.map(b => b.map(n => ({ d: n.d + by, len: n.len }))), f = [0.5, 0.5, 0.5, 0.5, 1, 1], z = joins(at(two), [f, pick(r, [f, [1, 0.5, 0.5, 1, 1]]), head(), tail()], 0); return z && Math.max(...two.flat().map(n => n.d)) <= 7 ? { bars: [].concat(idea, two, z), ask: 'build', right: ref, parts: [[0, 2], [2, 4], [4, 8]] } : null; }
      const q = joins(at(idea), [head(), tail()], open()), h2 = pick(r, HEADS.filter(h => h.join() !== x[0].join())), z = q && run(r, [h2, head(), head(), tail()], pick(r, [0, 2, 4, 5].filter(d => Math.abs(d - idea[0][0].d) > 1)), 0);
      return z && { bars: [].concat(idea, q, z), ask: 'build', right: ref, parts: [[0, 4], [4, 8]] };
    }
    // four phrases of two bars: each letter has its own rhythm and shape
    const by = {}, used = [], out = []; let ok = true;
    [...ref].forEach((c, i) => {
      if (!by[c]) { const h = pick(r, HEADS.filter(x => !used.includes(x.join()))), from = pick(r, [0, 2, 4, 5]); used.push(h.join()); by[c] = run(r, [h, tail()], from, i === 3 ? 0 : pick(r, [0, 1, 2, 4])); if (!by[c]) { ok = false; return; } out.push(by[c]); return; }
      let p = by[c];
      if (kind === 'v') { // back with another ending, or a step decorated
        const t = run(r, [tail()], p[1][0].d, i === 3 ? 0 : pick(r, [0, 1, 2, 4]).valueOf());
        if (!t || JSON.stringify(t[0]) === JSON.stringify(p[1])) { ok = false; return; }
        p = [p[0], t[0]];
      }
      out.push(p);
    });
    const firsts = Object.values(by).map(p => p[0].map(n => n.d - p[0][0].d).join());
    return ok && new Set(firsts).size === firsts.length ? { bars: out.flat(), ask: 'form', right: ref, parts: [0, 1, 2, 3].map(i => [i * 2, i * 2 + 2, ref[i]]) } : null;
  });
  return made && Object.assign(made, { id, key, keyId: keyId(key), line: asLine(made.bars, key), bars: 8, options: made.ask === 'form' ? shuffle(r, FORMS.filter(f => f !== ref)).slice(0, 3).concat(ref).sort() : null });
}
export const phraseHints = q => (q.ask === 'end' ? ['Sing it. Where would you take a breath?', 'Look for the first long note at the end of a bar, with the music setting off again after it.', 'A phrase often ends on a note that lasts two beats or more. Bar ' + (q.right + 1) + ' starts something new.']
  : q.ask === 'form' ? ['Cut it into four pieces of two bars. Compare only how each piece starts: rhythm and shape.', 'Bars 1 and 2 are a. Bars 3 and 4 start ' + (q.right[1] === 'a' ? 'the same way, so a again.' : 'in another way, so b.'), 'Bars 5 and 6 are ' + q.right[2] + '. What do the last two bars start like?']
    : ['Compare bar 5 with bar 1, then bar 3 with bar 1.', q.right === 'period' ? 'Bar 5 starts as bar 1 does. How does each half end?' : q.right === 'sentence' ? 'Bar 3 has the rhythm of bar 1. What happens to the idea after bar 4?' : 'Bar 5 is not like bar 1, and bar 3 isn’t either.', q.right === 'period' ? 'The first half stops on a note that waits, the second on the home note.' : q.right === 'sentence' ? 'Two bars, the same two bars again on other notes, then four bars that run without stopping.' : 'Each half has its own idea.']);
export const phraseWhy = q => (q.ask === 'end' ? 'The first phrase ends in bar ' + q.right + ', on its long note; bar ' + (q.right + 1) + ' sets off again.'
  : q.ask === 'form' ? 'The form is ' + q.right + ': ' + [...q.right].map((c, i) => 'bars ' + (i * 2 + 1) + ' and ' + (i * 2 + 2) + ' ' + c).join(', ') + (q.id[0] === 'v' ? '. Where a letter comes back its ending is new, but the start tells you what it is.' : '.')
    : 'It is ' + { period: 'a question and an answer (a period)', sentence: 'a sentence', contrast: 'made of two different halves' }[q.right] + ': ' + BUILDS[q.right].text + '.');

/* ---------- without a key ---------- */
export const NOKEY_LEVELS = [
  { tier: 1, name: 'Count half steps', text: 'No key, no letters to trust: how many half steps from one note to the next?' },
  { tier: 2, name: 'A cell, moved or turned', text: 'Four notes come back on another note, upside down, or not at all.' },
  { tier: 3, name: 'Backwards too', text: 'The same, with the cell read from its end.' },
  { tier: 4, name: 'Eleven of twelve', text: 'A twelve-note row uses each note once. One is missing here: which?' },
  { tier: 5, name: 'Row forms', text: 'All twelve notes, and the row again: moved, upside down, backwards or both.' }
];
/* the usual spelling of each pitch class where there is no key */
export const FREE = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
export const freeNote = midi => { const [L, a] = FREE[mod(midi, 12)]; const oct = Math.floor((midi - a) / 12) - 1; return { L, alter: a, oct, midi: midiOf(L, a, oct) }; };
export function nokeyItems() {
  return Array.from({ length: 11 }, (_, i) => ({ id: 'h:' + (i + 1), label: (i + 1) + (i ? ' half steps' : ' half step'), tier: 1 }))
    .concat(['P', 'I', 'X'].map(f => ({ id: 'c:' + f, label: f === 'X' ? 'A cell that only looks alike' : 'A cell ' + ROW_FORMS[f].name.toLowerCase(), tier: 2 })), ['R', 'RI'].map(f => ({ id: 'c:' + f, label: 'A cell ' + ROW_FORMS[f].small, tier: 3 })),
      [{ id: 'm:w', label: 'The missing note, a natural', tier: 4 }, { id: 'm:b', label: 'The missing note, a sharp or flat', tier: 4 }], ['P', 'I', 'R', 'RI'].map(f => ({ id: 'r:' + f, label: 'A row ' + ROW_FORMS[f].small, tier: 5 })));
}
/* pitches for a line of pitch classes, moving by less than an octave and staying on the staff */
const place = (r, pcs, lo = 60, hi = 79) => { const out = []; pcs.forEach(p => { const o = [60, 72, 48].map(b => b + p).filter(m => m >= lo && m <= hi); out.push(out.length ? o.reduce((a, m) => (Math.abs(m - out[out.length - 1]) < Math.abs(a - out[out.length - 1]) ? m : a)) : pick(r, o)); }); return out; };
const quarters = (midis, at = 0) => midis.map((m, i) => Object.assign(freeNote(m), { s: at + i, e: at + i + 1 }));
/* { a, b (notes), pcsA, pcsB, ask: 'half' | 'form' | 'missing', right } */
export function nokeyCard(id, r = Math.random) {
  const kind = id[0], ref = id.slice(2);
  if (kind === 'h') return retry(50, () => { const m = 60 + Math.floor(r() * 18), up = r() < 0.6, x = m + (up ? 1 : -1) * +ref; if (x < 57 || x > 81) return null; const n = [freeNote(m), freeNote(x)]; return { id, ask: 'half', right: +ref, a: n.map((q, i) => Object.assign(q, { s: i * 2, e: i * 2 + 2 })), b: [], bars: 1 }; });
  const all = shuffle(r, Array.from({ length: 12 }, (_, i) => i));
  if (kind === 'm') { const black = [1, 3, 6, 8, 10], gone = pick(r, ref === 'b' ? black : [0, 2, 4, 5, 7, 9, 11]), row = all.filter(p => p !== gone); return { id, ask: 'missing', right: gone, a: quarters(place(r, row)), b: [], pcsA: row, bars: 3 }; }
  const n = kind === 'c' ? 4 : 12;
  return retry(500, () => {
    const a = shuffle(r, all).slice(0, n), start = Math.floor(r() * 12);
    if (a.some((p, i) => i && [0].includes(mod(p - a[i - 1], 12)))) return null;
    let b;
    if (ref === 'X') { b = makeForm(a, pick(r, ['P', 'I']), start); const k = 1 + Math.floor(r() * 3); b[k] = mod(b[k] + pick(r, [1, -1]), 12); if (new Set(b).size < 4) return null; } else b = makeForm(a, ref, start);
    if (a[0] === b[0] && ref === 'P') return null;
    const f = formsOf(a, b);
    if (ref === 'X' ? f.length : f.join() !== ref) return null;
    const x = place(r, a), y = place(r, b);
    if (n === 4 && ref !== 'X' && (ref === 'P' || ref === 'I')) { // a short cell keeps its real leaps, so the eye can follow it
      const sgn = ref === 'P' ? 1 : -1; for (let i = 1; i < 4; i++) y[i] = y[i - 1] + sgn * (x[i] - x[i - 1]);
      if (Math.min(...y) < 57 || Math.max(...y) > 82) return null;
    }
    return { id, ask: 'form', right: ref, a: quarters(x), b: quarters(y, n), pcsA: a, pcsB: b, bars: n / 2 };
  });
}
export const HALF_HINT = q => { const [a, b] = q.a.map(n => n.midi), up = b > a; return ['Go one fret or key at a time from the first note, and count each one after it.', 'It goes ' + (up ? 'up' : 'down') + '. ' + (Math.abs(b - a) > 6 ? 'Count from the octave instead: that is 12.' : 'E to F and B to C are half steps; every other pair of white keys is two.'), 'As letters it looks like ' + ['', 'a second', 'a second', 'a third', 'a third', 'a fourth', 'a fourth or fifth', 'a fifth', 'a sixth', 'a sixth', 'a seventh', 'a seventh'][Math.abs(b - a)] + ', which leaves two sizes to choose from.']; };
