/* World Woodshed — playing with a band that waits for your answer (src/tools/respond.js; test/respond.test.js), as plain
   functions: the phrases of Call & response, with rhythm, and Finish the phrase, where the app opens a phrase over one
   chord and you end it on a named tone of the next. Notes are { s, e, midi }: beats (quarters) from the start of the
   phrase, sounding pitch. Everything is in four. r: a random source. */
import { spellAbove, parseNote, noteText } from './spell.js';

const mod12 = m => ((m % 12) + 12) % 12;
const pickOf = (l, r) => l[Math.floor(r() * l.length)];

/* ---------- Call & response ---------- */
/* where the notes of one bar start, by how many there are; every phrase ends by beat 3½, so there is room to breathe */
const CELLS = {
  2: [[0, 1], [0, 1.5], [1, 2], [0, 2]], 3: [[0, 1, 2], [0, 0.5, 1], [0, 1.5, 2], [0, 1, 2.5], [0.5, 1, 2]],
  4: [[0, 0.5, 1, 2], [0, 1, 1.5, 2], [0, 1, 1.5, 2.5], [0.5, 1, 1.5, 3], [0, 0.5, 1.5, 2]], 5: [[0, 0.5, 1, 1.5, 2], [0, 0.5, 1.5, 2, 3], [0, 1, 1.5, 2, 2.5]]
};
/* the chord each scale is heard over, and the grooves it is at home in */
const HOME = {
  majpent: ['', ['highlife', 'reggae', 'soukous', 'rock']], minpent: ['m7', ['funk', 'reggae', 'rock']], blues: ['7', ['shuffle', 'swing', 'funk']], major: ['', ['highlife', 'reggae', 'bossa']],
  dorian: ['m7', ['funk', 'bossa', 'swing']], phrydom: ['7', ['maqsum']], harmmin: ['m', ['bossa', 'maqsum']], lydian: ['maj7', ['bossa', 'swing']]
};
export const homeOf = scale => ({ q: (HOME[scale] || [''])[0], grooves: (HOME[scale] || ['', ['rock']])[1] });
/* a phrase of `len` notes from a scale (its steps) over a tonic: { notes, bars: 1 or 2 }. It moves mostly by step and ends on
   the tonic, 3rd or 5th. plain: straight quarters, for the first phrases of a level. */
export function callPhrase({ steps, len }, tonic, r = Math.random, plain = false) {
  const pool = [-12, 0, 12].flatMap(o => steps.map(s => tonic + o + s)).filter(m => m >= tonic - 5 && m <= tonic + 16).sort((a, b) => a - b);
  let i = pool.indexOf(pickOf([tonic, tonic + steps[Math.min(2, steps.length - 1)]], r)); if (i < 0) i = pool.indexOf(tonic);
  const line = [pool[i]];
  while (line.length < len) {
    let k = Math.max(0, Math.min(pool.length - 1, i + pickOf([-2, -1, -1, 1, 1, 2, 1, -1, 3, -3], r)));
    if (pool[k] === line[line.length - 1]) k += k > 0 ? -1 : 1;
    i = k; line.push(pool[i]);
  }
  const rest = pool.map((m, k) => k).filter(k => [0, 3, 4, 7].includes(mod12(pool[k] - tonic)) && pool[k] !== line[len - 2]).sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0];
  if (rest !== undefined) line[len - 1] = pool[rest];
  const bars = len > 4 ? 2 : 1, at = bars === 1 ? (plain && len <= 4 ? [0, 1, 2, 3].slice(0, len) : pickOf(CELLS[len], r)) : pickOf(CELLS[Math.ceil(len / 2)], r).concat(pickOf(CELLS[Math.floor(len / 2)], r).map(x => x + 4));
  return { bars, notes: line.map((midi, k) => ({ s: at[k], e: Math.min((k < len - 1 ? at[k + 1] : bars * 4 - 0.25), at[k] + 1.5), midi })) };
}
/* Your answer against the phrase: got is [{ at (beats from the start of the answer), midi }]. Any octave counts. A steady lead
   or lag (the way you sit on the beat, or a delay in the sound) is taken off up to a quarter of a beat before the rhythm is
   judged. { notes: [{ pitch, time: 'ok' | 'early' | 'late' | null }], pitch, time (how many were right), n, extra, score, ok }.
   place: where the band's swing puts a beat. */
