/* World Woodshed — the Composing quizzes: seeing on paper what a composer did. Three of them, on written notes, not by ear:
     ivnames   Interval names: how far apart two written notes are (the number first, then its quality), and the other way,
               writing the note a minor sixth above this one
     chordread Chords as composers write them: broken up, spread over two staves, turned over, with a note left out
     notejob   What is this note doing? A line over chords with one note marked: chord tone, passing note, suspension…
   Plain functions that make a question from an item id and a random source (test/composing.test.js); the answers and the
   words come from src/analysis.js, the same as in Guided score study. Notes are { L, alter, oct, midi } (src/score.js). */
import { midiOf, noteName, stepOf } from '../score.js';
import { intervalOf, sizeOf, NUMBER, QUALITY, CHORDS, JOBS, chordsOf, jobOf } from '../analysis.js';

const mod = (a, n) => ((a % n) + n) % n;
const pick = (r, a) => a[Math.floor(r() * a.length)];
export const mk = (L, alter, oct) => ({ L, alter, oct, midi: midiOf(L, alter, oct) });
export const fromStep = (step, alter = 0) => mk(mod(step, 7), alter, Math.floor(step / 7));
/* the note an interval above (dir 1) or below (−1) another */
export function moveBy(n, q, num, dir = 1) {
  const step = stepOf(n) + dir * (num - 1), t = fromStep(step);
  return mk(t.L, n.midi + dir * sizeOf(q, num) - t.midi, t.oct);
}
/* the notes a staff is asked about: E3–C6 on the treble, C2–E4 on the bass (at written pitch, not the guitar's octave) */
const RANGE = { treble: [26, 41], bass: [16, 30] };

/* ---------- interval names ---------- */
const WHITE = ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'];
const nameOf = id => (QUALITY[id[0]] + ' ' + NUMBER[+id.slice(1)]);
export const IV_LEVELS = [
  { tier: 1, name: 'The number', text: 'Count the letters, both notes included. No sharps or flats yet.' },
  { tier: 2, name: 'Number and quality', text: 'White keys only: major, minor or perfect.' },
  { tier: 3, name: 'Sharps and flats', text: 'The number still comes from the letters alone.' },
  { tier: 4, name: 'Bass clef and wider', text: 'Both clefs, and past the octave: ninths, tenths and twelfths.' },
  { tier: 5, name: 'Augmented and diminished', text: 'Spelling matters: C to F♯ is a fourth, C to G♭ a fifth.' },
  { tier: 6, name: 'Write it', text: 'You get a note and an interval and find the other note.' }
];
const WIDE = ['m9', 'M9', 'm10', 'M10', 'P11', 'P12'], ODD = ['A4', 'd5', 'A2', 'A5', 'd7', 'A6', 'd4', 'A1'];
export function intervalItems() {
  const out = [];
  [2, 3, 4, 5, 6, 7, 8].forEach(n => out.push({ id: 'n:' + n, label: 'Count a ' + NUMBER[n], tier: 1 }));
  WHITE.forEach(i => out.push({ id: 'w:' + i, label: nameOf(i) + ' on the white keys', tier: 2 }));
  WHITE.forEach(i => out.push({ id: 'a:' + i, label: nameOf(i) + ' with sharps or flats', tier: 3 }));
  WHITE.forEach(i => out.push({ id: 'b:' + i, label: nameOf(i) + ' in the bass clef', tier: 4 }));
  WIDE.forEach(i => out.push({ id: 'b:' + i, label: nameOf(i), tier: 4 }));
  ODD.forEach(i => out.push({ id: 'o:' + i, label: nameOf(i), tier: 5 }));
  WHITE.concat('A4', 'd5').forEach(i => out.push({ id: 'r:' + i, label: 'Write a ' + nameOf(i), tier: 6 }));
  return out;
}
/* A question: { id, notes: [first, second], stacked (one above the other, or one after the other), clef, iv, ask: 'number' |
   'name' | 'write', given, dir } */
