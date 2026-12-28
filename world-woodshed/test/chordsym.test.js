import { describe, it, expect } from 'vitest';
import { parseSym, pretty, transposeSym, isChord, heardFits, CHORD_BOOK, pcOf } from '../src/chordsym.js';
import { parseChord } from '../src/theory.js';

describe('parseSym', () => {
  it('reads the common spellings of one chord the same way', () => {
    ['Cm7', 'C-7', 'Cmin7', 'Cmi7'].forEach(s => expect(parseSym(s).sym, s).toBe('Cm7'));
    ['Cmaj7', 'CΔ', 'CΔ7', 'CM7', 'CMaj7', 'C^7'].forEach(s => expect(parseSym(s).sym, s).toBe('Cmaj7'));
    ['Cø', 'Cø7', 'Cm7b5', 'C-7b5', 'Cm7♭5'].forEach(s => expect(parseSym(s).sym, s).toBe('Cm7b5'));
    ['C°7', 'Co7', 'Cdim7'].forEach(s => expect(parseSym(s).sym, s).toBe('Cdim7'));
    ['C69', 'C6/9'].forEach(s => expect(parseSym(s).sym, s).toBe('C6/9'));
    ['C7(b9,#11)', 'C7♭9♯11', 'C7-9+11'].forEach(s => expect(parseSym(s).sym, s).toBe('C7b9#11'));
    ['C+7', 'C7+5', 'Caug7', 'C7#5'].forEach(s => expect(parseSym(s).sym, s).toBe('C7#5'));
    ['Cm(maj7)', 'CmMaj7', 'CmΔ'].forEach(s => expect(parseSym(s).sym, s).toBe('Cmmaj7'));
    expect(parseSym('C9sus').sym).toBe('C9sus4');
    expect(parseSym('bb7').sym).toBe('Bb7');
  });
  it('puts every tone in its own octave with its degree', () => {
    const t = s => { const c = parseSym(s); return c.iv.map((x, i) => x + ':' + c.degs[i]).join(' '); };
    expect(t('C13b9')).toBe('0:R 4:3 7:5 10:♭7 13:♭9 21:13');
    expect(t('C7alt')).toBe('0:R 4:3 10:♭7 13:♭9 15:♯9 18:♯11 20:♭13');
    expect(t('Cm11')).toBe('0:R 3:♭3 7:5 10:♭7 14:9 17:11');
    expect(t('C6/9')).toBe('0:R 4:3 7:5 9:6 14:9');
    expect(t('Cdim7')).toBe('0:R 3:♭3 6:♭5 9:𝄫7');
    expect(t('C13sus4')).toBe('0:R 5:4 7:5 10:♭7 14:9 21:13');
    expect(t('C11')).toBe('0:R 7:5 10:♭7 14:9 17:11'); // played as a 9sus4, no 3rd
  });
  it('reads a slash chord’s bass', () => {
    const c = parseSym('F/A');
    expect([c.root, c.bass, c.sym]).toEqual([5, 9, 'F/A']);
    expect(parseSym('Ebmaj9/G').bass).toBe(7);
  });
  it('refuses what is not a chord', () => {
    ['', 'H7', 'C7foo', 'Cmaj5', 'Xm', 'Cm7alt'].forEach(s => expect(parseSym(s), s).toBe(null));
  });
  it('knows every chord in the lookup, under the same quality', () => {
    CHORD_BOOK.forEach(([, list]) => list.forEach(([q]) => {
      const c = parseSym('C' + q);
      expect(c, q).not.toBe(null);
      expect(c.q, q).toBe(q);
      expect(new Set(c.iv.map(pcOf)).size, q).toBe(c.iv.length);
    }));
  });
  it('prints flats and sharps', () => {
    expect(pretty('Bbm7b5')).toBe('B♭m7♭5');
    expect(pretty('F#7#9b13/Bb')).toBe('F♯7♯9♭13/B♭');
    expect(pretty('Gb6/9')).toBe('G♭6/9');
  });
  it('transposes, keeping the quality and the bass', () => {
    expect(transposeSym('Dm7b5', 2, true)).toBe('Em7b5');
    expect(transposeSym('C7alt/E', 1, true)).toBe('Db7alt/F');
  });
});

describe('theory.parseChord falls back on it', () => {
  it('gives the band the real notes of an altered chord instead of a major triad', () => {
    const c = parseChord('G7alt');
    expect(c.root).toBe(7);
    expect(c.iv).toContain(15);
    expect([c.third, c.seventh]).toEqual([4, 10]);
    expect(parseChord('Cm7').iv).toEqual([0, 3, 7, 10]); // its own list still comes first
  });
});

describe('heardFits', () => {
  const pcs = s => s.split(' ').map(n => ({ C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 })[n]);
  it('takes a shell or a rootless voicing as the chord', () => {
    expect(heardFits(parseSym('C7'), pcs('C E Bb')).ok).toBe(true);
    expect(heardFits(parseSym('C7'), pcs('E Bb D A')).ok).toBe(true); // 3 7 9 13
    expect(heardFits(parseSym('G7alt'), pcs('B F Bb Eb')).ok).toBe(true);
  });
  it('wants the 3rd and the 7th', () => {
    expect(heardFits(parseSym('Cmaj7'), pcs('C E G')).missing).toEqual(['7']);
    expect(heardFits(parseSym('Cm7'), pcs('C E G Bb')).ok).toBe(false);
  });
  it('allows one stray note, not two', () => {
    expect(heardFits(parseSym('C'), pcs('C E G Gb')).ok).toBe(true);
    expect(heardFits(parseSym('C'), pcs('C E G Gb Db')).ok).toBe(false);
  });
  it('isChord tells apart two chords that share notes', () => {
    const c = x => parseSym(x);
    expect(isChord([48, 52, 55, 60, 64], c('C'), c('Am'))).toBe(true); expect(isChord([45, 52, 57, 60, 64], c('Am'), c('C'))).toBe(true);
    expect(isChord([45, 52, 57, 60, 64], c('C'), c('Am'))).toBe(false); expect(isChord([40, 47, 52, 55, 59, 64], c('Em'), c('G'))).toBe(true); expect(isChord([43, 47, 50, 55, 59, 67], c('Em'), c('G'))).toBe(false);
  });
});
