import { describe, it, expect } from 'vitest';
import { RD_LEVELS, REAL_BARS, rhythmDictItems, rhythmCard, checkRhythm, rhythmHints, rhythmBars, maskOf, cellText } from '../src/content/rhythmdict.js';
import { durQ } from '../src/notation.js';
import D from '../src/data.js';

const rnd = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
describe('rhythm dictation', () => {
  const items = rhythmDictItems();
  it('every level has items, with a word for each', () => {
    RD_LEVELS.forEach(l => expect(items.filter(x => x.tier === l.tier).length, l.name).toBeGreaterThan(0));
    items.filter(x => x.id[0] !== 'r').forEach(x => expect(cellText(x.id.slice(2)), x.id).toBeTruthy());
    expect(new Set(items.map(x => x.id)).size).toBe(items.length);
  });
  it('a card holds its figure on the beat asked about, starts on 1, and stays at its level', () => {
    items.forEach(x => [1, 2].forEach(bars => { for (let s = 1; s < 25; s++) {
      const q = rhythmCard(x.id, rnd(s * 77), bars); expect(q, x.id).toBeTruthy();
      expect(maskOf(q).length).toBe(q.per * q.beats);
      if (x.id[0] === 'r') { expect(q.focus).toBe(null); continue; }
      expect(q.beats).toBe(bars * 4); expect(q.cells[q.focus]).toBe(x.id.slice(2)); expect(q.cells[0][0]).toBe('x');
      q.cells.forEach(c => { const t = (items.find(i => i.id === x.id[0] + ':' + c) || { tier: 6 }).tier; expect(t).toBeLessThanOrEqual(x.tier); });
    } }));
  });
  it('the check says which beats are right', () => {
    const q = { id: 's:x.x.', per: 4, beats: 4, cells: ['x...', 'x.x.', '....', 'x...'], focus: 1 };
    expect(checkRhythm(q, 'x...x.x.....x...')).toMatchObject({ ok: true, right: 4, focus: true, first: null });
    expect(checkRhythm(q, 'x...x......xx...')).toMatchObject({ ok: false, right: 2, focus: false, first: { beat: 1, had: 'x...', was: 'x.x.' } });
  });
  it('hints count, and never spell it out', () => {
    const h = rhythmHints({ per: 4, beats: 4, cells: ['x...', '..x.', 'xxxx', '...x'] });
    expect(h[0]).toContain('7'); expect(h[1]).toContain('Beats 2 and 4 begin'); expect(h[2]).toContain('beat is 3');
  });
  it('the notation fills every bar', () => {
    items.forEach(x => { const q = rhythmCard(x.id, rnd(5)), comp = x.id[0] === 'r' && q.per === 3; rhythmBars(q.cells, q.per, comp).forEach(b => expect(b.reduce((a, n) => a + durQ(n), 0), x.id).toBeCloseTo(comp ? 6 : 4, 6)); });
  });
  it('the real ones agree with the atlas', () => {
    const steps = m => [...m].map(c => (c === '.' ? '.' : 'x')).join('');
    Object.values(REAL_BARS).filter(r => r.atlas).forEach(r => { const a = D.RHYTHMS.find(x => x.id === r.atlas); expect(a, r.name).toBeTruthy(); expect(Object.values(a.tracks).map(steps)).toContain(r.mask); });
  });
});
