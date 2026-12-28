import { describe, it, expect } from 'vitest';
import { spellAbove, parseNote, noteText, spellItems, spellCard, spellHints, checkSpelling, pcOfNote, SPELL_LEVELS } from '../src/content/spell.js';

const at = (root, p, s) => noteText(spellAbove(parseNote(root), p, s));
describe('Spell it', () => {
  it('spells a tone by its place and size', () => {
    expect(at('E♭', '3', 4)).toBe('G'); expect(at('E♭', '7', 10)).toBe('D♭'); expect(at('F♯', '5', 6)).toBe('C'); expect(at('D', '3', 4)).toBe('F♯');
    expect(at('G', '♯9', 15)).toBe('A♯'); expect(at('C', '♭13', 20)).toBe('A♭'); expect(at('B', '9', 14)).toBe('C♯');
  });
  it('makes a fair card for every item at every level: plain names, the right sounds', () => {
    const items = spellItems();
    expect(new Set(items.map(x => x.id)).size).toBe(items.length);
    expect(Math.max(...items.map(x => x.tier))).toBe(SPELL_LEVELS.length);
    items.forEach(it0 => { for (let open = 1; open <= 5; open++) for (let i = 0; i < 40; i++) {
      const c = spellCard(it0.id, open);
      c.want.forEach(n => expect(Math.abs(n[1]), c.ask + ' ' + c.shown).toBeLessThan(2));
      expect(spellHints(c)).toHaveLength(3); expect(c.ask + c.why + spellHints(c).join(' ')).not.toMatch(/undefined|NaN/);
      if (c.focus && it0.id[0] !== 'r') expect(c.focus % 12).toBe(pcOfNote(c.want[0]));
      if (it0.id[0] === 'r') expect(c.midis[0] % 12).toBe(pcOfNote(c.want[0]));
      if (it0.id[0] === 'n') expect(c.want.map(pcOfNote)).toEqual(c.midis.map(m => m % 12));
    } });
  });
  it('tells the right sound under another name from a wrong note', () => {
    const w = [parseNote('G♯')];
    expect(checkSpelling(w, [parseNote('G♯')])).toMatchObject({ ok: true, enharmonic: false });
    expect(checkSpelling(w, [parseNote('A♭')])).toMatchObject({ ok: false, enharmonic: true });
    expect(checkSpelling(w, [parseNote('A')])).toMatchObject({ ok: false, enharmonic: false });
  });
});
