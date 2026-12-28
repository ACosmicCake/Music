import { describe, it, expect } from 'vitest';
import { DICT_ITEMS, genRhythm, dictBars, checkLengths, LENGTHS } from '../src/content/dictation.js';

const LEN = { w: 4, h: 2, q: 1, 8: 0.5 }, beats = n => LEN[n.dur] * (n.dot ? 1.5 : 1);
describe('Melodic dictation: the rhythm too', () => {
  it('writes every rhythm in full bars, each note its own length', () => {
    DICT_ITEMS.forEach(it0 => { for (let i = 0; i < 60; i++) {
      const n = it0.len[1], d = genRhythm(Object.assign({}, it0, { rhythm: true }), n), bars = dictBars(d.map((_, k) => 60 + k), d);
      bars.forEach(b => expect(b.reduce((a, x) => a + beats(x), 0)).toBe(4));
      const by = new Map(); bars.flat().filter(x => x.midi !== null).forEach(x => by.set(x.midi, (by.get(x.midi) || 0) + beats(x)));
      expect([...by.values()]).toEqual(d);
      d.forEach(x => expect(LENGTHS.some(l => l[0] === x)).toBe(true));
    } });
  });
  it('says which lengths were right, leaving out the last note', () => {
    expect(checkLengths([1, 0.5, 0.5, 2], [1, 1, 0.5])).toEqual({ res: [true, false, true], right: 2, n: 3, ok: false });
  });
});
