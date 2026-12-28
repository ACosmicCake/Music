/* World Woodshed — the words behind an answer in the Composing quizzes and Guided score study: three hints, each saying a
   little more than the one before but never the answer, then the answer and why. Made from what src/analysis.js found, so
   they always talk about the notes on the page. Plain functions, test/explain.test.js. */
import { NUMBER, QUALITY, CHORDS, INVERSION, TONE, JOBS, lettersBetween, isPerfect, plainSize, segSym, chordAt } from './analysis.js';
import { noteName, stepOf } from './score.js';

const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
export const an = w => (/^[aeiou]/i.test(w) && !/^uni/i.test(w) ? 'an ' : 'a ') + w;
const steps = n => n + (Math.abs(n) === 1 ? ' half step' : ' half steps');

/* ---------- intervals ---------- */
export function intervalHints(iv) {
  const simple = (iv.num - 1) % 7 + 1, wide = iv.num > 8;
  const plain = isPerfect(iv.num) ? 'perfect' : 'major';
  return [
    'Start with the number. Count letters from the lower note to the higher one, and count both ends.' + (iv.low.alter || iv.high.alter ? ' Leave the sharps and flats out for now.' : ''),
    wide ? 'From ' + noteName(iv.low) + ' up to the next ' + LETTERS(iv.low) + ' is an octave. Count on from there: the octave is 8, the next letter 9.'
      : 'Letters: ' + lettersBetween(iv.low, iv.num).join(' ') + '. How many is that?',
    iv.num === 1 || iv.num === 8 ? 'The letters are the same. Are both notes also the same kind, both natural, or does one have a sharp or flat?'
      : 'Now the quality. A ' + plain + ' ' + NUMBER[iv.num] + ' is ' + steps(plainSize(iv.num)) + (wide ? ' (an octave, 12, and ' + plainSize(simple) + ')' : '') + '. Count the half steps from ' + noteName(iv.low) + ' to ' + noteName(iv.high) + ' and compare.'
  ];
}
const LETTERS = n => 'CDEFGAB'[n.L];
export function intervalWhy(iv) {
  const d = iv.semis - plainSize(iv.num), plain = isPerfect(iv.num) ? 'perfect' : 'major';
  return noteName(iv.low) + ' up to ' + noteName(iv.high) + ' is ' + an(iv.name) + ': ' + (iv.num > 1 && iv.num <= 8 ? lettersBetween(iv.low, iv.num).join(' ') + ' is ' + iv.num + ' letters, and ' : '') +
    (iv.q ? 'it spans ' + steps(iv.semis) + (d ? ', ' + (Math.abs(d) === 1 ? 'one' : 'two') + (d < 0 ? ' less' : ' more') + ' than ' + an(plain + ' ' + (NUMBER[iv.num] || iv.num + 'th')) : '') : '') + '.';
}
/* what an interval tends to do in a line, for the end of a spot */
export const INTERVAL_USE = {
  2: 'Steps make a line sing; most of a melody is made of them.', 3: 'A third is half a chord: two of them stacked make a triad.', 4: 'A fourth has a call to it; upward into a strong beat it often opens a phrase.',
  5: 'A fifth is open and stable, the frame of a chord without its colour.', 6: 'A leap of a sixth is expressive: composers save it for the word or the moment that matters.', 7: 'A seventh is tense and wants to move on by step.', 8: 'An octave lifts the line without changing the note.'
};

