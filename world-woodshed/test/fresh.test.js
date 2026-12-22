import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';

/* Just enough of the Web Audio API to see what the engine schedules: sources remember when they were
   started and stopped, and gains the automation they were given. The clock only moves when a test moves it. */
class Param {
  constructor(v) { this.value = v; this.events = []; }
  setValueAtTime(v, t) { this.events.push(['set', v, t]); }
  linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); }
  exponentialRampToValueAtTime(v, t) { this.events.push(['exp', v, t]); }
  setTargetAtTime(v, t) { this.events.push(['target', v, t]); }
  cancelScheduledValues(t) { this.events.push(['cancel', t]); }
  cancelAndHoldAtTime(t) { this.events.push(['hold', t]); }
}
class Node {
  constructor() { ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'detune', 'threshold', 'ratio'].forEach(k => { this[k] = new Param(1); }); }
  connect(n) { return n; }
  disconnect() {}
}
class Source extends Node {
  start(t) { this.startAt = t; }
  stop(t = 0) { this.stopAt = t; }
  addEventListener() {}
}
class Ctx {
  constructor() { this.currentTime = 1; this.sampleRate = 4000; this.state = 'running'; this.destination = new Node(); }
  createGain() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createWaveShaper() { return new Node(); }
  createConvolver() { return new Node(); }
  createStereoPanner() { return new Node(); }
  createBufferSource() { return new Source(); }
  createOscillator() { return new Source(); }
  createBuffer(ch, len, sr) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { getChannelData: i => d[i], duration: len / sr, length: len }; }
  resume() {}
}

let A, ctx;
const made = [];
beforeAll(async () => {
  globalThis.window = { AudioContext: function () { ctx = new Ctx(); const cbs = ctx.createBufferSource.bind(ctx), osc = ctx.createOscillator.bind(ctx); ctx.createBufferSource = () => { const s = cbs(); made.push(s); return s; }; ctx.createOscillator = () => { const s = osc(); made.push(s); return s; }; return ctx; } };
  A = (await import('../src/audio.js')).default;
  A.ensure();
});
afterEach(() => { A.stopAll(); made.length = 0; vi.useRealTimers(); });

const fadedOut = s => s.stopAt > ctx.currentTime && s.stopAt < ctx.currentTime + 0.1;

describe('pressing play again starts over', () => {
  it('fades out a note that is still ringing instead of letting it pile up under the next', () => {
    A.note(60, ctx.currentTime, 0.8, 1.6);
    const [src] = made;
    expect(src.stopAt).toBeGreaterThan(ctx.currentTime + 1.6);
    A.fresh();
    expect(fadedOut(src)).toBe(true);
  });
  it('cancels the notes of a phrase that have not started yet', () => {
    const t = ctx.currentTime;
    [60, 62, 64].forEach((m, i) => A.note(m, t + 1 + i * 0.5, 0.8, 0.4));
    A.fresh();
    made.forEach(s => expect(s.stopAt).toBe(0)); // stopped before its start: it never sounds
  });
  it('cancels the timers that light up a one-shot sound, and puts the display back', () => {
    vi.useFakeTimers();
    const ran = vi.fn(), undo = vi.fn();
    A.later(ran, 500, undo);
    A.fresh();
    vi.advanceTimersByTime(600);
    expect(ran).not.toHaveBeenCalled();
    expect(undo).toHaveBeenCalledOnce();
  });
  it('leaves the metronome, drones and the band alone', () => {
    vi.useFakeTimers();
    const loop = A.Loop({ steps: 4, stepDur: () => 0.05, onStep: (i, t) => A.hit('click', t, 0.9) });
    loop.start();
    const clicks = made.slice();
    expect(clicks.length).toBeGreaterThan(0);
    A.fresh();
    clicks.forEach(s => expect(s.stopAt).toBeGreaterThan(ctx.currentTime + 0.05));
    expect(loop.running).toBe(true);
    loop.stop();
  });
  it('stops a loop a play button started to be heard once, and resets its button', () => {
    vi.useFakeTimers();
    const onEnd = vi.fn();
    const loop = A.Loop({ shot: true, steps: 8, maxSteps: 16, stepDur: () => 0.25, onStep: (i, t) => A.hit('low', t, 0.9), onEnd });
    loop.start();
    A.fresh();
    expect(loop.running).toBe(false);
    expect(onEnd).toHaveBeenCalledOnce();
    made.forEach(s => expect(s.stopAt === 0 || fadedOut(s)).toBe(true));
  });
  it('stopping a loop cancels the clicks it had already scheduled ahead', () => {
    vi.useFakeTimers();
    const loop = A.Loop({ steps: 4, stepDur: () => 0.03, onStep: (i, t) => A.hit('click', t, 0.9) });
    loop.start();
    expect(made.length).toBeGreaterThan(0);
    loop.stop();
    made.forEach(s => expect(s.stopAt).toBe(0));
  });
});

