import { describe, it, expect } from 'vitest';
import { norm, nearly, find, keyed, chordText } from '../src/search.js';

/* Search across everything (src/search.js): matching, ranking and the queries that name a key or a chord. */
const items = [
  { kind: 'rhythm', id: 'son32', name: 'Son clave 3-2', sub: 'Cuba & the Caribbean', words: 'pattern' },
  { kind: 'rhythm', id: 'rumba', name: 'Rumba clave', sub: 'Cuba & the Caribbean', words: '' },
  { kind: 'drill', id: 'tumbao', name: 'Tumbao bass against son clave', sub: 'Cuba', words: 'bass' },
  { kind: 'scale', id: 'dorian', name: 'Dorian', sub: 'Kafi thaat', words: 'minor bright sixth' },
  { kind: 'mine', id: 'l', name: 'Lágrimas negras', sub: 'Trío Matamoros', words: '' },
  { kind: 'tool', id: 'metronome', name: 'Metronome & calibration', sub: 'Rhythm', words: 'click beat', boost: 4 },
  { kind: 'style', id: 'vietnam', name: 'Nam Bộ: vọng cổ và đờn ca tài tử', sub: '', words: '' }
];
const ids = q => find(items, q).flatMap(g => g.items.map(x => x.id));

describe('search', () => {
  it('reads words without accents, signs or case', () => {
    expect(norm('Lágrimas  Negras')).toBe('lagrimas negras');
    expect(norm('E♭ Dorian')).toBe('eb dorian');
    expect(norm('F♯m7')).toBe('f#m7');
    expect(ids('vong co')).toEqual(['vietnam']);
    expect(ids('don ca')).toEqual(['vietnam']);
    expect(ids('matamoros')).toEqual(['l']);
  });
  it('groups by kind, the best answer first', () => {
    const g = find(items, 'clave');
    expect(g.map(x => x.kind)).toEqual(['rhythm', 'drill']);
    expect(g[0].items.map(x => x.id)).toEqual(['son32', 'rumba']);
    expect(ids('dorian')[0]).toBe('dorian');
  });
  it('needs every word, in any order', () => {
    expect(ids('clave rumba')).toEqual(['rumba']);
    expect(ids('clave dorian')).toEqual([]);
    expect(ids('')).toEqual([]);
  });
  it('finds a tool by what it is for', () => expect(ids('click')).toEqual(['metronome']));
  it('allows one letter wrong when nothing else fits', () => {
    expect(nearly('dorian', 'dorain')).toBe(true);
    expect(nearly('dorian', 'dorin')).toBe(true);
    expect(nearly('dorian', 'durban')).toBe(false);
    expect(ids('dorain')).toEqual(['dorian']);
    expect(ids('metronme')).toEqual(['metronome']);
  });
  it('reads a key before a scale, and a chord however it is typed', () => {
    expect(keyed('Eb dorian')).toEqual({ tonic: 3, rest: 'dorian' });
    expect(keyed('F♯ hijaz')).toEqual({ tonic: 6, rest: 'hijaz' });
    expect(keyed('dorian')).toBe(null);
    expect(chordText('dm7')).toBe('Dm7');
    expect(chordText('son clave')).toBe('');
  });
});
