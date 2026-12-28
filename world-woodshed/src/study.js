/* World Woodshed — Guided score study: which spots of a passage to ask about, in what order, how much help comes with
   each, what could be said about why a composer did it, and the ideas worth taking away. The app never says what is
   there before you have looked: a spot is a question, and only spots src/analysis.js is sure of are asked. Plain functions,
   test/study.test.js; the page is src/tools/study.js, what is kept src/studystate.js. */
import { noteName, stepOf, notesIn, barAt, beatQ, lineIn, placeText } from './score.js';
import { intervalOf, harmony, jobsIn, segSym, chordAt, classes, CHORDS, NUMBER, JOBS, TONE } from './analysis.js';
import { an } from './explain.js';
import { keyOf, keyWith, keyText, keyId, keyHints, keyWhy, numeralOf, numeralHints, numeralWhy, cadenceOf, cadenceHints, cadenceWhy, CADENCES } from './tonal.js';
import { outerParts, motionOf, motionHints, motionWhy, parallelsAt, MOTIONS, ideaOf, changeHints, changeWhy, CHANGES, phrasesOf, alike, formsOf, formHints, formWhy, ROW_FORMS, homeless } from './shapes.js';
import { DEG, DEG7, BORROWED } from './content/composing2.js';

const mod = (a, n) => ((a % n) + n) % n;
export const SECTION = 8;
/* The layers, in the order they are looked at: each builds on the one before */
export const LAYERS = [
  { id: 'phrases', name: 'Phrases', skill: 'phrasemap', extra: true, n: 3, about: 'Where the melody breathes, and which phrases are alike.' },
  { id: 'intervals', name: 'Intervals', skill: 'ivnames', ask: 'What interval is this?', about: 'How far apart the notes of the melody are, and where it leaps.' },
  { id: 'chords', name: 'Chords', skill: 'chordread', ask: 'What chord are these notes?', about: 'Which chords the notes add up to, and what is in the bass.' },
  { id: 'numerals', name: 'Key and numerals', skill: 'numeral', extra: true, n: 4, about: 'Where home is, how far each chord is from it, and how the passage comes to rest.' },
  { id: 'jobs', name: 'What notes do', skill: 'notejob', ask: 'What is the marked note doing?', about: 'Which melody notes belong to the chord, and what the others are for.' },
  { id: 'motifs', name: 'Motifs', skill: 'motif', extra: true, n: 3, about: 'Where a short idea comes back, and what was done to it.' },
  { id: 'lines', name: 'Two lines', skill: 'lines', extra: true, n: 3, about: 'How the melody and the bass move against each other.' },
  { id: 'cells', name: 'Without a key', skill: 'nokey', extra: true, n: 3, about: 'For passages with no home note: a few notes that come back moved, upside down or backwards.' }
];
/* extra layers are offered only where there is something in them to ask */
export const layerOf = id => LAYERS.find(l => l.id === id);

/* Only some staves of a score (a big score is studied a few parts at a time) */
export const pickStaves = (score, list) => (list && list.length ? Object.assign({}, score, { notes: score.notes.filter(n => list.includes(n.staff)) }) : score);
/* The staff the melody is on: the first with notes in it */
export const melodyStaff = score => { const has = new Set(score.notes.map(n => n.staff)); return (score.staves.find(s => has.has(s.i)) || { i: 0 }).i; };

/* The passages: [{ i, from, to (bar places, to not in it), s, e, name }]; a pickup goes with the first, a last bit shorter
   than half with the one before */
export function sectionsOf(score, len = SECTION) {
  const n = score.bars.length, out = [], pickup = n > 1 && score.bars[0].len < score.bars[1].len - 1e-6 ? 1 : 0;
  for (let a = 0; a < n;) { const b = Math.min(n, a + len + (a === 0 ? pickup : 0)); out.push([a, b]); a = b; }
  if (out.length > 1 && out[out.length - 1][1] - out[out.length - 1][0] < len / 2) { const l = out.pop(); out[out.length - 1][1] = l[1]; }
  return out.map(([from, to], i) => { const first = score.bars[from], last = score.bars[to - 1]; return { i, from, to, s: first.s, e: last.s + last.len, name: to - from > 1 ? 'Bars ' + (i === 0 && pickup ? score.bars[1] : first).num + '–' + last.num : 'Bar ' + first.num }; });
}

