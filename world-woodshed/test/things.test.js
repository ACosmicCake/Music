import './env.js';
import { describe, it, expect } from 'vitest';
import D from '../src/data.js';
import { GYM } from '../src/content/gym.js';
import TUNE_HARMONY from '../src/content/tunes-harmony.js';
import { BLOCKS, newBlock, paramsFor } from '../src/routines.js';
import { thing, thingOf, turnsUp, scalesIn, tonicIn, placeIn, keyOf } from '../src/things.js';

/* One page per thing (src/things.js): every item of the content has a name and a routine block, and the links go both ways. */
const all = [
  ...D.SCALES.map(x => ['scale', x.id]), ...D.RHYTHMS.map(x => ['rhythm', x.id]), ...D.TUNES.map(x => ['tune', x.id]),
  ...D.DRILLS.map(x => ['drill', x.id]), ...D.EXERCISES.map(x => ['tech', x.id]), ...GYM.map(x => ['gym', x.id]),
  ...D.LESSONS.map(x => ['lesson', x.id]), ...D.REGIONS.map(x => ['style', x.id])
];

describe('things', () => {
  it('names every scale, rhythm, tune, drill, exercise, lesson and style, with a block a routine can hold', () => {
    all.forEach(([k, id]) => {
      const t = thing(k, id);
      expect(t && t.name, k + ':' + id).toBeTruthy();
      expect(BLOCKS[t.block.type], k + ':' + id).toBeTruthy();
    });
  });
  it('reads the key a sentence gives a scale', () => {
    expect(tonicIn('G harmonic minor over D7; C Dorian over Cm7', 'harmmin')).toBe(7);
    expect(tonicIn('E♭ Dorian for eight bars', 'dorian')).toBe(3);
    expect(tonicIn('F# Phrygian', 'phrygian')).toBe(6);
    expect(tonicIn('the major scale', 'major')).toBe(null);
  });
  it('opens in a routine as the thing itself', () => {
    const open = (k, id) => { const { type, ...rest } = thing(k, id).block; return paramsFor(newBlock(type, rest)); };
    expect(open('rhythm', 'son32').rhythm).toBe('son32');
    expect(open('tune', 'autumn').tune).toBe('autumn');
    expect(open('tech', 'altpick').exercise).toBe('altpick');
    expect(open('gym', 'ladder').ex).toBe('ladder');
    expect(open('scale', 'dorian').scale).toBe('dorian');
    expect(open('scale', 'bayati').scale).toBe('bayati'); // quarter tones: over the drone
    expect(open('drill', D.DRILLS[0].id).drill).toBe(D.DRILLS[0].id);
    expect(open('style', 'cuba').region).toBe('cuba');
  });
  it('knows which thing a tool shows, and is null for what does not exist', () => {
    expect(thingOf('repertoire', { tune: 'autumn' }).name).toBe('Autumn Leaves');
    expect(thingOf('scale', { id: 'dorian', tonic: 2 }).block.settings).toEqual({ scale: 'dorian', tonic: 2 });
    expect(thingOf('repertoire', {})).toBe(null);
    expect(thing('tune', 'nope')).toBe(null);
  });
});

describe('where things turn up', () => {
  D.TUNES.forEach(t => { if (TUNE_HARMONY[t.id]) t.harmony = TUNE_HARMONY[t.id]; });
  const keys = (k, id) => turnsUp(k, id).map(keyOf);
  it('links both ways', () => {
    all.forEach(([k, id]) => keys(k, id).forEach(o => { const i = o.indexOf(':'); expect(keys(o.slice(0, i), o.slice(i + 1)), o + ' back to ' + k + ':' + id).toContain(k + ':' + id); }));
  });
  it('finds a clave in its drills, its style, its lesson and its tune', () => {
    const k = keys('rhythm', 'son32');
    expect(k).toContain('style:cuba');
    expect(k).toContain('drill:cuba-tumbao-clave');
    expect(k).toContain('tune:sonmontuno');
  });
  it('finds a tune\'s scales in its harmony notes, and a chord in the tunes that hold it', () => {
    expect(keys('tune', 'autumn')).toContain('scale:harmmin');
    expect(keys('scale', 'dorian')).toContain('tune:sowhat');
    expect(keys('chord', 'Am7b5')).toContain('tune:autumn');
  });
  it('reads scale names in a sentence, the longer name first', () => {
    expect(scalesIn('D Lydian dominant over D7♯11 (D E F♯ G♯ A B C).')).toEqual(['lyddom']);
    expect(scalesIn('G harmonic minor over D7; G minor with an E (G Dorian) over Gm6.')).toEqual(['harmmin', 'dorian']);
    expect(scalesIn(null)).toEqual([]);
  });
});

describe('add to a routine', () => {
  it('fills a block of its kind that is still left to the app, else adds one', () => {
    const block = thing('tune', 'autumn').block;
    const r = { blocks: [newBlock('scalewarm'), newBlock('repertoire'), newBlock('repertoire')] };
    expect(placeIn(r, block).fill).toBe(1);
    r.blocks[1].settings = { tune: 'solar' };
    expect(placeIn(r, block).fill).toBe(2);
    r.blocks[2].settings = { tune: 'solar' };
    expect(placeIn(r, block).fill).toBe(-1);
    expect(placeIn(r, thing('gym', 'ladder').block).fill).toBe(-1);
  });
});
