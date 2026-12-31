import './env.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import D from '../src/data.js';
import E from '../src/engine.js';
import Cur from '../src/curriculum.js';
import Coach from '../src/rhythmcoach.js';
import { GYM } from '../src/content/gym.js';
import { GROUPS, markOf, withMark, groupOf, keyOfBlock } from '../src/rhythmmarks.js';
import { paramsFor, blockDef } from '../src/routines.js';

const DAY = 86400000, NOW = new Date('2026-12-31T10:00:00').getTime();
const groups = p => p.blocks.map(b => groupOf(b.key));
const only = (...keys) => Object.fromEntries(Object.keys(GROUPS).map(g => ['g:' + g, -1]).concat(keys.map(k => [k, 0])));
const played = (id, ema, daysAgo, dueIn) => { E.skillState('tuplets').items[id] = { n: 5, c: 4, ema, box: 3, due: Date.now() + dueIn * DAY, last: Date.now() - daysAgo * DAY }; };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); E.resetAll(); });
afterEach(() => vi.useRealTimers());

describe('More and Never', () => {
  it('takes the closest mark: the exercise, its style, its group', () => {
    const m = { 'g:dalcroze': -1, 'gym:dz-canon1': 0, 'g:world': -1, 's:cuba': 1, 'rhythm:son32': -1 };
    expect(markOf(m, 'gym:dz-hop1')).toBe(-1);
    expect(markOf(m, 'gym:dz-canon1')).toBe(0);
    expect(markOf(m, 'rhythm:son32')).toBe(-1);
    expect(markOf(m, 'rhythm:' + D.RHYTHMS.find(r => r.region === 'cuba' && r.id !== 'son32').id)).toBe(1);
    expect(markOf(m, 'rhythm:' + D.RHYTHMS.find(r => r.region === 'jazz').id)).toBe(-1);
    expect(markOf(m, 'tune:autumn')).toBe(0);
    expect(markOf(undefined, 'gym:p32')).toBe(0);
  });
  it('keeps only marks that differ from what the group says', () => {
    let m = withMark({}, 'gym:p32', -1); expect(m).toEqual({ 'gym:p32': -1 });
    m = withMark(m, 'gym:p32', 0); expect(m).toEqual({});
    m = withMark({ 'g:poly': -1 }, 'gym:p32', 0); expect(m['gym:p32']).toBe(0);
  });
  it('knows every exercise’s group', () => Coach.pool().forEach(x => expect(GROUPS[groupOf(x.key)], x.key).toBeTruthy()));
});

