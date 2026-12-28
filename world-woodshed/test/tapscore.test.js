import { describe, it, expect } from 'vitest';
import { scoreTaps, windowOf, withShape, gridOf, LEAN_CAP } from '../src/tapscore.js';
import { GYM, testOf, pulseOf, feelAt } from '../src/content/gym.js';

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => { let u = 0; for (let i = 0; i < 12; i++) u += rnd(); return u - 6; };
/* a test of an exercise as the gym runs it: the notes expected, and taps of a player who plays `play(pos)` */
function run(ex, bpm, { play = p => p, sd = 0.015, late = 0.02, opts } = {}) {
  const T = testOf(ex, opts), bd = 60 / bpm, exp = [], taps = [];
  for (let k = 0; k < T.bars; k++) {
    const line = ex.pattern(k, 3, T.opts), at = k * ex.beats * bd;
    if (ex.hear && T.guided(k)) continue;
    line.forEach(p => { exp.push({ t: at + p * bd, pos: p, bar: k, w: windowOf(line, ex.beats, bd) }); taps.push(at + play(p) * bd + late + gauss() * sd); });
  }
  return { exp, taps, bd, res: withShape(scoreTaps(exp, taps, 0.09), bd) };
}
const to16 = p => Math.round(p * 4) / 4;

describe('scoring taps', () => {
  it('gives a perfect run 1, and half of it when half is missing', () => {
    const exp = [0, 1, 2, 3].map(t => ({ t }));
    expect(scoreTaps(exp, [0, 1, 2, 3], 0.1).score).toBe(1);
    expect(scoreTaps(exp, [0, 1], 0.1).hitRate).toBe(0.5);
  });
  it('judges each note by its own window', () => {
    const exp = [{ t: 0, w: 0.03 }, { t: 1, w: 0.09 }];
    expect(scoreTaps(exp, [0.05, 1.05], 0.09).errs.map(e => e.d !== null)).toEqual([false, true]);
  });
  it('taps in a bar you only listen to cost nothing', () => {
    const exp = [{ t: 4, bar: 1 }, { t: 5, bar: 1 }, { t: 12, bar: 3 }];
    expect(scoreTaps(exp, [4, 5, 8, 9, 12], 0.1).extra).toBe(0);
    expect(scoreTaps(exp, [4, 4.5, 5, 12], 0.1).extra).toBe(1);
  });
});

describe('the real rhythm or its nearest sixteenths', () => {
  const off = ['tup3', 'qtrip', 'htrip', 'q5over2', 'p32', 'p34', 'p54', 'p53', 'p74'];
  it('passes the written rhythm and not its rounding, at every tempo', () => {
    for (const id of off) { const ex = GYM.find(x => x.id === id);
      for (const bpm of [50, 70, 90, 110]) for (let k = 0; k < 6; k++) {
        const right = run(ex, bpm).res, wrong = run(ex, bpm, { play: to16 }).res;
        if (id !== 'q5over2' || bpm < 110) expect(right.sixteenths, id + ' ' + bpm).toBe(false);
        expect(wrong.score, id + ' ' + bpm + ' as sixteenths').toBeLessThan(0.7);
      } }
  });
  it('says nothing about lines that are on the sixteenth grid', () => {
    for (const id of ['p43', 'p23', 'pos-e', 'group5', 'disp-and']) expect(run(GYM.find(x => x.id === id), 90).res.lean, id).toBe(null);
  });
  it('caps the score under a pass', () => expect(run(GYM.find(x => x.id === 'p32'), 110, { play: to16, sd: 0.005 }).res.score).toBeLessThanOrEqual(LEAN_CAP));
});

describe('what a test plays', () => {
  it('echo: a perfect echo is a perfect score, and playing nothing back is no pass', () => {
    for (const id of ['echo2', 'echo4']) { const ex = GYM.find(x => x.id === id), T = testOf(ex);
      expect(T.bars).toBe(8);
      for (let k = 0; k < T.bars; k += 2) { expect(T.guided(k)).toBe(true); expect(T.guided(k + 1)).toBe(false); expect(ex.pattern(k, 5)).toEqual(ex.pattern(k + 1, 5)); }
      expect(run(ex, 80, { sd: 0, late: 0 }).res.score).toBe(1);
    }
  });
  it('the ladder goes all the way to seven notes a beat', () => {
    const ex = GYM.find(x => x.id === 'ladder'), T = testOf(ex);
    const per = Array.from({ length: T.bars }, (_, k) => ex.pattern(k).length / 4);
    expect([...new Set(per)]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(per.filter((_, k) => !T.guided(k))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('Feel changes covers every feel of the mix, each with a bar alone', () => {
    const ex = GYM.find(x => x.id === 'feel-mix');
    for (const seg of [1, 2, 4]) for (const seq of [['q', 'e', 't', 's', 't', 'e'], ['e', 'sw'], ['hn', 'q', 'e', 't', 's', 'q5', 'x6']]) {
      const T = testOf(ex, { seq, seg }), alone = new Set();
      expect(T.bars).toBeGreaterThanOrEqual(8);
      for (let k = 0; k < T.bars; k++) if (!T.guided(k)) alone.add(feelAt(k, 0, T.opts).name);
      expect(alone.size, seg + ' ' + seq).toBe(new Set(seq).size);
    }
  });
  it('every test has bars alone, and no exercise plays your part for you all the time', () => {
    GYM.filter(x => !x.dz).forEach(ex => {
      const T = testOf(ex);
      expect(Array.from({ length: T.bars }, (_, k) => T.guided(k)).includes(false), ex.id).toBe(true);
      if (!ex.guided) expect(ex.plan.includes(false), ex.id).toBe(true);
    });
  });
  it('a switch between two bars leaves you alone with both of them', () => {
    const ex = GYM.find(x => x.id === 'trip8v16'), alone = new Set();
    for (let k = 0; k < 8; k++) if (!ex.plan[k % ex.plan.length]) alone.add(ex.pattern(k).length);
    expect(alone.size).toBe(2);
  });
});

describe('the small notes under a line', () => {
  it('fit it', () => {
    expect(gridOf([0, 1, 2, 3])).toBe(4); expect(gridOf([0, 0.5])).toBe(4); expect(gridOf([0, 2 / 3, 4 / 3])).toBe(3); expect(gridOf([0, 0.8, 1.6])).toBe(5);
    const at = id => { const ex = GYM.find(x => x.id === id); return pulseOf(ex, ex.pattern(0)) * ex.beats; };
    expect(['p32', 'p23', 'p43', 'p34'].map(at)).toEqual([6, 6, 12, 12]);
    expect(at('disp-e')).toBe(0);
  });
});
