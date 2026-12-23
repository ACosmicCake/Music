import { describe, it, expect } from 'vitest';
import { Analyzer } from '../src/analyzer.js';
import { ReadEar, windowOf } from '../src/readear.js';

/* A plucked string as a sum of dying harmonics, a room's hiss, and the app's click. Recorded guitars, wrong and
   left-out notes and mic models are in scripts/listen/reading.mjs. */
const SR = 48000;
let seed = 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function pluck(x, t, midi, amp, dur) {
  const f = 440 * Math.pow(2, (midi - 69) / 12), s0 = Math.round(t * SR), len = Math.min(x.length - s0, Math.round(dur * SR));
  for (let h = 1; h <= 12 && h * f < 8000; h++) {
    const a = amp * Math.abs(Math.sin(Math.PI * h * 0.22)) / h, ph = rnd() * 6.28, dec = 1.5 + h * 0.8;
    for (let i = 0; i < len; i++) x[s0 + i] += a * Math.sin(2 * Math.PI * f * h * i / SR + ph) * Math.exp(-dec * i / SR) * Math.min(1, i / 60, (len - i) / 400);
  }
}
/* written: [t, pitches]; played: [t, pitches, how long]; delay: what the app doesn't know; clicks in the mic */
function read(written, played, { delay = 0, clicks = [], bleed = 0, any = false, name = true } = {}) {
  const end = Math.max(...written.map(w => w[0])) + 1.6, x = new Float32Array(Math.round(end * SR));
  played.forEach(([t, ps, dur = 0.45]) => ps.forEach(p => pluck(x, t, p, 0.2 / Math.sqrt(ps.length), dur)));
  clicks.forEach(t => { for (let i = 0; i < 7000; i++) { const k = Math.round(t * SR) + i; if (k < x.length) x[k] += bleed * Math.sin(2 * Math.PI * 1380 * i / SR) * Math.exp(-i / 1200); } });
  for (let i = 0; i < x.length; i++) x[i] += (rnd() * 2 - 1) * 0.0008;
  const out = {}, ear = ReadEar(SR, { onVerdict: v => { out[v.id] = v; } });
  const an = Analyzer(SR, { emit: e => { if (e.type === 'note' && name) ear.note(e); else if (e.type === 'onset') ear.onset(e); } });
  clicks.forEach(t => ear.click(t, 'click'));
  written.forEach(([t, want], id) => ear.expect({ id, t, want, any }));
  for (let i = 0; i < x.length; i += 512) { const b = x.subarray(i, i + 512); an.push(b, i / SR + delay); ear.push(b, i / SR + delay); }
  ear.finish();
  return { right: written.map((w, i) => !!(out[i] && out[i].right)), out, offset: ear.offset };
}
const line = [55, 57, 59, 60, 62, 64, 66, 67], at = i => 0.8 + i * 0.5;

describe('the ear that follows a written line', () => {
  it('hears a line played as written', () => {
    expect(read(line.map((m, i) => [at(i), [m]]), line.map((m, i) => [at(i) + (i % 3 - 1) * 0.03, [m]])).right).toEqual(line.map(() => true));
  });
  it('confirms the written notes from the sound alone, without the analyzer naming any', () => {
    const r = read(line.map((m, i) => [at(i), [m]]), line.map((m, i) => [at(i), [m]]), { name: false }).right;
    expect(r.filter(Boolean).length).toBeGreaterThanOrEqual(line.length - 1);
  });
  it('is not fooled by a forgotten sharp, a note a step off or one left out', () => {
    const played = line.map((m, i) => [at(i), [m === 66 ? 65 : m === 59 ? 57 : m]]).filter((p, i) => i !== 4);
    for (const name of [true, false]) {
      const { right } = read(line.map((m, i) => [at(i), [m]]), played, { name });
      expect(right[6]).toBe(false); expect(right[2]).toBe(false); expect(right[4]).toBe(false);
    }
  });
  it('finds a delay it was not told about, and marks the notes from before it knew', () => {
    const r = read(line.map((m, i) => [at(i), [m]]), line.map((m, i) => [at(i), [m]]), { delay: 0.17 });
    expect(r.right).toEqual(line.map(() => true));
    expect(r.offset).toBeCloseTo(0.17, 1);
  });
  it('learns the delay from the clicks of the count-in', () => {
    const r = read([[3.2, [60]]], [], { delay: 0.12, clicks: [0.6, 1.2, 1.8, 2.4], bleed: 0.2 });
    expect(Math.abs(r.offset - 0.12)).toBeLessThan(0.015);
    expect(r.right).toEqual([false]);
  });
  it('hears a chord, and not one with every note a fret off', () => {
    const G = [55, 59, 62], C = [55, 60, 64];
    expect(read([[0.8, G], [1.8, C]], [[0.8, G, 0.9], [1.8, C, 0.9]]).right).toEqual([true, true]);
    expect(read([[0.8, G], [1.8, C]], [[0.8, G.map(m => m + 1), 0.9], [1.8, C.map(m => m + 1), 0.9]]).right).toEqual([false, false]);
  });
  it('counts strums on slashes but not the click', () => {
    const E = [40, 47, 52, 56, 59], ts = [0.8, 1.4, 2.0, 2.6];
    expect(read(ts.map(t => [t, []]), ts.map(t => [t, E, 0.55]), { any: true, clicks: ts, bleed: 0.15 }).right).toEqual([true, true, true, true]);
    expect(read(ts.map(t => [t, []]), [], { any: true, clicks: ts, bleed: 0.15 }).right).toEqual([false, false, false, false]);
  });
  it('gives a note half the way to its neighbours, within limits', () => {
    expect(windowOf(9, 9)).toBe(0.25); expect(windowOf(0.3, 1)).toBeCloseTo(0.15); expect(windowOf(0.1, 0.1)).toBe(0.1);
  });
});
