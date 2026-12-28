import { describe, it, expect } from 'vitest';
import { makeChart, playOrder, parseOwnChart, fromBars, transposeChart, chordsIn, seeded, STYLES, LEVELS, LENGTHS } from '../src/chartgen.js';
import { parseSym } from '../src/chordsym.js';
import { parseChord } from '../src/theory.js';
import D from '../src/data.js';

const every = fn => STYLES.forEach(s => LEVELS.forEach(l => LENGTHS.forEach(n => ['one', 'two', 'four'].forEach((d, i) => {
  for (let seed = 1; seed <= 4; seed++) fn(makeChart({ style: s.id, level: l.id, length: n.id, density: d, pushes: i === 1, rng: seeded(seed * 31 + l.id) }), s, l, n);
}))));

describe('makeChart', () => {
  it('writes only chords the app can read and the band can play', () => {
    every(ch => chordsIn(ch).forEach(sym => {
      expect(parseSym(sym), sym).not.toBe(null);
      expect(parseChord(sym).iv.length, sym).toBeGreaterThan(1);
    }));
  });
  it('has one to four chords a bar, filling its four beats', () => {
    every(ch => ch.bars.forEach(b => {
      expect([1, 2, 3, 4]).toContain(b.chords.length);
      expect(b.chords.reduce((a, c) => a + c.beats, 0)).toBe(4);
      b.chords.forEach((c, i) => { if (i) expect(c.at).toBe(b.chords[i - 1].at + b.chords[i - 1].beats); });
    }));
  });
  it('plays as many bars as the length asks', () => {
    every((ch, s, l, n) => {
      const played = playOrder(ch).length;
      if (s.id === 'blues') expect(played).toBe(n.id === 'short' ? 12 : 24);
      else { expect(played, s.id + ' ' + n.id).toBeGreaterThanOrEqual(n.bars * 0.75); expect(played, s.id + ' ' + n.id).toBeLessThanOrEqual(n.bars * 2); }
    });
  });
  it('keeps to triads at the first level', () => {
    every((ch, s, l) => { if (l.id === 1) chordsIn(ch).forEach(sym => expect(parseSym(sym).iv.length, sym).toBeLessThanOrEqual(4)); });
  });
  it('uses altered dominants at the top level', () => {
    const syms = [];
    every((ch, s, l) => { if (l.id === 4 && s.id === 'jazz') syms.push(...chordsIn(ch)); });
    expect(syms.some(x => /alt|b9|#9|b13|#11/.test(x))).toBe(true);
  });
  it('writes free charts with no key, and funk with pushes', () => {
    every((ch, s) => { if (s.id === 'free') expect(ch.key).toBe(null); else expect(ch.key).not.toBe(null); });
    let pushed = 0; every((ch, s) => { if (s.id === 'funk') pushed += ch.bars.flatMap(b => b.chords).filter(c => c.push).length; });
    expect(pushed).toBeGreaterThan(0);
  });
  it('repeats a chart exactly with the same seed', () => {
    const a = makeChart({ style: 'jazz', level: 3, length: 'long', rng: seeded(9) }), b = makeChart({ style: 'jazz', level: 3, length: 'long', rng: seeded(9) });
    expect(a).toEqual(b);
  });
  it('spells a key’s chords the way the key does', () => {
    const ch = makeChart({ style: 'pop', level: 1, length: 'medium', key: 5, minor: false, rng: seeded(3) }); // F major
    chordsIn(ch).forEach(sym => expect(sym).not.toMatch(/^[A-G]#/));
  });
});

describe('playOrder', () => {
  it('goes through a repeat with first and second endings', () => {
    const ch = { bars: Array.from({ length: 6 }, () => ({ chords: [] })), repeats: [[0, 3]], endings: [[2, 3, 1], [4, 4, 2]] };
    expect(playOrder(ch)).toEqual([0, 1, 2, 3, 0, 1, 4, 5]);
  });
  it('plays a plain repeat twice', () => {
    expect(playOrder({ bars: [{}, {}, {}], repeats: [[1, 2]], endings: [] })).toEqual([0, 1, 2, 1, 2]);
  });
});

describe('parseOwnChart', () => {
  it('reads bars, repeats, endings, sections, pushes and slash chords', () => {
    const { chart, errors } = parseOwnChart('[A] |: Dm9 | G13 | 1. Cmaj9 | A7alt :| 2. C6/9 | % |\n[B] >E9 Eb9 | D/C |');
    expect(errors).toEqual([]);
    expect(chart.bars.map(b => b.chords.map(c => (c.push ? '>' : '') + c.sym).join(' '))).toEqual(['Dm9', 'G13', 'Cmaj9', 'A7alt', 'C6/9', 'C6/9', '>E9 Eb9', 'D/C']);
    expect(chart.repeats).toEqual([[0, 3]]);
    expect(chart.endings).toEqual([[2, 3, 1], [4, 5, 2]]);
    expect(chart.sections).toEqual([{ at: 0, label: 'A' }, { at: 6, label: 'B' }]);
    expect(playOrder(chart)).toEqual([0, 1, 2, 3, 0, 1, 4, 5, 6, 7]);
  });
  it('says what it cannot read', () => {
    expect(parseOwnChart('C | Hm7 |').errors[0]).toMatch(/Bar 2: Hm7/);
    expect(parseOwnChart('C D E F G | F').errors[0]).toMatch(/5 chords/);
    expect(parseOwnChart('C D E').chart.bars[0].chords.map(c => c.beats)).toEqual([2, 1, 1]);
    expect(parseOwnChart('% | C').errors[0]).toMatch(/cannot start/);
    expect(parseOwnChart('').errors[0]).toMatch(/Type some chords/);
  });
});

describe('fromBars and transposeChart', () => {
  it('fills a bar of three or two beats, and shares it as the band does', () => {
    const w = fromBars(['G', 'Am7 D7', 'G Em7 D7'], [['A', 3]], 'Waltz', 3);
    expect(w.bpb).toBe(3);
    expect(w.bars.map(b => b.chords.map(c => [c.at, c.beats]))).toEqual([[[0, 3]], [[0, 1.5], [1.5, 1.5]], [[0, 1], [1, 1], [2, 1]]]);
    expect(transposeChart(w, 2).bpb).toBe(3);
    expect(fromBars(['Am E7'], [], 'Zamba', 2).bars[0].chords.map(c => c.beats)).toEqual([1, 1]);
  });
  it('reads every Repertoire tune as a chart', () => {
    D.TUNES.forEach(t => {
      const ch = fromBars(t.bars, t.form, t.name);
      expect(ch.bars.length).toBe(t.bars.length);
      chordsIn(ch).forEach(sym => expect(parseSym(sym), t.id + ' ' + sym).not.toBe(null));
    });
  });
  it('moves every chord and its bass', () => {
    const ch = transposeChart(fromBars(['Dm7 G7', 'C/E']), 2, true);
    expect(chordsIn(ch)).toEqual(['Em7', 'A7', 'D/F#'].map(x => x.replace('F#', 'Gb')));
  });
});