/* The chord of a stretch, in the words of src/explain.js (as chordsOf gives them) */
export function chordOf(score, g) {
  const tones = [0].concat(CHORDS[g.q].t).map((t, i) => (i ? notesIn(score, g.s, g.e).find(n => mod(n.midi, 12) === g.pcs[i] && mod(n.L - g.rootNote.L, 7) === i * 2) || null : g.rootNote));
  return { root: g.rootNote, q: g.q, tones, inv: g.inv, bass: g.bass, sym: g.sym, name: g.name, missing: tones[2] ? [] : ['5th'] };
}

/* ---------- the spots ----------
   { key, layer, s, e (what to look at, in quarters), notes (to mark), kind (spots alike share it), item (its place in the
   layer's quiz skill), good (how much there is to learn here), … iv | chord, seg | job } */
const NAT = n => !n.alter;
const spotKey = (layer, n) => layer + ':' + n.staff + ':' + Math.round(n.s * 48) + ':' + n.midi;
export function intervalSpots(score, sec, staff = melodyStaff(score)) {
  const line = lineIn(score, staff, sec.s, sec.e), top = Math.max(...line.map(n => n.midi)), out = [];
  line.forEach((a, i) => {
    const b = line[i + 1];
    if (!b || b.s - a.e > 0.26) return;
    const iv = intervalOf(a, b);
    if (iv.rare || iv.semis === 0 || iv.num > 12) return;
    const odd = 'Ad'.includes(iv.q), plain = NAT(a) && NAT(b);
    const item = (odd ? 'o:' : iv.num > 8 ? 'b:' : plain ? 'w:' : 'a:') + iv.id;
    out.push({ key: spotKey('intervals', a), layer: 'intervals', s: a.s, e: b.e, notes: [a, b], iv, item, kind: iv.id, good: (iv.num > 2 ? iv.num * 0.6 + 1 : 0.4) + (b.midi === top ? 1.5 : 0) + (odd ? 1 : 0) });
  });
  return out;
}
export function chordSpots(score, sec) {
  const segs = harmony(score, sec.s, sec.e);
  return segs.filter(g => g.sure && g.e - g.s >= 0.99).map(g => {
    const chord = chordOf(score, g), notes = notesIn(score, g.s, g.e);
    return { key: 'chords:' + Math.round(g.s * 48), layer: 'chords', s: g.s, e: g.e, notes, seg: g, chord, clean: g.out < 0.02, item: (chord.missing.length ? 'missing:' : 'grand:') + g.q, kind: g.q + ':' + g.inv, id: g.sym,
      good: 1 + (g.inv > 0 ? 1.4 : 0) + (chord.tones.length > 3 ? 1.2 : 0) - g.out * 6 };
  });
}
export function jobSpots(score, sec, staff = melodyStaff(score)) {
  const all = harmony(score, sec.s, sec.e);
  return jobsIn(score, staff, sec.s, sec.e, all).filter(j => j.chord && j.chord.sure).map(j => ({
    key: spotKey('jobs', j.note), layer: 'jobs', s: Math.min(j.note.s, j.from && j.job !== 'chord' ? j.from.s : j.note.s), e: Math.max(j.note.e, j.to && j.job !== 'chord' ? j.to.e : j.note.e), notes: [j.note], job: j, seg: j.chord, item: 'j:' + j.job, kind: j.job,
    good: { chord: 0.6, passing: 1.2, neighbour: 1.6, suspension: 3, appoggiatura: 3, anticipation: 2.4, escape: 2.4 }[j.job] + (j.note.e - j.note.s >= 1 ? 0.5 : 0)
  }));
}
/* The layers that ask in words of their own carry the whole question: { ask, steps, right, hints, answer, name, also (other
   answers that can be heard, with what to say), whole (show the whole passage, not only the spot) } */
