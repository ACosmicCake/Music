import { describe, it, expect } from 'vitest';
import D from '../src/data.js';
import { sayRow, takaRow, syllableFor, isOdd } from '../src/syllables.js';

describe('rhythm syllables', () => {
  it('gives every rhythm a syllable on each step that sounds, and a counting row of its length', () => {
    for (const r of D.RHYTHMS) {
      const say = sayRow(r);
      expect(say.length, r.id).toBe(r.steps);
      if (!r.labels) for (let i = 0; i < r.steps; i++) {
        const sounds = Object.values(r.tracks).some(p => p[i] && p[i] !== '.');
        expect(!!say[i], r.id + ' step ' + i).toBe(sounds || isOdd(r));
      }
      const t = takaRow(r);
      if (t) { expect(t.length, r.id).toBe(r.steps); if (!isOdd(r)) expect(t[0], r.id).toBe('ta'); }
    }
  });
  it('counts in Takadimi', () => {
    expect(takaRow({ steps: 8, spb: 4 })).toEqual(['ta', 'ka', 'di', 'mi', 'ta', 'ka', 'di', 'mi']);
    expect(takaRow({ steps: 6, spb: 3 })).toEqual(['ta', 'ki', 'da', 'ta', 'ki', 'da']);
    expect(takaRow({ steps: 8, spb: 1, unit: 'matra', groups: [4, 4] })).toBe(null);
  });
  it('says ta ki for twos and ga ma la for threes in odd meters, and only there', () => {
    expect(D.RHYTHMS.filter(isOdd).map(r => r.id).sort()).toEqual(['daichovo', 'deepchandi', 'jhaptal', 'jhoomra', 'kalamatianos', 'karsilama', 'khandachapu', 'kopanitsa', 'lesnoto', 'misrachapu', 'paidushko', 'rachenitsa', 'rupak', 'samaithaqil']);
    const of = id => D.RHYTHMS.find(r => r.id === id);
    const said = id => sayRow(of(id)).join(' ').toLowerCase();
    expect(said('rachenitsa')).toBe('ta ki ta ki ga ma la');
    expect(said('kalamatianos')).toBe('ga ma la ta ki ta ki');
    expect(said('karsilama')).toBe('ta ki ta ki ta ki ga ma la');
    expect(said('kopanitsa')).toBe('ta ki ta ki ga ma la ta ki ta ki');
    expect(said('paidushko')).toBe('ta ki ga ma la');
    expect(sayRow(of('rachenitsa'))[0]).toBe('TA'); // the loud dum
    expect(takaRow(of('rachenitsa'))).toBe(null); // the say row has it already
    // a tradition's own syllables stay, with ta ki ga ma la under them
    expect(sayRow(of('rupak')).slice(0, 3)).toEqual(['Tin', 'Tin', 'Na']);
    expect(takaRow(of('rupak')).join(' ')).toBe('ga ma la ta ki ta ki');
    expect(takaRow(of('deepchandi')).join(' ')).toBe('ga ma la ta ki ta ki ga ma la ta ki ta ki');
    expect(takaRow(of('samaithaqil')).join(' ')).toBe('ga ma la ta ki ta ki ga ma la');
  });
  it('says the player\'s own part first and loud hits in capitals', () => {
    const r = { steps: 4, region: 'rock', target: 'high', tracks: { low: 'x.x.', high: 'X.x.', hat: 'xxxx' } };
    expect(sayRow(r)).toEqual(['TA', 'ts', 'ta', 'ts']);
    expect(sayRow({ steps: 4, region: 'cuba', target: 'clave', tracks: { clave: 'xx.x' } })).toEqual(['to', 'tok', '', 'tok']);
    expect(syllableFor('low', 'turkbalkan')).toBe('dum');
    expect(syllableFor('high', 'turkbalkan')).toBe('tek');
  });
});
