import { describe, it, expect } from 'vitest';
import { landingTones, Landings } from '../src/landing.js';
import { parseChord } from '../src/theory.js';

describe('landing on the changes', () => {
  it('counts the 3rd and the 7th of each kind of chord', () => {
    expect(landingTones(parseChord('Dm7'))).toEqual([5, 0]);
    expect(landingTones(parseChord('G7'))).toEqual([11, 5]);
    expect(landingTones(parseChord('Cmaj7'))).toEqual([4, 11]);
    expect(landingTones(parseChord('C6'))).toEqual([4, 9]);
    expect(landingTones(parseChord('C'))).toEqual([4]);
    expect(landingTones(parseChord('G7sus4'))).toEqual([0, 5]);
    expect(landingTones(parseChord('C7#9'))[0]).toBe(4);
  });
  const run = (...played) => {
    const L = Landings(), out = [];
    L.change({ t: 10, beat: 0.5, bar: 0, tones: [5, 0] }); L.change({ t: 12, beat: 0.5, bar: 1, tones: [11, 5] });
    played.forEach(([t, m]) => L.note(t, m)); out.push(...L.settle(10.2), ...L.settle(11), ...L.settle(14));
    return { L, out };
  };
  it('takes a note a little early or within the beat, in any octave', () => {
    const { L, out } = run([9.87, 53], [12.4, 71]);
    expect(out).toEqual([{ bar: 0, ok: true, played: true }, { bar: 1, ok: true, played: true }]);
    expect([L.hits, L.n]).toEqual([2, 2]);
  });
  it('says no to another chord tone, and leaves a rest alone', () => {
    const { L, out } = run([10, 50]);
    expect(out).toEqual([{ bar: 0, ok: false, played: true }, { bar: 1, ok: false, played: false }]);
    expect([L.hits, L.n]).toEqual([0, 1]);
  });
  it('gives a note at a quick change to the chord it is near', () => {
    const L = Landings();
    L.change({ t: 1, beat: 0.5, bar: 0, tones: [5] }); L.change({ t: 1.5, beat: 0.5, bar: 0, tones: [11] });
    L.note(1.48, 71);
    expect(L.settle(3).map(x => [x.ok, x.played])).toEqual([[false, false], [true, true]]);
  });
});
