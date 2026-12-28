import { describe, it, expect } from 'vitest';
import { DICT_ITEMS, padFor, degreeForKey } from '../src/content/dictation.js';

const pad = id => padFor(DICT_ITEMS.find(x => x.id === id));
const press = (k, p, shiftKey = false) => degreeForKey({ key: String(k), code: 'Digit' + k, shiftKey }, p);
describe('melodic dictation: number keys', () => {
  it('write the degree with that number, not the nth button', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(k => press(k, pad('majpent6')))).toEqual([0, 2, 4, null, 7, 9, null]);
    expect([1, 2, 3, 4, 5, 6, 7].map(k => press(k, pad('minpent6')))).toEqual([0, null, 3, 5, 7, null, 10]);
    expect([1, 3, 5].map(k => press(k, pad('triad3')))).toEqual([0, 4, 7]);
  });
  it('reach all twelve notes with Shift', () => {
    const p = pad('chrom7'), got = [1, 2, 3, 4, 5, 6, 7].flatMap(k => [press(k, p), press(k, p, true)]);
    expect([...new Set(got)].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect([press(4, p), press(4, p, true), press(3, p, true)]).toEqual([5, 6, 3]);
  });
  it('ignore other keys', () => { expect(degreeForKey({ key: '8', code: 'Digit8' }, pad('step4'))).toBe(null); expect(degreeForKey({ key: 'a', code: 'KeyA' }, pad('step4'))).toBe(null); });
});
