/* World Woodshed — a whole score as data: every staff and voice, each note with the letter and sign it is written
   with, for analysing it (src/analysis.js, Guided score study). src/melody.js reads one line to play; this reads all
   of it. Plain functions (test/explain.test.js).
     { title, by, bpm, bars: [{ i, num (as printed; a pickup is 0), s, len, time, fifths }],
       staves: [{ i, part, staff, name, clef }], notes: [{ id, s, e, midi, L, alter, oct, staff, voice, bar, at: [[bar, q]] }],
       chords: [{ s, sym }] }
   s and e are in quarters from the start, bars and repeats as written (nothing is played twice). L is the letter from C
   (0–6). Pitches sound (a <transpose> is applied, letters too). Tied notes are one note; `at` keeps where each of its
   written heads stands, for marking it on the page. Grace notes and drums are left out. */
import { parseXML, scoreStaves } from './melody.js';

const LETTERS = 'CDEFGAB', PC = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, n) => ((a % n) + n) % n;
const kid = (n, name) => n && n.kids.find(k => k.name === name);
const kids = (n, name) => (n ? n.kids.filter(k => k.name === name) : []);
const txt = (n, name) => { const k = kid(n, name); return k ? k.text.trim() : ''; };
const r4 = x => Math.round(x * 1e4) / 1e4;
export const MAX_SCORE_NOTES = 12000;

export const midiOf = (L, alter, oct) => PC[L] + alter + 12 * (oct + 1);
const SIGN = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };
export const noteName = n => LETTERS[n.L] + (SIGN[n.alter] ?? '');
export const fullName = n => noteName(n) + n.oct;
/* A note on the staff: its letter and octave as one number, so a step is 1 */
export const stepOf = n => n.oct * 7 + n.L;

/* The number the letters move by when a part transposes, when the file doesn't say */
const diatonicOf = c => { const o = Math.trunc(c / 12), r = c - o * 12; return o * 7 + Math.sign(r) * [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][Math.abs(r)]; };

const HARM = { major: '', minor: 'm', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7', diminished: '°', 'diminished-seventh': '°7', augmented: '+', 'half-diminished': 'm7♭5', 'suspended-fourth': 'sus4', 'suspended-second': 'sus2', 'major-sixth': '6', 'minor-sixth': 'm6', 'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'm9' };