export const NEAR_BEAT = 0.24;
export function judgeAnswer(want, got, { place = x => x } = {}) {
  const w = want.map(x => ({ at: place(x.s), pc: mod12(x.midi) })), g = got.slice().sort((a, b) => a.at - b.at).map(x => ({ at: x.at, pc: mod12(Math.round(x.midi)) }));
  // which played note answers which written one, in order: the most right pitches, then the nearest in time
  const memo = new Map();
  const best = (i, j) => {
    if (i >= w.length || j >= g.length) return { v: 0, pairs: null };
    const k = i * 64 + j; if (memo.has(k)) return memo.get(k);
    const d = Math.abs(w[i].at - g[j].at), hit = d > 1.6 ? null : best(i + 1, j + 1);
    let x = best(i + 1, j); const y = best(i, j + 1); if (y.v > x.v) x = y;
    if (hit) { const v = hit.v + (w[i].pc === g[j].pc ? 3 : 1) - d * 0.8; if (v > x.v) x = { v, pairs: [i, j, hit.pairs] }; }
    memo.set(k, x); return x;
  };
  const of = new Map(); for (let p = best(0, 0).pairs; p; p = p[2]) of.set(p[0], g[p[1]]);
  const offs = [...of].map(([i, x]) => x.at - w[i].at).sort((a, b) => a - b), mid = offs.length >= 3 ? Math.max(-0.25, Math.min(0.25, offs[Math.floor(offs.length / 2)])) : 0;
  const notes = w.map((x, i) => { const y = of.get(i); if (!y) return { pitch: false, time: null }; const d = y.at - x.at - mid; return { pitch: y.pc === x.pc, got: y.pc, time: Math.abs(d) <= NEAR_BEAT ? 'ok' : d < 0 ? 'early' : 'late' }; });
  const n = w.length, pitch = notes.filter(x => x.pitch).length, time = notes.filter(x => x.time === 'ok').length, extra = Math.max(0, g.length - of.size);
  const score = Math.max(0, 0.65 * pitch / n + 0.35 * time / n - 0.1 * extra);
  return { notes, pitch, time, n, extra, score, ok: pitch === n && time >= n * 0.75 && extra <= 1 };
}
/* the words for it */
export function answerWords(j) {
  if (!j.notes.some(x => x.time)) return 'I didn’t hear an answer.';
  const late = j.notes.filter(x => x.time === 'late').length, early = j.notes.filter(x => x.time === 'early').length;
  return j.pitch + ' of ' + j.n + ' notes right, ' + (j.time === j.n ? 'all in time' : j.time + ' in time' + (early > late ? ', the others early' : late ? ', the others late' : '')) + (j.extra > 1 ? ', ' + j.extra + ' extra' : '') + '.';
}

/* ---------- Finish the phrase ---------- */
/* two chords, as half steps above the key and what they are; tones: what to land on, with the level each comes in at.
   scale: the notes the opening is made of, above the key; minor: the key's name is a minor one */
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 11], BLUES = [0, 3, 4, 5, 7, 9, 10];
export const MOVES = {
  VI: { name: 'V to I', from: [7, '7'], to: [0, ''], scale: MAJ, tones: { 3: 1, R: 1, 5: 2 }, grooves: ['rock', 'highlife', 'reggae'] },
  IIV: { name: 'I to IV', from: [0, ''], to: [5, ''], scale: MAJ, tones: { 3: 1, R: 1, 5: 2 }, grooves: ['rock', 'reggae', 'highlife'] },
  blues: { name: 'I7 to IV7, the blues', from: [0, '7'], to: [5, '7'], scale: BLUES, tones: { 3: 2, 7: 2 }, grooves: ['shuffle', 'swing', 'funk'] },
  iiV: { name: 'ii to V', from: [2, 'm7'], to: [7, '7'], scale: MAJ, tones: { 3: 2, 7: 3 }, grooves: ['swing', 'bossa'] },
  Vmaj: { name: 'V7 to Imaj7', from: [7, '7'], to: [0, 'maj7'], scale: MAJ, tones: { 3: 3, 7: 3, 9: 4 }, grooves: ['swing', 'bossa'] },
  Vi: { name: 'V7 to i, in minor', from: [7, '7'], to: [0, 'm7'], scale: MIN, minor: true, tones: { 3: 3, 7: 4, 9: 5 }, grooves: ['bossa', 'swing', 'son'] },
  Ivi: { name: 'I to vi', from: [0, 'maj7'], to: [9, 'm7'], scale: MAJ, tones: { 3: 3, 5: 4 }, grooves: ['bossa', 'swing', 'reggae'] },
  half: { name: 'up a half step', from: [2, 'm7'], to: [3, 'm7'], scale: [0, 2, 4, 5, 7, 9, 11], tones: { 3: 4, 7: 5 }, grooves: ['funk', 'swing'] },
  sub: { name: 'tritone substitute to I', from: [1, '7'], to: [0, 'maj7'], scale: [1, 3, 5, 7, 8, 10, 11], tones: { 3: 5, 7: 5 }, grooves: ['swing', 'bossa'] }
};
const SEMI = { '': { R: 0, 3: 4, 5: 7, 9: 14 }, 7: { R: 0, 3: 4, 5: 7, 7: 10, 9: 14 }, maj7: { R: 0, 3: 4, 5: 7, 7: 11, 9: 14 }, m7: { R: 0, 3: 3, 5: 7, 7: 10, 9: 14 } };
const TONE = { R: 'root', 3: '3rd', 5: '5th', 7: '7th', 9: '9th' };
export const finishItems = () => Object.entries(MOVES).flatMap(([id, m]) => Object.entries(m.tones).map(([k, tier]) => ({ id: id + ':' + k, label: m.name + ', landing on the ' + TONE[k], tier }))).sort((a, b) => a.tier - b.tier);
const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'], SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/* a chord's root named as its key would: sharps in the sharp keys, flats in the others */
const rootName = (key, semi, minor) => { const major = mod12(key + (minor ? 3 : 0)); return ([7, 2, 9, 4, 11, 6].includes(major) && semi !== 1 ? SHARP : FLAT)[mod12(key + semi)]; };
/* A round: { id, key, from, to (chord symbols), tone, target (pitch class), note (its name), open: the opening's notes, name }.
   The opening is a bar over the first chord that leaves off on a note other than the answer. */
