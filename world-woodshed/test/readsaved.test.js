import { describe, it, expect } from 'vitest';
import { cleanSetup, mergeSetup, addRead, setupList, setupOf, mixOf, progress, planSetup, READS } from '../src/readsaved.js';
import { READY, clean } from '../src/content/readsetup.js';

/* The reading setups you save (src/readsaved.js). */
const T = 1.76e12, mine = (id, o = {}) => Object.assign({ id, name: id, cfg: clean({}), pin: false, created: T, updatedAt: T, last: 0, best: 0, reads: [] }, o);
describe('a saved setup', () => {
  it('is made safe, or dropped', () => {
    [null, 5, {}, { id: 'a' }, { id: '', cfg: {} }, { id: 'r:gone', cfg: {} }].forEach(x => expect(cleanSetup(x)).toBe(null));
    const s = cleanSetup({ id: 'a', name: '<b>' + 'x'.repeat(90), cfg: { bpm: 9999 }, reads: [{ t: 5, s: 4 }, { s: 1 }, null] });
    expect(s.name.length).toBe(60); expect(s.cfg.bpm).toBe(220); expect(s.reads).toEqual([{ t: 5, s: 1, b: 0 }]);
    expect(cleanSetup({ id: 'r:first', pin: 1, cfg: { bpm: 3 } })).toMatchObject({ pin: true }); expect(cleanSetup({ id: 'r:first' }).cfg).toBeUndefined();
  });
  it('joins two devices either way round', () => {
    const a = mine('x', { name: 'Old', updatedAt: T, last: T + 9, best: 80, reads: [{ t: T + 1, s: 1, b: 60 }, { t: T + 9, s: 0.5, b: 70 }] }), b = mine('x', { name: 'New', updatedAt: T + 5, best: 60, reads: [{ t: T + 1, s: 1, b: 60 }, { t: T + 4, s: 1, b: 61 }] });
    [mergeSetup(a, b), mergeSetup(b, a)].forEach(m => { expect(m).toMatchObject({ name: 'New', best: 80, last: T + 9 }); expect(m.reads.map(r => r.t - T)).toEqual([1, 4, 9]); });
  });
  it('keeps its last readings and the fastest clean tempo', () => {
    let r = mine('x'); for (let i = 0; i < READS + 10; i++) r = addRead(r, { t: T + i, s: i % 2 ? 0.95 : 0.5, b: i % 2 ? 60 : 99 });
    expect(r.reads).toHaveLength(READS); expect(r.best).toBe(60); expect(r.last).toBe(T + READS + 9);
    expect(progress(mine('y'))).toBe(null); expect(progress(r).n).toBe(READS);
  });
});
describe('the list', () => {
  const saved = { a: mine('a', { updatedAt: T }), b: mine('b', { updatedAt: T + 5 }), 'r:first': { id: 'r:first', pin: true, last: T, reads: [] }, bad: { id: 'bad' }, m: { id: 'm', name: 'Mix', mix: ['a', 'gone', 'r:names', 'r:funk'] } };
  it('has your own first, then every ready-made one with its record', () => {
    const l = setupList(saved); expect(l.map(x => x.id)).toEqual(['b', 'a', 'm'].concat(READY.map(r => r.id)));
    expect(setupOf(saved, 'r:first')).toMatchObject({ pin: true, name: 'First notes', last: T }); expect(setupOf(saved, 'gone')).toBe(null); expect(setupList(null)).toHaveLength(READY.length);
  });
  it('mixes the setups still there that can be mixed', () => { expect(mixOf(saved, setupOf(saved, 'm')).map(x => x.id)).toEqual(['a', 'r:funk']); });
  it('gives the plan the pinned one that waited longest, else the one read last', () => {
    expect(planSetup({})).toBe(null);
    expect(planSetup({ a: mine('a', { last: T }), b: mine('b', { last: T + 5 }), c: mine('c') }).id).toBe('b');
    expect(planSetup({ a: mine('a', { last: T + 9, pin: true }), b: mine('b', { last: T + 5, pin: true }), c: mine('c', { last: T + 20 }) }).id).toBe('b');
  });
});
