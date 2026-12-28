import './env.js';
import { describe, it, expect } from 'vitest';
import { fingering, effort, holdable, change, HARD } from '../src/hand.js';
import { parseSym, CHORD_BOOK, rootSpelling } from '../src/chordsym.js';
import { shapesFor, planShapes } from '../src/chordshapes.js';
import { makeChart, playOrder, seeded, STYLES, LEVELS } from '../src/chartgen.js';
import E from '../src/engine.js';

const STD = [40, 45, 50, 55, 59, 64];
const fr = s => s.split(' ').map(x => (x === 'x' ? null : +x));
const show = x => x.frets.map(f => (f === null ? 'x' : f)).join(' ');
const cache = new Map();
const get = c => { if (!cache.has(c.sym)) cache.set(c.sym, shapesFor(c, STD)); return cache.get(c.sym); };

describe('fingering', () => {
  it('fingers the shapes everyone knows the way they are taught', () => {
    const f = s => fingering(fr(s)).fingers.join('');
    expect(f('x 3 2 0 1 0')).toBe('032010');   // C
    expect(f('3 2 0 0 0 1')).toBe('320001');   // G7
    expect(f('1 3 3 2 1 1')).toBe('134211');   // F
    expect(f('x 2 4 4 3 2')).toBe('013421');   // Bm
    expect(f('x x x 5 5 5')).toBe('000111');   // one flat finger, not two
    expect(f('x 5 6 5 6 x')).toBe('013240');   // Dm7♭5
    expect(fingering(fr('1 3 3 2 1 1')).barre).toEqual({ finger: 1, fret: 1, from: 0, to: 5 });
  });
  it('holds the common shapes, barre chords and jazz shapes', () => {
    ['0 2 2 1 0 0', 'x 0 2 2 2 0', 'x x 0 2 3 2', '3 2 0 0 0 3', 'x 3 2 2 1 0', 'x 3 2 3 1 0', '1 3 3 2 1 1', 'x 2 4 4 4 2', 'x 3 5 3 5 3',
      '3 x 3 4 3 x', '3 x 4 4 3 x', 'x 3 5 4 5 x', 'x 3 2 3 4 x', 'x 3 2 3 3 3', 'x 5 6 4 6 x', '6 x 6 7 8 x'].forEach(s => expect(effort(fr(s)), s).toBeLessThanOrEqual(HARD));
  });
  it('refuses what a hand can’t do', () => {
    ['x 3 5 2 1 0', 'x 3 5 0 5 5', '6 5 3 3 3 6', 'x 7 5 4 5 x', '7 6 4 3 x x', 'x 6 4 8 4 6', '5 3 2 0 5 0', '8 7 5 5 5 5', '1 5 x x x x'].forEach(s => expect(holdable(fr(s)), s).toBe(false));
  });
  it('knows that frets are wide at the nut and narrow up the neck', () => {
    expect(effort(fr('x 1 3 0 5 x'))).toBe(Infinity);
    expect(effort(fr('x 10 12 9 12 x'))).toBeLessThan(effort(fr('x 3 5 2 5 x')));
  });
});

describe('the shapes the app shows', () => {
  it('are all holdable and carry their fingers, for every chord on every root', () => {
    for (let r = 0; r < 12; r++) for (const [, l] of CHORD_BOOK) for (const [q] of l) {
      const c = parseSym(rootSpelling(r) + q);
      Object.values(get(c)).flat().forEach(x => {
        expect(x.effort, c.sym + ' ' + show(x)).toBeLessThanOrEqual(HARD);
        x.frets.forEach((f, s) => expect(x.fingers[s] > 0, c.sym + ' ' + show(x)).toBe(f > 0));
      });
    }
  });
  it('gives the open chords as they are played', () => {
    const first = sym => show(get(parseSym(sym)).grip[0]);
    expect(first('C6')).toBe('x 3 2 2 1 0');
    expect(first('C7')).toBe('x 3 2 3 1 0');
    expect(first('C')).toBe('x 3 2 0 1 0');
    expect(first('Am7')).toBe('x 0 2 0 1 0');
    const has = (sym, s) => expect(get(parseSym(sym)).grip.map(show), sym).toContain(s);
    has('F', '1 3 3 2 1 1'); has('Bb', '6 8 8 7 6 6'); has('Bm', 'x 2 4 4 3 2'); has('Am7', '5 7 5 5 5 5');
  });
  it('leaves a shape for every chord on every tuning', () => {
    E.TUNINGS.forEach(t => ['C', 'Bbm', 'F#7', 'C6', 'Ebmaj7', 'G13b9', 'F/A'].forEach(sym => {
      expect(Object.values(shapesFor(parseSym(sym), t.midi)).flat().length, t.id + ' ' + sym).toBeGreaterThan(0);
    }));
  }, 30000);
});

describe('planShapes', () => {
  const plan = (syms, fams, beats = 4) => planShapes(syms.map(s => ({ c: parseSym(s), beats })), get, fams);
  it('gives every chord of every kind of chart a shape, with small moves', () => {
    LEVELS.forEach(l => STYLES.forEach(s => {
      for (let seed = 1; seed <= 4; seed++) {
        const ch = makeChart({ style: s.id, level: l.id, length: 'medium', density: 'two', pushes: false, key: null, rng: seeded(seed) });
        const sl = playOrder(ch).flatMap(b => ch.bars[b].chords.map(c => ({ c: parseSym(c.sym), beats: c.beats })));
        const p = planShapes(sl, get, l.id <= 2 ? ['grip', 'shell', 'drop2', 'triad'] : ['drop2', 'shell', 'rootless', 'grip']);
        let moves = 0;
        p.forEach((x, i) => { expect(x, sl[i].c.sym).toBeTruthy(); if (i) moves += change(p[i - 1], x); });
        expect(moves / p.length, s.id + ' ' + l.id + ' ' + seed).toBeLessThan(2.2);
      }
    }));
  }, 30000);
  it('keeps the hand in one place through a ii–V–I', () => {
    const hands = plan(['Dm7', 'G7', 'Cmaj7'], ['drop2', 'shell'], 2).map(x => x.hand).filter(x => x !== null);
    expect(Math.max(...hands) - Math.min(...hands)).toBeLessThanOrEqual(3);
  });
  it('stays on one shape while the chord stays', () => {
    const [a, b] = plan(['Am7', 'Am7'], ['drop2']);
    expect(a).toBe(b);
  });
  it('plays a slash chord over its bass and skips what it can’t read', () => {
    expect(plan(['F/A'], ['grip'])[0].fam).toBe('slash');
    expect(planShapes([{ c: null, beats: 4 }, { c: parseSym('C'), beats: 4 }], get, ['grip'])[0]).toBe(null);
  });
});
