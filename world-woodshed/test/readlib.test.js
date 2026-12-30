import './env.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import E from '../src/engine.js';
import RL from '../src/readlib.js';
import { Writer } from '../src/content/readgen.js';
import { READY, surprise, clean } from '../src/content/readsetup.js';

/* The reading library (src/readlib.js): pieces are stored as short strings, and missed reads come back
   after a growing gap. */

const T0 = new Date('2026-10-20T10:00:00').getTime();
const DAY = 864e5;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); E.resetAll(); });
afterEach(() => vi.useRealTimers());

describe('compact encoding', () => {
  it('round-trips pitches, rests, dots, ties and spellings', () => {
    const piece = { key: 'Bb', time: '6/8', bars: [
      [{ midi: 70, dur: 'q', dot: true }, { midi: null, dur: '8' }, { midi: 61, dur: '8', spell: 'b' }, { midi: 61, dur: 'q', tie: true, spell: '#' }],
      [{ midi: 72, dur: 'h', dot: true }]
    ] };
    const code = RL.encode(piece);
    expect(code).toBe('Bb/6/8/70q. r8 618b 61q~#|72h.');
    expect(RL.decode(code)).toEqual(piece);
  });
  it('round-trips chords and triplets', () => {
    const piece = { key: 'Am', time: '4/4', bars: [
      [{ midi: 72, dur: '8', tup: 3 }, { midi: null, dur: '8', tup: 3 }, { midi: 68, dur: '8', tup: 3, spell: '#' }, { midi: 76, dur: 'q', chord: [64, 69, 76] }, { midi: 74, dur: 'h', chord: [62, 65, 71, 74], tie: true }],
      [{ midi: 74, dur: 'w', chord: [62, 65, 71, 74] }]
    ] };
    const code = RL.encode(piece);
    expect(code).toBe('Am/4/4/728t r8t 688#t 64+69+76q 62+65+71+74h~|62+65+71+74w');
    expect(RL.decode(code)).toEqual(piece);
  });
  it('round-trips slashes, accents, staccato, a repeat and a chart\'s chord symbols', () => {
    const piece = { key: 'G', time: '4/4', bars: [
      [{ midi: 71, dur: 'q', slash: true, acc: true }, { midi: 71, dur: '8', slash: true }, { midi: 71, dur: '8', slash: true, stac: true }, { midi: null, dur: 'h' }],
      [{ midi: 79, dur: 'q', stac: true }, { midi: 78, dur: 'q', acc: true, stac: true }, { midi: 79, dur: 'h' }]
    ], repeat: [0, 1], chords: [[{ text: 'Em7', at: 0 }, { text: 'F#m', at: 2 }], [{ text: 'D7', at: 0 }]] };
    const code = RL.encode(piece);
    expect(code).toBe("G/4/4/sq> s8 s8' rh|79q' 78q>' 79h@r0-1@cEm7:0,F#m:2|D7:0");
    expect(RL.decode(code)).toEqual(piece);
  });
  it('reads a code from a newer app without failing', () => {
    expect(RL.decode('C/4/4/60q 60?q 60h').bars[0]).toHaveLength(3);
  });
  it('round-trips everything the writer writes', () => {
    const cfgs = READY.map(r => r.cfg).filter(c => !['notes', 'sigs'].includes(c.ex)).concat(Array.from({ length: 60 }, () => surprise(clean({}))));
    cfgs.forEach(c => {
      const W = new Writer(c);
      for (let k = 0; k < 5; k++) {
        const p = W.next(); if (p.error) break;
        const small = { key: p.key, time: p.time, bars: p.bars };
        ['repeat', 'chords', 'grp'].forEach(f => { if (p[f]) small[f] = p[f]; });
        const back = RL.decode(RL.encode(small));
        expect(back).toEqual(JSON.parse(JSON.stringify(small)));
        expect(RL.encode(back)).toBe(RL.encode(small));
      }
    });
  });
});

