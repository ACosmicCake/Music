/* World Woodshed — the writing exercises of Composing: what they start you with, and what can be said about what you wrote.
   Only what can be checked is called right or wrong (is it upside down? do two fifths follow each other?); the rest is
   "what you might notice". Lines are notes { s, e, midi, L, alter, oct } in quarters, 4/4 unless said. Plain functions,
   test/writing.test.js; the pages are src/tools/compwrite.js, the staff you write on src/ui/scorepad.js. */
import { stepOf, noteName, midiOf, lineIn, barAt } from './score.js';
import { keyAlters } from './notation.js';
import { fromStep } from './content/composing.js';
import { ideaIn, phraseCard } from './content/composing2.js';
import { keyWith, keyText, keyOf, degreeNote, chordOn, numeralOf, cadenceOf, CADENCES } from './tonal.js';
import { CHANGES, changeOf, change, between, clash, motionOf, parallelsAt, phrasesOf } from './shapes.js';
import { harmony, jobOf, JOBS, chordAt } from './analysis.js';

const mod = (a, n) => ((a % n) + n) % n;
const pick = (r, a) => a[Math.floor(r() * a.length)];
const pc = n => mod(n.midi, 12);
export const inKeyNote = (step, key) => fromStep(step, keyAlters(key.fifths)[mod(step, 7)]);
const say = (good, text) => ({ good, text });
const steps = (a, b) => Math.abs(stepOf(b) - stepOf(a));
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/* ---------- Motif lab ---------- */
export const LAB = ['moved', 'inverted', 'backwards', 'longer', 'shorter'];
export const LAB_ASK = {
  moved: 'Write it again from another note, with the same steps and leaps', inverted: 'Write it upside down: up becomes down, by the same number of steps', backwards: 'Write it backwards, last note first',
  longer: 'Write it twice as long: every note doubled', shorter: 'Write it twice as fast: every note halved'
};
export const newIdea = (r = Math.random, key = keyWith(0)) => ideaIn(r, key);
/* { ok, marks: [true | false per note of mine], text } for a change of an idea written by hand */
export function checkChange(idea, mine, how, key) {
  const c = changeOf(idea, mine);
  if (c && c.how.length === 1 && c.how[0] === how) return { ok: true, marks: mine.map(() => true), exact: c.exact, text: CHANGES[how].name + ': ' + CHANGES[how].text + '.' + (c.exact ? '' : ' You stayed in the key, so a step here and there changed size by a half step, as composers in a key do.') };
  const base = mine.length ? stepOf(mine[0]) - stepOf(change(idea, how, keyAlters(key.fifths))[0]) : 0;
  const from = how === 'longer' || how === 'shorter' ? 0 : base, want = change(idea, how, keyAlters(key.fifths));
  const marks = mine.map((n, i) => { const w = want[i]; return !!w && stepOf(n) === stepOf(w) + from && Math.abs((n.e - n.s) - (w.e - w.s)) < 0.01; });
  const bad = marks.indexOf(false), w = want[bad], m = mine[bad];
  let text;
  if (mine.length < idea.length) text = 'The idea has ' + idea.length + ' notes and this has ' + mine.length + ' so far.';
  else if (mine.length > idea.length) text = 'This has ' + mine.length + ' notes and the idea has ' + idea.length + '.';
  else if (how === 'moved' && c === null && stepOf(mine[0]) === stepOf(idea[0]) && marks.every(Boolean)) text = 'That is the idea as it was. Start it on another note.';
  else if (c && c.how[0] !== how) text = 'You wrote it ' + { moved: 'moved', inverted: 'upside down', backwards: 'backwards', longer: 'longer', shorter: 'shorter', rhythm: 'with the same rhythm and new notes' }[c.how[0]] + (c.how[1] ? ' and ' + c.how[1] : '') + '. That is a change too, but not this one.';
  else if (bad >= 0 && Math.abs((m.e - m.s) - (w.e - w.s)) > 0.01) text = 'Note ' + (bad + 1) + ' has another length than it should: ' + { moved: 'the rhythm stays the same.', inverted: 'the rhythm stays the same.', backwards: 'the lengths are read from the end too.', longer: 'double each one.', shorter: 'halve each one.' }[how];
  else if (bad > 0) { const k = how === 'backwards' ? idea.length - 1 - bad : bad, a = how === 'backwards' ? idea[k + 1] : idea[k - 1], d = stepOf(idea[k]) - stepOf(a); text = 'Look at note ' + (bad + 1) + '. In the idea ' + noteName(a) + ' to ' + noteName(idea[k]) + ' goes ' + (d > 0 ? 'up ' : d < 0 ? 'down ' : 'nowhere, ') + (d ? Math.abs(d) + (Math.abs(d) > 1 ? ' steps' : ' step') : 'the same note') + (how === 'inverted' && d ? ', so here it goes ' + (d > 0 ? 'down' : 'up') + ' as many.' : '.'); } else text = 'Compare it with the idea note by note.';
  return { ok: false, marks, text };
}

