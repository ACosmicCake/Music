import { describe, it, expect } from 'vitest';
import { DEFAULTS, READY, clean, setFig, setVal, setFamily, setAmount, setRestLen, lostFigs, words, suggestName, sameCfg, startWith, nextOf, surprise, hasGroup, EXERCISES } from '../src/content/readsetup.js';
import { FIGS, FAMILIES } from '../src/content/readfigures.js';

/* Sight-reading's switches (src/content/readsetup.js): the rules that keep a setup whole, its words and its name. */
describe('the switches', () => {
  it('are made whole from anything', () => {
    [undefined, null, 5, 'x', [], {}, { vals: 3, keys: 'C', times: ['9/1', 'x'], figs: { nope: 1 }, bpm: 'fast', bars: 7, lo: 90, hi: 50 }].forEach(x => {
      const c = clean(x);
      expect(Object.keys(c).sort()).toEqual(Object.keys(DEFAULTS).sort());
      expect(c.times).toEqual(['4/4']); expect(c.keys).toEqual(['C']); expect(c.figs).toEqual({}); expect(c.bpm).toBe(66);
    });
    expect(clean({ lo: 90, hi: 50 })).toMatchObject({ lo: 50, hi: 90 });
    READY.forEach(r => expect(clean(r.cfg), r.id).toEqual(r.cfg));
    expect(clean(JSON.parse(JSON.stringify(DEFAULTS)))).toEqual(clean({}));
  });
  it('never change the setup they are given', () => {
    const c = clean({}), was = JSON.stringify(c);
    setFig(c, 'e1', 1); setVal(c, 'vals', 'q', 0); setFamily(c, 'sy16', 1); setAmount(c, 'sync', 2); setRestLen(c, 'q', 0); surprise(c);
    expect(JSON.stringify(c)).toBe(was);
  });
  it('bring what they need, and take with them what can’t be written any more', () => {
    let c = setVal(clean({}), 'vals', '16', 1);
    expect(Object.keys(c.figs).length).toBeGreaterThan(0); // sixteenths come in a figure
    const d = setVal(c, 'vals', '16', 0);
    expect(d.figs).toEqual({}); expect(lostFigs(c, d)).toEqual(Object.keys(c.figs).map(id => FIGS[id].name));
    c = setVal(clean({}), 'dots', '8', 1); expect(c.vals[16]).toBe(1); expect(c.dots[8]).toBe(1);
    c = setVal(clean({}), 'trips', '8', 1); expect(c.figs.t3).toBe(1);
    expect(setFig(c, 't3', 0).trips[8]).toBe(0);
    c = setAmount(clean({}), 'sync', 2); expect(c.sync).toBe(2); expect(Object.keys(c.figs).some(id => FIGS[id].sync)).toBe(true);
    expect(setAmount(c, 'sync', 0).figs).toEqual({});
    FAMILIES.forEach(f => { const a = setFamily(clean({}), f.id, 1); f.figs.forEach(x => expect(a.figs[x.id], x.id).toBe(1)); });
  });
  it('that would leave a group empty keep one on', () => {
    const none = o => Object.fromEntries(Object.keys(o).map(k => [k, 0]));
    const c = clean({ voices: none(DEFAULTS.voices), two: none(DEFAULTS.two), three: none(DEFAULTS.three), jumps: none(DEFAULTS.jumps), restLens: none(DEFAULTS.restLens), tieOver: none(DEFAULTS.tieOver), strings: [] });
    ['voices', 'two', 'three', 'jumps', 'restLens', 'tieOver'].forEach(k => expect(Object.values(c[k]).some(Boolean), k).toBe(true));
    expect(c.strings.length).toBe(6);
  });
  it('show only the groups an exercise reads', () => {
    expect(hasGroup(clean({ ex: 'rhythm' }), 'neck')).toBe(false); expect(hasGroup(clean({ ex: 'notes' }), 'rhythm')).toBe(false);
    expect(hasGroup(clean({ ex: 'melody' }), 'chords')).toBe(true); EXERCISES.forEach(e => expect(hasGroup(clean({ ex: e.id }), 'read')).toBe(true));
  });
});

describe('a setup’s words and name', () => {
  it('say what you will get', () => {
    expect(words(clean({ vals: { w: 0, h: 1, q: 1, 8: 0, 16: 0 }, keys: ['Bb'], bars: 1 }))).toBe('1 bar of melody in 4/4, B♭: halves and quarters.');
    expect(words(clean({ ex: 'rhythm', rests: 2, times: ['4/4', '3/2'] }))).toBe('8 bars of rhythm in 4/4 and 3/2: halves, quarters and eighths, with some rests.');
    READY.forEach(r => { expect(words(r.cfg), r.id).toMatch(/^[A-Z0-9].*\.$/); expect(words(r.cfg)).not.toMatch(/undefined|null/); });
  });
  it('are never the same as one already taken', () => {
    const c = clean({}), n = suggestName(c); expect(n).toBeTruthy();
    expect(suggestName(c, [n])).toBe(n + ' 2'); expect(suggestName(c, [n, n + ' 2'])).toBe(n + ' 3');
  });
});

describe('ready-made setups', () => {
  it('each has its own id, name and switches', () => {
    expect(new Set(READY.map(r => r.id)).size).toBe(READY.length); expect(new Set(READY.map(r => r.name)).size).toBe(READY.length);
    READY.forEach((r, i) => READY.slice(i + 1).forEach(q => expect(sameCfg(r.cfg, q.cfg), r.id + ' ' + q.id).toBe(false)));
  });
  it('start a new player on the first, someone who had read further a little on', () => {
    expect(startWith()).toBe('r:first'); [3, 10, 20, 40].forEach(t => expect(READY.some(r => r.id === startWith(t))).toBe(true)); expect(startWith(40)).not.toBe('r:first');
  });
  it('take turns in a mix', () => { expect(nextOf(['a', 'b', 'c'], 'a')).toBe('b'); expect(nextOf(['a', 'b', 'c'], 'c')).toBe('a'); expect(nextOf(['a', 'b'], null)).toBe('a'); });
});

describe('Surprise me', () => {
  it('leaves the locked groups as they are', () => {
    const c = setFig(clean({ keys: ['Ab'], acc: 3, times: ['7/8'], place: '9', rests: 3, bpm: 91 }), 's4', 1);
    for (let i = 0; i < 200; i++) {
      const s = surprise(c, ['key', 'time', 'neck', 'rests']);
      expect(s).toMatchObject({ keys: ['Ab'], acc: 3, times: ['7/8'], place: '9', rests: 3, bpm: 91 }); expect(clean(s)).toEqual(s);
    }
  });
});