/* ---------- chords ---------- */
const tonesText = c => c.tones.filter(Boolean).map(noteName).join(' ');
export function chordHints(c, cls) {
  const names = cls.map(noteName), four = CHORDS[c.q].t.length === 3;
  return [
    'Write down every different note once, whatever octave it is in' + (cls.length < 5 ? ': there are ' + cls.length + ' of them' : '') + '. Then look for the order that stacks them in thirds: every other letter.',
    'The notes are ' + list(names) + '. ' + (c.missing.length ? 'One of them has another a 3rd above and one a 7th above; the 5th is left out.' : 'Try each as the bottom of the stack. Only one gives a 3rd, a 5th' + (four ? ' and a 7th' : '') + ' above it.'),
    'Stacked in thirds: ' + tonesText(c) + '. ' + third(c) + (four ? ' ' + seventh(c) : c.tones[2] ? ' ' + fifth(c) : '') + ' Which kind of chord has those?'
  ];
}
const third = c => noteName(c.root) + ' to ' + noteName(c.tones[1]) + ' is a ' + (CHORDS[c.q].t[0] === 4 ? 'major' : 'minor') + ' third.';
const fifth = c => noteName(c.root) + ' to ' + noteName(c.tones[2]) + ' is a ' + ({ 6: 'diminished', 7: 'perfect', 8: 'augmented' }[CHORDS[c.q].t[1]]) + ' fifth.';
const seventh = c => (c.tones[2] ? fifth(c) + ' ' : '') + noteName(c.root) + ' to ' + noteName(c.tones[3]) + ' is a ' + ({ 9: 'diminished', 10: 'minor', 11: 'major' }[CHORDS[c.q].t[2]]) + ' seventh.';
export function chordWhy(c) {
  return 'Stacked in thirds the notes are ' + tonesText(c) + ', ' + c.name + (c.missing.length ? ', with the 5th left out' : '') + '.' +
    (c.inv > 0 ? ' The ' + TONE[c.inv] + ' is at the bottom, so it is in ' + INVERSION[c.inv] + '.' : c.inv === 0 ? ' The root is at the bottom.' : '');
}

/* ---------- what a note does ---------- */
const move = (a, b) => { const d = stepOf(b) - stepOf(a); return !d ? 'the same note' : (Math.abs(d) === 1 ? 'a step ' : 'a leap ') + (d > 0 ? 'up' : 'down'); };
export function jobHints(j, chordName) {
  const n = noteName(j.note), sym = chordName || j.chord.sym;
  const tones = chordNotes(j.chord), inside = j.job === 'chord';
  return [
    'First the chord at that moment, then one question: is ' + n + ' one of its notes?',
    (j.job === 'suspension' ? 'When the chord changes to ' + sym + (tones ? ' (' + tones + ')' : '') + ', ' + n + ' is still sounding. ' : 'The chord is ' + sym + (tones ? ' (' + tones + ')' : '') + '. ') + (inside ? 'Look for ' + n + ' in it.' : n + ' isn’t in it, so look at how the line comes to it and how it leaves.'),
    inside ? 'If a note belongs to its chord, nothing about how it moves changes its name.' : 'It comes by ' + (j.from ? move(j.from, j.note) : 'a rest') + ' and goes on by ' + (j.to ? move(j.note, j.to) : 'a rest') + '. ' + (j.job === 'suspension' ? 'Was it there before the chord changed?' : j.job === 'anticipation' ? 'Is it in the next chord?' : 'Which kind moves like that?')
  ];
}
const chordNotes = g => {
  if (g.tones) return g.tones.filter(Boolean).map(noteName).join(' ');
  if (!g.rootNote) return '';
  return [0].concat(CHORDS[g.q].t).map((t, i) => { const L = (g.rootNote.L + 2 * i) % 7, plain = [0, 2, 4, 5, 7, 9, 11]; let a = (((g.root + t - plain[L]) % 12) + 12) % 12; if (a > 6) a -= 12; return noteName({ L, alter: a }); }).join(' ');
};
export function jobWhy(j, chordName) {
  const n = noteName(j.note), sym = chordName || j.chord.sym || 'the chord', to = j.to && noteName(j.to), from = j.from && noteName(j.from);
  return {
    chord: n + ' is a chord tone: it belongs to ' + sym + (chordNotes(j.chord) ? ' (' + chordNotes(j.chord) + ').' : '.'),
    passing: n + ' is a passing note: it isn’t in ' + sym + ', it fills the gap from ' + from + ' to ' + to + ' by step, going on the same way.',
    neighbour: n + ' is a neighbour note: a step away from ' + from + ' and straight back, decorating it.',
    suspension: n + ' is a suspension: it belonged to the chord before, stays while the chord changes to ' + sym + ', and then steps down to ' + to + '. The wait is the expression.',
    anticipation: n + ' is an anticipation: it isn’t in ' + sym + ' yet, but it is in the chord that comes next, where it is played again.',
    appoggiatura: n + ' is an appoggiatura: the line leaps to it, it leans on the beat against ' + sym + ', and it resolves by step to ' + to + '.',
    escape: n + ' is an escape note: a step away from ' + from + ', outside ' + sym + ', and then a leap the other way to ' + to + '.'
  }[j.job];
}
export { QUALITY, NUMBER, segSym, chordAt, JOBS };
