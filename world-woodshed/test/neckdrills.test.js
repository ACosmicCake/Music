import { describe, it, expect } from 'vitest';
import { NEAR_CHORDS, nearbyItems, nearbyCard, spotDegreeItems, spotCard, chordSym, toneName, sungOff, Holder } from '../src/content/neckdrills.js';

const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const S = [['E', 40], ['A', 45], ['D', 50], ['G', 55], ['B', 59], ['e', 64]].map(([id, midi]) => ({ id, midi })), pc = m => m % 12;

describe('Chord tones nearby', () => {
  it('gives a tone that is there to find, with a root in reach', () => {
    const r = rnd(5);
    nearbyItems().forEach(x => { for (let i = 0; i < 40; i++) {
      const q = nearbyCard(x.id, S, r);
      expect(q.places.length).toBeGreaterThan(0); expect(q.roots.length).toBeGreaterThan(0); expect(q.hi).toBeLessThanOrEqual(12);
      q.places.forEach(p => { expect(pc(S[p.s].midi + p.f)).toBe((q.root + q.semi) % 12); expect(p.f).toBeGreaterThanOrEqual(q.lo); expect(p.f).toBeLessThanOrEqual(q.hi); });
    } });
  });
  it('stays on the chord for its other tones', () => {
    const a = nearbyCard('dom7:3', S, rnd(2)), b = nearbyCard('dom7:7', S, rnd(9), a);
    expect([b.root, b.lo]).toEqual([a.root, a.lo]);
  });
  it('names chords and tones as a chart does', () => {
    expect(chordSym('m7', 1)).toBe('C♯m7'); expect(chordSym('maj7', 1)).toBe('D♭maj7'); expect(toneName(NEAR_CHORDS.m7b5.tones[5])).toBe('♭5');
  });
});
describe('Name this spot', () => {
  it('puts the dot on the note or the degree it asks about', () => {
    const r = rnd(8);
    for (let p = 0; p < 12; p++) { const q = spotCard('D:' + p, S, 5, r); expect(pc(S[q.si].midi + q.f)).toBe(p); }
    spotDegreeItems().forEach(x => { for (let i = 0; i < 40; i++) {
      const q = spotCard(x.id, S, x.tier, r);
      expect(pc(S[q.si].midi + q.f)).toBe((q.root + q.semi) % 12); expect(q.choices).toContain(q.semi); expect(new Set(q.choices).size).toBe(q.choices.length);
      expect(pc(S[q.near.s].midi + q.near.f)).toBe(q.root);
    } });
  });
});
describe('Sing, then play', () => {
  it('takes a sung note in any octave', () => { expect(sungOff(48.1, 60)).toBe(10); expect(sungOff(59.8, 60)).toBe(-20); expect(Math.abs(sungOff(66, 60))).toBe(600); });
  const sing = (H, midi, from, secs) => { for (let t = from; t < from + secs; t += 0.03) { const x = H.feed({ midi: typeof midi === 'function' ? midi(t - from) : midi, t }); if (x) return x; } return null; };
  it('waits for a held note, and longer for a wrong one', () => {
    expect(sing(Holder(60), 60.1, 1, 0.3)).toBe(null); expect(sing(Holder(60), 60.1, 1, 0.8)).toMatchObject({ ok: true });
    expect(sing(Holder(60), 62, 1, 0.7)).toBe(null); expect(sing(Holder(60), 62, 1, 1.2)).toMatchObject({ ok: false });
  });
  it('lets a voice slide into the note', () => { expect(sing(Holder(60), t => 60 - Math.max(0, 2 - t * 5), 1, 1.5)).toMatchObject({ ok: true }); });
});
