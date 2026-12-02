import './env.js';
import { describe, it, expect } from 'vitest';
import { parseSym, CHORD_BOOK, pcOf, rootSpelling } from '../src/chordsym.js';
import { shapesFor, fourTones, rootlessTones, upperTriads } from '../src/chordshapes.js';
import E from '../src/engine.js';

const STD = [40, 45, 50, 55, 59, 64];
const ALL = CHORD_BOOK.flatMap(([, l]) => l.map(([q]) => q));

describe('shapesFor', () => {
  it('finds shapes for every chord in the lookup on every root, and each one sounds the chord', () => {
    for (let r = 0; r < 12; r++) for (const q of ALL) {
      const c = parseSym(rootSpelling(r) + q), all = shapesFor(c, STD), tag = c.sym;
      const fams = Object.keys(all);
      expect(fams.length, tag).toBeGreaterThan(0);
      const pcs = new Set(c.iv.map(x => pcOf(c.root + x)));
      fams.forEach(f => all[f].forEach(x => {
        // every note is one of the chord's, low to high, one per string
        x.notes.forEach((n, i) => {
          expect(pcs.has(pcOf(n.midi)) || f === 'rootless' || f === 'upper', tag + ' ' + f).toBe(true);
          expect(n.midi, tag + ' ' + f).toBe(STD[n.s] + n.f);
          if (i && f !== 'grip') expect(n.midi).toBeGreaterThan(x.notes[i - 1].midi); // a grip may double a note
        });
        const fr = x.frets.filter(v => v > 0);
        if (fr.length) expect(Math.max(...fr) - Math.min(...fr), tag + ' ' + f + ' ' + x.frets).toBeLessThanOrEqual(4);
      }));
    }
  });
  it('gives triads three inversions on each set of strings', () => {
    const all = shapesFor(parseSym('C'), STD);
    expect(new Set(all.triad.map(x => x.inv))).toEqual(new Set(['root position', '1st inversion', '2nd inversion']));
    expect(all.triad.every(x => x.notes.length === 3)).toBe(true);
  });
  it('makes real drop 2 and drop 3 shapes', () => {
    const all = shapesFor(parseSym('Cmaj7'), STD);
    expect(all.drop2.length).toBeGreaterThanOrEqual(8);
    all.drop2.forEach(x => {
      const [a, b, c, d] = x.notes.map(n => n.midi);
      // raise the lowest an octave: close position, second from the top
      expect(d - b).toBeLessThan(12); expect(a + 12).toBeGreaterThan(c); expect(a + 12).toBeLessThan(d);
    });
    all.drop3.forEach(x => {
      const [a, b, c] = x.notes.map(n => n.midi);
      expect(a + 12).toBeGreaterThan(b); expect(a + 12).toBeLessThan(c);
      expect(x.strings[1] - x.strings[0]).toBe(2); // one string skipped
    });
  });
  it('keeps shells to root, 3rd and 7th with the root at the bottom', () => {
    shapesFor(parseSym('G7'), STD).shell.forEach(x => {
      expect(x.notes[0].deg).toBe('R');
      expect(x.notes.slice(0, 3).map(n => n.deg).sort()).toEqual(['3', 'R', '♭7'].sort());
    });
  });
  it('leaves the root out of rootless voicings and starts them on the 3rd or 7th', () => {
    const all = shapesFor(parseSym('Dm7'), STD);
    all.rootless.forEach(x => {
      expect(x.notes.some(n => pcOf(n.midi) === 2)).toBe(false);
      expect(['♭3', '♭7']).toContain(x.bottom);
    });
    expect(rootlessTones(parseSym('C13'))).toEqual([4, 10, 21, 14]);
  });
  it('picks the tones that name an altered chord', () => {
    expect(fourTones(parseSym('C7alt'))).toEqual([4, 10, 15, 20]);
    expect(fourTones(parseSym('C7b9#11'))).toEqual([4, 10, 13, 18]);
    expect(fourTones(parseSym('C13b9'))).toEqual([4, 10, 13, 21]);
  });
  it('finds the classic upper structures', () => {
    const name = c => upperTriads(parseSym(c)).map(t => rootSpelling(pcOf(t.r)) + (t.minor ? 'm' : ''));
    expect(name('C13b9')).toContain('A');   // A/C7
    expect(name('C7alt')).toContain('Ab');  // A♭/C7
    expect(name('C13#11')).toContain('D');  // D/C7
  });
  it('puts a slash chord’s bass at the bottom', () => {
    const all = shapesFor(parseSym('D/C'), STD);
    expect(all.slash.length).toBeGreaterThan(0);
    all.slash.forEach(x => expect(pcOf(x.notes[0].midi)).toBe(0));
  });
  it('works on every tuning in Settings', () => {
    expect(E.TUNINGS.length).toBeGreaterThan(3);
    E.TUNINGS.forEach(t => ['C7', 'Am7', 'G13b9', 'F'].forEach(sym => {
      const all = shapesFor(parseSym(sym), t.midi);
      expect(Object.keys(all).length, t.id + ' ' + sym).toBeGreaterThan(0);
    }));
  });
});
