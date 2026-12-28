import { describe, it, expect } from 'vitest';
import { intervalHints, intervalWhy, chordHints, chordWhy, jobHints, jobWhy } from '../src/explain.js';
import { intervalOf, chordsOf, classes, harmony, segSym, jobsIn, JOBS } from '../src/analysis.js';
import { mk, intervalItems, intervalCard, chordItems, chordCard, jobItems, jobCard } from '../src/content/composing.js';
import { readScore, fullName, placeText, noteName, lineIn } from '../src/score.js';
import { readFileSync } from 'node:fs';

const rnd = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const clean = t => { expect(t).not.toMatch(/undefined|null|NaN|\ba [aeio]/); expect(t.length).toBeGreaterThan(20); };

describe('the words behind an answer', () => {
  it('names intervals by letters and half steps', () => {
    expect(intervalWhy(intervalOf(mk(2, 0, 4), mk(0, 0, 5)))).toBe('E up to C is a minor sixth: E F G A B C is 6 letters, and it spans 8 half steps, one less than a major sixth.');
    expect(intervalOf(mk(0, 0, 4), mk(3, 1, 4)).name).toBe('augmented fourth');
    expect(intervalOf(mk(0, 0, 4), mk(4, -1, 4)).name).toBe('diminished fifth');
    expect(intervalOf(mk(2, 0, 5), mk(0, 0, 4)).name).toBe('major tenth');
    expect(intervalOf(mk(6, 0, 4), mk(5, -1, 5)).name).toBe('diminished seventh');
  });
  it('reads chords however they are laid out', () => {
    const c = chordsOf([mk(6, 0, 2), mk(3, 0, 4), mk(4, 0, 4), mk(1, 0, 5)])[0];
    expect(c.sym).toBe('G7'); expect(c.inv).toBe(1);
    expect(chordWhy(c)).toBe('Stacked in thirds the notes are G B D F, G dominant seventh. The 3rd is at the bottom, so it is in first inversion.');
    expect(chordsOf([mk(0, 0, 4), mk(2, 0, 4), mk(4, 0, 4), mk(5, 0, 4)])[0].sym).toBe('Am7');
    expect(chordsOf([mk(0, 0, 4), mk(1, 0, 4), mk(2, 0, 4)])).toEqual([]);
  });
  it('gives three hints that never say the answer, for every quiz item', () => {
    for (let s = 1; s < 6; s++) {
      intervalItems().forEach(({ id }) => { const q = intervalCard(id, rnd(s * 31)), H = intervalHints(q.iv); expect(H.length).toBe(3); H.forEach(clean); clean(intervalWhy(q.iv)); if (q.iv.num !== 8 && !(q.iv.d === 0)) expect(H.join(' ').includes(q.iv.name) && !/^(major|perfect)/.test(q.iv.name)).toBe(false); });
      chordItems().forEach(({ id }) => { const q = chordCard(id, rnd(s * 57)), H = chordHints(q.chord, classes(q.notes)); expect(H.length).toBe(3); H.concat(chordWhy(q.chord)).forEach(clean); H.forEach(t => expect(t).not.toContain(q.chord.name)); });
      jobItems().forEach(({ id }) => { const q = jobCard(id, rnd(s * 71)), H = jobHints(q.job); expect(H.length).toBe(3); H.concat(jobWhy(q.job)).forEach(clean); if (q.job.job !== 'chord') H.forEach(t => expect(t.toLowerCase()).not.toContain(JOBS[q.job.job].name.toLowerCase())); });
    }
  });
});

const song = id => readScore(readFileSync(new URL('../public/scores/' + id + '.musicxml', import.meta.url), 'utf8'));
describe('reading a whole score', () => {
  it('has every staff, bar and spelled note', () => {
    const s = song('wiegenlied');
    expect(s.staves.map(x => x.clef)).toEqual(['treble', 'treble', 'bass']);
    expect(s.bars.slice(0, 2).map(b => [b.num, b.len])).toEqual([['0', 0.5], ['1', 3]]);
    expect(lineIn(s, 0, 0, 40).slice(0, 9).map(fullName)).toEqual(['G4', 'G4', 'B♭4', 'G4', 'G4', 'B♭4', 'G4', 'B♭4', 'E♭5']);
    expect(placeText(s, 1.5)).toBe('bar 1, beat 2');
  });
  it('hears the harmony of the starter songs', () => {
    const at = (s, num) => { const b = s.bars.find(x => x.num === String(num)); return harmony(s, 0, s.bars[s.bars.length - 1].s).filter(g => g.s < b.s + b.len - 1e-6 && g.e > b.s + 1e-6).map(segSym); };
    const w = song('wiegenlied');
    [1, 2, 3, 4, 5].forEach(n => expect(at(w, n)).toEqual(['E♭']));
    expect(at(w, 11)).toEqual(['A♭/E♭']); expect(at(w, 12)).toEqual(['E♭']);
    const g = song('ich-grolle-nicht');
    expect([1, 2, 3, 9, 19].map(n => at(g, n))).toEqual([['C'], ['F'], ['Dm7♭5', 'G7'], ['G'], ['C']]);
  });
  it('says what notes of a real melody do', () => {
    const g = song('ich-grolle-nicht'), to = g.bars[8].s, H = harmony(g, 0, to), J = jobsIn(g, 0, 0, to, H);
    const s = J.find(j => j.job === 'suspension');
    expect([noteName(s.note), segSym(s.chord), noteName(s.to)]).toEqual(['A♭', 'G7', 'G']);
    J.forEach(j => clean(jobWhy(j)));
  });
});
