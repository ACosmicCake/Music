import { describe, it, expect } from 'vitest';
import { MAJOR_KEYS, MINOR_KEYS, relativeOf, changedLetters, changedPcs, sigQuestion, lettersRight } from '../src/content/keydrills.js';
import { KEYS, spell } from '../src/notation.js';
import { Writer, cardPool, cardFor } from '../src/content/readgen.js';
import { clean } from '../src/content/readsetup.js';

const ALL = MAJOR_KEYS.concat(MINOR_KEYS);
describe('key signature drills', () => {
  it('has every signature up to six sharps or flats, major and minor in pairs', () => {
    ALL.forEach(k => { expect(KEYS[k], k).toBeTruthy(); expect(relativeOf(relativeOf(k))).toBe(k); expect(KEYS[relativeOf(k)].fifths).toBe(KEYS[k].fifths); });
    expect(MAJOR_KEYS.map(k => KEYS[k].fifths).sort((a, b) => a - b)).toEqual([-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]);
  });
  it('names the notes a signature changes', () => {
    expect(changedLetters('A')).toEqual(['F', 'C', 'G']);
    expect(changedLetters('Cm')).toEqual(['B', 'E', 'A']);
    expect(changedPcs('D').sort((a, b) => a - b)).toEqual([1, 6]);
    expect(lettersRight('D', ['C', 'F'])).toBe(true); expect(lettersRight('D', ['F'])).toBe(false); expect(lettersRight('D', ['F', 'C', 'G'])).toBe(false);
  });
  it('asks for the notes the signature changes more often when leaning to them, and names them by it', () => {
    ALL.forEach(key => ['open', '5'].forEach(place => {
      const c = clean({ ex: 'notes', keys: [key], lean: true, place }), hot = changedPcs(key), cs = cardPool(c);
      if (hot.length) expect(cs.filter(m => hot.includes(m % 12)).length / cs.length, key + ' ' + place).toBeGreaterThan(0.25);
      cs.forEach(m => { const k = cardFor(c, m); expect(k.key).toBe(key); if (hot.includes(m % 12)) expect(k.alter, key + ' ' + m).not.toBe(0); });
    }));
  });
  it('writes melodies that go to the notes the signature changes', () => {
    const share = (key, lean) => { const W = new Writer(clean({ keys: [key], lean, bars: 8 })); let hits = 0, all = 0; for (let i = 0; i < 60; i++) W.next().bars.flat().forEach(x => { if (x.midi == null) return; all++; if (changedPcs(key).includes(x.midi % 12)) hits++; }); return hits / all; };
    ['G', 'F', 'D', 'Bb', 'A', 'Eb'].forEach(k => expect(share(k, true), k).toBeGreaterThan(1.2 * share(k, false)));
  });
  it('spells a minor key\'s raised 7th on its own letter', () => {
    expect(spell(65, 'F#m').name).toBe('E♯'); expect(spell(60, 'C#m').name).toBe('B♯'); expect(spell(60, 'C#m').octave).toBe(3);
    expect(spell(68, 'Am').name).toBe('G♯'); expect(spell(71, 'Cm').name).toBe('B'); expect(spell(66, 'Gm').name).toBe('F♯');
    expect(spell(65, 'F#m', '#').name).toBe('F'); // asked for as a card: plain F
  });
  it('makes signature questions on the keys switched on, never the same key twice running', () => {
    let last = null;
    for (let i = 0; i < 400; i++) {
      const keys = [['C', 'G', 'F'], ['Am', 'D', 'Ebm', 'B'], MINOR_KEYS][i % 3], q = sigQuestion({ keys });
      expect(keys).toContain(q.key);
      if (q.kind === 'name') { expect(new Set(q.choices).size).toBe(4); expect(q.choices).toContain(q.key); } else expect(changedLetters(q.key).length).toBeGreaterThan(0);
      const p = sigQuestion({ keys: ALL, last }); expect(p.key).not.toBe(last); last = p.key;
    }
    expect(sigQuestion({ keys: ['D'], last: 'D' }).key).toBe('D');
  });
});
