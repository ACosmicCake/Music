/* World Woodshed — the Composing quizzes about how music works: Name the numeral, Line against line, Motif detective,
   Phrase map, Without a key. They use the page of src/tools/composing.js; questions come from src/content/composing2.js,
   the words from src/tonal.js and src/shapes.js. */
import A from '../audio.js';
import E from '../engine.js';
import { tool } from '../ui/core.js';
import { renderStaff, renderGrand, writeBars } from '../notation.js';
import { QUIZZES, HELP, EYEBROW, quizPage, seqOf, widthOf } from './composing.js';
import * as C from '../content/composing2.js';
import { NUMBER } from '../analysis.js';
import { numeralOf, keyText, keyHints, keyWhy, numeralHints, numeralWhy, cadenceHints, cadenceWhy } from '../tonal.js';
import { MOTIONS, motionHints, motionWhy, between, CHANGES, changeHints, changeWhy, ROW_FORMS, formHints, formWhy, pcSteps, halfText } from '../shapes.js';

const small = box => box.clientWidth < 300, scaleOf = (box, a, b, c) => (small(box) ? a : box.clientWidth < 460 ? b : c);
const step = (label, options, more) => Object.assign({ label, options: () => options }, more);
const playLine = (notes, beat, v = 0.8, at = 0) => notes.forEach(n => A.note(n.midi, A.now() + 0.05 + (n.s - at) * beat, v, Math.max(0.3, (n.e - n.s) * beat * 1.1)));
const tierOf = (skill, id) => (E.universe(skill).find(x => x.id === id) || { tier: 1 }).tier;
const lineStaff = (box, q, o) => { const st = renderStaff(Object.assign({ bars: writeBars(q.line, q.bars), key: q.keyId, time: '4/4', endBar: 'single', width: widthOf(box) }, o)); box.replaceChildren(st.el); return st; };
const itemsOf = (st, notes) => st.items.filter(it => (it.n.of || []).some(n => notes.includes(n)));

QUIZZES.numeral = {
  levels: C.NUM_LEVELS, make: C.numeralCard,
  prompt: q => (q.ask === 'key' ? 'Which key are these chords in?' : q.ask === 'cadence' ? 'In ' + keyText(q.key) + ': how does it come to rest?' : 'The marked chord’s numeral in ' + keyText(q.key) + '?'),
  steps: q => [step('', q.options)], right: q => [q.right],
  hints: q => (q.ask === 'key' ? keyHints(q.key) : q.ask === 'cadence' ? cadenceHints(q.chords, q.key) : numeralHints(q.chords[q.mark], q.key)),
  why: q => (q.ask === 'key' ? keyWhy(q.key, { ends: true, lead: true }) : q.ask === 'cadence' ? cadenceWhy(q.right, q.chords, q.key) : numeralWhy(q.chords[q.mark], q.key)),
  draw(box, q, done) {
    const names = q.chords.map(c => numeralOf(c, q.key).text);
    const st = renderGrand({ treble: writeBars(seqOf(q.treble), 2), bass: writeBars(seqOf(q.bass), 2), key: q.keyId, time: '4/4', showTime: false, endBar: 'final', width: widthOf(box), scale: scaleOf(box, 0.76, 1, 1.25), label: 'Four chords', chords: done ? [0, 1].map(b => [0, 1].map(i => ({ text: small(box) ? names[b * 2 + i] : names[b * 2 + i] + ' · ' + q.chords[b * 2 + i].sym, at: i * 2 }))) : null });
    box.replaceChildren(st.el);
    const on = q.ask === 'cadence' ? [2, 3] : q.mark === null ? [] : [q.mark], both = as => [st.top, st.bot].forEach(x => (as === 'now' ? on : on.length ? on : [0, 1, 2, 3]).forEach(i => x.mark(i, as)));
    both('now');
    return ok => both(ok ? 'good' : 'bad');
  },
  hear(q) { const b = 0.55; [q.treble, q.bass].forEach((p, k) => playLine(seqOf(p), b, k ? 0.7 : 0.6)); }
};