/* ---------- Answer the phrase ---------- */
/* Two bars that stop open, the chords under all four, and a note to end on */
export function newQuestion(r = Math.random) {
  for (let i = 0; i < 60; i++) {
    const q = phraseCard('b:period', r);
    if (!q) continue;
    const line = q.line.filter(n => n.s < 8 - 1e-6), last = line[line.length - 1];
    if (!line.length || last.e > 8 + 1e-6) continue;
    const key = q.key, t = pick(r, [0, 0, 1]); // the root, or the 3rd, of home
    const first = [0, 3, 5].map(d => [d, line.filter(n => n.s < 4 && chordOn(key, d).pcs.includes(pc(n))).length]).sort((a, b) => b[1] - a[1])[0][0], open = [4, 1, 3].map(d => [d, line.filter(n => n.s >= 4 && chordOn(key, d).pcs.includes(pc(n))).length]).sort((a, b) => b[1] - a[1])[0][0];
    const chords = [first, open, 4, 0].map((d, b) => Object.assign(chordOn(key, d), { s: b * 4, e: b * 4 + 4, deg: d }));
    return { key, line, chords, bars: 4, target: chords[3].tones[t], targetText: 'the ' + ['root', '3rd'][t] + ' of ' + chords[3].sym };
  }
  return null;
}
/* What can be said about two bars that answer two others */
export function noticeAnswer(q, mine) {
  const out = [], notes = mine.filter(n => n.midi !== undefined && n.midi !== null), last = notes[notes.length - 1];
  if (!notes.length) return [say(false, 'Write a few notes first.')];
  out.push(pc(last) === pc(q.target) ? say(true, 'It ends on ' + noteName(last) + ', ' + q.targetText + ', as asked.') : say(false, 'It ends on ' + noteName(last) + '. It was to end on ' + noteName(q.target) + ', ' + q.targetText + '.'));
  const line = q.line.concat(notes), segs = q.chords.map(c => ({ s: c.s, e: c.e, pcs: c.pcs, sym: c.sym })), strong = notes.filter(n => Math.abs(n.s / 2 - Math.round(n.s / 2)) < 1e-6), out1 = strong.filter(n => !chordAt(segs, n.s).pcs.includes(pc(n)));
  if (out1.length) { const j = jobOf(line, line.indexOf(out1[0]), segs, t => Math.abs(t - Math.round(t)) < 1e-6); out.push(say(!!j && j.job !== 'chord', noteName(out1[0]) + ' on beat ' + (mod(out1[0].s, 4) + 1) + ' isn’t in ' + chordAt(segs, out1[0].s).sym + '. ' + (j && j.job !== 'chord' ? 'It works as ' + aJob(j.job) + '.' : 'Hear it with the chord: does it lean on something, or just miss?'))); } else if (strong.length > 1) out.push(say(true, 'The notes on beats 1 and 3 are all in their chords, so the harmony is clear.'));
  const c = rhythmLike(q.line, notes);
  out.push(c ? say(true, 'Bar ' + (c[1] + 1) + ' has the rhythm of bar ' + (c[0] + 1) + ', which is what makes it sound like an answer.') : say(null, 'No bar has the rhythm of the question. An answer that borrows a rhythm sounds like it was listening; one that doesn’t sounds like someone changing the subject.'));
  const top = Math.max(...q.line.map(n => n.midi)), mineTop = Math.max(...notes.map(n => n.midi));
  if (mineTop > top) out.push(say(true, 'It goes higher than the question, so the four bars have one high point.')); else if (mineTop === top) out.push(say(null, 'It reaches the same top note as the question. One of the two could go higher, or stay lower.'));
  const big = biggest(q.line.slice(-1).concat(notes)); if (big && big.n > 7) out.push(say(null, 'The leap from ' + noteName(big.a) + ' to ' + noteName(big.b) + ' is wide. Sing it to see if you mean it.'));
  return out;
}
const aJob = j => { const w = JOBS[j].name.toLowerCase(); return (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w; };
const barRhythm = (ns, b, barQ) => ns.filter(n => n.s >= b * barQ - 1e-6 && n.s < (b + 1) * barQ - 1e-6).map(n => Math.round((n.s - b * barQ) * 48) + ':' + Math.round((n.e - n.s) * 48)).join();
function rhythmLike(a, b, barQ = 4) { const bars = x => [...new Set(x.map(n => Math.floor(n.s / barQ + 1e-6)))]; for (const i of bars(a)) for (const j of bars(b)) { const r = barRhythm(a, i, barQ); if (r.split(',').length > 1 && r === barRhythm(b, j, barQ)) return [i, j]; } return null; }
const biggest = ns => ns.slice(1).reduce((best, b, i) => { const n = steps(ns[i], b) + 1; return !best || n > best.n ? { a: ns[i], b, n } : best; }, null);

/* ---------- Second line ---------- */
/* A line of eight whole notes to write against: by step mostly, one high point, home at both ends */
export function newCantus(r = Math.random, under = true) {
  for (let i = 0; i < 2000; i++) {
    const key = keyWith(Math.floor(r() * 5) - 2), d = [pick(r, [0, 0, 7])];
    while (d.length < 6) d.push(d[d.length - 1] + pick(r, [1, 1, -1, -1, 2, -2, 3, -3]));
    d.push(pick(r, [1, 1, -1]) + (d[0] > 3 ? 7 : 0), d[0]);
    const off = d.slice(1).map((x, k) => x - d[k]);
    if (off.some(x => !x || Math.abs(x) > 3) || Math.max(...d) - Math.min(...d) > 8 || Math.max(...d) - Math.min(...d) < 4) continue;
    if (d.filter(x => x === Math.max(...d)).length > 1 && d[0] !== Math.max(...d)) continue;
    if (off.some((x, k) => k && Math.abs(x) > 1 && Math.abs(off[k - 1]) > 1)) continue;
    const home = stepOf(degreeNote(key, 0, under ? 4 : 3)), base = under ? (home > 33 ? home - 7 : home) : home > 25 ? home - 7 : home, low = Math.min(...d) + base;
    if (under ? low < 28 : low < 16 || Math.max(...d) + base > 28) continue;
    return { key, under, line: d.map((x, k) => Object.assign(inKeyNote(base + x, key), { s: k * 4, e: k * 4 + 4 })) };
  }
  return null;
}
/* { marks: ['good' | 'bad' | 'near' per note], notes: [{ good, text }] } of a line written one note to a note */
export function checkLine(q, mine) {
  const out = [], marks = q.line.map(() => ''), up = q.under ? q.line : mine, lo = q.under ? mine : q.line, key = q.key;
  const have = q.line.map((_, i) => !!mine[i]);
  q.line.forEach((_, i) => {
    if (!have[i]) return;
    marks[i] = 'good';
    if (lo[i].midi > up[i].midi) { marks[i] = 'bad'; out.push(say(false, 'Number ' + (i + 1) + ': the lines cross, so the ear swaps them.')); return; }
    const b = between(up[i], lo[i]);
    if (clash(b)) { marks[i] = 'bad'; out.push(say(false, 'Number ' + (i + 1) + ' clashes: ' + noteName(lo[i]) + ' under ' + noteName(up[i]) + ' is a ' + NUM[b.num] + '. With one note to a note there is no time to resolve it; a third or a sixth is safe.')); }
    if (i && have[i - 1]) {
      const v = [up[i - 1], lo[i - 1], up[i], lo[i]], p = parallelsAt(...v);
      if (p) { marks[i] = 'bad'; marks[i - 1] = marks[i - 1] || 'near'; out.push(say(false, 'From ' + i + ' to ' + (i + 1) + ' both lines move in parallel ' + (p === 5 ? 'fifths' : 'octaves') + '. For a moment you hear one line, not two. Move one the other way.')); }
    }
  });
  if (!have.every(Boolean)) return { marks, notes: out, done: false };
  const m = q.line.slice(1).map((_, i) => motionOf(up[i], lo[i], up[i + 1], lo[i + 1])), con = m.filter(x => x === 'contrary').length, all = q.line.map((_, i) => between(up[i], lo[i]).num), n = mine.length;
  if (![1, 5, 8].includes(all[0])) out.push(say(null, 'It starts on a ' + NUM[all[0]] + '. An octave or a fifth sounds more settled as a first note.'));
  if (pc(mine[n - 1]) !== pc(degreeNote(key, 0))) out.push(say(false, 'It ends on ' + noteName(mine[n - 1]) + '. End on ' + noteName(key) + ', and it is home.'));
  else if (steps(mine[n - 2], mine[n - 1]) === 1 || (q.under && steps(mine[n - 2], mine[n - 1]) >= 3)) out.push(say(true, 'It comes home to ' + noteName(key) + (steps(mine[n - 2], mine[n - 1]) === 1 ? ' by step.' : ' from the dominant.')));
  if (con >= 3) out.push(say(true, 'The lines go opposite ways ' + con + ' times out of ' + m.length + ': you can hear both of them.')); else out.push(say(null, 'The lines go the same way most of the time. Try one more place where they go opposite ways.'));
  const run = longest(all, x => x === 3) >= 5 || longest(all, x => x === 6) >= 5; if (run) out.push(say(null, 'Five or more thirds or sixths in a row: sweet, but the second line is only a shadow of the first.'));
  if (longest(mine.map((x, i) => (i ? mine[i - 1].midi === x.midi : false)), Boolean) >= 2) out.push(say(null, 'It stays on one note for a while. A line wants to go somewhere, unless you mean a drone.'));
  const jump = mine.slice(1).filter((x, i) => steps(mine[i], x) >= 4).length; if (jump > 2) out.push(say(null, 'It leaps by a fifth or more ' + jump + ' times. Can you sing it?'));
  return { marks, notes: out, done: true, clean: !out.some(x => x.good === false) };
}
const NUM = { 1: 'unison', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'octave' };
const longest = (a, f) => { let k = 0, best = 0; a.forEach(x => { k = f(x) ? k + 1 : 0; best = Math.max(best, k); }); return best; };

/* ---------- Harmonise it ---------- */
/* A tune of eight bars to put chords under: one a bar */
export function newTune(r = Math.random) { for (let i = 0; i < 60; i++) { const q = phraseCard(pick(r, ['b:period', 'b:sentence', 'b:contrast']), r); if (q) return { key: q.key, line: q.line, bars: 8 }; } return null; }
/* The chords on offer for a key, the plain ones first, then a few with a note from outside */
export function palette(key) {
  const own = [0, 1, 2, 3, 4, 5].map(d => chordOn(key, d)).concat(chordOn(key, 4, true), chordOn(key, 1, true)), out = own.map(c => Object.assign(c, { num: numeralOf(c, key).text, spice: false }));
  if (!key.minor) [[3, 'iv', keyWith(key.fifths - 3, true)], [6, '♭VII', keyWith(key.fifths - 2)]].forEach(([d, num, k]) => { const c = chordOn(k, d === 3 ? 3 : 0); out.push(Object.assign(c, { num, spice: true })); });
  return out.filter((c, i, a) => a.findIndex(x => x.sym === c.sym) === i);
}
/* how much of a bar's melody a chord holds: { share of the time, first: is the note on beat 1 in it } */
export function fit(line, bar, c, barQ = 4) {
  const ns = line.filter(n => n.s < (bar + 1) * barQ - 1e-6 && n.e > bar * barQ + 1e-6), len = n => Math.min(n.e, (bar + 1) * barQ) - Math.max(n.s, bar * barQ), tot = ns.reduce((a, n) => a + len(n), 0), first = ns.find(n => n.s <= bar * barQ + 1e-6 && n.e > bar * barQ);
  return { share: tot ? ns.filter(n => c.pcs.includes(pc(n))).reduce((a, n) => a + len(n), 0) / tot : 1, first: !first || c.pcs.includes(pc(first)) };
}
export function noticeHarmony(q, chords) {
  const out = [], n = q.bars, barQ = q.barQ || 4, set = chords.slice(0, n);
  if (set.some(c => !c)) return [say(false, 'Bar ' + (set.findIndex(c => !c) + 1) + ' has no chord yet.')];
  const hard = [];
  set.forEach((c, i) => { const f = fit(q.line, i, c, barQ); if (f.share < 0.5) hard.push([i, c, f]); });
  hard.slice(0, 2).forEach(([i, c]) => { const x = q.line.find(m => m.s >= i * barQ - 1e-6 && m.s < (i + 1) * barQ && !c.pcs.includes(pc(m))); out.push(say(null, 'Bar ' + (i + 1) + ': most of the melody is outside ' + c.sym + (x ? ', such as ' + noteName(x) : '') + '. That is a colour or a mistake: only your ear can say which.')); });
  if (!hard.length) out.push(say(true, 'Every chord holds most of its bar’s melody.'));
  const cad = cadenceOf(set, q.key); out.push(cad ? say(cad !== 'half' && cad !== 'deceptive', 'It ends ' + set[n - 2].sym + ' to ' + set[n - 1].sym + ', ' + (cad === 'authentic' ? 'an ' : 'a ') + CADENCES[cad].name.toLowerCase() + ' cadence: ' + CADENCES[cad].text + '.') : say(null, 'It ends ' + set[n - 2].sym + ' to ' + set[n - 1].sym + '. ' + (numeralOf(set[n - 1], q.key).deg === 0 ? 'It is home, without a dominant to lead there.' : 'It doesn’t end at home. Is that what you want?')));
  const kinds = new Set(set.map(c => c.sym)).size, hold = longest(set.map((c, i) => i > 0 && set[i - 1].sym === c.sym), Boolean) + 1;
  if (hold >= 3) out.push(say(null, set.find((c, i) => i > 1 && set[i - 1].sym === c.sym && set[i - 2].sym === c.sym).sym + ' stays for ' + hold + ' bars. The melody has to carry them.'));
  out.push(say(null, 'You used ' + kinds + (kinds === 1 ? ' chord. ' : ' chords. ') + (kinds <= 3 ? 'Now try the same tune with one bar changed to a minor chord, and listen to what it does to the melody.' : 'Now try it with only three. What did the others give it?')));
  return out;
}

/* ---------- Borrow the frame ---------- */
/* What a passage gives you to build on, with its notes taken out: { bars, barQ, time, key, chords: [{ s, e, sym, pcs, … }],
   ends: [bars where a phrase ends, from 1], rhythm (the melody's own, as lengths) } or null when the app can't read it */
export function frameOf(score, sec, staff) {
  const whole = score.bars.slice(sec.from, sec.to).filter(b => b.len >= score.bars[Math.min(1, score.bars.length - 1)].len - 1e-6), b0 = whole[0];
  if (!b0 || whole.some(b => Math.abs(b.len - b0.len) > 1e-6)) return null;
  const from = b0.s, to = whole[whole.length - 1].s + b0.len, segs = harmony(score, from, to), k = keyOf(score, from, to, segs), line = lineIn(score, staff, from, to);
  const chords = segs.filter(g => g.rootNote && g.sym).map(g => { const f = { s: g.s - from, e: g.e - from, sym: g.sym, pcs: g.pcs, rootNote: g.rootNote, q: g.q, inv: g.inv }; return f; });
  if (!chords.length || !k) return null;
  const ends = phrasesOf(score, sec, staff).map(p => whole.indexOf(barAt(score, p.end.last.s)) + 1).filter(x => x > 0);
  return { bars: whole.length, barQ: b0.len, time: b0.time, key: k.key, chords, ends, first: b0.num, last: whole[whole.length - 1].num, rhythm: line.map(n => ({ s: n.s - from, e: Math.min(n.e, to) - from })) };
}
export function noticeFrame(f, mine) {
  const out = [], last = mine[mine.length - 1];
  if (mine.length < 4) return [say(false, 'Write a few more notes first.')];
  const at = t => f.chords.find(c => t >= c.s - 1e-6 && t < c.e - 1e-6), ones = mine.filter(n => Math.abs(n.s / f.barQ - Math.round(n.s / f.barQ)) < 1e-6 && at(n.s)), inn = ones.filter(n => at(n.s).pcs.includes(pc(n)));
  if (ones.length) out.push(say(inn.length >= ones.length * 0.6, inn.length + ' of the ' + ones.length + ' notes on beat 1 are in their chord.' + (inn.length === ones.length && ones.length > 3 ? ' Now lean on one: put a step above it on the beat and let it fall.' : '')));
  if (f.ends.length) { const hit = f.ends.filter(b => mine.some(n => Math.floor(n.s / f.barQ + 1e-6) + 1 === b && (n.e - n.s >= f.barQ * 0.4 || !mine.some(m => Math.abs(m.s - n.e) < 1e-3)))); out.push(say(hit.length === f.ends.length, hit.length === f.ends.length ? 'You breathe where the original does: bar ' + list(f.ends) + '.' : 'The original breathes in bar ' + list(f.ends) + '. Yours runs on in bar ' + list(f.ends.filter(b => !hit.includes(b))) + '.')); }
  if (at(last.s)) out.push(say(at(last.s).pcs.includes(pc(last)), 'It ends on ' + noteName(last) + (at(last.s).pcs.includes(pc(last)) ? ', a note of ' : ', outside ') + at(last.s).sym + '.'));
  return out;
}

/* ---------- Eight bars ---------- */
/* A rule or two for a short piece. check(line, ctx) gives true or false when the app can tell, null when only you can.
   from: the skills whose practice brings it up */
const tops = l => { const t = Math.max(...l.map(n => n.midi)); return l.filter(n => n.midi === t); };
export const RULES = [
  { id: 'peak', from: ['ivnames', 'study'], text: 'One highest note, used only once', check: l => tops(l).length === 1 },
  { id: 'steps', from: ['ivnames'], text: 'Only steps and thirds, with one leap of a fifth or more', check: l => l.slice(1).filter((n, i) => steps(l[i], n) >= 4).length === 1 && l.slice(1).every((n, i) => steps(l[i], n) !== 3) },
  { id: 'home', from: ['degrees', 'numeral'], text: 'End on the home note, and don’t play it on any beat 1 before that', check: (l, c) => !!l.length && pc(l[l.length - 1]) === c.home && !l.slice(0, -1).some(n => pc(n) === c.home && Math.abs(n.s / c.barQ - Math.round(n.s / c.barQ)) < 1e-6) },
  { id: 'rhythm', from: ['motif', 'rhythmTap', 'tuplets'], text: 'One bar’s rhythm at least four times, never with the same notes', check: (l, c) => { const by = {}; for (let b = 0; b < c.bars; b++) { const r = barRhythm(l, b, c.barQ); if (r.includes(',')) (by[r] = by[r] || []).push(l.filter(n => Math.floor(n.s / c.barQ + 1e-6) === b).map(n => n.midi).join()); } return Object.values(by).some(x => x.length >= 4 && new Set(x).size === x.length); } },
  { id: 'turned', from: ['motif'], text: 'Bar 3 is bar 1 upside down', check: (l, c) => { const bar = b => l.filter(n => Math.floor(n.s / c.barQ + 1e-6) === b), x = changeOf(bar(0), bar(2)); return !!x && x.how[0] === 'inverted'; } },
  { id: 'rests', from: ['phrasemap', 'improv'], text: 'A rest in at least three of the bars', check: (l, c) => { let k = 0; for (let b = 0; b < c.bars; b++) { const full = l.reduce((a, n) => a + Math.max(0, Math.min(n.e, (b + 1) * c.barQ) - Math.max(n.s, b * c.barQ)), 0); if (full < c.barQ - 0.2) k++; } return k >= 3; } },
  { id: 'period', from: ['phrasemap'], text: 'Bars 5 and 6 are bars 1 and 2 again; the ending is new', check: (l, c) => { const cut = (a, b) => l.filter(n => n.s >= a * c.barQ - 1e-6 && n.s < b * c.barQ - 1e-6).map(n => Math.round((n.s - a * c.barQ) * 48) + ':' + n.midi).join(); return cut(0, 2) === cut(4, 6) && cut(2, 4) !== cut(6, 8) && !!cut(0, 2); } },
  { id: 'five', from: ['notejob', 'scales'], text: 'Only five different notes', check: l => new Set(l.map(pc)).size <= 5 },
  { id: 'lean', from: ['notejob'], text: 'Lean on beat 1 at least twice: a note outside the chord that steps into it', check: () => null },
  { id: 'twelve', from: ['nokey'], text: 'No home: use all twelve notes before any comes back', check: l => new Set(l.slice(0, 12).map(pc)).size === 12 },
  { id: 'long', from: ['phrasemap', 'repertoire'], text: 'No two bars with the same rhythm', check: (l, c) => { const r = Array.from({ length: c.bars }, (_, b) => barRhythm(l, b, c.barQ)); return new Set(r).size === r.length; } },
  { id: 'fourths', from: ['ivnames', 'arpwarm'], text: 'At least three leaps of a fourth', check: l => l.slice(1).filter((n, i) => steps(l[i], n) === 3).length >= 3 }
];
/* Two rules that go together: one from what was practised lately, one at random, none twice running */
export function rulesFor(recent = [], last = [], r = Math.random) {
  const free = RULES.filter(x => !last.includes(x.id)), mine = free.filter(x => x.from.some(f => recent.includes(f))), a = pick(r, mine.length ? mine : free);
  const apart = [['twelve', 'five'], ['twelve', 'home'], ['twelve', 'period'], ['rhythm', 'long'], ['period', 'long'], ['turned', 'long'], ['steps', 'fourths']], b = pick(r, free.filter(x => x !== a && !apart.some(p => p.includes(a.id) && p.includes(x.id))));
  return [a.id, b.id];
}
export const ruleOf = id => RULES.find(x => x.id === id) || null;
/* a line as the draft Write by playing keeps (src/notate.js), to save or go on with */
export const toDraft = (line, { title = '', bpm = 80, time = '4/4', key = 'auto' } = {}) => ({ title, bpm, time, key, grid: 0.25, hold: true, notes: line.map(n => ({ s: n.s, e: n.e, midi: n.midi })) });
export { keyText, midiOf };