describe('a loop after the page slept', () => {
  it('skips the steps that went by instead of playing them all at once, and keeps the beat', () => {
    vi.useFakeTimers();
    const steps = [];
    const loop = A.Loop({ steps: 4, stepDur: () => 0.125, onStep: (i, t) => { steps.push([i, t]); A.hit('click', t, 0.9); } });
    loop.start();
    const t0 = steps[0][1], before = steps.length;
    ctx.currentTime += 600; // ten minutes with the screen off: the audio clock ran, the timers didn't
    vi.advanceTimersByTime(25);
    const after = steps.slice(before);
    expect(after.length).toBeGreaterThan(0);
    expect(after.length).toBeLessThan(5); // the look-ahead's worth, not 4800 clicks
    after.forEach(([i, t]) => {
      expect(t).toBeGreaterThanOrEqual(ctx.currentTime);
      const k = (t - t0) / 0.125; // still on the same grid
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-3);
      expect(Math.round(k) % 4).toBe(i);
    });
    loop.stop();
  });
  it('ends a play-once loop whose steps all went by while asleep', () => {
    vi.useFakeTimers();
    const onEnd = vi.fn(), onStep = vi.fn();
    const loop = A.Loop({ steps: 4, maxSteps: 8, stepDur: () => 0.25, onStep, onEnd });
    loop.start();
    const n = onStep.mock.calls.length;
    ctx.currentTime += 60;
    vi.advanceTimersByTime(200);
    expect(onStep.mock.calls.length).toBe(n);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(loop.running).toBe(false);
  });
});

describe('a cursor that moves with the sound', () => {
  it('schedules sounds as far ahead as asked, and moves each step when it is heard, in order', () => {
    vi.useFakeTimers();
    const steps = [], seen = [];
    const loop = A.Loop({ steps: 1e9, ahead: 0.3, stepDur: () => 0.1, onStep: (i, t) => steps.push(t), onVisual: i => seen.push([i, ctx.currentTime]) });
    const t0 = loop.start(ctx.currentTime + 0.1);
    expect(steps[steps.length - 1]).toBeGreaterThan(ctx.currentTime + 0.18); // the beat is out further ahead than the default 0.12 s
    vi.advanceTimersByTime(25);
    expect(seen).toEqual([]); // nothing heard yet
    for (let k = 0; k < 8; k++) { ctx.currentTime += 0.05; vi.advanceTimersByTime(25); }
    expect(seen.map(x => x[0])).toEqual(seen.map((x, j) => j)); // every step, in order
    seen.forEach(([i, at]) => { expect(at).toBeGreaterThanOrEqual(t0 + i * 0.1 - 0.01); expect(at).toBeLessThan(t0 + i * 0.1 + 0.06); });
    loop.stop();
  });
  it('waits for the output delay the device reports with its output timestamp', () => {
    vi.useFakeTimers();
    ctx.getOutputTimestamp = () => ({ contextTime: ctx.currentTime - 0.2, performanceTime: performance.now() || 1e-3 });
    try {
      const seen = [];
      const loop = A.Loop({ steps: 1e9, stepDur: () => 0.1, onVisual: i => seen.push(i) });
      const t0 = loop.start(ctx.currentTime + 0.1);
      while (ctx.currentTime < t0 + 0.15) { ctx.currentTime += 0.025; vi.advanceTimersByTime(25); }
      expect(seen).toEqual([]); // played, but not out of the speakers yet
      while (ctx.currentTime < t0 + 0.21) { ctx.currentTime += 0.025; vi.advanceTimersByTime(25); }
      expect(seen).toEqual([0]);
      expect(Math.abs(A.heard() - (ctx.currentTime - 0.2))).toBeLessThan(0.01);
      loop.stop();
    } finally { delete ctx.getOutputTimestamp; }
  });
  it('stops moving when stopped', () => {
    vi.useFakeTimers();
    const seen = [];
    const loop = A.Loop({ steps: 1e9, ahead: 0.3, stepDur: () => 0.1, onVisual: i => seen.push(i) });
    loop.start(ctx.currentTime + 0.05);
    loop.stop();
    ctx.currentTime += 1; vi.advanceTimersByTime(100);
    expect(seen).toEqual([]);
  });
});

