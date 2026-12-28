import { describe, it, expect } from 'vitest';
import { intervalItems, intervalCard, chordItems, chordCard, jobItems, jobCard, jobChoices, mk, moveBy, rootsFor } from '../src/content/composing.js';
import { intervalOf } from '../src/analysis.js';
import { fullName } from '../src/score.js';

const rnd = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const many = (id, make, check) => { for (let s = 1; s <= 25; s++) { const q = make(id, rnd(s * 977)); expect(q, id + ' ' + s).toBeTruthy(); check(q); } };

describe('Composing quizzes', () => {
  it('have unique items with levels that start at 1', () => {
    [intervalItems(), chordItems(), jobItems()].forEach(list => {
      expect(new Set(list.map(x => x.id)).size).toBe(list.length);
      expect(Math.min(...list.map(x => x.tier))).toBe(1);
      expect(new Set(list.map(x => x.tier)).size).toBe(Math.max(...list.map(x => x.tier)));
    });
  });
  it('interval cards show the interval they ask for, without odd spellings', () => {
    intervalItems().forEach(({ id }) => many(id, intervalCard, q => {
      if (id[0] === 'n') { expect(q.iv.num).toBe(+id.slice(2)); q.notes.forEach(n => expect(n.alter).toBe(0)); } else expect(q.iv.id).toBe(id.slice(2));
      q.notes.forEach(n => { expect(Math.abs(n.alter)).toBeLessThanOrEqual(1); expect(['E♯', 'B♯', 'C♭', 'F♭']).not.toContain(fullName(n).slice(0, 2)); });
      if (id[0] === 'a') expect(q.notes.some(n => n.alter)).toBe(true);
      if (id[0] === 'r') { const w = moveBy(q.given, id[2], +id.slice(3), q.dir); expect(fullName(w)).toBe(fullName(q.want)); expect(intervalOf(q.given, q.want).id).toBe(id.slice(2)); }
    }));
  });
  it('chord cards spell the chord they ask for and nothing else', () => {
    chordItems().forEach(({ id }) => many(id, chordCard, q => {
      expect(q.chord, id + ' ' + q.notes.map(fullName).join(' ')).toBeTruthy();
      expect(q.accept[0].q).toBe(id.split(':')[1]);
      [q.treble, q.bass].forEach(b => { if (b) expect(b.reduce((a, x) => a + x.q, 0)).toBeCloseTo(4, 6); });
      if (id.startsWith('missing')) expect(q.chord.missing).toEqual(['5th']); else expect(q.chord.missing).toEqual([]);
      if (!q.askBass) expect(q.chord.inv).toBe(0);
    }));
    expect(rootsFor('dim7').length).toBeGreaterThan(4);
  });
  it('note job cards mark a note that does what they ask for, in a line that fills two bars', () => {
    jobItems().forEach(({ id }) => many(id, jobCard, q => {
      expect(q.job.job).toBe(id.slice(2));
      expect(q.line[q.line.length - 1].e).toBe(8);
      expect(q.line[q.mark]).toBe(q.job.note);
    }));
    expect(jobChoices(1)).toEqual(['chord', 'passing', 'neighbour']);
  });
  it('moves by an interval up and down', () => {
    expect(fullName(moveBy(mk(0, 0, 4), 'm', 6))).toBe('A♭4');
    expect(fullName(moveBy(mk(0, 0, 4), 'M', 3, -1))).toBe('A♭3');
    expect(fullName(moveBy(mk(4, 0, 4), 'A', 4))).toBe('C♯5');
  });
});
