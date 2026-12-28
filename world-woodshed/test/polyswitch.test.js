import { describe, it, expect } from 'vitest';
import { switchRun, switchOpts, switchTest, runSeq, sayFor, landings, hardest, pairOf, helpAt, KINDS, EVERY, SWITCH_PRESETS, RATIOS, POLYSWITCH } from '../src/polyswitch.js';
import { expectedOf, Beats } from '../src/dalcroze.js';
import { GYM } from '../src/content/gym.js';
import { scoreTaps, steadyDelay } from '../src/tapscore.js';

const bars = (o, n = 40, run = 3) => { const b = switchRun(run, o); return Array.from({ length: n }, (_, k) => b(k)); };
const near = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

describe('Polyrhythm switch', () => {
  it('is in the gym and offers every polyrhythm there', () => {
    expect(GYM).toContain(POLYSWITCH);
    GYM.filter(x => x.poly && x.cat === 'poly').forEach(x => expect(RATIOS[x.id]).toEqual(x.poly));
    GYM.filter(x => x.poly).forEach(x => expect(Object.values(RATIOS), x.id).toContainEqual(x.poly)); // on the guitar and in real music too
  });

  it('makes well-formed rounds for every kind, preset and length, the same every time', () => {
    for (const kind of Object.keys(KINDS)) for (const p of SWITCH_PRESETS) for (const every of EVERY) for (const two of [false, true]) {
      const o = { kind, seq: p.seq, random: p.random, every, two }, a = bars(o, 60), b = bars(o, 60);
      expect(a).toEqual(b);
      a.forEach((x, k) => {
        [x.part, x.left, x.guide, x.click.map(c => c.pos), x.extra.map(e => e.pos)].forEach(l => l.forEach(pos => { expect(pos).toBeGreaterThanOrEqual(0); expect(pos).toBeLessThan(x.beats); }));
        expect(x.part.length).toBeGreaterThan(1);
        expect(x.part.every(q => Math.abs(q * x.sub - Math.round(q * x.sub)) < 1e-6)).toBe(true); // on the grid drawn
        expect(!!x.cue).toBe(!!(a[k + 1] && a[k + 1].change) || (k === 59 && !!x.cue)); // the bell rings before every change, and only then
        if (x.cue && every) expect(x.label).toContain('next: ');
        if (!every) expect(x.label).not.toContain('next');
      });
    }
  });

  it('new rhythm: the beat keeps its speed and the line changes every so many rounds', () => {
    const b = bars({ seq: ['p32', 'p43'], every: 2 }, 6);
    expect(b.map(x => x.part.length)).toEqual([3, 3, 4, 4, 3, 3]);
    expect(b.map(x => x.beats)).toEqual([2, 2, 3, 3, 2, 2]);
    expect(b.every(x => x.tempo[0] === 1)).toBe(true);
    expect(b[1].label).toBe('3 against 2 · next: 4:3');
    expect(b[2].change).toBe('3:2 → 4:3');
  });

  it('swap: both lines go on exactly as they were while the beat moves to the other', () => {
    const o = { kind: 'swap', seq: ['p32'], every: 1 }, B = Beats(switchRun(1, o), () => 60);
    const lines = []; // when each round starts and how long it lasts
    for (let i = 0; i < 40; i++) { const x = B.beat(i); if (x.k >= 0 && x.j === 0) lines.push([x.t, x.bar.beats * x.dur, x.bar.beats, x.bar.part.length]); }
    lines.slice(1).forEach((x, i) => { expect(x[0] - lines[i][0]).toBeCloseTo(2, 6); expect(x[1]).toBeCloseTo(2, 6); });
    expect(lines.slice(0, 3).map(x => x.slice(2))).toEqual([[2, 3], [3, 2], [2, 3]]);
    // with several, each comes home before the next, so the beat never runs away
    bars({ kind: 'swap', seq: ['p32', 'p43', 'p74'], every: 1 }, 30).forEach(x => { if (x.change && !x.change.split(' → ').every((r, _, a) => r.split(':').sort().join() === a[0].split(':').sort().join())) expect(x.tempo[0]).toBe(1); });
    expect(runSeq(switchOpts({ kind: 'swap', seq: ['p32', 'p23', 'p43'] }))).toEqual(['p32', 'p43']);
  });

  it('in and out goes through the plain beat, in the bars of the rhythm to come', () => {
    const b = bars({ kind: 'inout', seq: ['p32', 'p43'], every: 1 }, 5);
    expect(b.map(x => [x.beats, x.part.length])).toEqual([[2, 2], [2, 3], [3, 3], [3, 4], [2, 2]]);
  });

  it('trade: the app plays the line you don’t, and with two hands the hands change lines', () => {
    const one = bars({ kind: 'trade', seq: ['p32'], every: 1 }, 2), two = bars({ kind: 'trade', seq: ['p32'], every: 1, two: true }, 2);
    expect(one[0].part.length).toBe(3); expect(one[0].extra.map(e => e.pos)).toEqual([0, 1]);
    expect(one[1].part).toEqual([0, 1]); expect(one[1].extra.length).toBe(3);
    expect(near(two[1].left, two[0].part)).toBe(true); expect(two[1].part).toEqual(two[0].left);
    expect(two[0].extra).toEqual([]);
  });

  it('help fades each time a rhythm comes back, and comes back after a miss', () => {
    const b = bars({ seq: ['p32', 'p43'], every: 2 }, 16), of = i => [b[i * 2].help, b[i * 2 + 1].help];
    expect([0, 2, 4, 6].map(of)).toEqual([[2, 1], [1, 1], [1, 0], [0, 0]]);
    expect(b[12].click).toEqual([{ pos: 0, hi: true }]);
    expect(helpAt({ help: 'fade' }, { visit: 5, rounds: 4 }, 0, 2)).toBe(1);
    expect(bars({ seq: ['p32', 'p43'], help: 'both' }).every(x => x.guide.length)).toBe(true);
  });

  it('shuffled, a missed change comes back more often', () => {
    const count = ctl => bars({ seq: ['p32', 'p43', 'p54', 'p34'], random: true, every: 1, ctl }, 600).filter(x => x.change === '3:2 → 4:3').length;
    expect(count({ miss: { '3:2 → 4:3': 3 } })).toBeGreaterThan(count({}) * 1.5);
  });

  it('says a syllable for every note, yours marked', () => {
    const words = (n, m, y) => sayFor(n, m, y).filter(w => w.on).map(w => w.t);
    expect(words(3, 2)).toEqual(['nice', 'cup', 'tea']);
    expect(words(3, 2, 2)).toEqual(['nice', 'of']);
    expect(words(4, 3)).toEqual(['pass', 'the', 'and', 'ter']);
    expect(words(3, 4)).toEqual(['pass', 'bread', 'but']);
    expect(words(5, 4)).toEqual(['I’m', 'look', 'for', 'home', 'buy']);
    expect(sayFor(7, 4)).toBe(null);
  });

  it('a test covers every rhythm, and says which changes landed', () => {
    for (const kind of Object.keys(KINDS)) for (const p of SWITCH_PRESETS) {
      const T = switchTest({ kind, seq: p.seq, every: 8 });
      expect(T.bars).toBeLessThanOrEqual(30);
      const b = switchRun(5, T.opts), exp = expectedOf(b, 80, T.bars), S = l => l.reduce((a, x) => a + (x.ok ? 1 : 0), 0);
      const all = landings(scoreTaps(exp, exp.map(e => e.t), 0.05).errs, b);
      expect(all.length).toBeGreaterThan(3); expect(S(all)).toBe(all.length); expect(hardest(all)).toBe(null);
      // late into one change: only that one is lost
      const k = all[1].k, off = landings(scoreTaps(exp, exp.filter(e => e.k !== k).map(e => e.t), 0.05).errs, b);
      expect(S(off)).toBe(all.length - 1); expect(hardest(off).change).toBe(all[1].change);
    }
    expect(pairOf('3:2 → 4:3')).toEqual(['p32', 'p43']); expect(pairOf('Beat → 4:3')).toEqual(['beat', 'p43']); expect(pairOf('3:2 (the 3) → 3:2 (the 2)')).toBe(null);
  });

  it('cleans up a saved choice', () => {
    expect(switchOpts({ kind: 'x', seq: ['nope'], every: 3, help: 1 })).toEqual({ kind: 'new', seq: ['p32', 'p23'], random: false, every: 4, help: 'fade' });
    expect(switchOpts({ seq: ['beat'] }).seq).toEqual(['p32', 'p23']);
    expect(runSeq(switchOpts({ seq: ['p43'] }))).toEqual(['beat', 'p43']);
  });
});

describe('the steady delay', () => {
  const exp = Array.from({ length: 24 }, (_, i) => ({ t: i * 0.3 }));
  it('is found in the taps, unsteady hands and misses included', () => {
    const taps = exp.filter((_, i) => i % 7).map((e, i) => e.t + 0.08 + (i % 3 - 1) * 0.015);
    expect(steadyDelay(exp, taps)).toBeCloseTo(0.08, 2);
    expect(steadyDelay(exp, taps.slice(0, 5))).toBe(0);
    expect(steadyDelay(exp, [])).toBe(0);
  });
});