describe('drones never overlap', () => {
  const ringing = s => s.startAt <= ctx.currentTime && (s.stopAt === undefined || s.stopAt > ctx.currentTime + 0.5);
  it('a stopped drone fades out the notes still ringing, instead of letting them ring on for seconds', () => {
    vi.useFakeTimers();
    const d = A.Drone(50);
    d.start(ctx.currentTime);
    for (let k = 0; k < 40; k++) { ctx.currentTime += 0.05; vi.advanceTimersByTime(25); } // two seconds in
    const notes = made.slice();
    expect(notes.some(ringing)).toBe(true);
    d.stop();
    notes.forEach(s => expect(s.stopAt <= ctx.currentTime + 0.3).toBe(true));
  });
  it('starting a drone stops the one already playing', () => {
    vi.useFakeTimers();
    const a = A.Drone(50), b = A.Drone(55);
    a.start(); b.start();
    expect(a.running).toBe(false);
    expect(b.running).toBe(true);
    b.stop();
  });
  it('leaving a tool stops every loop still running', () => {
    vi.useFakeTimers();
    const d = A.Drone(50), click = A.Loop({ steps: 4, stepDur: () => 0.5, onStep: (i, t) => A.hit('click', t, 0.9) });
    d.start(); click.start();
    A.stopLoops();
    expect(d.running).toBe(false);
    expect(click.running).toBe(false);
    const n = made.length;
    ctx.currentTime += 2; vi.advanceTimersByTime(100);
    expect(made.length).toBe(n);
  });
});

describe('a drone under a melody', () => {
  it('is held below the tonic, not plucked on the guitar in the melody\'s octave', () => {
    vi.useFakeTimers();
    const notes = [];
    A.setNoteSampler((midi) => { notes.push(midi); return null; });
    try {
      const d = A.Drone(55, 7, { under: true });
      d.start(ctx.currentTime);
      for (let k = 0; k < 160; k++) { ctx.currentTime += 0.05; vi.advanceTimersByTime(25); } // eight seconds
      d.stop();
      expect(notes).toEqual([]); // no guitar notes
      const fundamentals = made.filter(s => s.frequency && s.frequency.value < A.mtof(55));
      expect(fundamentals.length).toBeGreaterThan(0);
      const starts = [...new Set(made.map(s => s.startAt))].sort((a, b) => a - b);
      for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThan(2.9); // no replucking
      made.forEach(s => expect(s.stopAt <= ctx.currentTime + 0.3).toBe(true)); // and it stops at once
    } finally { A.setNoteSampler(null); }
  });
});

describe('playing out of sight (the Android app\'s "playing" notification)', () => {
  it('says when a loop that runs until stopped starts and ends, but not for a play button\'s shot', () => {
    vi.useFakeTimers();
    const seen = [];
    const off = A.onPlaying(on => seen.push(on));
    const shot = A.Loop({ shot: true, steps: 4, maxSteps: 4, stepDur: () => 0.1, onStep: () => {} });
    shot.start(); shot.stop();
    expect(seen).toEqual([]);
    const a = A.Loop({ steps: 4, stepDur: () => 0.1, onStep: () => {} });
    const b = A.Loop({ steps: 4, stepDur: () => 0.1, onStep: () => {} });
    a.start(); b.start();
    a.stop();
    expect(seen).toEqual([true]); // the band still plays
    b.stop();
    expect(seen).toEqual([true, false]);
    off();
  });
  it('the notification\'s Stop halts every loop, runs their onEnd and tells the tools', () => {
    vi.useFakeTimers();
    const onEnd = vi.fn(), told = vi.fn();
    const off = A.onHalt(told);
    const loop = A.Loop({ steps: 4, stepDur: () => 0.1, onStep: (i, t) => A.hit('click', t, 0.9), onEnd });
    loop.start();
    A.haltLoops();
    expect(loop.running).toBe(false);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(told).toHaveBeenCalledOnce();
    off();
  });
});

describe('the stand\'s click and drone keep going', () => {
  const step = () => ({ steps: 4, stepDur: () => 0.5, onStep: (i, t) => A.hit('click', t, 1) });
  it('survive leaving a tool, whose own loops stop', () => {
    const keep = A.Loop({ ...step(), keep: true }), mine = A.Loop(step());
    mine.start(); keep.start();
    A.stopLoops();
    expect([keep.running, mine.running]).toEqual([true, false]);
    keep.stop();
  });
  it('keep the sounds they have started when everything else is silenced', () => {
    const keep = A.Loop({ ...step(), keep: true, onStep: (i, t) => A.note(50, t, 1, 4) });
    keep.start();
    const mine = made.slice();
    A.stopAll();
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.some(fadedOut)).toBe(false);
    keep.stop();
  });
  it('hear when a tool starts a beat of its own, but not a drone or a one-off', () => {
    const heard = vi.fn(), off = A.onToolLoop(heard);
    const d = A.Drone(50); d.start(); d.stop();
    const shot = A.Loop({ ...step(), shot: true }); shot.start(); shot.stop();
    const keep = A.Loop({ ...step(), keep: true }); keep.start(); keep.stop();
    expect(heard).not.toHaveBeenCalled();
    const own = A.Loop(step()); own.start(); own.stop();
    expect(heard).toHaveBeenCalledTimes(1);
    off();
  });
  it('a drone started by a tool takes the stand\'s place and tells it', () => {
    const ended = vi.fn(), a = A.Drone(50, 7, { keep: true, onEnd: ended }), b = A.Drone(52);
    a.start(); b.start();
    expect(ended).toHaveBeenCalledTimes(1);
    expect([a.running, b.running]).toEqual([false, true]);
    b.stop();
  });
});
