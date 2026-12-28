import './env.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import E from '../src/engine.js';
import { merge } from '../src/sync.js';
import { newBlock, kindOf, awayBlocks } from '../src/routines.js';
import { applyOutside, spent, creditMin, creditNote, plannedMin, previewOutside, minutesLeft } from '../src/outside.js';

/* Practice outside the routine counts in it (src/outside.js) */
const DAY = '2026-12-25';
const blk = (type, minutes, extra) => Object.assign(newBlock(type), { minutes, elapsed: 0, done: false, skipped: false }, extra || {});
const min = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * 60]));

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 25, 18)); E.resetAll(); });
afterEach(() => vi.useRealTimers());

describe('kindOf', () => {
  it('is the block of the tool, else of its skill', () => {
    expect(kindOf('transcribe', 'transcribe')).toBe('transcribe');
    expect(kindOf('technique', 'technique')).toBe('technique');
    expect(kindOf('tower', 'intervals')).toBe('intervals');
    expect(kindOf('tightrope', 'tuplets')).toBe('gym');
    expect(kindOf('chartread', 'chartread')).toBe('chartread');
    expect(kindOf('opening', 'reading')).toBe('sightread');
    expect(kindOf('tuner', null)).toBe(null);
    expect(kindOf('rest', null)).toBe(null);
  });
});

describe('applyOutside', () => {
  it('takes part of a block off its time', () => {
    const b = [blk('scalewarm', 8), blk('transcribe', 15)];
    applyOutside(b, { out: min({ transcribe: 10 }) }, DAY);
    expect(b.map(x => x.minutes)).toEqual([8, 5]);
    expect(b[1].done).toBe(false);
    expect(creditNote(b[1])).toBe('10 min already done');
    // looked at again, the same minutes don't count twice
    expect(applyOutside(b, { out: min({ transcribe: 10 }) }, DAY)).toEqual([]);
    // more practice while it was put aside does
    applyOutside(b, { out: min({ transcribe: 13 }) }, DAY);
    expect(b[1].minutes).toBe(2);
    expect(creditMin(b[1])).toBe(13);
    expect(plannedMin(b)).toBe(23);
  });
  it('finishes a block, and the rest goes to the next of its kind', () => {
    const b = [blk('technique', 10), blk('technique', 10), blk('chords', 5)];
    applyOutside(b, { out: min({ technique: 14 }) }, DAY);
    expect(b.map(x => x.done)).toEqual([true, false, false]);
    expect(b[1].minutes).toBe(6);
  });
  it('counts the time already played in the block, and leaves done, skipped and added blocks alone', () => {
    const b = [blk('drone', 10, { elapsed: 6 * 60000 }), blk('gym', 5, { extra: true }), blk('chords', 5, { skipped: true })];
    applyOutside(b, { out: min({ drone: 5, gym: 9, chords: 9 }) }, DAY);
    expect(b[0].done).toBe(true);
    expect(creditMin(b[0])).toBe(4);
    expect(b[1].credit || b[2].credit).toBeUndefined();
  });
  it('leaves no lone break at the end', () => {
    const b = [blk('drone', 10), blk('break', 5)];
    applyOutside(b, { out: min({ drone: 10 }) }, DAY);
    expect(b[1].skipped).toBe(true);
  });
  it('counts for the no-guitar stand-in too', () => {
    const b = awayBlocks([blk('technique', 10)]);
    applyOutside(b, { out: min({ technique: 4 }) }, DAY);
    expect(b[0].minutes).toBe(6);
  });
  it('previews without changing the routine', () => {
    const b = [blk('transcribe', 15), blk('chords', 5)];
    expect(minutesLeft(previewOutside(b, { out: min({ transcribe: 15 }) }, DAY))).toBe(5);
    expect(b[0].minutes).toBe(15);
  });
});

describe('in the engine', () => {
  const run = () => { const s = E.startSession({ id: 'r1', name: 'Daily', blocks: [newBlock('transcribe', { minutes: 15 }), newBlock('chords', { minutes: 5 })] }); applyOutside(s.blocks, E.outside(), E.dayKey()); return s; };
  it('counts only what was practised outside, today', () => {
    E.addTime(600, 'transcribe', 'transcribe'); E.addTime(300, 'chords');
    expect(E.outside().out).toEqual({ transcribe: 600 });
    vi.setSystemTime(new Date(2026, 11, 26, 0, 30)); // before 1 am: still the same practice day
    expect(E.outside().out).toEqual({ transcribe: 600 });
    vi.setSystemTime(new Date(2026, 11, 26, 9));
    expect(E.outside().out).toEqual({});
  });
  it('is used up by a finished session, not by one ended half way', () => {
    E.addTime(600, 'transcribe', 'transcribe');
    expect(run().blocks[0].minutes).toBe(5);
    E.endSession('');
    const s = run();
    expect(s.blocks[0].minutes).toBe(5);
    s.blocks.forEach(b => { b.done = true; });
    expect(spent(s.blocks)).toEqual([{ day: DAY, kind: 'transcribe', sec: 600 }]);
    E.endSession('');
    expect(run().blocks[0].minutes).toBe(15);
  });
  it('joins devices, whichever copy is older', () => {
    const rec = x => Object.assign({ sec: 600, q: 0, c: 0, by: {} }, x);
    const base = hdev => ({ v: 1, schema: E.state.schema, created: 1, updatedAt: 1, skills: {}, history: {}, tomb: {}, settings: {}, hdev });
    const a = base({ phone: { [DAY]: rec({ out: { transcribe: 600 } }) } }), b = base({ phone: { [DAY]: rec({ out: { transcribe: 600 }, used: { transcribe: 300 } }) } });
    [merge(a, b), merge(b, a)].forEach(m => expect(m.hdev.phone[DAY]).toMatchObject({ sec: 600, out: { transcribe: 600 }, used: { transcribe: 300 } }));
  });
});