const one = (options, label = '', more) => [Object.assign({ label, options }, more)];
export function phraseSpots(score, sec, staff = melodyStaff(score)) {
  const ph = phrasesOf(score, sec, staff), num = i => score.bars[i].num, out = [];
  ph.forEach((p, k) => {
    const from = barAt(score, p.notes[0].s).i, start = p.notes[0].s > score.bars[from].s + score.bars[from].len / 2 ? from + 1 : from, x = p.end, bars = [];
    for (let i = start; i < sec.to && i < start + 8; i++) bars.push([num(i), String(num(i))]);
    if (bars.length < 3) return;
    const say = 'The phrase that starts in bar ' + num(start) + ' ends in bar ' + num(x.bar) + ', on ' + noteName(x.last) + ': ' + (x.why === 'rest' ? 'the melody stops for a breath after it' : 'a longer note than those around it') + '.';
    out.push({ key: 'phrases:' + p.notes[0].id + ':e', layer: 'phrases', first: k === 0, s: p.notes[0].s, e: x.e, notes: [p.notes[0]], reveal: [x.last], whole: true, kind: 'end', item: 'e:' + Math.max(2, Math.min(5, x.bar - start + 1)), good: 2.5 - k * 0.2,
      ask: 'In which bar does ' + (k ? 'this' : 'the first') + ' phrase end?', steps: one(bars), right: [num(x.bar)], also: x.also.map(i => [String(num(i)), 'You can hear a breath there too. ' + say]),
      hints: ['Sing it from the coloured note. Where would you breathe?', 'Look for a rest, or for a note longer than its neighbours, with something new after it.', 'It is ' + (x.why === 'rest' ? 'just before a rest' : 'on a long note') + ', ' + (x.bar - start < 4 ? 'within four bars.' : 'after more than four bars.')], answer: say, name: 'Phrase, bars ' + num(start) + '–' + num(x.bar) });
    if (!k) return;
    const a = ph[0], how = alike(a.notes, p.notes), at = [barAt(score, a.notes[0].s), barAt(score, p.notes[0].s)].map(b => b.num);
    const text = { same: 'It starts with the same notes, so it is heard as the same phrase again; what changes after that is what you notice.', like: 'It keeps the rhythm or the shape of the first start on other notes, so it sounds like an answer to it.', new: 'It starts with new music. That sets it apart from the first phrase.' }[how];
    out.push({ key: 'phrases:' + p.notes[0].id + ':a', layer: 'phrases', s: p.notes[0].s, e: x.e, notes: p.notes.slice(0, 5), beside: a.notes.slice(0, 5), whole: true, kind: 'alike:' + how, item: '', good: how === 'new' ? 1.4 : 2.4,
      ask: 'How does the phrase in bar ' + at[1] + ' start, beside the one in bar ' + at[0] + '?', steps: one([['same', 'The same'], ['like', 'Alike', 'rhythm or shape kept'], ['new', 'New']]), right: [how],
      hints: ['Compare only the first few notes of each. The rhythm first.', 'Then the shape: does the line go up and down in the same places?', 'The first starts ' + a.notes.slice(0, 5).map(noteName).join(' ') + ', the other ' + p.notes.slice(0, 5).map(noteName).join(' ') + '.'], answer: text, name: 'Bar ' + at[1] + ' beside bar ' + at[0] + ': ' + { same: 'the same start', like: 'alike', new: 'new music' }[how] });
  });
  return out;
}
export function numeralSpots(score, sec) {
  const segs = harmony(score, sec.s, sec.e), k = keyOf(score, sec.s, sec.e, segs), out = [];
  if (!k || !k.sure) return out;
  const key = k.key, m = key.minor ? 'm' : 'M', mode = key.minor ? 'minor' : 'major', rel = keyWith(key.fifths, !key.minor), dom = keyWith(key.fifths + (key.fifths > 5 ? -1 : 1), key.minor);
  const opts = [key, rel, dom].concat([k.second, keyWith(key.fifths + (key.fifths < -5 ? 2 : -1), key.minor)].filter(x => ![key, rel, dom].some(y => keyId(y) === keyId(x))).slice(0, 1));
  out.push({ key: 'numerals:key', layer: 'numerals', first: true, s: score.bars[Math.max(sec.from, sec.to - 2)].s, e: sec.e, notes: [], kind: 'key', item: Math.abs(key.fifths) <= 4 ? 'k:' + m + ':' + key.fifths : '', good: 2, ask: 'Which key is this passage in?', steps: one(opts.sort((a, b) => a.L - b.L || a.minor - b.minor).map(x => [keyId(x), keyText(x)])), right: [keyId(key)],
    hints: keyHints(key, k), answer: keyWhy(key, k), name: keyText(key) });
  segs.filter(g => g.sure && g.e - g.s >= 0.99).forEach(g => {
    const n = numeralOf(g, key), seven = CHORDS[g.q].t.length > 2;
    if (!n.own && n.to === null) return;
    const list = n.to !== null ? [n.text].concat(BORROWED.map(b => b[0]), 'V7').filter((x, i, a) => a.indexOf(x) === i).slice(0, 6) : (seven ? DEG7 : DEG)[mode];
    if (!list.includes(n.text)) return;
    const kind = n.to !== null ? 'b' : seven ? 's' : 'n', item = kind === 'b' ? (key.minor || n.deg !== 4 ? '' : 'b:M:' + n.to) : kind + ':' + m + ':' + n.deg;
    out.push({ key: 'numerals:' + Math.round(g.s * 48), layer: 'numerals', s: g.s, e: g.e, notes: notesIn(score, g.s, g.e), kind: n.text, id: n.text, item, seg: g, numeral: n, good: 1 + (n.to !== null ? 2 : 0) + (n.deg ? 0.6 : 0) + (seven ? 0.4 : 0), ask: 'In ' + keyText(key) + ', which numeral is this chord?', steps: one(list.slice().sort((a, b) => (n.to !== null ? a.localeCompare(b) : 0)).map(t => [t, t])), right: [n.text], hints: numeralHints(g, key, n), answer: numeralWhy(g, key, n), name: n.text + ' (' + segSym(g) + ')' });
  });
  const last = segs.slice(-2), cad = last.length > 1 && last.every(g => g.sure) ? cadenceOf(last, key) : null;
  if (cad) out.push({ key: 'numerals:end', layer: 'numerals', s: last[0].s, e: last[1].e, notes: notesIn(score, last[0].s, last[1].e), kind: 'cadence', item: 'c:' + m + ':' + cad, good: 3, ask: 'How do these bars come to rest?', steps: one(Object.keys(CADENCES).map(c => [c, CADENCES[c].name, CADENCES[c].small])), right: [cad], hints: cadenceHints(last, key), answer: cadenceWhy(cad, last, key), name: CADENCES[cad].name + ' cadence' });
  return out;
}
export function motifSpots(score, sec, staff = melodyStaff(score)) {
  const line = lineIn(score, staff, sec.s, sec.e), x = ideaOf(line, score.bars[Math.min(sec.from + 1, score.bars.length - 1)].len);
  if (!x) return [];
  const ks = ['moved', 'inverted', 'backwards', 'longer', 'shorter', 'rhythm'];
  const seen = new Set(), fresh = r => { const k = r.notes.map(n => n.midi).join(); if (seen.has(k)) return false; seen.add(k); return true; };
  return x.back.filter(r => r.change.how.length === 1 && ks.includes(r.change.how[0]) && fresh(r)).map(r => ({
    key: spotKey('motifs', r.notes[0]) + ':' + r.notes.length, layer: 'motifs', s: x.idea[0].s, e: r.notes[r.notes.length - 1].e, notes: r.notes, beside: x.idea, whole: true, kind: r.change.how[0], item: 'x:' + r.change.how[0], good: { moved: 2, rhythm: 1.4 }[r.change.how[0]] || 2.6, change: r.change,
    ask: 'The marked notes come from the ones before. What happened to them?', steps: one(ks.map(k => [k, CHANGES[k].name, CHANGES[k].small])), right: [r.change.how[0]], hints: changeHints(x.idea, r.notes, r.change), answer: changeWhy(x.idea, r.notes, r.change), name: x.idea.map(noteName).join(' ') + ' → ' + r.notes.map(noteName).join(' ') + ', ' + CHANGES[r.change.how[0]].name.toLowerCase()
  }));
}
export function lineSpots(score, sec, staff = melodyStaff(score)) {
  const o = outerParts(score, staff, harmony(score, sec.s, sec.e)), out = [];
  o.forEach((b, i) => {
    const a = o[i - 1]; if (!a || !b || b.u.s < a.s - 1e-6 && b.u === a.u && a.u.s < a.s) return;
    const v = [a.u, a.l, b.u, b.l], m = motionOf(...v), par = m && parallelsAt(...v);
    if (!m) return;
    out.push({ key: 'lines:' + Math.round(b.s * 48), layer: 'lines', s: a.s, e: Math.min(b.e, b.s + 1), notes: [...new Set(v)], kind: m, item: 'm:' + m, good: { contrary: 1.6, parallel: 2, similar: 1.4, oblique: 1.2 }[m] + (par ? 1.5 : 0), ask: 'How do the melody and the bass move here?', steps: one(Object.keys(MOTIONS).map(k => [k, MOTIONS[k].name, MOTIONS[k].small])), right: [m],
      hints: motionHints(...v), answer: motionWhy(...v) + (par ? ' These are parallel ' + (par === 5 ? 'fifths' : 'octaves') + ', which most teachers of this style tell you to avoid.' : ''), name: 'Melody and bass: ' + MOTIONS[m].small });
  });
  return out;
}
export function cellSpots(score, sec, staff = melodyStaff(score)) {
  const segs = harmony(score, sec.s, sec.e), k = keyOf(score, sec.s, sec.e, segs), line = lineIn(score, staff, sec.s, sec.e), out = [];
  if (line.length < 8 || homeless(segs) < 0.6 || (k && k.sure && homeless(segs) < 0.8)) return out;
  const pc = ns => ns.map(n => mod(n.midi, 12));
  for (const n of [5, 4, 3]) for (let from = 0; from < 4 && !out.length; from++) {
    const cell = line.slice(from, from + n), a = pc(cell);
    if (cell.length < n || new Set(a).size < 3) continue;
    for (let i = from + n; i + n <= line.length;) {
      const w = line.slice(i, i + n), f = formsOf(a, pc(w));
      if (f.length !== 1) { i++; continue; }
      out.push({ key: spotKey('cells', w[0]), layer: 'cells', s: cell[0].s, e: w[n - 1].e, notes: w, beside: cell, whole: true, kind: f[0], item: 'c:' + f[0], good: 2, ask: 'How are the marked notes made from the ones before?', steps: one(Object.keys(ROW_FORMS).map(q => [q, ROW_FORMS[q].name, ROW_FORMS[q].small])), right: [f[0]], hints: formHints(a, pc(w)), answer: formWhy(a, pc(w), f[0]), name: cell.map(noteName).join(' ') + ' → ' + w.map(noteName).join(' ') + ', ' + ROW_FORMS[f[0]].small });
      i += n;
    }
  }
  return out;
}
const SPOTS = { intervals: intervalSpots, chords: chordSpots, jobs: jobSpots, phrases: phraseSpots, numerals: numeralSpots, motifs: motifSpots, lines: lineSpots, cells: cellSpots };
export const spotsOf = (score, sec, layer, staff) => SPOTS[layer](score, sec, staff);

