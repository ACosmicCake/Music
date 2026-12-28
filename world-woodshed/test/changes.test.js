import { describe, it, expect } from 'vitest';
import D from '../src/data.js';
import { parseChord } from '../src/theory.js';
import { MINOR_DEGREES, minorDegreeItems, KINDS, PROGS, changeItems, changeCard, symOf, keyLabel, INVERSIONS, inversionCard, scalePhrase, heardInterval, CHANGE_LEVELS } from '../src/content/changes.js';

const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pc = m => ((m % 12) + 12) % 12;

describe('minor degrees', () => {
  it('are the twelve degrees once each, 1 ♭3 5 first', () => {
    expect(MINOR_DEGREES.map(d => d[0]).sort()).toEqual(D.DEGREES.map(d => d.id).sort());
    expect(minorDegreeItems().filter(x => x.tier === 1).map(x => x.id)).toEqual(['1', '♭3', '5']);
  });
});
describe('changes', () => {
  it('uses only chords it knows, starts or leads in from home, and every item turns up', () => {
    for (const [k, list] of Object.entries(PROGS)) list.forEach(p => { const c = p.split(' '); expect(c).toHaveLength(4); c.forEach(x => expect(KINDS[k].chords[x], k + ' ' + x).toBeTruthy()); });
    changeItems().forEach(x => { const [k, n] = x.id.split(':'); expect(PROGS[k].some(p => p.split(' ').includes(n)), x.id).toBe(true); expect(x.tier).toBeLessThanOrEqual(CHANGE_LEVELS); });
    Object.values(KINDS).forEach(k => k.groove.forEach(g => expect(D.GROOVES[g], g).toBeTruthy()));
  });
  it('asks about the item, offers the right answers and never fewer than four', () => {
    const r = rnd(7);
    changeItems().forEach(x => { for (let i = 0; i < 20; i++) {
      const q = changeCard(x.id, x.tier, r);
      expect(q.seq[0]).toBe(KINDS[q.kind].home);
      expect(q.ask.some(a => q.seq[a] === q.num)).toBe(true);
      expect(q.choices.length).toBeGreaterThanOrEqual(4);
      q.seq.forEach(c => expect(q.choices).toContain(c));
      expect(D.GROOVES[q.groove]).toBeTruthy();
    } });
  });
  it('writes chord symbols the band can play', () => {
    expect(symOf('twofive', '♭II7', 0)).toBe('Db7'); expect(symOf('sevenths', 'iii7', 4)).toBe('G#m7'); expect(symOf('minor', '♭VI', 4)).toBe('C'); expect(symOf('blues', '♯IV°7', 9)).toBe('D#dim7');
    for (const k of Object.keys(KINDS)) for (const n of Object.keys(KINDS[k].chords)) for (let key = 0; key < 12; key++) expect(parseChord(symOf(k, n, key)), k + n + key).toBeTruthy();
    expect(keyLabel('minor', 9)).toBe('A minor'); expect(keyLabel('blues', 10)).toBe('B♭ blues');
  });
});
describe('inversions', () => {
  it('puts the asked tone at the bottom, on the guitar, under the same chord', () => {
    const r = rnd(3);
    INVERSIONS.forEach(x => { for (let i = 0; i < 24; i++) {
      const q = inversionCard(x.id, r);
      expect(pc(q.midis[0] - q.root)).toBe(x.semi); expect(pc(q.home[0] - q.root)).toBe(0);
      expect(q.midis[0]).toBeGreaterThanOrEqual(40); expect(q.midis[0]).toBeLessThan(q.midis[1]);
      expect(q.midis.slice(1)).toEqual(q.home.slice(1)); expect(new Set(q.midis.slice(1).map(m => pc(m - q.root))).size).toBe(q.n);
      expect(Math.max(...q.midis)).toBeLessThanOrEqual(64);
    } });
  });
});
describe('scalePhrase', () => {
  it('goes through every degree, ends at home and isn’t the scale in order', () => {
    const r = rnd(11); let inOrder = 0;
    D.SCALES.forEach(s => { for (let i = 0; i < 6; i++) {
      const p = scalePhrase(s.steps, r), st = p.map(x => x.st);
      s.steps.forEach(x => expect(st, s.id).toContain(x));
      expect(st[st.length - 1]).toBe(0); expect(p.length).toBeLessThan(26);
      if (s.steps.every((x, k) => st[k] === x)) inOrder++;
    } });
    expect(inOrder / (D.SCALES.length * 6)).toBeLessThan(0.3);
  });
});
describe('heardInterval', () => {
  it('counts only the way asked, up to an octave', () => {
    expect(heardInterval(50.1, 57, 'up')).toBe(7); expect(heardInterval(57, 50, 'up')).toBe(null); expect(heardInterval(57, 50, 'down')).toBe(7); expect(heardInterval(57, 50, 'harm')).toBe(7); expect(heardInterval(50, 50.2, 'up')).toBe(null); expect(heardInterval(50, 70, 'up')).toBe(null);
  });
});
