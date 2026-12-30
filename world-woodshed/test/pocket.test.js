import './env.js';
import { describe, it, expect } from 'vitest';
import D from '../src/data.js';
import E from '../src/engine.js';
import { BOOK, CLOSED, LEVELS, LOOPS, BARRES, FINGERS, ORDERS, TRILLS, switchItems } from '../src/content/pocket.js';
import { TUNING, shapeOf, chordRun, moves, movesText, itemFor, parseItem, raceResult, fingerSteps, scaleSteps, arpSteps, placesOf, fretsOf } from '../src/pocket.js';
import { parseSym } from '../src/chordsym.js';
import { HARD } from '../src/hand.js';

const pc = m => ((m % 12) + 12) % 12;
const text = x => x.frets.map(f => (f === null ? 'x' : f)).join('');
const onNeck = l => l.forEach(n => { expect(n.f).toBeGreaterThanOrEqual(0); expect(n.f).toBeLessThanOrEqual(5); expect(n.s).toBeGreaterThanOrEqual(0); expect(n.s).toBeLessThanOrEqual(5); expect(n.m).toBe(TUNING[n.s] + n.f); });

describe('the shapes', () => {
  Object.entries({ BOOK, CLOSED }).forEach(([name, list]) => it(name + ' play their chords inside five frets, and a hand can hold them', () => {
    Object.entries(list).forEach(([sym, t]) => {
      const c = parseSym(sym), x = shapeOf(t, c), pcs = x.midis.map(pc), tones = c.iv.map(i => pc(c.root + i));
      expect(x.frets, sym).toHaveLength(6);
      x.frets.forEach(f => expect(f === null || f <= 5, sym).toBe(true));
      pcs.forEach(p => expect(tones.includes(p) || p === c.bass, sym + ' has a stray ' + p).toBe(true));
      if (/sus|add/.test(sym) === false) expect(pcs, sym + ' needs its 3rd').toContain(pc(c.root + c.third));
      if (c.seventh !== null) expect(pcs, sym + ' needs its 7th').toContain(pc(c.root + c.seventh));
      if (c.bass !== null) expect(pcs[0], sym).toBe(c.bass);
      // these stand on the thinner strings, with the root higher up or left out
      else if (!(list === CLOSED ? ['E7b9'] : ['Eb', 'Db', 'C#m']).includes(sym)) expect(pcs[0], sym + ' has its root at the bottom').toBe(c.root);
      expect(x.effort, sym + ' ' + x.effort).toBeLessThanOrEqual(HARD + (sym === 'Dm9' ? 0.15 : 0)); // the usual ninth shape is a little wide this low
      if (list === CLOSED) expect(t.includes('0'), sym).toBe(false);
    });
  }));
  it('barres are held, flat ones with the index alone', () => {
    BARRES.forEach(b => b.seq.forEach(t => { const x = shapeOf(t); expect(x.fingers, t).toBeTruthy(); if (/^x*(\d)\1*$/.test(t)) expect(new Set(x.fingers.filter(Boolean)), t).toEqual(new Set([1])); }));
  });
});

