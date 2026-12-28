import { describe, it, expect } from 'vitest';
import { GuideRun, Stretches, stretchOf, grow, guideOf } from '../src/gymguide.js';
import { GYM, gymById, handsOf, testOf, pulseOf } from '../src/content/gym.js';
import { HANDS, REAL, tabNotes, grooveBar } from '../src/content/gymreal.js';
import D from '../src/data.js';
import { migrate } from '../src/sync.js';

const run = (beats, mode, how, n = 60) => { const g = GuideRun(beats, mode), out = []; for (let k = 0; k < n; k++) { if (k >= 2) g.heard(k - 2, how(k - 2, out[k - 2])); out.push(g.bar(k).guided); } return out; };
const lens = v => v.join().replace(/true/g, 'G').replace(/false/g, 'a').replace(/,/g, '').match(/G+|a+/g).map(x => x[0] + x.length);

describe('the guide', () => {
  it('a stretch is at least sixteen beats', () => { expect([2, 3, 4, 7].map(stretchOf)).toEqual([8, 6, 4, 4]); });
  it('stays until you have it, then leaves you for longer each time', () => {
    expect(run(4, 'need', () => 0.2, 30).every(Boolean)).toBe(true);
    const v = lens(run(4, 'need', () => 0.95));
    expect(v.slice(0, 6)).toEqual(['G4', 'a4', 'G2', 'a8', 'G2', 'a16']);
    expect(lens(run(4, 'need', k => (k < 9 ? 0.3 : 0.9)))[0]).not.toBe('G4');
  });
  it('comes back when you are lost, and takes turns when it hears nothing', () => {
    const v = lens(run(4, 'need', (k, g) => (g ? 0.9 : 0.1)));
    expect(v[1]).toBe('a3'); // two bars to be sure
    expect(lens(run(2, 'need', () => null)).slice(0, 4)).toEqual(['G8', 'a8', 'G4', 'a8']);
  });
  it('equal stretches when you ask for them', () => { expect(lens(run(4, '8', () => 0)).slice(0, 3)).toEqual(['G8', 'a8', 'G8']); expect(guideOf('x')).toBe('need'); });
  it('stretches on your own are sixteen beats, and a guided bar ends one', () => {
    const s = Stretches(); expect([0, 1, 2, 3].map(k => s.add(k, 4, true))).toEqual([null, null, null, [0, 1, 2, 3]]);
    s.add(4, 4, true); expect(s.add(5, 4, false)).toBe(null); expect(s.add(6, 4, true)).toBe(null);
  });
  it('the tempo grows inside the exercise’s own range', () => {
    expect(grow(60, 0.9, [50, 80])).toBe(62); expect(grow(79, 0.9, [50, 80])).toBe(80); expect(grow(90, 0.9, [50, 80])).toBe(90);
    expect(grow(60, 0.6, [50, 80])).toBe(60); expect(grow(60, 0.2, [50, 80])).toBe(58); expect(grow(50, 0.2, [50, 80])).toBe(50);
  });
});
describe('thumb and fingers, and real music', () => {
  it('the tab, the two hands and the line agree', () => HANDS.forEach(x => {
    const ex = gymById(x.id), hands = handsOf(ex);
    for (let b = 0; b < 8; b++) {
      const t = ex.tab(b), all = [...new Set(t.thumb.concat(t.fingers).map(n => n.pos.toFixed(4)))].map(Number).sort((a, c) => a - c);
      expect(ex.pattern(b).map(p => +p.toFixed(4))).toEqual(all);
      expect(t.thumb.map(n => n.pos)).toEqual(hands.left); expect(t.fingers.map(n => n.pos)).toEqual(hands.right);
      t.thumb.concat(t.fingers).forEach(n => n.notes.forEach(([s, f]) => { expect(s >= 0 && s < 6 && f >= 0 && f <= 4).toBe(true); }));
      expect(Math.max(...t.thumb.flatMap(n => n.notes.map(q => q[0])))).toBeLessThan(Math.min(...t.fingers.flatMap(n => n.notes.map(q => q[0]))));
    }
    if (ex.poly) { expect(hands.right.length).toBe(ex.poly[0]); expect(hands.left.length).toBe(ex.poly[1]); expect(ex.beats).toBe(ex.poly[1]); }
    expect(tabNotes(ex.tab(0), [40, 45, 50, 55, 59, 64]).filter(n => n.thumb).every(n => n.midi < 55)).toBe(true);
  }));
  it('each groove is in the atlas and fills its bar; lines come on a bell, helped first', () => REAL.map(x => gymById(x.id)).forEach(ex => {
    const r = D.RHYTHMS.find(q => q.id === ex.groove); expect(r, ex.id).toBeTruthy(); expect(r.steps / ex.per, ex.id).toBe(ex.beats);
    expect(grooveBar(r, ex.per).every(q => q.pos < ex.beats)).toBe(true);
    ex.lines.forEach(l => { expect(l.at.every(p => p >= 0 && p < ex.beats)).toBe(true); });
    const T = testOf(ex); expect(T.bars).toBe(2 + 4 * (ex.lines.length + 1));
    expect(ex.pattern(0)).toEqual([]); expect(ex.pattern(2)).toEqual(ex.lines[0].at); expect(ex.cue(1)).toBe(true);
    expect([0, 1, 2, 3, 4, 5, 6].map(T.guided)).toEqual([true, true, true, true, false, false, true]);
    expect(pulseOf(ex, [])).toBe(3);
  }));
  it('ids are unique, and the merged exercises lead to the ones that have them', () => {
    expect(new Set(GYM.map(x => x.id)).size).toBe(GYM.length); expect(gymById('htrip').id).toBe('p34'); expect(gymById('q5over4').id).toBe('p54');
  });
  it('their results move with them', () => {
    const s = migrate({ schema: 17, settings: { gymBpm: { htrip: 90, p34: 60 }, favs: ['gym:htrip', 'gym:p34', 'tool:gym'] }, routines: [{ id: 'r', blocks: [{ type: 'gym', params: { ex: 'q5over4' } }] }],
      skills: { tuplets: { items: { htrip: { n: 4, c: 3, ema: 0.9, box: 3, due: 9, last: 5 }, p34: { n: 2, c: 1, ema: 0.4, box: 0, due: 1, last: 7 }, q5over4: { n: 1, c: 1, ema: 0.8, box: 1, due: 2, last: 3 } } } } }, 'd');
    expect(s.skills.tuplets.items).toEqual({ p34: { n: 6, c: 4, ema: 0.9, box: 3, due: 9, last: 7 }, p54: { n: 1, c: 1, ema: 0.8, box: 1, due: 2, last: 3 } });
    expect(s.settings.gymBpm).toEqual({ p34: 90 }); expect(s.settings.favs).toEqual(['gym:p34', 'tool:gym']); expect(s.routines[0].blocks[0].params.ex).toBe('p54');
  });
});