describe('re-reads (rhythms)', () => {
  const piece = { key: 'C', time: '4/4', bars: [[{ midi: 60, dur: 'w' }]] };
  it('a clean first read (90% or better) never comes back', () => {
    const p = RL.record({ piece, entry: null }, 1, 'r', 0.95, 80);
    expect(p.due).toBeNull();
  });
  it('a missed read comes back after a day, then at 2.5× the gap, up to three weeks', () => {
    const cur = { piece, entry: null };
    const p = RL.record(cur, 1, 'r', 0.7, 80);
    expect(p.due).toBe(T0 + DAY);
    const gaps = [];
    for (let i = 1; i <= 5; i++) { vi.setSystemTime(T0 + i * 30 * DAY); RL.record(cur, 1, 'r', 0.7, 80); gaps.push(p.gap); }
    expect(gaps).toEqual([3, 8, 20, 21, 21]);
  });
  it('a bad read (under 50%) resets the gap to a day', () => {
    const cur = { piece, entry: null };
    const p = RL.record(cur, 1, 'r', 0.7, 80);
    vi.setSystemTime(T0 + 2 * DAY); RL.record(cur, 1, 'r', 0.7, 80);
    expect(p.gap).toBe(3);
    vi.setSystemTime(T0 + 6 * DAY); RL.record(cur, 1, 'r', 0.3, 80);
    expect(p.gap).toBe(1);
  });
  it('an immediate retry in the same sitting does not move the next re-read', () => {
    const cur = { piece, entry: null };
    const p = RL.record(cur, 1, 'r', 0.6, 80);
    vi.setSystemTime(T0 + 5 * 60e3);
    RL.record(cur, 1, 'r', 1, 80);
    expect(p.due).toBe(T0 + DAY);
    expect(p.reads).toHaveLength(2);
  });
  it('deleting a piece leaves a tombstone so a sync does not bring it back', () => {
    const p = RL.record({ piece, entry: null }, 1, 'r', 0.6, 80);
    RL.remove(p.id);
    expect(E.state.readLib.pieces[p.id]).toBeUndefined();
    expect(E.state.tomb['piece:' + p.id]).toBe(T0);
  });
});

describe('melodies never repeat', () => {
  it('a missed melody is never scheduled to come back', () => {
    const piece = { key: 'C', time: '4/4', bars: [[{ midi: 60, dur: 'w' }]] };
    const p = RL.record({ piece, entry: null }, 1, 'm', 0.3, 80);
    expect(p.due).toBeNull();
    p.due = T0 - DAY; // one scheduled by an older app
    expect(RL.isDue(p)).toBe(false);
    expect(RL.dueCount(1, 'm')).toBe(0);
  });
  it('next() always gives a new melody, never one already shown', () => {
    const W = new Writer(clean({ bars: 4 })), id = 's:r:first', codes = new Set();
    for (let i = 0; i < 200; i++) {
      const cur = RL.next(id, 'm', () => W.next());
      expect(cur.review).toBe(false);
      const c = RL.encode(cur.piece);
      expect(codes.has(c)).toBe(false);
      codes.add(c);
      if (i % 3 === 0) { vi.setSystemTime(T0 + i * 2 * DAY); RL.record(cur, id, 'm', 0.4, 80); }
    }
  });
  it('skips a melody already seen', () => {
    const a = { key: 'C', time: '4/4', bars: [[{ midi: 60, dur: 'w' }]] }, b = { key: 'C', time: '4/4', bars: [[{ midi: 62, dur: 'w' }]] };
    const gen = [a, a, a, b];
    expect(RL.fresh('m', () => a)).toBe(a);
    expect(RL.seen('m', a)).toBe(true);
    expect(RL.fresh('m', () => gen.shift())).toBe(b);
  });
  it('rhythms still come back for a re-read', () => {
    const piece = { key: 'C', time: '4/4', bars: [[{ midi: 71, dur: 'w' }]] };
    RL.record({ piece, entry: null }, 1, 'r', 0.3, 80);
    vi.setSystemTime(T0 + 2 * DAY);
    const gen = () => ({ key: 'C', time: '4/4', bars: [[{ midi: 71, dur: 'h' }, { midi: 71, dur: 'h' }]] });
    const got = [0, 1, 2].map(() => RL.next(1, 'r', gen).review);
    expect(got).toEqual([false, false, true]);
  });
});