describe('the plan', () => {
  it('fills the time, once each, with a reason, and nothing side by side from one group', () => {
    for (let k = 0; k < 40; k++) for (const min of [5, 10, 15, 20, 30]) {
      const p = Coach.plan(min), g = groups(p);
      expect(p.minutes).toBe(min); expect(p.short).toBe(false);
      expect(new Set(p.blocks.map(b => b.key)).size).toBe(p.blocks.length);
      p.blocks.forEach(b => { expect(b.reason).toBeTruthy(); expect(blockDef(b.type).unknown).toBeFalsy(); expect(keyOfBlock(b)).toBe(b.key); });
      g.forEach((x, i) => { if (i) expect(x).not.toBe(g[i - 1]); });
    }
  });
  it('starts someone new on the easiest things', () => {
    for (let k = 0; k < 20; k++) Coach.plan(20).blocks.forEach(b => { const x = Coach.pool().find(y => y.key === b.key); expect(x.tier).toBeLessThanOrEqual(x.level); });
  });
  it('never picks what is marked Never, and says when too little is left', () => {
    E.setSetting('rhythmMarks', only('gym:tup3', 'gym:p32'));
    const p = Coach.plan(30);
    expect(p.blocks.map(b => b.key).sort()).toEqual(['gym:p32', 'gym:tup3']);
    expect(p).toMatchObject({ minutes: 20, short: true });
    E.setSetting('rhythmMarks', only());
    expect(Coach.plan(15)).toMatchObject({ blocks: [], minutes: 0, short: true });
  });
  it('puts what is due first, then the weakest, and lets in one new thing in a short session', () => {
    GYM.filter(x => x.tier === 1).forEach(x => played(x.id, 0.9, 2, 5));
    played('tup3', 0.9, 9, -2); played('p32', 0.4, 2, 5);
    for (let k = 0; k < 20; k++) {
      const p = Coach.plan(15), keys = p.blocks.map(b => b.key);
      expect(keys).toContain('gym:tup3'); expect(keys).toContain('gym:p32');
      expect(p.blocks.filter(b => b.isNew)).toHaveLength(1);
      expect(p.blocks.find(b => b.key === 'gym:tup3').reason).toMatch(/^Due: last played 9 days ago, 90%/);
      expect(p.blocks.find(b => b.key === 'gym:p32').reason).toMatch(/weakest: 40%/);
    }
  });
  it('leaves out what was just played while there is anything else', () => {
    played('tup3', 0.3, 0.01, -0.001);
    for (let k = 0; k < 20; k++) expect(Coach.plan(20).blocks.map(b => b.key)).not.toContain('gym:tup3');
  });
  it('brings More into every session, whatever its level, and Only leaves nothing else', () => {
    E.setSetting('rhythmMarks', { 'gym:p54': 1 });
    for (let k = 0; k < 20; k++) expect(Coach.plan(10).blocks.map(b => b.key)).toContain('gym:p54');
    E.setSetting('rhythmOnly', true);
    expect(Coach.plan(10).blocks.map(b => b.key)).toEqual(['gym:p54']);
  });
  it('leaves out thumb and fingers without a guitar', () => {
    E.setSetting('rhythmMarks', { 'g:guitar': 1 }); E.setSetting('rhythmNoGuitar', true);
    for (let k = 0; k < 10; k++) expect(groups(Coach.plan(30))).not.toContain('guitar');
  });
  it('swaps for something not in the list', () => {
    const p = Coach.plan(20);
    p.blocks.forEach(b => { const n = Coach.another(p.blocks, b); expect(p.blocks.map(x => x.key)).not.toContain(n.key); expect(n.minutes).toBe(b.minutes); });
  });
  it('goes on until stopped, and round again when all of it was played', () => {
    E.setSetting('rhythmMarks', only('gym:tup3', 'gym:p32', 'tool:clock'));
    const blocks = [];
    for (let k = 0; k < 9; k++) blocks.push(Coach.nextOne(blocks));
    blocks.forEach((b, i) => { if (i) expect(b.key).not.toBe(blocks[i - 1].key); });
    expect(new Set(blocks.map(b => b.key)).size).toBe(3);
  });
});

describe('levels by group', () => {
  it('opens a group’s next level by that group alone, without waiting for what is marked Never', () => {
    expect(Coach.gymLevel('grid16')).toBe(1);
    GYM.filter(x => x.cat === 'grid16' && x.tier === 1).forEach(x => played(x.id, 0.9, 1, 3));
    expect(Coach.gymLevel('grid16')).toBe(2); expect(Coach.gymLevel('dalcroze')).toBe(1);
    GYM.filter(x => x.cat === 'grid16' && x.tier === 2).forEach(x => E.setSetting('rhythmMarks', withMark(Coach.marks(), 'gym:' + x.id, -1)));
    expect(Coach.gymLevel('grid16')).toBe(3);
  });
});

describe('the rest of the app', () => {
  it('keeps what is marked Never out of smart sessions and what is due', () => {
    Cur.review('rhythm:son32', 'good'); vi.setSystemTime(NOW + 10 * DAY);
    expect(Cur.dueAt().map(x => x.id)).toContain('rhythm:son32');
    E.setSetting('rhythmMarks', only());
    expect(Cur.dueAt().map(x => x.id)).not.toContain('rhythm:son32');
    for (let k = 0; k < 15; k++) Cur.planSession(60).blocks.forEach(b => expect(['rhythms', 'gym', 'rhythmid', 'rhythmdict', 'clock']).not.toContain(b.type));
  });
  it('still plays a gym block of your own when the gym is marked Never, and picks by the marks otherwise', () => {
    E.setSetting('rhythmMarks', only()); expect(paramsFor({ type: 'gym', settings: {} })).toEqual({ auto: true });
    E.setSetting('rhythmMarks', only('g:echo')); expect(paramsFor({ type: 'gym', settings: {} }).ex).toMatch(/^echo/);
  });
  it('says how a gym exercise went and when it comes back, from the app or from you', () => {
    const b = { key: 'gym:tup3', type: 'gym', params: { ex: 'tup3' } };
    expect(Coach.resultOf(b)).toEqual({ score: null, back: null });
    Coach.rateGym(b.key, 'good'); b.rated = 'good';
    expect(E.skillState('tuplets').items.tup3).toMatchObject({ n: 1, c: 1 });
    expect(Coach.resultOf(b).back).toBeGreaterThan(Date.now());
    expect(E.previewBack('tuplets', 'tup3', true)).toBe(1); expect(E.previewBack('tuplets', 'tup3', false)).toBe(0);
  });
});