/* Which spots to ask, at most n: the ones with most to learn, no two alike while there are others, and the easiest first
   (the smallest interval, a plain chord before one turned over); one chord tone at least among the note jobs, or every
   answer would be "not in the chord" */
export function choose(spots, n = spots.length ? layerOf(spots[0].layer).n || 4 : 4) {
  // some questions have to come before the others: the key before the numerals
  const lead = spots.filter(x => x.first);
  if (lead.length) return lead.concat(choose(spots.filter(x => !x.first), n - lead.length));
  if (n < 1) return [];
  const left = spots.slice().sort((a, b) => b.good - a.good || a.s - b.s), out = [];
  while (out.length < n && left.length) {
    const seen = k => out.filter(x => x.kind === k.kind || (x.id && x.id === k.id)).length;
    let best = 0; left.forEach((x, i) => { if (x.good - seen(x) * 3 > left[best].good - seen(left[best]) * 3) best = i; });
    const x = left.splice(best, 1)[0];
    if (seen(x) >= 2 && out.length >= 2) break; // more of the same teaches nothing
    out.push(x);
  }
  if (out.length > 1 && out[0].layer === 'jobs' && !out.some(x => x.kind === 'chord')) { const c = left.filter(x => x.kind === 'chord').sort((a, b) => (b.notes[0].e - b.notes[0].s) - (a.notes[0].e - a.notes[0].s))[0]; if (c) out[out.length - 1] = c; }
  return out.sort((a, b) => a.good - b.good || a.s - b.s);
}
/* Another spot like one that was missed, not asked yet */
export const another = (spots, spot, asked) => spots.filter(x => !asked.includes(x.key) && x.kind === spot.kind)[0] || spots.filter(x => !asked.includes(x.key) && x.kind.split(':')[0] === spot.kind.split(':')[0])[0] || null;