export function readScore(text) {
  const doc = parseXML(text), score = kid(doc, 'score-partwise');
  if (!score) throw new Error(kid(doc, 'score-timewise') ? 'This MusicXML is time-wise; export it from MuseScore again' : 'Not a MusicXML score');
  const staves = scoreStaves(score).map((x, i) => Object.assign(x, { i }));
  const bars = [], notes = [], chords = [], title = txt(kid(score, 'work'), 'work-title') || txt(score, 'movement-title');
  const by = (kids(kid(score, 'identification'), 'creator').find(c => c.attrs.type === 'composer') || { text: '' }).text.trim();
  let bpm = 0;
  kids(score, 'part').forEach((part, pi) => {
    let div = 1, pos = 0, chrom = 0, dia = 0, time = '4/4', fifths = 0;
    const open = new Map(); // staff:step:alter → the note a tie goes on from
    kids(part, 'measure').forEach((meas, mi) => {
      const start = pi === 0 ? pos : (bars[mi] ? bars[mi].s : pos);
      let far = start, last = null;
      pos = start;
      meas.kids.forEach(x => {
        if (x.name === 'attributes') {
          if (+txt(x, 'divisions') > 0) div = +txt(x, 'divisions');
          const tr = kid(x, 'transpose');
          if (tr) { const o = +txt(tr, 'octave-change') || 0; chrom = (+txt(tr, 'chromatic') || 0) + 12 * o; dia = txt(tr, 'diatonic') !== '' ? +txt(tr, 'diatonic') + 7 * o : diatonicOf(chrom); }
          const t = kid(x, 'time'); if (t && txt(t, 'beats')) time = txt(t, 'beats') + '/' + txt(t, 'beat-type');
          const k = kid(x, 'key'); if (k && txt(k, 'fifths') !== '' && isFinite(+txt(k, 'fifths'))) fifths = +txt(k, 'fifths');
        } else if (x.name === 'direction' || x.name === 'sound') {
          const snd = x.name === 'sound' ? x : kid(x, 'sound');
          if (snd && +snd.attrs.tempo > 0 && !bpm) bpm = Math.round(+snd.attrs.tempo);
        } else if (x.name === 'backup') pos -= (+txt(x, 'duration') || 0) / div;
        else if (x.name === 'forward') { pos += (+txt(x, 'duration') || 0) / div; far = Math.max(far, pos); }
        else if (x.name === 'harmony') {
          const rt = kid(x, 'root'), kind = txt(x, 'kind');
          if (rt && kind in HARM) {
            const sg = r => SIGN[Math.round(+txt(r, r.name + '-alter') || 0)] || '', b = kid(x, 'bass');
            chords.push({ s: r4(pos + (+txt(x, 'offset') || 0) / div), sym: txt(rt, 'root-step') + sg(rt) + HARM[kind] + (b ? '/' + txt(b, 'bass-step') + sg(b) : '') });
          }
        } else if (x.name === 'note') {
          if (kid(x, 'grace') || kid(x, 'cue')) return;
          const dur = (+txt(x, 'duration') || 0) / div, at = kid(x, 'chord') && last !== null ? last : pos;
          if (!kid(x, 'chord')) { last = pos; pos += dur; far = Math.max(far, pos); }
          const p = kid(x, 'pitch');
          if (!p || !(dur > 0) || notes.length >= MAX_SCORE_NOTES) return;
          const st = staves.find(q => q.part === pi && q.staff === (txt(x, 'staff') || '1'));
          let L = LETTERS.indexOf(txt(p, 'step')), oct = +txt(p, 'octave');
          if (!st || L < 0 || !isFinite(oct)) return;
          let alter = Math.round(+txt(p, 'alter') || 0);
          if (chrom || dia) {
            const m = midiOf(L, alter, oct) + chrom, step = oct * 7 + L + dia;
            L = mod(step, 7); oct = Math.floor(step / 7); alter = m - midiOf(L, 0, oct);
          }
          const ties = kids(x, 'tie').map(t => t.attrs.type), key = st.i + ':' + (oct * 7 + L) + ':' + alter;
          const held = ties.includes('stop') && open.get(key), head = [mi, r4(at - start)];
          if (held && Math.abs(held.e - at) < 0.02) { held.e = r4(at + dur); held.at.push(head); if (!ties.includes('start')) open.delete(key); return; }
          const n = { id: notes.length, s: r4(at), e: r4(at + dur), midi: midiOf(L, alter, oct), L, alter, oct, staff: st.i, voice: txt(x, 'voice') || '1', bar: mi, at: [head] };
          notes.push(n);
          if (ties.includes('start')) open.set(key, n); else open.delete(key);
        }
      });
      const [num, den] = time.split('/').map(Number), full = num * 4 / den || 4;
      // a bar is as long as its music: a pickup is short; an empty bar is a whole one
      const len = far > start ? Math.max(far - start, meas.attrs.implicit === 'yes' || (mi === 0 && far - start < full) ? 0 : full) : full;
      if (!bars[mi]) bars[mi] = { i: mi, num: meas.attrs.number || String(mi + 1), s: r4(start), len: r4(len), time, fifths: fifths - fifthsBy(chrom) };
      pos = bars[mi].s + bars[mi].len;
    });
  });
  notes.sort((a, b) => a.s - b.s || b.midi - a.midi).forEach((n, i) => { n.id = i; });
  return { title, by, bpm, bars, staves, notes, chords: chords.sort((a, b) => a.s - b.s) };
}
/* a transposing part's written key against the sounding one: a B♭ clarinet (down 2) writes two sharps more */
const fifthsBy = chrom => { const f = mod(-chrom * 7, 12); return f > 6 ? f - 12 : f; };

/* The notes sounding anywhere in a stretch of time */
export const notesIn = (score, a, b) => score.notes.filter(n => n.s < b - 1e-6 && n.e > a + 1e-6);
export const barAt = (score, t) => { let k = 0; score.bars.forEach((b, i) => { if (b.s <= t + 1e-6) k = i; }); return score.bars[k]; };
/* The beat of a bar's time, in quarters: a dotted quarter in 6/8, 9/8 and 12/8 */
export function beatQ(time) { const [n, d] = String(time).split('/').map(Number); return d === 8 && n > 3 && n % 3 === 0 ? 1.5 : 4 / (d || 4); }
/* Where a moment is, as a player says it: "bar 3, beat 2" (or "just after beat 2") */
export function placeText(score, t) {
  const b = barAt(score, t), beat = (t - b.s) / beatQ(b.time), k = Math.floor(beat + 1e-6);
  return (b.num === '0' ? 'the pickup' : 'bar ' + b.num) + ', ' + (Math.abs(beat - k) < 1e-3 ? 'beat ' : 'after beat ') + (k + 1);
}
/* One line to follow through a staff: the top note of its top voice at each moment (or the lowest, for a bass line) */
export function lineIn(score, staff, a, b, low = false) {
  const by = new Map();
  score.notes.forEach(n => { if (n.staff !== staff || n.s < a - 1e-6 || n.s >= b - 1e-6) return; const o = by.get(n.s); if (!o || (low ? n.midi < o.midi : n.midi > o.midi)) by.set(n.s, n); });
  const list = [...by.values()].sort((x, y) => x.s - y.s), out = [];
  // a note that starts under one still held above it belongs to a lower voice
  list.forEach(n => { const p = out[out.length - 1]; if (p && p.e > n.s + 1e-6 && (low ? n.midi > p.midi : n.midi < p.midi) && n.voice !== p.voice) return; out.push(n); });
  return out;
}
