/* World Woodshed — finding out what is written in a score: intervals by their letters, chords however they are laid out,
   what each note of a line does over its chord. Used by the Composing quizzes (src/content/composing.js) and Guided score
   study (src/study.js). Works on the notes of src/score.js ({ s, e, midi, L, alter, oct, staff, voice }). Plain functions,
   test/explain.test.js. */
import { stepOf, noteName, notesIn, beatQ, barAt, lineIn } from './score.js';

const PC = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, n) => ((a % n) + n) % n;
const pcOf = n => mod(n.midi, 12);
export const LETTER = 'CDEFGAB';

/* ---------- intervals ---------- */
export const NUMBER = { 1: 'unison', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'octave', 9: 'ninth', 10: 'tenth', 11: 'eleventh', 12: 'twelfth', 13: 'thirteenth', 14: 'fourteenth', 15: 'double octave' };
export const QUALITY = { P: 'perfect', M: 'major', m: 'minor', A: 'augmented', d: 'diminished' };
const PERFECT = [0, 3, 4];
/* the half steps of a perfect or major interval of a number */
export const plainSize = num => PC[(num - 1) % 7] + 12 * Math.floor((num - 1) / 7);
export const isPerfect = num => PERFECT.includes((num - 1) % 7);
/* the qualities a number can have */
export const qualitiesOf = num => (isPerfect(num) ? ['d', 'P', 'A'] : ['d', 'm', 'M', 'A']);
/* The half steps of an interval by name ('M', 6) */
export const sizeOf = (q, num) => plainSize(num) + ({ P: 0, M: 0, m: -1, A: 1 }[q] ?? (isPerfect(num) ? -1 : -2));
/* Two notes → { num, q, semis, low, high, id, name, rare }: the number counts letters, the quality half steps. rare: one of
   a kind no quiz asks for (doubly augmented and the like), q then null */
export function intervalOf(a, b) {
  const flip = stepOf(a) > stepOf(b) || (stepOf(a) === stepOf(b) && a.midi > b.midi), low = flip ? b : a, high = flip ? a : b;
  const num = stepOf(high) - stepOf(low) + 1, semis = high.midi - low.midi, d = semis - plainSize(num);
  const q = isPerfect(num) ? { 0: 'P', 1: 'A', '-1': 'd' }[d] : { 0: 'M', '-1': 'm', 1: 'A', '-2': 'd' }[d];
  return { num, q: q || null, semis, low, high, id: (q || '?') + num, name: q ? QUALITY[q] + ' ' + (NUMBER[num] || num + 'th') : (NUMBER[num] || num + 'th'), rare: !q };
}
/* The letters counted from the lower note to the upper: "E F G A B C" */
export const lettersBetween = (low, num) => Array.from({ length: num }, (_, i) => LETTER[(low.L + i) % 7]);

/* ---------- chords ---------- */
/* half steps above the root of the 3rd, 5th, 7th and 9th */
export const CHORDS = {
  maj: { t: [4, 7], sym: '', name: 'major' }, min: { t: [3, 7], sym: 'm', name: 'minor' }, dim: { t: [3, 6], sym: '°', name: 'diminished' }, aug: { t: [4, 8], sym: '+', name: 'augmented' },
  7: { t: [4, 7, 10], sym: '7', name: 'dominant seventh' }, maj7: { t: [4, 7, 11], sym: 'maj7', name: 'major seventh' }, m7: { t: [3, 7, 10], sym: 'm7', name: 'minor seventh' },
  m7b5: { t: [3, 6, 10], sym: 'm7♭5', name: 'half-diminished seventh' }, dim7: { t: [3, 6, 9], sym: '°7', name: 'diminished seventh' }, mMaj7: { t: [3, 7, 11], sym: 'm(maj7)', name: 'minor-major seventh' }
};
export const INVERSION = ['root position', 'first inversion', 'second inversion', 'third inversion'];
export const TONE = ['root', '3rd', '5th', '7th'];
/* one of each letter and sign in a set of notes, lowest first */
export function classes(notes) {
  const m = new Map();
  notes.slice().sort((a, b) => a.midi - b.midi).forEach(n => { const k = n.L + ':' + n.alter; if (!m.has(k)) m.set(k, n); });
  return [...m.values()];
}
const upFrom = (root, n) => mod(n.L - root.L, 7);
/* The chords that a set of notes spells, stacked in thirds, however it is laid out: [{ root: note, q, tones (the notes in
   order: root, 3rd, 5th, 7th, null when left out), inv, bass, sym, name, missing: ['5th'] }], the fullest first. The 5th
   may be left out, nothing else. */
