import './env.js';
import { describe, it, expect } from 'vitest';
import { listOf, alike, matches, mergeLinks, withLink, linked, weakest, pairKey, cleanLinks } from '../src/songs.js';
import { merge } from '../src/sync.js';
import { cleanEntry } from '../src/library.js';

/* One page per song (src/songs.js): what belongs together, what might, and joining without losing anything. */
const entry = (id, title, links = {}) => ({ id, title, by: '', files: [], links, updatedAt: 5 });

describe('songs', () => {
  it('lists each song once, with its recording and chart', () => {
    const recs = [{ id: 'r1', title: 'Libertango live' }, { id: 'r2', title: 'Other' }];
    const mine = [{ id: 't1', name: 'Libertango', song: 'r1' }, { id: 't2', name: 'My blues' }];
    const l = listOf([entry('e1', 'Libertango', { 'rec:r1': 10 }), entry('e2', 'Autumn Leaves', { 'tune:autumn': 3 })], recs, mine, id => (id === 'autumn' ? { id, name: 'Autumn Leaves' } : null));
    expect(l.map(s => s.key)).toEqual(['e1', 'e2', 'rec:r2', 'tune:t2']);
    expect(l[0].recs.map(r => r.id)).toEqual(['r1']);
    expect(l[0].tune.id).toBe('t1'); // made from the recording, so it is there by itself
    expect(l[1].tune.id).toBe('autumn');
  });
  it('leaves out what was deleted elsewhere, and what was taken off', () => {
    const l = listOf([entry('e1', 'X', { 'rec:gone': 10, 'rec:r1': -12 })], [{ id: 'r1', title: 'X' }], []);
    expect(l[0].recs).toEqual([]);
    expect(l[1].key).toBe('rec:r1');
  });
  it('knows one song by two titles', () => {
    expect(alike('Autumn Leaves', '03 - Autumn Leaves (Remastered).mp3')).toBe(1);
    expect(alike('Feather', '02 Feather.mp3')).toBe(1); // “feat” only as a word of its own
    expect(alike('Feather', 'Feature')).toBeLessThan(1);
    expect(alike('Bill Evans - Autumn Leaves [Official Audio]', 'autumn leaves')).toBe(1);
    expect(alike('Lágrimas negras', 'Trio Matamoros – Lagrimas Negras')).toBe(1);
    expect(alike('Round Midnight', '’Round Midnight')).toBe(1);
    expect(alike('Libertango', 'Libretango')).toBe(0.8);
    expect(alike('Blue', 'Blue Bossa')).toBe(0);
    expect(alike('Solar', 'So What')).toBe(0);
  });
  it('suggests, and not again once told they differ', () => {
    const l = listOf([entry('e1', 'Autumn Leaves')], [{ id: 'r1', title: 'Bill Evans - Autumn Leaves' }], []);
    const m = matches(l, [{ id: 'autumn', name: 'Autumn Leaves' }]);
    expect(m.map(x => x.preset ? 'preset ' + x.a.key : x.a.key + '+' + x.b.key)).toEqual(['e1+rec:r1', 'preset e1', 'preset rec:r1']);
    expect(matches(l, [], [pairKey('rec:r1', 'e1')])).toEqual([]);
  });
  it('joins and takes off by the last word, on every device', () => {
    const a = withLink({ id: 'e' }, 'rec:r1', true, 10), b = withLink(a, 'rec:r1', false, 20);
    expect(linked(a, 'rec')).toEqual(['r1']);
    expect(linked(b, 'rec')).toEqual([]);
    expect(mergeLinks(a.links, b.links)).toEqual({ 'rec:r1': -20 });
    expect(cleanLinks({ 'rec:x': 'no', evil: 3, 'tune:t': 4 })).toEqual({ 'tune:t': 4 });
    // a status changed on the phone doesn't lose a link made on the laptop
    const s = lib => ({ schema: 16, updatedAt: lib.e.updatedAt, library: lib, settings: {} });
    const m = merge(s({ e: { id: 'e', title: 'X', files: [], links: { 'rec:r1': 10 }, updatedAt: 10 } }), s({ e: { id: 'e', title: 'X', files: [], status: 'learned', updatedAt: 30 } }));
    expect(m.library.e.links).toEqual({ 'rec:r1': 10 });
    expect(m.library.e.status).toBe('learned');
    expect(cleanEntry(m.library.e).links).toEqual({ 'rec:r1': 10 });
  });
  it('picks the section furthest from its tempo', () => {
    expect(weakest([{ from: 1, to: 8, best: 102, of: 120 }, { from: 9, to: 16, best: 54, of: 120 }]).from).toBe(9);
    expect(weakest([{ from: 1, to: 8, best: 120, of: 120 }])).toBe(null);
  });
});