export function intervalCard(id, r = Math.random) {
  const kind = id[0], ref = id.slice(2), ask = kind === 'n' ? 'number' : kind === 'r' ? 'write' : 'name';
  const num = kind === 'n' ? +ref : +ref.slice(1);
  for (let tries = 0; tries < 400; tries++) {
    const clef = kind === 'b' ? (num > 8 ? pick(r, ['treble', 'bass']) : 'bass') : kind === 'n' || kind === 'w' ? 'treble' : pick(r, ['treble', 'treble', 'bass']);
    const [lo, hi] = RANGE[clef], low = lo + Math.floor(r() * (hi - lo - num + 2));
    const signs = kind === 'n' || kind === 'w' ? [0] : [-1, 0, 0, 1], a = fromStep(low, pick(r, signs));
    let b;
    if (kind === 'n') b = fromStep(low + num - 1);
    else b = moveBy(a, ref[0], num);
    if (Math.abs(b.alter) > 1 || (kind === 'w' && b.alter)) continue;
    if (kind === 'a' && !a.alter && !b.alter) continue;
    if (![a, b].every(plain)) continue;
    const iv = intervalOf(a, b);
    if (kind === 'n' && !iv.q) continue;
    const up = r() < 0.65;
    if (ask === 'write') return { id, ask, clef, iv, given: up ? a : b, want: up ? b : a, dir: up ? 1 : -1, notes: [a, b], stacked: false };
    return { id, ask, clef, iv, notes: up ? [a, b] : [b, a], stacked: r() < 0.5 && num > 1 };
  }
  return null;
}

/* ---------- chords as composers write them ---------- */
export const LAYOUTS = {
  block: 'All at once', open: 'Spread out, notes doubled', broken: 'One note at a time', alberti: 'Left hand rocking', grand: 'Over both staves', missing: 'A note left out'
};
export const CH_LEVELS = [
  { tier: 1, name: 'Spread out', text: 'Major and minor, the notes spread and doubled. Put them back in thirds.' },
  { tier: 2, name: 'Broken up', text: 'The same chords one note at a time, as an accompaniment.' },
  { tier: 3, name: 'Both staves', text: 'The bass below, the rest above, and the bass may not be the root.' },
  { tier: 4, name: 'Sevenths', text: 'Four-note chords, and diminished ones, in every layout.' },
  { tier: 5, name: 'A note left out', text: 'The 5th is missing: work it out from the 3rd and the 7th.' }
];
export function chordItems() {
  const out = [], add = (lay, q, tier) => out.push({ id: lay + ':' + q, label: CHORDS[q].name + ', ' + LAYOUTS[lay].toLowerCase(), tier });
  ['maj', 'min'].forEach(q => { add('block', q, 1); add('open', q, 1); add('broken', q, 2); add('alberti', q, 2); add('grand', q, 3); });
  ['dim', '7', 'm7', 'maj7', 'm7b5', 'dim7'].forEach(q => { add('open', q, 4); add('broken', q, 4); add('grand', q, 4); });
  ['7', 'm7', 'maj7'].forEach(q => add('missing', q, 5));
  return out;
}
/* roots written with at most one sharp or flat, whose chord needs no double sign and no E♯, B♯, C♭ or F♭ */
export function chordTones(root, q) { return [root].concat(CHORDS[q].t.map((t, i) => { const s = fromStep(stepOf(root) + (i + 1) * 2); return mk(s.L, root.midi + t - s.midi, s.oct); })); }
// at most one sign, and no E♯, B♯, C♭ or F♭
const plain = n => Math.abs(n.alter) <= 1 && !(n.alter && [0, 4, 5, 11].includes(mod(n.midi, 12)));
export function rootsFor(q) {
  const out = [];
  for (let L = 0; L < 7; L++) [-1, 0, 1].forEach(a => { const n = mk(L, a, 3); if (plain(n) && chordTones(n, q).every(plain)) out.push(n); });
  return out;
}
/* a tone placed at or above a midi number */
const above = (n, midi) => { let o = mk(n.L, n.alter, 0); while (o.midi < midi) o = mk(o.L, o.alter, o.oct + 1); return o; };
/* A question: { id, treble: [bar of { notes, q }], bass: …, notes (all of them), chord (its reading), askBass } */
export function chordCard(id, r = Math.random) {
  const [lay, q] = id.split(':'), root = pick(r, rootsFor(q)), tones = chordTones(root, q), n = tones.length;
  const up = (from, list) => { let m = from; return list.map(t => { const x = above(t, m); m = x.midi + 1; return x; }); };
  const inv = lay === 'block' || lay === 'open' ? 0 : lay === 'grand' ? Math.floor(r() * n) : lay === 'missing' ? 0 : Math.floor(r() * 3);
  let treble = null, bass = null;
  const one = notes => [{ notes, q: 4 }], each = notes => notes.map(x => ({ notes: [x], q: 4 / notes.length }));
  if (lay === 'block') treble = one(up(60, tones));
  else if (lay === 'open') treble = one(up(57, n === 3 ? [tones[0], tones[2], tones[1], tones[0]] : [tones[0], tones[2], tones[3], tones[1]]).filter(x => x.midi <= 84));
  else if (lay === 'broken') { const seq = up(58, tones.map((_, i) => tones[(i + inv) % n])); treble = each(n === 3 ? seq.concat(above(tones[inv % n], seq[2].midi + 1), seq[2], seq[1], seq[0], seq[1]) : seq.concat(seq.slice().reverse())); }
  else if (lay === 'alberti') { const [a, b, c] = up(43, tones.map((_, i) => tones[(i + inv) % n])); bass = each([a, c, b, c, a, c, b, c]); treble = [{ notes: [above(pick(r, tones), 67)], q: 4 }]; }
  else if (lay === 'grand') { const low = above(tones[inv], 40), rest = tones.filter((_, i) => n === 3 || i !== inv); bass = one([low]); treble = one(up(60 + Math.floor(r() * 5), rest.slice(1).concat(rest[0]))); }
  else { const keep = [tones[1], tones[3], tones[0]]; bass = one([above(tones[0], 40)]); treble = one(up(60 + Math.floor(r() * 5), r() < 0.5 ? keep.slice(0, 2) : keep)); }
  const notes = [].concat(treble || [], bass || []).flatMap(x => x.notes), all = chordsOf(notes);
  const chord = all.find(c => c.q === q && c.root.L === root.L && c.root.alter === root.alter);
  return { id, treble, bass, notes, chord, accept: all, askBass: ['grand', 'missing'].includes(lay) || inv > 0 };
}

