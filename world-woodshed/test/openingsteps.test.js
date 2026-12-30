import { describe, it, expect } from 'vitest';
import { SHOW_STEPS, startStep } from '../src/content/openingsteps.js';
import { Writer, problems } from '../src/content/readgen.js';

/* Opening Night's steps (src/content/openingsteps.js): every one writes four-bar lines the show can play straight through. */
describe('Opening Night’s steps', () => {
  it('write single-note lines of four bars, with no repeats and nothing that can’t be done', () => {
    SHOW_STEPS.forEach(s => {
      expect(problems(s.cfg).filter(p => !p.quiet), s.name).toEqual([]);
      const W = new Writer(s.cfg);
      for (let i = 0; i < 40; i++) { const p = W.next(); expect(p.error, s.name).toBeUndefined(); expect(p.bars, s.name).toHaveLength(4); expect(p.repeat).toBeUndefined(); expect(p.bars.flat().some(n => n.chord)).toBe(false); expect(p.bars.flat().some(n => n.midi != null)).toBe(true); }
    });
  });
  it('start on the first, on the one picked, or further on for an old reader', () => {
    expect(startStep()).toBe(0); expect(startStep(5, 40)).toBe(5); expect(startStep(99, 0)).toBe(0); expect(startStep(undefined, 40)).toBeGreaterThan(startStep(undefined, 10));
  });
});