const motionOpts = Object.keys(MOTIONS).map(m => [m, MOTIONS[m].name, MOTIONS[m].small]);
const pairOf = q => [q.upper[q.pair[0]], q.lower[q.pair[0]], q.upper[q.pair[1]], q.lower[q.pair[1]]];
QUIZZES.lines = {
  levels: C.LINE_LEVELS, make: C.lineCard,
  prompt: q => ({ motion: 'How do the two parts move?', both: 'What is between them, and how do they move on?', parallel: 'Where are the parallel fifths or octaves?', clash: 'Which pair of notes clashes?' })[q.ask],
  steps: q => (q.ask === 'motion' ? [step('', motionOpts)] : q.ask === 'both' ? [step('The first interval, inside an octave', [2, 3, 4, 5, 6, 7, 8].map(n => [n, String(n), NUMBER[n]]), { byNumber: true }), step('How do they move on?', motionOpts)]
    : q.ask === 'parallel' ? [step('', [0, 1, 2, 3, 4].map(i => [i, (i + 1) + ' to ' + (i + 2)]).concat([['none', 'Nowhere']]))] : [step('', [0, 1, 2, 3, 4, 5].map(i => [i, String(i + 1)]))]),
  right: q => q.right,
  hints: q => (q.ask === 'motion' ? motionHints(...pairOf(q)) : q.ask === 'both' ? ['Count letters from the lower note to the upper one, and take octaves off until it is 8 or less.', ...motionHints(...pairOf(q)).slice(1)] : C.lineHints(q)),
  why: q => (q.ask === 'motion' || q.ask === 'both' ? motionWhy(...pairOf(q)) : C.lineWhy(q)),
  draw(box, q, done) {
    const two = q.upper.length === 2, len = two ? 2 : 1, put = ns => writeBars(ns.map((n, i) => Object.assign({}, n, { s: i * len, e: (i + 1) * len })), two ? 1 : 2, two ? 4 : 3);
    const st = renderGrand({ treble: put(q.upper), bass: put(q.lower), key: q.keyId, time: two ? '4/4' : '3/4', showTime: false, endBar: 'single', width: two ? Math.min(widthOf(box), 420) : widthOf(box), scale: scaleOf(box, 0.8, 1.05, 1.3), label: 'Two parts',
      chords: two ? null : [0, 1].map(b => [0, 1, 2].map(i => ({ text: (b * 3 + i + 1) + (done ? ': ' + between(q.upper[b * 3 + i], q.lower[b * 3 + i]).num : ''), at: i }))) });
    box.replaceChildren(st.el);
    return ok => (q.pair ? [...new Set(q.pair)] : [0, 1, 2, 3, 4, 5]).forEach(i => [st.top, st.bot].forEach(x => x.mark(i, ok ? 'good' : 'bad')));
  },
  hear(q) { const b = q.upper.length === 2 ? 0.9 : 0.6; [q.upper, q.lower].forEach(l => l.forEach((n, i) => A.note(n.midi, A.now() + 0.05 + i * b, 0.75, b * 1.05))); }
};

