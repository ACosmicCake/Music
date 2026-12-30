import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';

/* The browser taking the audio away and giving it back: a context whose state and clock the test sets, and a page
   that can go out of sight. */
class Param { constructor() { this.value = 1; } setValueAtTime() {} linearRampToValueAtTime() {} exponentialRampToValueAtTime() {} setTargetAtTime() {} cancelScheduledValues() {} }
class Node {
  constructor() { ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'detune', 'threshold', 'ratio'].forEach(k => { this[k] = new Param(); }); }
  connect(n) { return n; } disconnect() {}
}
class Source extends Node { start(t) { this.startAt = t; } stop() { if (this.end) this.end(); } addEventListener(t, fn) { this.end = fn; } }
class Ctx {
  constructor() {
    this.currentTime = 1; this.sampleRate = 4000; this.state = 'running'; this.destination = new Node(); this.asked = [];
    ['Gain', 'BiquadFilter', 'DynamicsCompressor', 'WaveShaper', 'Convolver', 'StereoPanner'].forEach(k => { this['create' + k] = () => new Node(); });
    this.createBufferSource = this.createOscillator = () => new Source();
  }
  createBuffer(ch, len) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { getChannelData: i => d[i] }; }
  resume() { this.asked.push('resume'); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.asked.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
}
let A, ctx;
const on = {}, listen = (t, fn) => { (on[t] = on[t] || []).push(fn); };
const fire = t => (on[t] || []).forEach(fn => fn({}));
const sight = v => { document.visibilityState = v; fire('visibilitychange'); };
const nav = { audioSession: { type: 'auto' } };
beforeAll(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('navigator', nav);
  globalThis.document = { visibilityState: 'visible', addEventListener: listen };
  globalThis.window = { addEventListener: listen, AudioContext: function () { ctx = new Ctx(); return ctx; } };
  A = (await import('../src/audio.js')).default;
  A.ensure();
});
beforeEach(async () => { vi.useFakeTimers(); await vi.advanceTimersByTimeAsync(5000); ctx.state = 'running'; ctx.asked.length = 0; });
afterEach(() => { A.haltLoops(); A.stopAll(); document.visibilityState = 'visible'; });
// the audio clock runs beside the timers
const run = async secs => { for (let i = 0; i < secs * 20; i++) { if (ctx.state === 'running') ctx.currentTime += 0.05; await vi.advanceTimersByTimeAsync(50); } };

describe('sound that the browser took away', () => {
  it('asks an iPhone for a session that ignores the ringer switch and plays while locked', () => expect(nav.audioSession.type).toBe('playback'));
  for (const state of ['suspended', 'interrupted']) {
    it('comes back from ' + state + ' with the next sound, a tap, or coming back to the page', () => {
      [() => A.hit('click', 0, 1, undefined, { synth: true }), () => fire('touchend'), () => fire('click'), () => sight('visible'), () => fire('pageshow')].forEach(fn => {
        ctx.state = state; ctx.asked.length = 0; fn();
        expect(ctx.asked).toContain('resume');
      });
    });
  }
  it('comes back by itself under a running loop', async () => {
    A.Loop({ steps: 4, stepDur: () => 0.5, onStep() {} }).start();
    ctx.state = 'interrupted';
    await run(1.2);
    expect(ctx.state).toBe('running');
  });
  it('restarts a context that says it is running while its clock stands still, and leaves a good one alone', async () => {
    A.ensure();
    await vi.advanceTimersByTimeAsync(1000);
    expect(ctx.asked).toEqual(['suspend', 'resume']);
    ctx.asked.length = 0;
    await run(3); A.ensure(); await run(1);
    expect(ctx.asked).toEqual([]);
  });
});

describe('out of sight', () => {
  it('schedules a loop far enough ahead for timers slowed to one a second', async () => {
    const at = [];
    A.Loop({ steps: 4, stepDur: () => 0.25, onStep: (i, t) => at.push(t) }).start();
    expect(Math.max(...at)).toBeLessThan(ctx.currentTime + 0.4);
    sight('hidden');
    expect(Math.max(...at)).toBeGreaterThan(ctx.currentTime + 2);
    const n = at.length;
    sight('visible'); await run(1);
    expect(at.length).toBe(n); // nothing twice
  });
  it('rests the audio when nothing plays, and starts it again on the way back', async () => {
    sight('hidden'); await run(6);
    expect(ctx.state).toBe('suspended');
    sight('visible');
    expect(ctx.state).toBe('running');
  });
  it('keeps going while a loop, a song or the mic does', async () => {
    const l = A.Loop({ steps: 4, stepDur: () => 0.5, onStep() {} });
    l.start(); sight('hidden'); await run(12);
    expect(ctx.state).toBe('running');
    A.hold('song', true); l.stop(); await run(12);
    expect(ctx.state).toBe('running');
    let mic = true; const off = A.busyWhen(() => mic);
    A.hold('song', false); await run(12);
    expect(ctx.state).toBe('running');
    mic = false; await run(12); off();
    expect(ctx.state).toBe('suspended');
  });
});

describe('what counts as playing', () => {
  it('tells of a held sound, and Stop stops it', () => {
    const said = [], off = A.onPlaying(v => said.push(v));
    A.hold('song', true, () => A.hold('song', false));
    A.haltLoops(); off();
    expect(said).toEqual([true, false]);
  });
  it('goes on after a step that fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const got = [];
    A.Loop({ steps: 4, stepDur: () => 0.25, onStep: i => { if (i === 1) throw new Error('one bad step'); got.push(i); } }).start();
    await run(1.2); err.mockRestore();
    expect(got).toContain(3);
  });
  it('a loop started again is not ended by its last run', async () => {
    let ends = 0;
    const l = A.Loop({ steps: 1, stepDur: () => 0.05, maxSteps: 2, onStep() {}, onEnd: () => ends++ });
    l.start(); l.stop(); l.start(); await run(1);
    expect(ends).toBe(1);
  });
});
