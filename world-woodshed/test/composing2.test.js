import { describe, it, expect } from 'vitest';
import * as C from '../src/content/composing2.js';
import { cadenceOf, numeralOf, keyWith, keyText, keyId, chordOn, numeralHints, numeralWhy, keyHints, keyWhy, cadenceHints, cadenceWhy } from '../src/tonal.js';
import { changeOf, motionOf, clash, parallelsAt, formsOf, changeHints, changeWhy, motionHints, motionWhy, formHints, formWhy } from '../src/shapes.js';
import { KEYS } from '../src/notation.js';

const rnd = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const many = (id, make, check, n = 15) => { for (let s = 1; s <= n; s++) { const q = make(id, rnd(s * 977 + 13)); expect(q, id + ' ' + s).toBeTruthy(); check(q, s); } };
const clean = (...t) => t.flat().forEach(x => expect(x).not.toMatch(/undefined|null|NaN|\[object/));

describe('the second Composing quizzes', () => {
  it('have unique items, levels from 1 with something in each, and names for them', () => {
    [[C.numeralItems, C.NUM_LEVELS], [C.lineItems, C.LINE_LEVELS], [C.motifItems, C.MOTIF_LEVELS], [C.phraseItems, C.PHRASE_LEVELS], [C.nokeyItems, C.NOKEY_LEVELS]].forEach(([items, levels]) => {
      const list = items(); expect(new Set(list.map(x => x.id)).size).toBe(list.length); expect([...new Set(list.map(x => x.tier))].sort()).toEqual(levels.map(l => l.tier)); clean(list.map(x => x.label));
    });
  });
  it('numeral cards: the right answer is among the choices and is what the notes say', () => {
    C.numeralItems().forEach(({ id }) => many(id, C.numeralCard, q => {
      expect(q.options.filter(o => o[0] === q.right), id + ' ' + q.right).toHaveLength(1); expect(KEYS[q.keyId]).toBeTruthy();
      expect(q.treble).toHaveLength(4); q.treble.flatMap(x => x.notes).forEach(n => { expect(n.midi).toBeGreaterThan(54); expect(n.midi).toBeLessThan(83); }); q.bass.forEach(b => { expect(b.notes[0].midi).toBeGreaterThan(35); expect(b.notes[0].midi).toBeLessThan(62); });
      if (q.ask === 'numeral') { const c = q.chords[q.mark]; expect(numeralOf(c, q.key).text).toBe(q.right); clean(numeralHints(c, q.key), numeralWhy(c, q.key)); }
      if (q.ask === 'cadence') { expect(cadenceOf(q.chords, q.key)).toBe(q.right); clean(cadenceHints(q.chords, q.key), cadenceWhy(q.right, q.chords, q.key)); }
      if (q.ask === 'key') clean(keyHints(q.key), keyWhy(q.key, { ends: true, lead: true }));
    }));
  });
  it('line cards: what they ask for happens once', () => {
    C.lineItems().forEach(({ id }) => many(id, C.lineCard, q => {
      const [a, b] = q.pair || [0, 1], v = [q.upper[a], q.lower[a], q.upper[b], q.lower[b]];
      if (q.ask === 'motion') { expect(motionOf(...v)).toBe(q.right[0]); clean(motionHints(...v), motionWhy(...v)); }
      if (q.ask === 'both') { expect(q.iv[0].num).toBe(q.right[0]); expect(motionOf(...v)).toBe(q.right[1]); }
      if (q.ask === 'parallel') { if (q.pair) expect(parallelsAt(...v)).toBe(q.size); clean(C.lineHints(q), C.lineWhy(q)); }
      if (q.ask === 'clash') { expect(q.iv.filter(clash)).toHaveLength(1); clean(C.lineHints(q), C.lineWhy(q)); }
      q.upper.forEach((n, i) => expect(n.midi).toBeGreaterThan(q.lower[i].midi));
    }));
  });
  it('motif cards: the change is the one asked for and only that', () => {
    C.motifItems().forEach(({ id }) => many(id, C.motifCard, q => {
      expect(changeOf(q.idea, q.other).how.join('+')).toBe(id.slice(2)); clean(changeHints(q.idea, q.other, q.change), changeWhy(q.idea, q.other, q.change));
      q.line.forEach((n, i) => { if (i) expect(n.s).toBeGreaterThanOrEqual(q.line[i - 1].e - 1e-6); expect(n.e).toBeLessThanOrEqual(q.bars * 4 + 1e-6); });
      if (q.ask === 'find') expect(q.other[0].s).toBe((q.right[0] - 1) * 4);
    }));
  });
  it('phrase cards: eight full bars, and the form can be seen in them', () => {
    C.phraseItems().forEach(({ id }) => many(id, C.phraseCard, q => {
      expect(q.line[q.line.length - 1].e).toBe(32); clean(C.phraseHints(q), C.phraseWhy(q));
      q.line.forEach(n => { expect(n.midi).toBeGreaterThan(52); expect(n.midi).toBeLessThan(88); });
      if (q.ask === 'form') { expect(q.options).toContain(q.right); const first = k => q.line.filter(n => n.s >= k * 8 && n.s < k * 8 + 4).map(n => (n.s - k * 8) + ':' + n.midi).join(); for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) expect(first(i) === first(j), id).toBe(q.right[i] === q.right[j]); }
      if (q.ask === 'end') expect(q.line.filter(n => n.e - n.s >= 2 && n.e < 32)[0].e).toBe(q.right * 4);
    }));
  });
  it('cards without a key: half steps, forms and the missing note', () => {
    C.nokeyItems().forEach(({ id }) => many(id, C.nokeyCard, q => {
      if (q.ask === 'half') expect(Math.abs(q.a[1].midi - q.a[0].midi)).toBe(q.right);
      if (q.ask === 'missing') { const s = new Set(q.a.map(n => n.midi % 12)); expect(s.size).toBe(11); expect(s.has(q.right)).toBe(false); }
      if (q.ask === 'form') { expect(formsOf(q.a.map(n => n.midi % 12), q.b.map(n => n.midi % 12)).join()).toBe(q.right === 'X' ? '' : q.right); clean(formHints(q.pcsA, q.pcsB)); if (q.right !== 'X') clean(formWhy(q.pcsA, q.pcsB, q.right)); }
      if (q.ask === 'half') clean(C.HALF_HINT(q));
      q.a.concat(q.b).forEach(n => { expect(n.midi).toBeGreaterThan(54); expect(n.midi).toBeLessThan(84); });
    }));
  });
});

describe('keys and numerals', () => {
  it('names every key and its relative', () => {
    expect(keyText(keyWith(0, true))).toBe('A minor'); expect(keyText(keyWith(-3))).toBe('E♭ major'); expect(keyText(keyWith(-3, true))).toBe('C minor'); expect(keyText(keyWith(4, true))).toBe('C♯ minor');
    for (let f = -6; f <= 6; f++) [false, true].forEach(m => { const k = KEYS[keyId(keyWith(f, m))]; expect(k.fifths).toBe(f); expect(!!k.minor).toBe(m); });
  });
  it('reads the chords of a key back as its numerals', () => {
    for (let f = -4; f <= 4; f++) { expect([0, 1, 2, 3, 4, 5, 6].map(d => numeralOf(chordOn(keyWith(f), d), keyWith(f)).text)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']); expect([0, 1, 2, 3, 4, 5, 6].map(d => numeralOf(chordOn(keyWith(f, true), d), keyWith(f, true)).text)).toEqual(['i', 'ii°', 'III', 'iv', 'V', 'VI', 'vii°']); }
  });
});