export function finishCard(id, r = Math.random, keep = null) {
  const [mid, tone] = id.split(':'), m = MOVES[mid], key = keep === null ? Math.floor(r() * 12) : keep, semi = SEMI[m.to[1]][tone];
  const a = rootName(key, m.from[0], m.minor), pc2 = mod12(key + m.to[0]), nameIn = x => noteText(spellAbove(parseNote(x), tone === 'R' ? '1' : tone, semi)),
    // the usual name, unless its tones would need a double flat or sharp
    b = [rootName(key, m.to[0], m.minor), FLAT[pc2], SHARP[pc2]].find(x => !/♭♭|♯♯/.test(nameIn(x))), target = mod12(key + m.to[0] + semi);
  const low = 55 + mod12(key + 5), pool = [-12, 0, 12].flatMap(o => m.scale.map(s => low - 5 + mod12(key - low + 5) + o + s)).filter(x => x >= 57 && x <= 74).sort((x, y) => x - y);
  const tones = Object.values(SEMI[m.from[1]]).slice(0, 4).map(s => mod12(key + m.from[0] + s)), at = pickOf(CELLS[r() < 0.5 ? 3 : 4], r);
  let i = pickOf(pool.map((_, k) => k).filter(k => tones.includes(mod12(pool[k])) && k > 1 && k < pool.length - 2), r);
  const line = [pool[i]];
  while (line.length < at.length) {
    const last = line.length === at.length - 1, opts = [-2, -1, 1, 2, 1, -1].map(d => i + d).filter(k => pool[k] !== undefined && (!last || mod12(pool[k]) !== target));
    i = opts.length ? pickOf(opts, r) : i; line.push(pool[i]);
  }
  return { id, key, name: m.name, from: a + m.from[1], to: b + m.to[1], tone, toneName: TONE[tone], target, semi, root: mod12(key + m.to[0]), note: nameIn(b), grooves: m.grooves,
    open: line.map((midi, k) => ({ s: at[k], e: Math.min(k < at.length - 1 ? at[k + 1] : 4, at[k] + 1.25), midi })) };
}
/* Did you land? got: [{ at (beats from the start of your bar), midi }]; the chord changes at beat 4. The note nearest the change
   counts, from half a beat before to a beat after. { ok, score, what: 'landed' | 'chord' | 'other' | 'none', got (its place) } */
export function judgeLanding(card, got) {
  const near = got.filter(x => x.at >= 3.4 && x.at <= 5).sort((a, b) => Math.abs(a.at - 4) - Math.abs(b.at - 4))[0], played = got.filter(x => x.at < 3.4).length;
  if (!near) return { ok: false, score: 0, what: 'none', played };
  const p = mod12(Math.round(near.midi)), rel = mod12(p - card.root), q = MOVES[card.id.split(':')[0]].to[1], place = Object.keys(SEMI[q]).find(k => mod12(SEMI[q][k]) === rel);
  if (p === card.target) return { ok: true, score: played ? 1 : 0.8, what: 'landed', got: place, played, at: near.at };
  return { ok: false, score: place && place !== '9' ? 0.4 : 0, what: place && place !== '9' ? 'chord' : 'other', got: place, played, pc: p };
}
export function landingWords(card, j) {
  const aim = 'the ' + card.toneName + ' of ' + card.to + ' (' + card.note + ')';
  if (j.ok) return 'You landed on ' + aim + (j.played ? '.' : '. Next time play a few notes on the way there.');
  if (j.what === 'none') return 'I heard nothing on the 1. Aim for ' + aim + '.';
  return (j.what === 'chord' ? 'You landed on the ' + TONE[j.got] + ': in the chord, but not the one asked for. ' : 'That note isn’t in the chord. ') + 'Aim for ' + aim + '.';
}