/* ---------- how much help ----------
   worked: the app thinks aloud and you follow; joint: it gives you the start; alone: a hint only when you ask. Right by
   yourself moves on a stage; two misses running go back one. */
export const STAGES = ['worked', 'joint', 'alone'];
export function stageAfter(st, res) {
  const i = Math.max(0, STAGES.indexOf(st.stage)), good = res === 'ok' || res === 'seen', miss = good ? 0 : (st.miss || 0) + 1;
  if (good) return { stage: STAGES[Math.min(2, i + 1)], miss: 0 };
  return miss >= 2 ? { stage: STAGES[Math.max(0, i - 1)], miss: 0 } : { stage: STAGES[i], miss };
}
/* where to start a layer: someone who knows the quiz doesn't need it shown */
export const firstStage = tier => STAGES[Math.max(0, Math.min(2, tier - 1))];

/* ---------- why is it here? ----------
   A question to answer in your own words, and what the app would say, from what is on the page around the spot. */
export function whyOf(score, sec, spot, staff = melodyStaff(score)) {
  if (spot.layer === 'intervals') {
    const [a, b] = spot.notes, up = b.midi > a.midi;
    if (spot.iv.num < 3) return null;
    const line = lineIn(score, staff, sec.s, sec.e), next = line[line.indexOf(b) + 1], mids = line.map(n => n.midi), bits = [];
    const top = b.midi === Math.max(...mids) || a.midi === Math.max(...mids), low = b.midi === Math.min(...mids);
    if (up && b.midi === Math.max(...mids)) bits.push('it lands on ' + noteName(b) + ', the highest note of these bars, so the leap makes the peak'); else if (!up && a.midi === Math.max(...mids)) bits.push('it falls away from ' + noteName(a) + ', the highest note of these bars'); else if (low) bits.push('it reaches ' + noteName(b) + ', the lowest note of these bars');
    if (onBeat(score, b.s) === 1) bits.push('it lands on beat 1, where a leap is heard most');
    if (b.e - b.s >= 1.5 && b.e - b.s > a.e - a.s) bits.push('the note it reaches is held, so there is time to feel it');
    if (next && Math.abs(stepOf(next) - stepOf(b)) === 1 && Math.sign(next.midi - b.midi) === (up ? -1 : 1)) bits.push('the line then steps back the other way, which balances the leap');
    else if (next && Math.sign(next.midi - b.midi) === (up ? 1 : -1) && Math.abs(stepOf(next) - stepOf(b)) > 1) bits.push('it goes on leaping the same way, spelling out a chord');
    const g = chordAt(harmony(score, sec.s, sec.e), b.s);
    if (g && g.sure && [a, b].every(n => g.pcs.includes(mod(n.midi, 12)))) bits.push('both notes belong to ' + g.sym + ', so the leap is easy to sing');
    if (!bits.length) bits.push('it sets this place apart from the steps around it');
    return { ask: 'Why do you think the melody ' + (up ? 'leaps up' : 'drops') + ' here instead of stepping?', say: sentence(bits.slice(0, 3)), top };
  }
  if (spot.layer === 'chords') {
    const segs = harmony(score, 0, sec.e), i = segs.findIndex(g => Math.abs(g.s - spot.s) < 1e-6 || (g.s < spot.s && g.e > spot.s)), p = segs[i - 1], g = spot.seg;
    if (!p || !p.sure || p.sym === g.sym) return g.inv > 0 ? { ask: 'Why might the composer put ' + noteName(g.bass) + ' at the bottom here, and not ' + noteName(g.rootNote) + '?', say: 'A chord with its ' + TONE[g.inv] + ' in the bass is lighter and less final than with its root there, so the music keeps moving.' } : null;
    const fall = mod(p.root - g.root, 12), shared = g.pcs.filter(x => p.pcs.includes(x)).length, bass = g.bass.midi - p.bass.midi, bits = [];
    if (fall === 7 && mod(p.rootNote.L - g.rootNote.L, 7) === 4) bits.push('the root falls a fifth from ' + noteName(p.rootNote) + ' to ' + noteName(g.rootNote) + ', the strongest way one chord leads to another'); else if (fall === 5 && mod(g.rootNote.L - p.rootNote.L, 7) === 4) bits.push('the root rises a fifth from ' + noteName(p.rootNote) + ' to ' + noteName(g.rootNote) + ', which opens the music out');
    if (shared >= 2) bits.push('the two chords share ' + (shared === 2 ? 'two notes' : 'three notes') + ', so the change is soft'); else if (!shared) bits.push('the two chords share no notes, so the change is a real step to somewhere else');
    if (bass && g.inv !== null && p.inv !== null && Math.abs(bass) <= 2) bits.push('the bass moves only a step, ' + noteName(p.bass) + ' to ' + noteName(g.bass) + (g.inv > 0 || p.inv > 0 ? ', which is what turning a chord over is for' : ''));
    if (g.pcs.length > 3) bits.push('the 7th, ' + noteName(spot.chord.tones[3] || g.rootNote) + ', is a note that wants to move on');
    if (!bits.length) bits.push('it gives the melody notes above it a different colour');
    return { ask: 'How does ' + segSym(g) + ' feel after ' + segSym(p) + ', and what makes it feel that way?', say: sentence(bits.slice(0, 3)) };
  }
  if (spot.layer === 'motifs') return { ask: 'Why bring the idea back this way, and not just as it was?', say: { moved: 'Moved, it is the same thought from another height: easy to recognise, and the music has gone somewhere.', inverted: 'Turned over, it still belongs to the piece, but it answers the first shape instead of repeating it.', backwards: 'Backwards, few people hear where it comes from, yet it keeps the same steps, so it fits.', longer: 'Slower, the idea gets weight, often to make an ending or a high point.', shorter: 'Faster, the idea builds pressure and drives on.', rhythm: 'The rhythm alone is enough to recognise it, so the notes are free to follow the harmony.' }[spot.kind] };
  if (spot.layer === 'numerals') return spot.kind === 'key' ? null : spot.kind === 'cadence' ? { ask: 'What does ending this way let the next bars do?', say: { authentic: 'It closes. Whatever comes next can start afresh.', half: 'It leaves the door open, so the next bars have to answer.', plagal: 'It settles gently after the real ending has already happened.', deceptive: 'It holds back the ending, so the composer gets to say more.' }[spot.right[0]] } : spot.numeral.to !== null ? { ask: 'What does this borrowed chord do that a plain chord of the key would not?', say: 'Its note from outside the key leads by a half step into the next chord, so for a moment that chord feels like home.' } : null;
  if (spot.layer === 'lines') return spot.kind === 'contrary' ? { ask: 'Melody and bass go opposite ways here. What does that do to the sound?', say: 'The space between them opens or closes, and you can follow both. It is the safest way to make two parts sound like two.' } : null;
  if (!['jobs'].includes(spot.layer)) return null;
  const say = {
    suspension: 'The note is right, then the chord moves under it and it is wrong for a moment, then it gives in. That small ache and release is made by timing alone: the same note a beat earlier would say nothing.',
    appoggiatura: 'Leaning on a note outside the chord, on the beat, makes the ear want the next one. Start on the chord tone instead and the line is correct but says less.',
    passing: 'It keeps the line moving by step between two chord tones. Without it the melody would only spell out the chord.',
    neighbour: 'It keeps a repeated note alive: the melody stays in one place and still moves.',
    anticipation: 'Arriving early pushes the music into the next chord: the ear hears where it is going before the harmony gets there.',
    escape: 'It steps off the chord the wrong way before going where it was heading, a small flourish that hides a plain leap.'
  }[spot.kind];
  return say ? { ask: 'Leave the marked note out, or put a chord tone there. What would the melody lose?', say } : null;
}
const sentence = bits => { const t = bits.length > 1 ? bits.slice(0, -1).join('; ') + '; and ' + bits[bits.length - 1] : bits[0]; return t[0].toUpperCase() + t.slice(1) + '.'; };
/* which beat of its bar a moment is (1 for the first), or 0 off the beat */
export function onBeat(score, t) { const b = barAt(score, t), k = (t - b.s) / beatQ(b.time); return Math.abs(k - Math.round(k)) < 1e-3 ? Math.round(k) + 1 : 0; }

