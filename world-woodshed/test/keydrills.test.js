import { describe, it, expect } from 'vitest';
import { MAJOR_KEYS, MINOR_KEYS, relativeOf, changedLetters, changedPcs, PLACES, RHYTHMS, keyLevel, keyCards, sigQuestion, lettersRight } from '../src/content/keydrills.js';
import { KEYS, keyScale, spell } from '../src/notation.js';
import { genMelody, noteCard, LEVELS } from '../src/content/reading.js';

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
  it('writes melodies in that key alone, everywhere on the neck and at every rhythm', () => {
    ALL.forEach(key => PLACES.forEach(P => RHYTHMS.forEach(R => [1, 24, 30, 43, LEVELS.length].forEach(level => {
      if (R.id !== 'level' && level > 1) return;
      const L = keyLevel(key, { place: P.id, rhythm: R.id, level }), m = genMelody(L, { bars: 4 }), K = KEYS[key], raised = (K.tonic + 11) % 12;
      expect(m.key).toBe(key);
      const ns = m.bars.flat().filter(n => n.midi != null);
      expect(ns.length, key + ' ' + P.id + ' ' + R.id + ' ' + level).toBeGreaterThan(1);
      ns.forEach(n => { expect(n.chord).toBeUndefined(); expect(n.midi).toBeGreaterThanOrEqual(P.lo); expect(n.midi).toBeLessThanOrEqual(P.hi); expect(keyScale(key).includes(n.midi % 12) || (K.minor && n.midi % 12 === raised)).toBe(true); });
    }))));
  });
  it('asks for the notes the signature changes more often, and names them by it', () => {
    const cards = keyCards('Eb', 'first'), n = m => cards.filter(x => x === m).length;
    expect(n(63)).toBe(4); expect(n(65)).toBe(1); // E♭ against F
    ALL.forEach(key => PLACES.forEach(P => { const hot = changedPcs(key), cs = keyCards(key, P.id); if (hot.length) expect(cs.filter(m => hot.includes(m % 12)).length / cs.length, key + ' ' + P.id).toBeGreaterThanOrEqual(0.5); }));
    ALL.forEach(key => keyCards(key, 'p5').forEach(m => { const c = noteCard(keyLevel(key, { place: 'p5' }), m); expect(c.key).toBe(key); expect(c.alter !== 0).toBe(changedLetters(key).includes(c.letter)); }));
  });
  it('writes melodies that go to the notes the signature changes', () => {
    // the share a melody would have without leaning to them: 12%, 28%, 43% and 56% for one to four
    [[1, 0.22], [2, 0.42], [3, 0.55], [4, 0.65], [5, 0.72], [6, 0.8]].forEach(([n, least]) => {
      let hits = 0, all = 0;
      ALL.filter(k => Math.abs(KEYS[k].fifths) === n).forEach(key => { for (let i = 0; i < 60; i++) genMelody(keyLevel(key), { bars: 8 }).bars.flat().forEach(x => { if (x.midi == null) return; all++; if (changedPcs(key).includes(x.midi % 12)) hits++; }); });
      expect(hits / all, n + ' changed').toBeGreaterThan(least);
    });
  });
  it('spells a minor key\'s raised 7th on its own letter', () => {
    expect(spell(65, 'F#m').name).toBe('E♯'); expect(spell(60, 'C#m').name).toBe('B♯'); expect(spell(60, 'C#m').octave).toBe(3);
    expect(spell(68, 'Am').name).toBe('G♯'); expect(spell(71, 'Cm').name).toBe('B'); expect(spell(66, 'Gm').name).toBe('F♯');
    expect(spell(65, 'F#m', '#').name).toBe('F'); // asked for as a card: plain F
  });
  it('makes signature questions within the range, never the same key twice running', () => {
    let last = null;
    for (let i = 0; i < 400; i++) {
      const most = [3, 4, 6][i % 3], q = sigQuestion({ most, minor: i % 2 === 1, last: null, seen: () => null });
      expect(Math.abs(KEYS[q.key].fifths)).toBeLessThanOrEqual(most);
      if (q.kind === 'name') { expect(new Set(q.choices).size).toBe(4); expect(q.choices).toContain(q.key); } else expect(changedLetters(q.key).length).toBeGreaterThan(0);
      const p = sigQuestion({ last }); expect(p.key).not.toBe(last); last = p.key;
    }
  });
});