/* ---------- what is this note doing? ---------- */
export const JOB_LEVELS = [
  { tier: 1, name: 'Chord tone or not', text: 'Chord tones, passing notes and neighbours, with the chord named above.' },
  { tier: 2, name: 'Held over and early', text: 'Suspensions and anticipations too.' },
  { tier: 3, name: 'Leaps', text: 'Appoggiaturas and escape notes: one side of the note is a leap.' },
  { tier: 4, name: 'No chord names', text: 'All of them again: read the chord from the left hand yourself.' }
];
const JOB_TIER = { chord: 1, passing: 1, neighbour: 1, suspension: 2, anticipation: 2, appoggiatura: 3, escape: 3 };
export const jobItems = () => Object.keys(JOBS).map(j => ({ id: 'j:' + j, label: JOBS[j].name, tier: JOB_TIER[j] })).concat(Object.keys(JOBS).map(j => ({ id: 'h:' + j, label: JOBS[j].name + ', no chord names', tier: 4 })));
/* the kinds to choose from at a level */
export const jobChoices = tier => Object.keys(JOBS).filter(j => JOB_TIER[j] <= tier);

const KEYS_MAJ = ['C', 'G', 'D', 'F', 'Bb', 'Eb', 'A'];
const TONIC = { C: [0, 0], G: [4, 0], D: [1, 0], F: [3, 0], Bb: [6, -1], Eb: [2, -1], A: [5, 0] };
const FIFTHS = { C: 0, G: 1, D: 2, F: -1, Bb: -2, Eb: -3, A: 3 };
const SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
const signIn = (key, L) => { const f = FIFTHS[key]; return f > 0 && SHARPS.slice(0, f).includes(L) ? 1 : f < 0 && FLATS.slice(0, -f).includes(L) ? -1 : 0; };
/* A two-bar phrase in 4/4 made round the marked note: two chords, a line of quarters and eighths, all in one key. Tries
   until the marked note reads as the kind asked for. { id, key, line: [note with s, e], chords: [{ s, e, tones, sym, pcs }],
   mark (its index), job (jobOf's answer), named } */
