import { describe, it, expect } from 'vitest';
import { place } from '../src/places.js';

describe('old addresses find their new tab', () => {
  const to = (tab, section) => place(tab, section).filter(Boolean).join('/');
  it('sends every old tab and section somewhere', () => {
    expect(['practice', 'songs', 'transcribe', 'atlas', 'ear', 'rhythm', 'play'].map(x => to(x))).toEqual(['today', 'library', 'library', 'world', 'skills/ear', 'skills/rhythm', 'skills/hands']);
    expect(['all', 'favs', 'away', 'games', 'ear', 'rhythm', 'play', 'reading', 'tunes'].map(x => to('train', x))).toEqual(['skills', 'skills', 'skills', 'skills/games', 'skills/ear', 'skills/rhythm', 'skills/hands', 'skills/reading', 'skills/improv']);
    expect([undefined, 'styles', 'theory', 'scales', 'tools', 'techniques'].map(x => to('learn', x))).toEqual(['world', 'world', 'skills/theory', 'skills/scales', 'skills/scales', 'skills/techniques']);
  });
  it('leaves the tabs of today alone', () => {
    expect(['today', 'library', 'skills', 'world', 'routine'].map(x => to(x))).toEqual(['today', 'library', 'skills', 'world', 'routine']);
    expect(to('skills', 'ear')).toBe('skills/ear');
  });
});
