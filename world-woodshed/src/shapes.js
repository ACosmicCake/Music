/* World Woodshed — how lines are made and related: how two parts move against each other, what a composer did to an idea,
   where phrases end and which of them are alike, and, for music without a key, cells and twelve-note rows counted in half
   steps. For the Composing quizzes (src/content/composing2.js), Guided score study and the writing exercises. A line is
   notes { s, e, midi, L, alter, oct } in order. The words for hints and answers are here too. Plain functions,
   test/composing2.test.js, test/writing.test.js. */
import { intervalOf, NUMBER } from './analysis.js';
import { stepOf, noteName, lineIn, midiOf } from './score.js';

const mod = (a, n) => ((a % n) + n) % n;
const near = (a, b) => Math.abs(a - b) < 1e-3;

/* ---------- two parts ---------- */
export const MOTIONS = {
  contrary: { name: 'Opposite ways', small: 'contrary', text: 'they move in opposite directions, which keeps two lines most independent' },
  oblique: { name: 'One stays', small: 'oblique', text: 'one holds while the other moves' },
  similar: { name: 'Same way', small: 'similar', text: 'both go the same way, but the distance between them changes' },
  parallel: { name: 'Same way, same distance', small: 'parallel', text: 'both go the same way and keep the same interval' }
};
/* how an upper and a lower part move from one moment to the next; null when neither moves */
export function motionOf(u1, l1, u2, l2) {
  const u = stepOf(u2) - stepOf(u1) || u2.midi - u1.midi, l = stepOf(l2) - stepOf(l1) || l2.midi - l1.midi;
  if (!u && !l) return null;
  if (!u || !l) return 'oblique';
  if (Math.sign(u) !== Math.sign(l)) return 'contrary';
  return stepOf(u2) - stepOf(l2) === stepOf(u1) - stepOf(l1) ? 'parallel' : 'similar';
}
/* the interval between two parts inside an octave (a twelfth is a fifth): 1 to 8, with its name */
export function between(u, l) {
  const iv = intervalOf(l, u), num = iv.num > 8 ? mod(iv.num - 1, 7) + 1 : iv.num;
  return { num: num === 1 && iv.num > 1 ? 8 : num, q: iv.q, iv, semis: mod(iv.semis, 12) };
}
/* clashes against a bass: seconds, fourths, sevenths and anything augmented or diminished */
export const clash = b => [2, 4, 7].includes(b.num) || !'PMm'.includes(b.q);
/* two perfect fifths or octaves in a row, both parts moving: 5, 8 or 0 */
export function parallelsAt(u1, l1, u2, l2) {
  if (motionOf(u1, l1, u2, l2) !== 'parallel') return 0;
  const a = between(u1, l1), b = between(u2, l2);
  return a.num === b.num && a.q === 'P' && b.q === 'P' && [5, 8, 1].includes(b.num) ? (b.num === 5 ? 5 : 8) : 0;
}
const way = (a, b) => (b.midi > a.midi ? 'up' : b.midi < a.midi ? 'down' : 'stays');
export const motionHints = (u1, l1, u2, l2) => [
  'Look at one part at a time. Which way does the upper one go, and which way the lower one?',
  'The upper part goes ' + noteName(u1) + ' to ' + noteName(u2) + '. The lower part goes ' + noteName(l1) + ' to ' + noteName(l2) + '.',
  !(u2.midi - u1.midi) || !(l2.midi - l1.midi) ? 'One of them is on the same note both times.' : way(u1, u2) !== way(l1, l2) ? 'One goes up and the other goes down.' : 'Both go ' + way(u1, u2) + '. Is the interval between them the same number before and after?'
];
export function motionWhy(u1, l1, u2, l2) {
  const m = motionOf(u1, l1, u2, l2), a = between(u1, l1), b = between(u2, l2);
  return 'The upper part ' + said(u1, u2) + ' and the lower part ' + said(l1, l2) + ': ' + MOTIONS[m].small + ' motion, ' + MOTIONS[m].text + '.' + (a.num !== b.num ? ' The interval between them goes from ' + art(NUMBER[a.num]) + ' to ' + art(NUMBER[b.num]) + '.' : m === 'parallel' ? ' They stay ' + art(NUMBER[a.num]) + ' apart.' : '');
}
const said = (a, b) => (a.midi === b.midi ? 'stays on ' + noteName(a) : 'goes ' + way(a, b) + ' from ' + noteName(a) + ' to ' + noteName(b));
const art = w => (/^[aeiou]/.test(w) && !/^uni/.test(w) ? 'an ' : 'a ') + w;
/* the outer parts of a stretch where the harmony changes: [{ s, u, l }], from sure chords only */
export function outerParts(score, staff, segs) {
  const line = segs.length ? lineIn(score, staff, segs[0].s - 8, segs[segs.length - 1].e) : [];
  return segs.map(g => { const u = line.find(n => n.s <= g.s + 1e-6 && n.e > g.s + 1e-6); return u && g.sure && g.bass && g.bass.s <= g.s + 1 && g.bass.staff !== staff && g.bass.midi < u.midi ? { s: g.s, e: g.e, u, l: g.bass } : null; });
}

