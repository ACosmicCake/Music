import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as W from '../src/writing.js';
import { readScore } from '../src/score.js';
import { sectionsOf, melodyStaff, LAYERS, spotsOf, choose, whyOf } from '../src/study.js';
import { change, changeOf } from '../src/shapes.js';
import { keyAlters } from '../src/notation.js';
import { keyWith } from '../src/tonal.js';
import { STARTERS } from '../src/studysource.js';
import { mk } from '../src/content/composing.js';

const rnd = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const seq = (names, len = 4) => names.split(' ').map((t, i) => Object.assign(mk('CDEFGAB'.indexOf(t[0]), t.includes('#') ? 1 : t.includes('b') ? -1 : 0, +t.slice(-1)), { s: i * len, e: (i + 1) * len }));
const clean = xs => xs.forEach(x => expect(x.text || x).not.toMatch(/undefined|null|NaN|\[object/));

describe('writing exercises', () => {
  it('Motif lab takes each change done right, and says where a wrong one goes off', () => {
    for (let s = 1; s < 25; s++) {
      const key = keyWith((s % 5) - 2), idea = W.newIdea(rnd(s * 71), key); if (!idea) continue;
      W.LAB.forEach(how => {
        const good = change(idea, how, keyAlters(key.fifths), 2);
        if (changeOf(idea, good).how.join() === how) expect(W.checkChange(idea, good, how, key).ok, how).toBe(true);
        const off = good.map((n, i) => (i === 1 ? Object.assign({}, n, mk(n.L, n.alter, n.oct + 1)) : n)), res = W.checkChange(idea, off, how, key);
        expect(res.ok).toBe(false); expect(res.marks[0]).toBe(true); expect(res.marks[1]).toBe(false); clean([res]);
      });
      expect(W.checkChange(idea, idea, 'moved', key).text).toMatch(/another note/);
    }
  });
  it('Answer the phrase gives two open bars with chords, and hears the ending', () => {
    for (let s = 1; s < 20; s++) {
      const q = W.newQuestion(rnd(s * 37)); expect(q.line[q.line.length - 1].e).toBe(8); expect(q.chords).toHaveLength(4);
      const end = Object.assign({}, q.target, { s: 12, e: 16 }), mid = Object.assign({}, q.chords[2].tones[0], { s: 8, e: 12 });
      expect(W.noticeAnswer(q, [mid, end])[0].good).toBe(true); expect(W.noticeAnswer(q, [mid, mid])[0].good).toBe(false); clean(W.noticeAnswer(q, [mid, end]));
    }
  });
  it('Second line finds clashes, parallels and a good ending', () => {
    for (let s = 1; s < 20; s++) [true, false].forEach(u => { const q = W.newCantus(rnd(s * 53), u); expect(q.line).toHaveLength(8); });
    const q = { key: keyWith(0), under: true, line: seq('C5 D5 E5 F5 E5 D5 B4 C5') };
    const good = W.checkLine(q, seq('C4 B3 C4 D4 C4 F3 G3 C3')); expect(good.notes.filter(x => x.good === false), JSON.stringify(good.notes)).toEqual([]); expect(good.clean).toBe(true);
    const bad = W.checkLine(q, seq('C4 D4 C4 G3 A3 B3 G3 C3')); expect(bad.notes.some(x => /parallel octaves/.test(x.text))).toBe(true); expect(bad.notes.some(x => /seventh/.test(x.text))).toBe(true); expect(bad.marks[1]).toBe('bad'); clean(bad.notes);
    expect(W.checkLine(q, seq('C4 B3')).done).toBe(false);
  });
  it('Harmonise it has chords for a key, and says how the ending rests', () => {
    const q = W.newTune(rnd(5)), p = W.palette(q.key); expect(p.length).toBeGreaterThan(8); expect(new Set(p.map(c => c.sym)).size).toBe(p.length);
    const by = n => p.find(c => c.num === n), set = ['I', 'IV', 'V', 'I', 'vi', 'ii', 'V', 'I'].map(by); set.forEach(c => expect(c).toBeTruthy());
    const t = W.noticeHarmony(q, set); expect(t.some(x => /authentic cadence/.test(x.text))).toBe(true); clean(t);
    expect(W.noticeHarmony(q, set.slice(0, 3).concat(null, null, null, null, null))[0].text).toMatch(/Bar 4/);
    expect(p.find(c => c.num === '♭VII').spice).toBe(true);
  });
  it('Borrow the frame reads bars, chords and breaths from the starter songs', () => {
    let n = 0;
    STARTERS.forEach(st => { const s = readScore(readFileSync(new URL('../public/scores/' + st.id + '.musicxml', import.meta.url), 'utf8')); sectionsOf(s).forEach(sec => { const f = W.frameOf(s, sec, melodyStaff(s)); if (!f) return; n++; expect(f.bars).toBeGreaterThan(2); expect(f.chords[0].s).toBeLessThan(f.barQ * f.bars); clean(W.noticeFrame(f, f.rhythm.map(r => Object.assign(mk(0, 0, 5), r)))); }); });
    expect(n).toBeGreaterThan(14);
  });
  it('Eight bars: rules that can be told, never two that rule each other out', () => {
    expect(new Set(W.RULES.map(r => r.id)).size).toBe(W.RULES.length);
    for (let s = 1; s < 60; s++) { const [a, b] = W.rulesFor(['motif'], ['turned'], rnd(s * 13)); expect(a).not.toBe(b); expect([a, b]).not.toContain('turned'); expect(W.ruleOf(a).from).toContain('motif'); expect([a, b].sort().join()).not.toBe('long,rhythm'); }
    const l = seq('C4 D4 E4 F4 G4 A4 B4 C4'), c = { home: 0, bars: 8, barQ: 4 };
    expect(W.ruleOf('peak').check(l, c)).toBe(true); expect(W.ruleOf('home').check(l, c)).toBe(false); expect(W.ruleOf('five').check(l, c)).toBe(false); expect(W.ruleOf('twelve').check(l, c)).toBe(false);
    const idea = W.newIdea(rnd(3), keyWith(0)), piece = idea.concat(seq('G4 G4').map(n => Object.assign(n, { s: n.s + 4, e: n.e + 4 })).slice(0, 1), change(idea, 'inverted', keyAlters(0)).map(n => Object.assign({}, n, { s: n.s + 8, e: n.e + 8 }))); expect(W.ruleOf('turned').check(piece, c)).toBe(true);
  });
});

describe('the new layers of Guided score study', () => {
  it('ask whole questions: the answer among the choices, clean words, a reason', () => {
    const met = new Set();
    STARTERS.forEach(st => { const s = readScore(readFileSync(new URL('../public/scores/' + st.id + '.musicxml', import.meta.url), 'utf8')); sectionsOf(s).forEach(sec => LAYERS.filter(l => l.extra).forEach(l => { const all = spotsOf(s, sec, l.id); expect(new Set(all.map(x => x.key)).size).toBe(all.length); const few = choose(all); expect(few.length).toBeLessThanOrEqual(l.n);
      few.forEach(x => { met.add(l.id); x.steps.forEach((q, i) => expect(q.options.some(o => String(o[0]) === String(x.right[i])), st.id + ' ' + x.key).toBe(true)); expect(x.hints).toHaveLength(3); clean(x.hints.concat(x.answer, x.name, x.ask)); (x.also || []).forEach(a => expect(a[0]).not.toBe(x.right[0])); const w = whyOf(s, sec, x); if (w) clean([w.ask, w.say]); });
      if (l.id === 'numerals' && few.length) expect(few[0].kind).toBe('key'); })); });
    ['phrases', 'numerals', 'motifs', 'lines'].forEach(x => expect(met.has(x)).toBe(true)); expect(met.has('cells')).toBe(false);
  });
});

describe('Eight bars’ rules', () => {
  it('can all be asked of an empty page and of one note', () => {
    const c = { home: 0, bars: 8, barQ: 4 };
    W.RULES.forEach(r => { expect(() => r.check([], c)).not.toThrow(); expect(() => r.check([{ s: 0, e: 1, midi: 60, L: 0, alter: 0, oct: 4 }], c)).not.toThrow(); });
    expect(W.RULES.find(r => r.id === 'home').check([], c)).toBe(false);
  });
});
