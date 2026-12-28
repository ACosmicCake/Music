import { describe, it, expect } from 'vitest';
import D from '../src/data.js';
import { parseChord } from '../src/theory.js';
import { callPhrase, homeOf, judgeAnswer, answerWords, finishItems, finishCard, judgeLanding, landingWords, MOVES } from '../src/content/respond.js';

const pc = m => ((m % 12) + 12) % 12;
describe('Call & response', () => {
  it('makes phrases in the scale, with a rhythm that leaves room at the end', () => {
    D.LICK_ITEMS.forEach(li => { const sc = D.SCALES.find(s => s.id === li.scale), h = homeOf(li.scale);
      expect(h.grooves.every(g => D.GROOVES[g] && Math.round(D.GROOVES[g].steps / D.GROOVES[g].spb) === 4), li.scale).toBe(true); expect(parseChord('C' + h.q)).toBeTruthy();
      for (let i = 0; i < 80; i++) {
        const p = callPhrase({ steps: sc.steps, len: li.len }, 55);
        expect(p.notes).toHaveLength(li.len);
        p.notes.forEach((n, k) => { expect(sc.steps).toContain(pc(n.midi - 55)); expect(n.e).toBeGreaterThan(n.s); if (k) { expect(n.s).toBeGreaterThan(p.notes[k - 1].s); } });
        expect(p.notes[li.len - 1].s).toBeLessThanOrEqual(p.bars * 4 - 1);
      } });
  });
  const want = [{ s: 0, midi: 60 }, { s: 1, midi: 62 }, { s: 1.5, midi: 64 }, { s: 2.5, midi: 67 }];
  const play = (f = x => x) => want.map((x, i) => f({ at: x.s, midi: x.midi }, i));
  it('takes a right answer in any octave, a little late all through', () => {
    const j = judgeAnswer(want, play(x => ({ at: x.at + 0.15, midi: x.midi - 12.1 })));
    expect(j).toMatchObject({ ok: true, pitch: 4, time: 4, extra: 0 }); expect(j.score).toBeCloseTo(1);
  });
  it('tells a wrong rhythm and a wrong note apart', () => {
    const even = judgeAnswer(want, play((x, i) => ({ at: i, midi: x.midi })));
    expect(even.pitch).toBe(4); expect(even.ok).toBe(false);
    const wrong = judgeAnswer(want, play((x, i) => (i === 2 ? { at: x.at, midi: 65 } : x)));
    expect(wrong).toMatchObject({ pitch: 3, time: 4, ok: false });
  });
  it('a note left out does not spoil the ones after it, and silence scores nothing', () => {
    expect(judgeAnswer(want, play().filter((_, i) => i !== 1))).toMatchObject({ pitch: 3, time: 3 });
    const none = judgeAnswer(want, []); expect(none.score).toBe(0); expect(answerWords(none)).toMatch(/didn’t hear/);
  });
});
describe('Finish the phrase', () => {
  it('opens every move in every key without giving the answer away', () => {
    finishItems().forEach(it0 => { const m = MOVES[it0.id.split(':')[0]]; expect(m.grooves.every(g => D.GROOVES[g] && Math.round(D.GROOVES[g].steps / D.GROOVES[g].spb) === 4)).toBe(true);
      for (let i = 0; i < 120; i++) {
        const c = finishCard(it0.id, Math.random, i % 12), a = parseChord(c.from), b = parseChord(c.to);
        expect(a.root, c.from).toBe(pc(c.key + m.from[0])); expect(b.root).toBe(c.root);
        expect(c.open.length).toBeGreaterThan(2); expect(pc(c.open[c.open.length - 1].midi)).not.toBe(c.target);
        c.open.forEach(n => { expect(n.midi).toBeGreaterThan(54); expect(n.midi).toBeLessThan(77); expect(m.scale.map(s => pc(s + c.key))).toContain(pc(n.midi)); });
        expect(c.note).not.toMatch(/undefined|♭♭|♯♯/);
      } });
  });
  it('judges the note at the change', () => {
    const c = finishCard('VI:3', Math.random, 0); // G7 to C, landing on E
    expect(c).toMatchObject({ from: 'G7', to: 'C', note: 'E', target: 4 });
    expect(judgeLanding(c, [{ at: 1, midi: 62 }, { at: 2, midi: 65 }, { at: 4.1, midi: 64.1 }])).toMatchObject({ ok: true, score: 1 });
    expect(judgeLanding(c, [{ at: 2, midi: 62 }, { at: 4, midi: 60 }])).toMatchObject({ ok: false, what: 'chord', got: 'R' });
    expect(judgeLanding(c, [{ at: 4, midi: 62 }]).what).toBe('other');
    expect(judgeLanding(c, [{ at: 1, midi: 64 }]).what).toBe('none');
    expect(landingWords(c, judgeLanding(c, []))).toContain('the 3rd of C (E)');
  });
});