export function chordsOf(notes) {
  const cls = classes(notes), out = [];
  if (cls.length < 2) return out;
  const bass = notes.reduce((a, n) => (n.midi < a.midi ? n : a), notes[0]);
  cls.forEach(root => {
    const tones = [root, null, null, null];
    if (!cls.every(n => { const k = [0, 2, 4, 6].indexOf(upFrom(root, n)); if (k < 0 || (k && tones[k])) return n === root; tones[k] = n; return true; })) return;
    if (!tones[1]) return;
    for (const [q, c] of Object.entries(CHORDS)) {
      if (!!c.t[2] !== !!tones[3]) continue;
      const semis = tones.map(t => t && mod(t.midi - root.midi, 12));
      // without its 5th a chord is read as the plain one (major or minor, not augmented or diminished)
      if (semis[1] !== c.t[0] || (tones[2] ? semis[2] !== c.t[1] : c.t[1] !== 7) || (tones[3] && semis[3] !== c.t[2])) continue;
      out.push({ root, q, tones: tones.slice(0, c.t.length + 1), inv: Math.max(0, tones.findIndex(t => t && t.L === bass.L && t.alter === bass.alter)), bass, sym: noteName(root) + c.sym, name: noteName(root) + ' ' + c.name, missing: tones[2] ? [] : ['5th'] });
    }
  });
  return out.sort((a, b) => a.missing.length - b.missing.length || a.inv - b.inv);
}
export const chordSym = c => c.sym + (c.inv ? '/' + noteName(c.bass) : '');

/* ---------- the harmony of a passage ----------
   Which chord is on when. Every beat (or a finer place where the bass moves) is scored against every chord by how long its
   notes sound, more on strong beats and in the bass; a path through the beats that changes chord only when it pays gives the
   stretches. → [{ s, e, root (pitch class), q, sym, name, rootNote: { L, alter }, bass: note, inv, pcs, out: share of the
   sound that isn't in the chord, sure }]. `sure` says when a reading is clear enough to ask about; the rest is only how it
   sounds to the app. */