const changeOpts = ks => ks.map(k => [k, CHANGES[k].name, CHANGES[k].small]);
QUIZZES.motif = {
  levels: C.MOTIF_LEVELS, make: C.motifCard,
  prompt: q => ({ change: 'What happened to the idea?', two: 'Two things happened. Which?', find: 'Where does bar 1 come back, and how?' })[q.ask],
  steps: q => (q.ask === 'two' ? [step('The notes', changeOpts(['moved', 'inverted', 'backwards'])), step('The lengths', changeOpts(['longer', 'shorter']))] : q.ask === 'find' ? [step('In which bar?', [2, 3, 4].map(n => [n, 'Bar ' + n])), step('What happened to it?', changeOpts(['moved', 'inverted', 'backwards', 'rhythm']))]
    : [step('', changeOpts(C.motifChoices(Math.min(3, Math.max(E.unlockedTier('motif'), tierOf('motif', q.id))))))]),
  right: q => q.right,
  hints: q => (q.ask === 'find' ? ['Look at the rhythm of each bar first. Which one has the rhythm of bar 1, or that rhythm turned round?', 'It is bar ' + q.right[0] + '. Now compare the shapes.', changeHints(q.idea, q.other, q.change)[2]] : changeHints(q.idea, q.other, q.change)),
  why: q => (q.ask === 'find' ? 'Bar ' + q.right[0] + '. ' : '') + changeWhy(q.idea, q.other, q.change),
  draw(box, q, done) {
    const at = Math.round(q.other[0].s / 4), names = Array.from({ length: q.bars }, () => []);
    names[0] = [{ text: small(box) ? 'idea' : 'the idea', at: 0 }]; if (q.ask !== 'find' || done) names[at] = [{ text: small(box) ? 'then' : 'what it becomes', at: 0 }];
    const st = lineStaff(box, q, { scale: scaleOf(box, 0.8, 1, 1.3), single: q.bars < 4 || box.clientWidth >= 460, barsPerLine: q.bars < 4 || box.clientWidth >= 460 ? q.bars : 2, label: 'An idea and what comes after it', chords: names });
    return ok => itemsOf(st, q.other).forEach(it => st.mark(it.i, ok ? 'good' : 'bad'));
  },
  hear(q) { playLine(q.line, 0.5); }
};

QUIZZES.phrasemap = {
  levels: C.PHRASE_LEVELS, make: C.phraseCard,
  prompt: q => ({ end: 'In which bar does the first phrase end?', form: 'Four phrases of two bars. Which form?', build: 'How are these eight bars built?' })[q.ask],
  steps: q => (q.ask === 'end' ? [step('', [1, 2, 3, 4, 5, 6, 7].map(n => [n, String(n)]), { byNumber: true })] : q.ask === 'form' ? [step('', q.options.map(f => [f, [...f].join(' ')]))] : [step('', Object.keys(C.BUILDS).map(b => [b, C.BUILDS[b].name, C.BUILDS[b].small]))]),
  right: q => [q.right], hints: C.phraseHints, why: C.phraseWhy,
  draw(box, q, done) {
    const names = Array.from({ length: 8 }, (_, i) => (q.ask === 'end' && !done ? [{ text: String(i + 1), at: 0 }] : []));
    if (done) q.parts.forEach(([a, , l], k) => { names[a] = [{ text: l || (q.ask === 'build' ? { period: ['question', 'answer'], sentence: ['idea', 'again', 'run'], contrast: ['a', 'b'] }[q.right][k] : 'phrase ' + (k + 1)), at: 0 }]; });
    const w = widthOf(box), st = lineStaff(box, q, { barsPerLine: 4, scale: Math.min(1.1, Math.max(0.46, w / 600)), label: 'Eight bars', chords: names });
    const last = q.line.filter(n => q.parts.some(p => Math.abs(n.e - p[1] * 4) < 1e-6));
    return ok => itemsOf(st, last).forEach(it => st.mark(it.i, ok ? 'good' : 'bad'));
  },
  hear(q) { playLine(q.line, 0.42); }
};