/* ---------- ideas to steal ----------
   At most three things these bars do that can be tried in music of your own: { id, text (what happens), try (what to do) } */
export function ideasIn(score, sec, staff = melodyStaff(score)) {
  const out = [], at = t => placeText(score, t).split(',')[0], line = lineIn(score, staff, sec.s, sec.e);
  if (line.length < 4) return out;
  const iv = intervalSpots(score, sec, staff), leaps = iv.filter(x => x.iv.num >= 4), top = Math.max(...line.map(n => n.midi)), peak = leaps.find(x => x.notes[1].midi === top) || null;
  if (peak && line.filter(n => n.midi === top).length <= 2) out.push({ id: 'peak', good: 3, text: 'The melody saves its highest note, ' + noteName(peak.notes[1]) + ' in ' + at(peak.notes[1].s) + ', and gets there with ' + an(peak.iv.name) + '.', try: 'Write four bars that move by step, with one leap of ' + an(NUMBER[peak.iv.num]) + ' up to a note you use only once.' });
  else if (iv.length > 5 && leaps.length <= iv.length * 0.15) out.push({ id: 'steps', good: 1.5, text: 'The melody moves almost only by step and small thirds.', try: 'Write a line with no leap bigger than a third. Let the rhythm carry it.' });
  const jobs = jobSpots(score, sec, staff), lean = jobs.find(x => ['suspension', 'appoggiatura'].includes(x.kind)), pass = jobs.filter(x => ['passing', 'neighbour'].includes(x.kind));
  if (lean) out.push({ id: lean.kind, good: 3.2, text: at(lean.job.at) + ' has ' + an(JOBS[lean.kind].name.toLowerCase()) + ': ' + noteName(lean.notes[0]) + ' against ' + lean.seg.sym + ', giving way to ' + noteName(lean.job.to) + '.', try: lean.kind === 'suspension' ? 'Take two chords you like. Hold a note of the first one over the change, then let it step down.' : 'Start a phrase a step above a chord tone, on the beat, and let it fall into the chord.' });
  else if (pass.length >= 3) out.push({ id: 'passing', good: 1.6, text: 'Passing and neighbour notes join the chord tones in ' + pass.length + ' places.', try: 'Write only chord tones first, one or two a bar. Then fill the gaps with steps.' });
  const segs = harmony(score, sec.s, sec.e), turned = segs.find(g => g.sure && g.inv > 0);
  if (turned) out.push({ id: 'bass', good: 2.4, text: 'In ' + at(turned.s) + ' the chord is ' + segSym(turned) + ', with its ' + TONE[turned.inv] + ' in the bass.', try: 'Play a progression you know with one chord turned over so the bass moves by step.' });
  const long = segs.slice().sort((a, b) => (b.e - b.s) - (a.e - a.s))[0], barQ = score.bars[sec.from + 1] ? score.bars[sec.from + 1].len : 4;
  if (long && long.sure && long.e - long.s >= barQ * 3 - 1e-6) out.push({ id: 'pedal', good: 2, text: long.sym + ' stays for ' + Math.round((long.e - long.s) / barQ) + ' bars while the melody moves over it.', try: 'Keep one chord for four bars and make the melody do all the work.' });
  const rh = rhythmOf(score, sec, staff);
  if (rh) out.push({ id: 'rhythm', good: 2.2 + Math.min(1, rh.bars.length * 0.2), text: 'Bars ' + rh.bars.slice(0, 4).join(', ') + ' have the same rhythm with other notes.', try: 'Take one bar of rhythm and write four bars with it, changing only the notes.' });
  return out.sort((a, b) => b.good - a.good).slice(0, 3).map(({ id, text, try: t }) => ({ id, text: text[0].toUpperCase() + text.slice(1), try: t }));
}
/* the bar rhythm that comes back most in a passage (three notes or more, not all the same length) */
export function rhythmOf(score, sec, staff) {
  const by = new Map();
  for (let i = sec.from; i < sec.to; i++) {
    const b = score.bars[i], ns = lineIn(score, staff, b.s, b.s + b.len);
    if (ns.length < 3) continue;
    const lens = ns.map(n => Math.round((n.e - n.s) * 48));
    if (new Set(lens).size < 2) continue;
    const k = ns.map(n => Math.round((n.s - b.s) * 48)).join(); (by.get(k) || by.set(k, []).get(k)).push(b.num);
  }
  const best = [...by.values()].sort((a, b) => b.length - a.length)[0];
  return best && best.length > 1 ? { bars: best } : null;
}
export { classes, stepOf };