const TPL = [];
for (let r = 0; r < 12; r++) for (const [q, c] of Object.entries(CHORDS)) {
  if (q === 'mMaj7') continue;
  TPL.push({ r, q, pcs: [r].concat(c.t.map(t => (r + t) % 12)), cost: { maj: 0, min: 0, 7: 0.03, m7: 0.1, maj7: 0.12, dim: 0.06, m7b5: 0.1, dim7: 0.08, aug: 0.14 }[q] });
}
const CHANGE = 0.55;
export function harmony(score, from, to) {
  const units = [];
  score.bars.forEach(b => {
    if (b.s + b.len <= from + 1e-6 || b.s >= to - 1e-6) return;
    const bq = beatQ(b.time), step = bq === 2 ? 1 : bq; // in 2/2 a chord can change on the quarter
    for (let t = b.s; t < b.s + b.len - 1e-6; t += step) units.push({ s: t, e: Math.min(b.s + b.len, t + step), down: t === b.s });
  });
  if (!units.length) return [];
  units.forEach(u => {
    const w = new Array(12).fill(0), ns = notesIn(score, u.s, u.e);
    ns.forEach(n => {
      const len = Math.min(n.e, u.e) - Math.max(n.s, u.s);
      w[pcOf(n)] += len * (n.s <= u.s + 1e-6 ? 1.25 : 1);
    });
    const low = ns.length ? ns.reduce((a, n) => (n.midi < a.midi ? n : a)) : null, tot = w.reduce((a, b) => a + b, 0);
    u.w = w; u.low = low; u.ns = ns; u.tot = tot;
    u.fit = TPL.map(c => {
      if (!tot) return 0;
      const inside = c.pcs.reduce((a, p) => a + w[p], 0) / tot, miss = c.pcs.filter((p, i) => !w[p] && i !== 2).length * 0.16 + (w[c.pcs[2]] ? 0 : 0.06);
      return inside * 1.6 - 1 - miss - c.cost + (low && pcOf(low) === c.r ? 0.14 : low && c.pcs.includes(pcOf(low)) ? 0.05 : -0.2);
    });
  });
  // the best path: stay on a chord, or pay to change (less at a bar line)
  let best = units[0].fit.slice(); const back = [];
  for (let i = 1; i < units.length; i++) {
    const u = units[i], pay = CHANGE * (u.down ? 0.5 : 1);
    let top = 0; best.forEach((v, k) => { if (v > best[top]) top = k; });
    const b = [], nx = u.fit.map((f, k) => { const stay = best[k], jump = best[top] - pay; b[k] = stay >= jump ? k : top; return Math.max(stay, jump) + f; });
    back.push(b); best = nx;
  }
  let k = best.indexOf(Math.max(...best)); const path = [k];
  for (let i = back.length - 1; i >= 0; i--) { k = back[i][k]; path.unshift(k); }
  const segs = [];
  units.forEach((u, i) => { const p = segs[segs.length - 1]; if (p && p.k === path[i]) { p.e = u.e; p.us.push(u); } else segs.push({ s: u.s, e: u.e, k: path[i], us: [u] }); });
  return segs.map(g => describe(score, g)).filter(Boolean);
}
function describe(score, g) {
  const c = TPL[g.k], ns = notesIn(score, g.s, g.e);
  if (!ns.length) return null;
  const w = new Array(12).fill(0);
  g.us.forEach(u => u.w.forEach((x, i) => { w[i] += x; }));
  const tot = w.reduce((a, b) => a + b, 0), inside = c.pcs.reduce((a, p) => a + w[p], 0);
  const has = c.pcs.filter(p => w[p] > 0);
  // the letters as the score writes them; a tone that isn't there from the ones that are
  const asWritten = pc => { const n = ns.find(q => pcOf(q) === pc); return n ? { L: n.L, alter: n.alter, midi: n.midi } : null; };
  const root = asWritten(c.r);
  const spelt = !!root && c.pcs.every((p, i) => { const n = asWritten(p); return !n || mod(n.L - root.L, 7) === i * 2; });
  // the bass is what the lowest staff plays first (not its later notes: a bass that alternates root and 5th stays on the root)
  const under = ns.filter(n => n.staff === Math.max(...ns.map(q => q.staff))), start = Math.max(g.s, Math.min(...under.map(n => n.s)));
  const low = under.filter(n => n.s <= start + 1e-6).concat(ns.filter(n => n.s <= start + 1e-6 && n.e > start)).reduce((a, n) => (n.midi < a.midi ? n : a));
  // a bass that starts on another note than its root or its lowest one (a broken chord, a tune in the left hand) says
  // nothing certain about the inversion: inv is then null
  const deep = under.concat(ns).reduce((a, n) => (n.midi < a.midi ? n : a)), clear = [c.r, pcOf(deep)].includes(pcOf(low));
  const inv = clear ? c.pcs.indexOf(pcOf(low)) : null;
  // every beat of it has to fit, not only the whole: a chord missed in the middle is not a sure reading
  const bassOff = u => u.low && !c.pcs.includes(pcOf(u.low)) && u.low.staff === Math.max(...u.ns.map(n => n.staff)) && Math.min(u.low.e, u.e) - Math.max(u.low.s, u.s) >= (u.e - u.s) * 0.9;
  const holes = g.us.some(u => bassOff(u) || u.ns.length > 2 && c.pcs.reduce((a, p) => a + u.w[p], 0) < u.tot * 0.6);
  // how the next best reading with other notes compares over the whole stretch
  const total = i => g.us.reduce((a, u) => a + u.fit[i], 0) / g.us.length;
  const mine = total(g.k), rival = Math.max(...TPL.map((t, i) => (t.r === c.r && t.pcs.slice(0, 3).join() === c.pcs.slice(0, 3).join() ? -9 : total(i))));
  const out = tot ? 1 - inside / tot : 1, needed = c.pcs.filter((_, i) => i !== 2).every(p => w[p] > 0);
  return { s: g.s, e: g.e, root: c.r, q: c.q, pcs: c.pcs, rootNote: root, sym: root ? noteName(root) + CHORDS[c.q].sym : '', name: root ? noteName(root) + ' ' + CHORDS[c.q].name : '', bass: low, inv, out, has: has.length,
    sure: !!root && spelt && needed && inv !== -1 && !holes && out < 0.13 && mine - rival > 0.05 };
}
export const chordAt = (segs, t) => segs.find(g => t >= g.s - 1e-6 && t < g.e - 1e-6) || null;
/* a stretch of harmony's symbol with its bass: C/E */
export const segSym = g => g.sym + (g.inv > 0 ? '/' + noteName(g.bass) : '');