export function jobCard(id, r = Math.random) {
  const named = id[0] === 'j', job = id.slice(2), PROG = [[0, 3], [0, 4], [3, 0], [4, 0], [5, 3], [1, 4], [0, 5], [3, 4]];
  for (let tries = 0; tries < 600; tries++) {
    const key = pick(r, KEYS_MAJ), tonic = mk(TONIC[key][0], TONIC[key][1], 4), base = stepOf(tonic);
    const at = d => { const s = base + d, L = mod(s, 7); return fromStep(s, signIn(key, L)); };
    const chords = pick(r, PROG).map((deg, i) => {
      const tones = [0, 2, 4].map(k => at(deg + k)), q = Object.keys(CHORDS).find(c => CHORDS[c].t.length === 2 && CHORDS[c].t.every((t, j) => mod(tones[j + 1].midi - tones[0].midi, 12) === t));
      return { s: i * 4, e: i * 4 + 4, deg, tones, pcs: tones.map(t => mod(t.midi, 12)), sym: noteName(tones[0]) + CHORDS[q].sym };
    });
    const inside = (d, c) => c.pcs.includes(mod(at(d).midi, 12)), near = (d, c) => { for (let k = 0; k < 4; k++) for (const s of r() < 0.5 ? [k, -k] : [-k, k]) if (inside(d + s, c)) return d + s; return d; };
    const [a, b] = chords, up = r() < 0.5 ? 1 : -1, start = near(2 + Math.floor(r() * 5), a);
    // [degree, length] around the marked note, m its place in the list
    let seq, m;
    if (job === 'chord') { const x = near(start + 2 * up, a), y = near(x + up, a); seq = [[start, 1], [x, 1], [y, 1], [near(y - 2 * up, a), 1], [near(y, b), 2], [near(y + up, b), 2]]; m = pick(r, [1, 2, 4]); }
    else if (job === 'passing') { if (!inside(start + 2 * up, a)) continue; seq = [[start, 1.5], [start + up, 0.5], [start + 2 * up, 2], [near(start + up, b), 2], [near(start, b), 2]]; m = 1; }
    else if (job === 'neighbour') { seq = [[start, 1], [start + up, 0.5], [start, 0.5], [near(start + 2 * up, a), 2], [near(start, b), 4]]; m = 1; }
    else if (job === 'suspension') { const t = near(start, a); if (inside(t, b) || !inside(t - 1, b)) continue; seq = [[near(t - 2, a), 1], [near(t + 2, a), 1], [t, 3], [t - 1, 1], [near(t - 3, b), 2]]; m = 2; }
    else if (job === 'anticipation') { const t = near(start, b); if (inside(t, a)) continue; seq = [[near(t + 2, a), 2], [near(t + up, a), 1.5], [t, 0.5], [t, 2], [near(t + 2, b), 2]]; m = 2; }
    else if (job === 'appoggiatura') { const t = near(start, b), lean = t + up; if (inside(lean, b)) continue; const from = near(lean - 3 * up, a); if ((lean - from) * up < 2) continue; seq = [[near(from - up, a), 2], [from, 2], [lean, 1], [t, 1], [near(t - 2 * up, b), 2]]; m = 2; }
    else { const e = start + up; if (inside(e, a)) continue; seq = [[near(start - 2, a), 1], [start, 1.5], [e, 0.5], [near(e - 3 * up, a), 1], [near(start, b), 4]]; m = 2; }
    let t = 0;
    const line = seq.map(([d, len]) => { const n = Object.assign(at(d), { s: t, e: t + len }); t += len; return n; });
    if (Math.abs(t - 8) > 1e-6 || line.some(n => stepOf(n) < 28 || stepOf(n) > 40)) continue;
    const got = jobOf(line, m, chords, x => Math.abs(x - Math.round(x)) < 1e-6);
    if (!got || got.job !== job) continue;
    return { id, key, line, chords, mark: m, job: got, named };
  }
  return null;
}