/* ---------- what happened to an idea ---------- */
export const CHANGES = {
  moved: { name: 'Moved', small: 'same shape, other pitch', text: 'the same steps and leaps start on another note' },
  inverted: { name: 'Upside down', small: 'inversion', text: 'every step up is a step down of the same size, and the other way round' },
  backwards: { name: 'Backwards', small: 'retrograde', text: 'the same notes come from last to first' },
  longer: { name: 'Longer', small: 'augmentation', text: 'every note lasts twice as long' },
  shorter: { name: 'Shorter', small: 'diminution', text: 'every note lasts half as long' },
  rhythm: { name: 'Rhythm only', small: 'new notes', text: 'the rhythm is kept and the notes are new' },
  decorated: { name: 'Decorated', small: 'notes added', text: 'the notes are all there, in order, with others between them' },
  cut: { name: 'Cut short', small: 'fragment', text: 'only the beginning is left' }
};
const lens = x => x.map((n, i) => (i + 1 < x.length ? x[i + 1].s - n.s : n.e - n.s));
const leaps = x => x.slice(1).map((n, i) => stepOf(n) - stepOf(x[i]));
const halves = x => x.slice(1).map((n, i) => n.midi - x[i].midi);
const same = (a, b) => a.length === b.length && a.every((v, i) => near(v, b[i]));
const flat = x => x.every(v => !v);
/* The last note's length is often stretched to fill a bar, so it isn't compared */
const inTime = (a, b, k) => { const x = lens(a).slice(0, -1), y = lens(b).slice(0, -1); return x.length > 0 && x.every((v, i) => near(v * k, y[i])); };
/* How line b comes from line a: { how: [names from CHANGES], exact (in half steps too) } or null. Two at once are found when
   one of them is a change of pitch and the other of length. */
