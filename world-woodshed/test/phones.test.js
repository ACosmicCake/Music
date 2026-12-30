import './env.js';
import { describe, it, expect, afterEach } from 'vitest';
import { phonesOf, phonesDelay, tapLag, firstGuess, measure } from '../src/phones.js';
import { DEVICE_SETTINGS } from '../src/sync.js';
import E from '../src/engine.js';
import A from '../src/audio.js';
import Mic from '../src/listen.js';

const beat = 60 / 90, clicks = Array.from({ length: 12 }, (_, i) => 5 + i * beat);
const wobble = i => ((i * 7) % 5 - 2) * 0.008;
describe('Bluetooth earphones', () => {
  afterEach(() => { A.setPhones(0); delete E.state.settings.micLatencyMs; });
  it('are off until switched on, and safe with odd saved data', () => {
    expect(phonesOf({})).toEqual({ on: false, ms: null, sure: false });
    expect(phonesOf({ phones: { on: true, ms: 9999 } }).ms).toBe(600);
    expect(phonesDelay({ phones: { on: false, ms: 200 } })).toBe(0);
    expect(phonesDelay({ phones: { on: true, ms: 200 } })).toBe(0.2);
    expect(phonesDelay({ phones: { on: true, ms: 'x' } })).toBe(0);
  });
  it('take the place of the tap calibration rather than adding to it', () => {
    expect(tapLag({ latencyMs: 40 })).toBe(0.04);
    expect(tapLag({ latencyMs: 40, phones: { on: true, ms: 220 } })).toBe(0);
  });
  it('start from a fair guess', () => {
    expect(firstGuess({}, 0.05)).toBe(150);
    expect(firstGuess({}, 0.4)).toBe(0);
    expect(firstGuess({ latencyMs: 230 }, 0)).toBe(230);
  });
  it('measures delays from none to half a second', () => {
    [0, 0.08, 0.2, 0.35, 0.48].forEach(d => {
      const r = measure(clicks, clicks.map((c, i) => c + d + wobble(i)), beat);
      expect(Math.abs(r.ms - d * 1000)).toBeLessThanOrEqual(10);
    });
  });
  it('says so when the taps can’t tell', () => {
    expect(measure(clicks, clicks.slice(0, 4), beat).error).toBe('few');
    expect(measure(clicks, clicks.map((c, i) => c + (i % 3) * 0.2), beat).error).toBe('uneven');
  });
  it('move the mic’s time too, and stay on the device', () => {
    E.state.settings.micLatencyMs = 60;
    expect(Mic.latencyMs()).toBe(60);
    A.setPhones(0.2);
    expect(Mic.latencyMs()).toBe(260);
    expect(DEVICE_SETTINGS).toContain('phones');
  });
});