describe('the runs', () => {
  it('every level and loop has a shape for every chord', () => {
    LEVELS.forEach(L => L.pairs.forEach(p => { const r = chordRun(p, L.closed); expect(r.list, p).toHaveLength(2); expect(itemFor(r.list[1].sym, r.list[0].sym, L.closed), p).toBeTruthy(); expect(text(r.list[0].shape)).not.toBe(text(r.list[1].shape)); }));
    LOOPS.forEach(l => { const r = chordRun(l.chords, l.closed); expect(r.bad.concat(r.none), l.id).toEqual([]); if (l.closed) r.list.forEach(x => expect(x.shape.frets, l.id).not.toContain(0)); });
  });
  it('takes your own chords, however they are spelled, and says what it can’t use', () => {
    const r = chordRun('| Bbmaj7 | C-7, F7 | hello | Esus4');
    expect(r.list.map(x => text(x.shape))).toEqual(['x13231', 'x35343', '131211', '022200']);
    expect(r.bad).toEqual(['hello']);
    chordRun('Abm7 Dbmaj7 Gbm B9 E7#9 A13 Ebm').list.forEach(x => x.shape.frets.forEach(f => expect(f === null || f <= 5).toBe(true)));
    expect(chordRun('').list).toEqual([]);
  });
  it('knows which fingers stay', () => {
    const [c, am] = chordRun('C Am').list.map(x => x.shape), [g, d] = chordRun('G D').list.map(x => x.shape), [f, bb] = chordRun('E7 E').list.map(x => x.shape);
    expect(moves(c, am)).toEqual({ stay: [1, 2], slide: [], go: [3] });
    expect(movesText(c, am)).toBe('Index and middle stay down.');
    expect(movesText(g, d)).toMatch(/Every finger|slides/);
    expect(movesText(f, bb).length).toBeGreaterThan(5);
  });
  it('finds the item of a change either way round', () => {
    expect(itemFor('G', 'C', false)).toBe('C G');
    expect(itemFor('Cmaj7', 'G7', true)).toBe('G7 Cmaj7 closed');
    expect(itemFor('C', 'Eb', false)).toBe(null);
    expect(parseItem('G7 Cmaj7 closed')).toEqual({ pair: 'G7 Cmaj7', closed: true });
    const ids = switchItems().map(x => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(E.universe('switching').map(x => x.id)).toEqual(ids);
  });
});

describe('Quick switch', () => {
  it('scores the middle change, so one slip or a pause doesn’t count', () => {
    expect(raceResult([1, 1, 1.1, 1, 6, 1, 1, 40])).toEqual({ secs: 1, ok: true, score: 1 });
    expect(raceResult([3, 3, 3]).ok).toBe(false);
    expect(raceResult([1.9, 1.9]).score).toBeGreaterThan(0.75);
    expect(raceResult([30])).toBe(null);
  });
});

describe('one note at a time', () => {
  it('finger patterns stay on the neck, one finger to a fret', () => {
    expect(new Set(ORDERS).size).toBe(24);
    FINGERS.forEach(x => [1, 2].forEach(pos => ORDERS.forEach(order => TRILLS.forEach(pair => [1, 2, 3, 4].forEach(mover => {
      const l = fingerSteps(x.id, { order, pos, pair, mover });
      l.forEach(n => { if (n.f !== pos + n.k - 1 || n.f > 5 || n.s > 5) throw new Error(x.id + ' ' + JSON.stringify(n)); (n.hold || []).forEach(q => { if (q.k === n.k) throw new Error('a held finger moves'); }); });
    })))));
    onNeck(fingerSteps('walk', { pos: 2 }));
  });
  it('scales and arpeggios fit, start on a root and miss no note of the scale', () => {
    D.SCALES.filter(s => s.steps.every(Number.isInteger)).forEach(sc => { for (let t = 0; t < 12; t++) [0, 1].forEach(start => {
      const l = scaleSteps(sc.steps, t, start); onNeck(l);
      expect(l[0].root, sc.id + t).toBe(true);
      if (start) l.forEach(n => expect(n.f).toBeGreaterThan(0));
      expect(new Set(l.map(n => n.iv)).size, sc.id + ' ' + t + ' ' + start).toBe(new Set(sc.steps.map(pc)).size);
      l.forEach(n => expect(n.k === 0).toBe(n.f === 0));
    }); });
    const l = arpSteps([{ iv: [0, 3, 7, 10], root: 2 }, { iv: [0, 4, 7, 10], root: 7 }], 1, 8);
    onNeck(l); expect(l).toHaveLength(16); expect(l.filter(n => n.first)).toHaveLength(2);
  });
  it('lists every place of a note', () => { expect(placesOf(0)).toEqual([{ s: 1, f: 3 }, { s: 3, f: 5 }, { s: 4, f: 1 }]); expect(fretsOf('x02')).toEqual([null, 0, 2]); });
});
