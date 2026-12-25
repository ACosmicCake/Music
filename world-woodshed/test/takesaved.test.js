import './env.js';
import { describe, it, expect, beforeEach } from 'vitest';
import { SAVED_KEY, savedTakes, markSaved, unmarkSaved, newTakes } from '../src/takesaved.js';

const takes = ['a', 'b', 'c'].map(id => ({ f: { id } })), ids = list => list.map(x => x.f.id);

describe('takes already downloaded', () => {
  beforeEach(() => localStorage.clear());
  it('offers only what was not downloaded before', () => {
    expect(ids(newTakes(takes))).toEqual(['a', 'b', 'c']);
    expect(markSaved(['a'])).toBe(true);
    markSaved(['a', 'c']);
    expect(ids(newTakes(takes))).toEqual(['b']);
    expect([...savedTakes()]).toEqual(['a', 'c']);
  });
  it('takes marks off again', () => {
    markSaved(['a', 'b']);
    unmarkSaved(['b']);
    expect(ids(newTakes(takes))).toEqual(['b', 'c']);
  });
  it('counts everything as new when the list can’t be read', () => {
    for (const bad of ['{oops', '{"a":1}', 'null']) { localStorage.setItem(SAVED_KEY, bad); expect(newTakes(takes)).toHaveLength(3); }
  });
});
