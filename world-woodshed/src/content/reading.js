/* World Woodshed — sight-reading's shared pieces: how to read, the notes to know, and how a piece runs
   (its bars in the order they are played, where each note starts, how long it lasts).
   Pure data and functions (no DOM), so they can be tested in Node. What there is to read is written by
   src/content/readgen.js from the switches of src/content/readsetup.js.
   All pitches are WRITTEN MIDI numbers: guitar music is written an octave above where it sounds
   (written middle C, 60, is the C on the A string, 3rd fret, which sounds as MIDI 48).
   Tempo is in beats per minute; in 6/8 the beat is the dotted quarter. */
import { parseTime, durQ } from '../notation.js';

const sum = a => a.reduce((x, y) => x + y, 0);
export const HOW_TO = [
  ['Scan first', 'Before you play, check the key signature, the time signature, the highest and lowest notes and any rhythm you don\'t recognise.'],
  ['Look ahead', 'Keep your eyes a beat or two ahead of where you are playing. The note you are on is already in your hands.'],
  ['Keep going', 'Never stop to fix a wrong note. The beat goes on; land the next one. Rhythm matters more than pitch.'],
  ['Count', 'Count out loud or in your head the whole time, rests included. Tap your foot.'],
  ['Read in shapes', 'See groups: a beamed beat, a scale run, a chord outline, an interval. Read words, not letters.'],
  ['Go slow', 'Choose a tempo where you can read everything without stopping, then speed up 4 bpm at a time.']
];

/* ---------- items for the skill system: every written note from the open low E to the top of the neck ----------
   (a key and a signature are items too, key:<key> and sig:<key>, and so is a setup you read, s:<id>; they are
   named in src/engine.js and wait for no level) */
const NAME = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const midiLabel = m => NAME[m % 12] + (Math.floor(m / 12) - 1);
export function readingItems() {
  const out = [];
  for (let m = 52; m <= 93; m++) out.push({ id: 'n:' + m, label: 'Read ' + midiLabel(m) + ' (written)', tier: 1 });
  return out;
}

/* Onset times of a piece in quarter notes: [{ i (flat index), q (onset), len, midi }] for each attack */
/* A piece's repeats as [[first, last] bar…] (from 0): piece.repeat holds one, piece.repeats (a whole score
   of your own) several, in order and not overlapping */
export const repeatsOf = piece => (Array.isArray(piece.repeats) ? piece.repeats : Array.isArray(piece.repeat) ? [piece.repeat] : []);
/* The bars in the order they are played: each repeat plays its bars twice */
export function playOrder(piece) {
  const n = piece.bars.length, order = [];
  let pos = 0;
  repeatsOf(piece).forEach(r => {
    if (!(Array.isArray(r) && r[0] >= pos && r[1] >= r[0] && r[1] < n)) return;
    for (let b = pos; b <= r[1]; b++) order.push(b);
    for (let b = r[0]; b <= r[1]; b++) order.push(b);
    pos = r[1] + 1;
  });
  for (let b = pos; b < n; b++) order.push(b);
  return order;
}
/* the chord symbol sounding at a place in a bar (piece.chords: [[{ text, at }] per bar]) */
const chordAt = (piece, b, q) => { let c = null; ((piece.chords || [])[b] || []).forEach(x => { if (x.at <= q + 1e-6) c = x.text; }); return c; };
/* A bar's time signature: piece.times[b] when the time changes from bar to bar (a score that does), else the piece's */
export const barTime = (piece, b) => parseTime((piece.times && piece.times[b]) || piece.time);
/* Every event (note or rest) as played, repeats included: { i (its place in the written bars), q, bar } */
export function eventStarts(piece) {
  const first = [], out = [];
  let i = 0;
  piece.bars.forEach(bar => { first.push(i); i += bar.length; });
  let q = 0;
  playOrder(piece).forEach(b => {
    const bar = piece.bars[b], full = bar.length === 1 && bar[0].midi == null && bar[0].dur === 'w';
    let at = 0;
    bar.forEach((n, j) => { out.push({ i: first[b] + j, q, bar: b, at, n }); const len = full ? barTime(piece, b).barQ : durQ(n); q += len; at += len; });
  });
  return out;
}
/* The notes to play, as played: { i, q, len, midi, chord?, slash?, sym? } (a tied note is one attack) */
export function attacks(piece) {
  const out = []; let prev = null;
  eventStarts(piece).forEach(e => {
    const n = e.n, bar = piece.bars[e.bar], full = bar.length === 1 && bar[0].midi == null && bar[0].dur === 'w';
    const len = full ? barTime(piece, e.bar).barQ : durQ(n);
    if (n.midi != null) {
      if (prev && prev.midi === n.midi && prev.tie) out[out.length - 1].len += len;
      else {
        const a = { i: e.i, q: e.q, len, midi: n.midi };
        if (n.chord && n.chord.length > 1) a.chord = n.chord.slice();
        if (n.slash) { a.slash = true; const c = chordAt(piece, e.bar, e.at); if (c) a.sym = c; }
        out.push(a);
      }
    }
    prev = n;
  });
  return out;
}
/* the written length in quarters, and the played one (repeats included) */
/* a bar's length in quarters (a whole-bar rest is as long as its time) */
export const barLength = (piece, k) => { const b = piece.bars[k]; return (b.length === 1 && b[0].midi == null && b[0].dur === 'w') ? barTime(piece, k).barQ : sum(b.map(durQ)); };
export const pieceLength = piece => sum(piece.bars.map((b, k) => barLength(piece, k)));
export const playLength = piece => sum(playOrder(piece).map(k => barLength(piece, k)));