const PCS = ['C', 'C♯ D♭', 'D', 'D♯ E♭', 'E', 'F', 'F♯ G♭', 'G', 'G♯ A♭', 'A', 'A♯ B♭', 'B'];
QUIZZES.nokey = {
  levels: C.NOKEY_LEVELS, make: C.nokeyCard,
  prompt: q => (q.ask === 'half' ? 'How many half steps apart?' : q.ask === 'missing' ? 'Which note of the twelve is missing?' : 'How is the second made from the first?'),
  steps: q => (q.ask === 'half' ? [step('', Array.from({ length: 11 }, (_, i) => [i + 1, String(i + 1)]))] : q.ask === 'missing' ? [step('', PCS.map((t, i) => [i, t]))]
    : [step('', (q.a.length > 4 || tierOf('nokey', q.id) > 2 || E.unlockedTier('nokey') > 2 ? ['P', 'I', 'R', 'RI'] : ['P', 'I']).map(f => [f, ROW_FORMS[f].name, ROW_FORMS[f].small]).concat(q.a.length > 4 ? [] : [['X', 'Neither', 'another shape']]))]),
  right: q => [q.right],
  hints: q => (q.ask === 'half' ? C.HALF_HINT(q) : q.ask === 'missing' ? ['Tick off the naturals first: C D E F G A B. Are all seven there?', q.id === 'm:w' ? 'All five sharps and flats are there, so it is a natural.' : 'All seven naturals are there, so it is one of the five sharps and flats.', 'It lies between ' + PCS[(q.right + 11) % 12].split(' ')[0] + ' and ' + PCS[(q.right + 1) % 12].split(' ')[0] + '.'] : formHints(q.pcsA, q.pcsB)),
  why: q => (q.ask === 'half' ? 'It is ' + q.right + (q.right === 1 ? ' half step' : ' half steps') + (q.a[1].midi > q.a[0].midi ? ' up' : ' down') + '. Without a key the number is the interval’s name.' : q.ask === 'missing' ? PCS[q.right].replace(' ', ' or ') + ' is missing. A composer who uses all twelve before repeating one keeps any of them from becoming home.'
    : q.right === 'X' ? 'Half steps: ' + pcSteps(q.pcsA).map(halfText).join(' ') + ' and ' + pcSteps(q.pcsB).map(halfText).join(' ') + '. The outline looks alike, but the numbers don’t match in any direction.' : formWhy(q.pcsA, q.pcsB, q.right)),
  draw(box, q, done) {
    const names = Array.from({ length: q.bars }, () => []); if (q.b.length) { names[0] = [{ text: 'first', at: 0 }]; names[q.a.length / 4] = [{ text: 'second', at: 0 }]; }
    const per = q.a.length > 4 ? 3 : q.bars, w = widthOf(box), st = lineStaff(box, { line: q.a.concat(q.b), bars: q.bars, keyId: 'C' }, { showTime: false, barsPerLine: per, single: per === q.bars, width: q.bars === 1 ? Math.min(w, 340) : w, scale: per === 3 ? Math.min(1.25, Math.max(0.5, w / 470)) : scaleOf(box, 0.8, 1.05, 1.35), chords: q.b.length ? names : null, label: q.b.length ? 'Two groups of notes' : 'Written notes' });
    void done;
    return ok => (q.b.length ? itemsOf(st, q.b) : st.items).forEach(it => st.mark(it.i, ok ? 'good' : 'bad'));
  },
  hear(q) { playLine(q.a.concat(q.b), q.a.length > 4 ? 0.26 : 0.4); }
};

Object.assign(HELP, {
  numeral: 'A numeral says how far a chord is from home, so the same song in another key has the same numerals. First the key, then the chord’s root, then its place in the key. Capitals are major, small letters minor.',
  lines: 'Follow one part at a time, then compare. Lines that move apart sound independent; lines that keep the same distance sound like one thicker line. Both are useful, and composers choose.',
  motif: 'Composers get a long way from a few notes by changing one thing at a time: where it starts, which way it goes, or how long it takes. Compare the rhythm first, then the shape.',
  phrasemap: 'Phrases are music’s sentences. Find where the line breathes, then compare how each phrase starts: that is what gives it its letter.',
  nokey: 'With no home note, the names of keys and chords don’t help. What stays is distance: count half steps, up as plus and down as minus, and compare the numbers.'
});
const HOW = EYEBROW.replace(/·.*/, '· how it works');
[['numeral', 'Name the numeral', 'Which key, which numeral each chord is, and how the phrase comes to rest.'], ['lines', 'Line against line', 'How two parts move against each other, what is between them, and where they clash or merge.'], ['motif', 'Motif detective', 'You get a short idea. What did the composer do to it, and where does it come back?'],
  ['phrasemap', 'Phrase map', 'Find where phrases end, letter the ones that are alike, and see how eight bars are built.'], ['nokey', 'Without a key', 'Half steps, cells and twelve-note rows: moved, upside down, backwards. For modern scores with no home note.']]
  .forEach(([id, title, desc]) => tool(id, { tab: 'skills', skill: id, title, eyebrow: HOW, desc, render: (body, ctx) => quizPage(body, ctx, id) }));