/* ---------- what a note does ---------- */
export const JOBS = {
  chord: { name: 'Chord tone', text: 'it belongs to the chord under it' },
  passing: { name: 'Passing note', text: 'it fills the step between two notes, going on the same way' },
  neighbour: { name: 'Neighbour note', text: 'it steps away from a note and straight back to it' },
  suspension: { name: 'Suspension', text: 'it is held over from the chord before, then steps down into the new one' },
  anticipation: { name: 'Anticipation', text: 'it plays a note of the next chord early' },
  appoggiatura: { name: 'Appoggiatura', text: 'it is reached by a leap, leans on the beat and steps into the chord' },
  escape: { name: 'Escape note', text: 'it steps away from the chord and leaves by a leap the other way' }
};
const stepBetween = (a, b) => { const d = stepOf(b) - stepOf(a); return Math.abs(d) === 1 && Math.abs(b.midi - a.midi) <= 2 ? d : 0; };
/* What note i of a line does, over the chords (from harmony, or [{ s, e, pcs }]): { job, at (when: a suspension is one from
   the moment the chord changes under it), chord, from, to } or null when it is none of these clearly. onBeat(t): is t on a
   beat? An appoggiatura leans on one, an escape note doesn't. */
export function jobOf(line, i, segs, onBeat = null) {
  const n = line[i], prev = line[i - 1], next = line[i + 1], g = chordAt(segs, n.s);
  if (!g) return null;
  const inside = c => c.pcs.includes(pcOf(n)), near = (a, b) => a && b && b.s - a.e < 1e-6;
  const base = { note: n, at: n.s, chord: g, from: prev || null, to: next || null };
  if (inside(g)) {
    // held into a chord it isn't in, then down a step into it
    const nx = segs.find(q => q.s > n.s + 1e-6 && q.s < n.e - 1e-6);
    if (nx && !inside(nx) && next && near(n, next) && stepBetween(n, next) === -1 && nx.pcs.includes(pcOf(next))) return Object.assign(base, { job: 'suspension', at: nx.s, chord: nx });
    return Object.assign(base, { job: 'chord' });
  }
  if (!prev || !next || !near(prev, n) || !near(n, next)) return null;
  const inn = stepBetween(prev, n), out = stepBetween(n, next), g2 = chordAt(segs, next.s), lands = g2 && g2.pcs.includes(pcOf(next));
  // struck again instead of tied, it is still a suspension
  if (prev.midi === n.midi && g.s >= n.s - 1e-6 && out === -1 && lands) return Object.assign(base, { job: 'suspension' });
  if (next.midi === n.midi && g2 && g2 !== g && lands && n.e - n.s <= 1 + 1e-6 && (!onBeat || !onBeat(n.s) || n.e - n.s < 0.6)) return Object.assign(base, { job: 'anticipation' });
  if (inn && out && inn === out && lands) return Object.assign(base, { job: 'passing' });
  if (inn && out && prev.midi === next.midi) return Object.assign(base, { job: 'neighbour' });
  if (!inn && out && lands && (!onBeat || onBeat(n.s)) && stepOf(prev) !== stepOf(n) && Math.sign(stepOf(n) - stepOf(prev)) === -out) return Object.assign(base, { job: 'appoggiatura' });
  if (inn && !out && (!onBeat || !onBeat(n.s)) && stepOf(next) !== stepOf(n) && Math.sign(stepOf(next) - stepOf(n)) === -inn) return Object.assign(base, { job: 'escape' });
  return null;
}
export const jobsIn = (score, staff, from, to, segs) => {
  const line = lineIn(score, staff, from - 8, to + 8);
  const onBeat = t => { const b = barAt(score, t), k = (t - b.s) / beatQ(b.time); return Math.abs(k - Math.round(k)) < 1e-3; };
  return line.map((n, i) => (n.s >= from - 1e-6 && n.s < to - 1e-6 ? jobOf(line, i, segs, onBeat) : null)).filter(Boolean);
};
