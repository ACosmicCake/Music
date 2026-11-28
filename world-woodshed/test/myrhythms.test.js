import { describe, it, expect } from 'vitest';
import { blankRhythm, resize, cycleCell, addSound, removeSound, checkRhythm, cleanRhythm, toAtlas } from '../src/myrhythms.js';
import { sayRow, takaRow } from '../src/syllables.js';

describe('your own rhythms', () => {
  it('grows and shrinks one sixteenth at a time, keeping what was written', () => {
    const r = blankRhythm();
    const long = resize(r, 18);
    expect(long.steps).toBe(18);
    expect(long.tracks.low).toBe('x...x...x...x.....');
    expect(resize(long, 5).tracks.low).toBe('x...x');
    expect(resize(r, 0).steps).toBe(1);
    expect(resize(r, 999).steps).toBe(64);
  });
  it('a tap goes rest, hit, loud, rest', () => {
    expect(cycleCell('....', 1)).toBe('.x..');
    expect(cycleCell('.x..', 1)).toBe('.X..');
    expect(cycleCell('.X..', 1)).toBe('....');
  });
  it('adds and takes away sounds, moving your part if its row goes', () => {
    let r = addSound(blankRhythm(), 'bell');
    expect(r.tracks.bell).toBe('.'.repeat(16));
    expect(addSound(r, 'kazoo')).toBe(r);
    r = removeSound(r, 'clap');
    expect(r.target).not.toBe('clap');
    expect(r.tracks[r.target]).toBeDefined();
    expect(Object.keys(removeSound(removeSound(r, 'low'), 'bell').tracks).length).toBe(1);
  });
  it('asks for a name and notes in your part before saving', () => {
    const r = blankRhythm();
    expect(checkRhythm(r)).toMatch(/name/);
    expect(checkRhythm(Object.assign({}, r, { name: 'Mine' }))).toMatch(/Your part/);
    expect(checkRhythm(Object.assign({}, r, { name: 'Mine', tracks: { clap: 'x'.padEnd(16, '.'), low: r.tracks.low } }))).toBe(null);
  });
  it('makes a copy from another device safe to play', () => {
    const c = cleanRhythm({ id: 'a', name: 'x'.repeat(99), steps: 10, bpm: 9999, target: 'nope', tracks: { low: 'x?x', evil: 'xxxx', clap: 42 } });
    expect(c.name.length).toBe(60);
    expect(c.bpm).toBe(300);
    expect(Object.keys(c.tracks)).toEqual(['low']);
    expect(c.tracks.low).toBe('x.x.......');
    expect(c.target).toBe('low');
    expect(cleanRhythm({ tracks: { evil: 'x' } })).toBe(null);
    expect(cleanRhythm(null)).toBe(null);
  });
  it('plays in the atlas with no time signature: four sixteenths a beat, a short last beat as it is', () => {
    const a = toAtlas({ id: 'r1', name: 'Seven', steps: 7, bpm: 100, target: 'clap', tracks: { clap: 'x..x.x.', low: 'x......' } });
    expect(a.id).toBe('mine:r1');
    expect(a.spb).toBe(4);
    expect(a.meter).toBe('7 sixteenths (1 beat and 3 sixteenths)');
    expect(takaRow(a)).toEqual(['ta', 'ka', 'di', 'mi', 'ta', 'ka', 'di']);
    expect(sayRow(a)).toEqual(['pa', '', '', 'pa', '', 'pa', '']);
  });
});