export function changeOf(a, b) {
  if (a.length < 3 || b.length < 2) return null;
  const A = leaps(a), out = { how: [], exact: true };
  if (a.length === b.length) {
    const B = leaps(b), neg = A.map(v => -v || 0), back = A.slice().reverse().map(v => -v || 0), speed = inTime(a, b, 1) ? '' : inTime(a, b, 2) ? 'longer' : inTime(a, b, 0.5) ? 'shorter' : null;
    const ra = lens(a).reverse(), backTime = [1, 2, 0.5].find(k => ra.slice(1, -1).every((v, i) => near(v * k, lens(b)[i + 1])));
    if (same(A, B) && speed !== null) { if (stepOf(a[0]) !== stepOf(b[0]) || a[0].midi !== b[0].midi) out.how.push('moved'); out.exact = same(halves(a), halves(b)); if (speed) out.how.push(speed); return out.how.length ? out : null; }
    if (same(neg, B) && !flat(A) && speed !== null) { out.how.push('inverted'); out.exact = same(halves(a).map(v => -v || 0), halves(b)); if (speed) out.how.push(speed); return out; }
    if (same(back, B) && !flat(A) && (speed !== null || backTime)) { out.how.push('backwards'); out.exact = same(halves(a).reverse().map(v => -v || 0), halves(b)); return out; }
    if (speed === '' && new Set(lens(a).slice(0, -1)).size > 1) { out.how.push('rhythm'); return out; }
    return null;
  }
  if (b.length < a.length && b.length >= 2) { const h = a.slice(0, b.length); return same(leaps(h), leaps(b)) && (b.length < 3 || inTime(h, b, 1)) ? { how: ['cut'], exact: same(halves(h), halves(b)) } : null; }
  // the idea's notes in order at the same places, with others between them, moved or not
  const move = stepOf(b[0]) - stepOf(a[0]), t = b[0].s - a[0].s;
  if (b.length <= a.length * 3 && a.every(n => b.some(m => near(m.s, n.s + t) && stepOf(m) === stepOf(n) + move))) return { how: ['decorated'], exact: false };
  return null;
}
const DONE = { moved: 'moved', inverted: 'turned upside down', backwards: 'played backwards', longer: 'made longer', shorter: 'made shorter', rhythm: 'kept only as a rhythm', decorated: 'decorated', cut: 'cut short', again: 'back as it was' };
export const changeName = c => c.how.map(k => DONE[k]).join(' and ');
const names = x => x.map(noteName).join(' ');
const path = x => x.map(v => (v > 0 ? '↑' : v < 0 ? '↓' : '=') + (v ? Math.abs(v) + 1 : '')).join(' ');
export function changeHints(a, b, c) {
  const k = c.how[0], pitch = ['moved', 'inverted', 'backwards'].includes(k);
  return [
    'Compare two things apart from each other: the rhythm first, then the shape of the line, up and down.',
    ['longer', 'shorter'].includes(k) ? 'The shape first: is it the same? Then count how long each note lasts in both.' : k === 'cut' || k === 'decorated' ? 'Count the notes: ' + a.length + ' in the first, ' + b.length + ' in the second. Which of the first are in the second?' : 'The rhythm is ' + (k === 'backwards' && !inTime(a, b, 1) ? 'turned round' : 'the same') + '. Now the shape: ' + path(leaps(a)) + ' in the first (the number is the interval).',
    pitch || k === 'rhythm' ? 'The second goes ' + path(leaps(b)) + '. Read it beside the first one, forwards and then from its end.' : ['longer', 'shorter'].includes(k) ? 'The first note lasts ' + beats(lens(a)[0]) + ' in the first and ' + beats(lens(b)[0]) + ' in the second.' : 'The first is ' + names(a) + ', the second ' + names(b) + '.'
  ];
}
const beats = q => (near(q, 1) ? 'one beat' : near(q, 0.5) ? 'half a beat' : near(q, 0.25) ? 'a quarter of a beat' : +q.toFixed(2) + ' beats');
export function changeWhy(a, b, c) {
  return 'It is the idea ' + changeName(c) + ': ' + c.how.map(k => CHANGES[k].text).join(', and ') + '. ' + names(a) + ' becomes ' + names(b) + (c.how[0] === 'moved' || c.how[0] === 'inverted' ? (c.exact ? ', to the half step.' : ', staying in the key, so some steps change size by a half step.') : '.');
}
/* A changed copy of an idea, on the notes of a key (alters: the signature's sign per letter): how a composer in a key does it */
export function change(idea, how, alters, by = 1) {
  const put = (step, s, e) => { const L = mod(step, 7), oct = Math.floor(step / 7), alter = alters[L]; return { L, alter, oct, midi: midiOf(L, alter, oct), s, e }; };
  const t0 = idea[0].s, st = idea.map(stepOf), len = lens(idea), k = how === 'longer' ? 2 : how === 'shorter' ? 0.5 : 1;
  if (how === 'moved') return idea.map((n, i) => put(st[i] + by, n.s, n.e));
  if (how === 'inverted') return idea.map((n, i) => put(2 * st[0] - st[i], n.s, n.e));
  if (how === 'longer' || how === 'shorter') return idea.map(n => Object.assign({}, n, { s: t0 + (n.s - t0) * k, e: t0 + (n.e - t0) * k }));
  if (how === 'backwards') { let t = t0; return idea.slice().reverse().map((n, i) => { const l = len[len.length - 1 - i], x = Object.assign({}, n, { s: t, e: t + l }); t += l; return x; }); }
  if (how === 'cut') return idea.slice(0, Math.max(2, Math.ceil(idea.length / 2)));
  return idea.slice();
}
/* The places in a line where an idea comes back: [{ notes, change }], none of them overlapping it or each other. The idea is
   taken at the same length of notes; rhythm-only returns count when they stand at the same place in the bar. */
export function returnsOf(line, from, n, barQ = 4) {
  const idea = line.slice(from, from + n), out = []; let i = from + n;
  while (i + n <= line.length) {
    const w = line.slice(i, i + n), gap = w.some((x, k) => k && x.s - w[k - 1].e > 1.01), c = gap ? null : changeOf(idea, w) || (same(leaps(idea), leaps(w)) && inTime(idea, w, 1) ? { how: ['again'], exact: true } : null);
    const inPlace = near(mod(w[0].s - idea[0].s, barQ), 0);
    if (c && (inPlace || !['rhythm', 'again'].includes(c.how[0]))) { out.push({ notes: w, change: c }); i += n; } else i++;
  }
  return out;
}
/* The idea a passage is made of: three to six notes that come back most after they are first heard, in as many ways as possible */
export function ideaOf(line, barQ = 4) {
  let best = null;
  for (let from = 0; from < Math.max(1, line.length * 0.6); from++) for (let n = 3; n <= 6; n++) {
    const idea = line.slice(from, from + n);
    if (idea.length < n || idea.some((x, k) => k && x.s - idea[k - 1].e > 0.51) || flat(leaps(idea)) || new Set(lens(idea)).size < 2 && new Set(leaps(idea).map(Math.sign)).size < 2 || n === 3 && new Set(lens(idea).slice(0, -1)).size < 2) continue;
    const back = returnsOf(line, from, n, barQ).filter(r => r.change.how[0] !== 'rhythm' || n > 3), kinds = new Set(back.map(r => r.change.how[0])).size;
    const good = back.reduce((a, r) => a + ({ rhythm: 0.6, again: 0.5, cut: 0.4 }[r.change.how[0]] || 1), 0) * n * 0.5 + kinds - from * 0.05;
    if (n === 3) for (let j = back.length - 1; j >= 0; j--) if (!['moved', 'inverted', 'again'].includes(back[j].change.how[0]) || !near(mod(back[j].notes[0].s - idea[0].s, barQ), 0)) back.splice(j, 1);
    if (back.some(r => r.change.how[0] !== 'again') && (!best || good > best.good)) best = { from, n, idea, back, good };
  }
  return best;
}

/* ---------- phrases ----------
   Where a melody breathes: a rest, or a note much longer than those around it, best at the end of the second, fourth or
   eighth bar. → [{ e (when it ends), bar (its place), last: note, why: 'rest' | 'long' }] */
export function phraseEnds(score, sec, staff) {
  const more = lineIn(score, staff, sec.s, sec.e + 8), line = more.filter(n => n.s < sec.e - 1e-6), out = [];
  if (line.length < 4) return out;
  const len = lens(line).slice().sort((a, b) => a - b), mid = len[Math.floor(len.length / 2)], barI = t => { let k = 0; score.bars.forEach((b, i) => { if (b.s <= t + 1e-6) k = i; }); return k; };
  const all = line.map((n, i) => {
    const next = more[i + 1], rest = next ? next.s - n.e : 9, long = n.e - n.s, bar = barI(n.s);
    if (rest < 0.24 && long < Math.max(1.4, mid * 1.9)) return null;
    return { e: n.e, bar, last: n, i, why: rest >= 0.24 ? 'rest' : 'long', also: [], v: Math.min(2, rest) + Math.min(2, long / mid) * 0.5 };
  }).filter(Boolean);
  let from = barI(line[0].s) + (score.bars[barI(line[0].s)].len < 2 && line[0].s === sec.s ? 1 : 0);
  while (from < sec.to) {
    const pick = all.filter(x => x.bar - from >= 1 && x.bar - from <= 7).map(x => ({ x, v: x.v + ({ 2: 0.9, 4: 1.7, 8: 1 }[x.bar - from + 1] || 0) })).sort((a, b) => b.v - a.v)[0];
    if (!pick || pick.v < 1.7) break;
    pick.x.also = all.filter(x => x.bar > from && x.bar !== pick.x.bar && x.bar - from <= 7 && x.v > 1.3).sort((a, b) => b.v - a.v).map(x => x.bar).filter((b, i, a) => a.indexOf(b) === i).slice(0, 2); // other places to hear it
    out.push(pick.x); from = pick.x.bar + 1;
    // the next phrase may start before the bar line
    const nx = line[pick.x.i + 1]; if (!nx) break;
  }
  return out;
}
/* the phrases of a passage as lines, from their ends */
export function phrasesOf(score, sec, staff) {
  const line = lineIn(score, staff, sec.s, sec.e), ends = phraseEnds(score, sec, staff), out = []; let i = 0;
  ends.forEach(x => { const notes = line.slice(i, x.i + 1); if (notes.length > 2) out.push({ notes, end: x }); i = x.i + 1; });
  return out;
}
/* How a phrase begins beside an earlier one: 'same' (the same notes), 'like' (the same rhythm or shape) or 'new' */
export function alike(a, b, n = 5) {
  const x = a.slice(0, n), y = b.slice(0, n), k = Math.min(x.length, y.length);
  if (k < 3) return 'new';
  const p = x.slice(0, k), q = y.slice(0, k), notes = p.filter((v, i) => stepOf(v) === stepOf(q[i])).length, time = lens(p).slice(0, -1).filter((v, i) => near(v, lens(q)[i])).length;
  if (notes === k && time >= k - 2) return 'same';
  return (notes >= k - 1 || same(leaps(p), leaps(q))) && time >= k - 3 || time === k - 1 && new Set(lens(p).slice(0, -1)).size > 1 ? 'like' : 'new';
}

/* ---------- music without a key: cells and rows, in half steps ---------- */
export const ROW_FORMS = {
  P: { name: 'Moved', small: 'transposed', text: 'the same half steps in the same order, from another note' },
  I: { name: 'Upside down', small: 'inversion', text: 'the same numbers of half steps, each in the other direction' },
  R: { name: 'Backwards', small: 'retrograde', text: 'read from the last note to the first' },
  RI: { name: 'Both', small: 'backwards and upside down', text: 'turned over, then read from the end' }
};
/* pitch classes from one note to the next, −5 to 6: a row may put any note in any octave */
export const pcSteps = pcs => pcs.slice(1).map((p, i) => { const d = mod(p - pcs[i], 12); return d > 6 ? d - 12 : d; });
const eq = (a, b) => a.length === b.length && a.every((v, i) => mod(v - b[i], 12) === 0);
/* which forms of a the notes b are: ['P'], or several when the shape is symmetrical, [] when none */
export function formsOf(a, b) {
  if (a.length !== b.length || a.length < 3) return [];
  const d = pcSteps(a), x = pcSteps(b), neg = d.map(v => -v), out = [];
  if (eq(d, x)) out.push('P');
  if (eq(neg, x)) out.push('I');
  if (eq(neg.slice().reverse(), x)) out.push('R');
  if (eq(d.slice().reverse(), x)) out.push('RI');
  return out;
}
export const makeForm = (a, form, start) => { const d = pcSteps(a), seq = form === 'P' ? d : form === 'I' ? d.map(v => -v) : form === 'R' ? d.slice().reverse().map(v => -v) : d.slice().reverse(), out = [mod(start, 12)]; seq.forEach(v => out.push(mod(out[out.length - 1] + v, 12))); return out; };
export const halfText = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
export const formHints = (a, b) => { const x = pcSteps(a).slice(0, 5), y = pcSteps(b); return [
  'Letters and keys don’t help here. Count half steps from each note to the next, up as + and down as −. An octave more or less makes no difference.',
  'The first goes ' + x.map(halfText).join(' ') + (a.length > 6 ? ' …' : '') + '. Now count the second.',
  'The second goes ' + y.slice(0, 5).map(halfText).join(' ') + (b.length > 6 ? ' … and ends ' + y.slice(-3).map(halfText).join(' ') : '') + '. Same signs, opposite signs, or the first one read from the end?'
]; };
export const formWhy = (a, b, f) => { const d = pcSteps(a), y = pcSteps(b), cut = z => z.slice(0, 5).map(halfText).join(' ') + (z.length > 5 ? ' …' : ''); return 'Half steps: ' + cut(d) + ' in the first, ' + cut(y) + ' in the second. ' + ({ P: 'The same numbers, so it is the same shape moved.', I: 'The same numbers with every sign turned, so it is upside down.', R: 'Read from the end with the signs turned it is the first one, so it is backwards.', RI: 'Read from the end it has the first one’s numbers with their signs, so it is both: upside down and backwards.' })[f]; };
/* how far a stretch is from having a key: the share of its time whose harmony the app can't name */
export function homeless(segs) { const all = segs.reduce((a, g) => a + g.e - g.s, 0), known = segs.filter(g => g.sure).reduce((a, g) => a + g.e - g.s, 0); return all ? 1 - known / all : 1; }
