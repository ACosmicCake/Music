import './env.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import E from '../src/engine.js';
import Cur from '../src/curriculum.js';

/* The smart practice engine (src/curriculum.js): the FSRS-style memory model, how practice changes
   an item's stability, the daily cap on new material, and planning a session for the minutes you have. */

const T0 = new Date('2026-10-20T10:00:00').getTime();
const HOUR = 36e5, DAY = 864e5;
const at = t => vi.setSystemTime(t);
const item = id => E.state.cur.items[id];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(T0);
  E.resetAll();
});
afterEach(() => vi.useRealTimers());

describe('recall curve', () => {
  it('predicts 90% recall exactly when the elapsed days equal the stability', () => {
    const it = { s: 5, last: T0 };
    expect(Cur.recall(it, T0)).toBe(1);
    expect(Cur.recall(it, T0 + 5 * DAY)).toBeCloseTo(0.9);
    expect(Cur.recall(it, T0 + 50 * DAY)).toBeLessThan(0.5);
  });
  it('is 0 for something never practised', () => {
    expect(Cur.recall(undefined)).toBe(0);
  });
});

describe('review: how stability changes', () => {
  const id = 'rhythm:son32';
  it('a first practice sets the starting stability by how it went', () => {
    // the screen between blocks says when it would come back, before you answer
    expect(Cur.previewDays('warm:major')).toEqual({ again: 0, hard: 0, good: 1, easy: 3 });
    expect(E.state.cur.items['warm:major']).toBeUndefined();
    expect(Cur.review('warm:major', 'again').item.s).toBe(0.3);
    expect(Cur.review('warm:minpent', 'hard').item.s).toBe(0.5);
    expect(Cur.review('warm:aeolian', 'good').item.s).toBe(1);
    expect(Cur.review('warm:majpent', 'easy').item.s).toBe(3);
  });
  it('massed repetition within two hours barely helps', () => {
    Cur.review(id, 'good');
    at(T0 + HOUR);
    expect(Cur.review(id, 'easy').item.s).toBeCloseTo(1.05);
  });
  it('a good review later the same day helps a little, a hard one not at all', () => {
    Cur.review(id, 'good');
    at(T0 + 5 * HOUR);
    expect(Cur.review(id, 'good').item.s).toBeCloseTo(1.15);
    at(T0 + 10 * HOUR);
    expect(Cur.review(id, 'hard').item.s).toBeCloseTo(1.15);
  });
  it('a review at the due point grows stability most; waiting longer counts up to 1.5×', () => {
    Cur.review(id, 'easy');                 // s = 3
    at(T0 + 3 * DAY);
    expect(Cur.review(id, 'good').item.s).toBeCloseTo(3 * (1 + 1 * 1.5)); // f = 1
    const s = item(id).s;                   // 7.5
    at(T0 + 3 * DAY + 30 * DAY);
    expect(Cur.review(id, 'easy').item.s).toBeCloseTo(s * (1 + 1.5 * 2.5)); // f capped at 1.5
  });
  it('a lapse cuts stability to 30% (never below half a day) and counts the lapse', () => {
    Cur.review(id, 'easy');
    at(T0 + DAY);
    const r = Cur.review(id, 'again').item;
    expect(r.s).toBeCloseTo(0.9);
    expect(r.lapses).toBe(1);
    at(T0 + 2 * DAY);
    expect(Cur.review(id, 'again').item.s).toBe(0.5);
  });
  it('caps motor skills at 90 days and knowledge at a year', () => {
    Cur.review(id, 'easy'); item(id).s = 80;
    at(T0 + 120 * DAY);
    expect(Cur.review(id, 'easy').item.s).toBe(90);
    const les = 'lesson:' + Cur.catalog().find(x => x.kind === 'lesson').ref;
    Cur.review(les, 'easy'); item(les).s = 300;
    at(T0 + 120 * DAY + 400 * DAY);
    expect(Cur.review(les, 'easy').item.s).toBe(365);
  });
  it('remembers the tempo and the key it was last played in', () => {
    Cur.review('warm:major', 'good', { bpm: 92, key: 7 });
    expect(item('warm:major')).toMatchObject({ bpm: 92, keys: { 7: T0 } });
  });
});

describe('gradeFromScore', () => {
  it('turns a score from 0 to 1 into a grade', () => {
    expect([0.95, 0.9, 0.8, 0.72, 0.6, 0.5, 0.49, 0].map(Cur.gradeFromScore))
      .toEqual(['easy', 'easy', 'good', 'good', 'hard', 'hard', 'again', 'again']);
  });
});

describe('new material per day', () => {
  it('stops offering new motor items once the day\'s budget is used (gentle pace: one a day)', () => {
    Cur.setPrefs({ pace: 'gentle' });
    // introduce one item of every kind first, so no "first of its kind" starter is free
    ['warm:major', 'tech:altpick', 'rhythm:son32'].forEach(id => Cur.review(id, 'good'));
    at(T0 + 6 * HOUR);
    const r = Cur.choose('warm', Cur.context(), new Set(['warm:major']));
    expect(r === null || !r.isNew).toBe(true);
  });
  it('waits four hours after a new motor skill before the next one', () => {
    Cur.setPrefs({ pace: 'fast' });
    ['warm:major', 'tech:altpick'].forEach(id => Cur.review(id, 'good'));
    // yesterday's items, so only the four-hour rule can block
    E.state.cur.days = {};
    Object.values(E.state.cur.items).forEach(it => { it.last -= DAY; it.intro -= DAY; it.s = 30; }); // and not due
    Cur.review('rhythm:son32', 'good');
    at(T0 + 2 * HOUR);
    const ctx = Cur.context();
    expect(ctx.newMotorToday).toBe(1);
    const r = Cur.choose('tech', ctx, new Set());
    expect(r.isNew).toBeFalsy();
    expect(r.why).toMatch(/under 4 hours ago/);
  });
  it('brings something new from earlier today back after four hours as a same-day review', () => {
    Cur.review('warm:major', 'good');
    at(T0 + 5 * HOUR);
    const r = Cur.choose('warm', Cur.context());
    expect(r.item.id).toBe('warm:major');
    expect(r.tag).toBe('review');
    expect(r.why).toMatch(/Same-day review/);
  });
});

describe('planSession', () => {
  it('opens Sight-reading on a pinned setup, else the one read last, else a first one', () => {
    const read = () => { for (let k = 0; k < 12; k++) { const b = Cur.planSession(60).blocks.find(x => x.type === 'sightread'); if (b) return b.params.setup; } return null; };
    expect(read()).toBe('r:first');
    E.readWith('r:odd', 0.8, 60); expect(read()).toBe('r:odd');
    const mine = E.saveSetup({ name: 'Mine', cfg: {}, pin: true }); expect(read()).toBe(mine.id);
    E.deleteSetup(mine.id); expect(read()).toBe('r:odd');
  });
  const total = blocks => blocks.reduce((a, b) => a + b.minutes, 0);
  it('fills exactly the minutes asked for, for short and long sessions', () => {
    [10, 15, 20, 30, 45, 60, 90, 120].forEach(m => {
      E.resetAll();
      const { blocks } = Cur.planSession(m);
      expect(total(blocks), m + ' min').toBe(m);
      blocks.forEach(b => expect(b.minutes, m + ' min ' + b.type).toBeGreaterThanOrEqual(1));
    });
  });
  // The shortest On the go ride: two blocks of at least two minutes, not three (which made it 6 minutes).
  it('fits a 5-minute session in 5 minutes', () => {
    for (let i = 0; i < 20; i++) {
      const p = Cur.planSession(5).blocks;
      expect(total(p)).toBe(5);
      expect(p[0].type).toBe('scalewarm');
    }
  });
  it('starts with a scale warm-up', () => {
    expect(Cur.planSession(30).blocks[0].type).toBe('scalewarm');
  });
  it('adds two-minute hand breaks only in sessions of 45 minutes or more', () => {
    expect(Cur.planSession(40).blocks.filter(b => b.type === 'break')).toHaveLength(0);
    const long = Cur.planSession(90).blocks.filter(b => b.type === 'break');
    expect(long.length).toBeGreaterThan(0);
    long.forEach(b => expect(b.minutes).toBe(2));
  });
  it('knows about earlier sessions today', () => {
    const first = Cur.planSession(20);
    expect(first.ctx.sessionNo).toBe(1);
    E.startSession({ name: 'Smart', blocks: first.blocks });
    E.state.session.blocks.forEach(b => { b.done = true; });
    Cur.logSession(E.state.session, 20);
    E.endSession();
    at(T0 + 3 * HOUR);
    const ctx = Cur.planSession(20).ctx;
    expect(ctx.sessionNo).toBe(2);
    expect(ctx.minutesToday).toBe(20);
    expect(ctx.sinceLast).toBeCloseTo(3, 0);
  });
  it('gives a new player more first items in a longer session', () => {
    const fresh = m => { E.resetAll(); return Cur.planSession(m).blocks.filter(b => b.isNew && b.type !== 'lesson').length; };
    expect(fresh(10)).toBeLessThanOrEqual(2);
    expect(fresh(30)).toBe(3);
    expect(fresh(60)).toBe(4);
  });
  it('starts phrase lengths at one bar and opens longer ones as the short ones settle', () => {
    E.resetAll();
    const b = Cur.blockFor('phrases', null, 8);
    expect(b).toMatchObject({ type: 'phrases', cur: 'phrase:1', params: { len: '1', smart: true } });
    expect(Cur.blockFor('phrases', '4', 8)).toMatchObject({ cur: 'phrase:4', params: { len: '4' } });
    const names = Cur.catalog().filter(x => x.kind === 'phrase').sort((x, y) => x.tier - y.tier || x.order - y.order).map(x => x.ref);
    expect(names).toEqual(['1', '2', 'half', '4', '8', 'mix']);
  });
  it('never plans more than one new item in a session once the starters are in', () => {
    // a player with one item of every kind already learned yesterday
    Cur.setPrefs({ pace: 'fast' });
    ['warm', 'arp', 'tech', 'rhythm', 'tune', 'drill', 'phrase'].forEach(k => { const x = Cur.catalog().find(c => c.kind === k); if (x) Cur.review(x.id, 'good'); });
    E.state.cur.days = {};
    Object.values(E.state.cur.items).forEach(it => { it.last -= DAY; it.intro -= DAY; });
    const { blocks } = Cur.planSession(60);
    expect(blocks.filter(b => b.isNew).length).toBeLessThanOrEqual(1);
  });
});

describe('Library pieces in the plan', () => {
  const add = (title, status) => E.saveLibEntry({ title, status, files: [] }).id;
  it('puts a piece you are learning into a session, and leaves out the ones you only want to learn', () => {
    const want = add('Someday', 'want'), learning = add('Recuerdos', 'learning');
    const blocks = Cur.planSession(45).blocks;
    const pcs = blocks.filter(b => b.type === 'piece');
    expect(pcs).toHaveLength(1);
    expect(pcs[0].params.entry).toBe(learning);
    expect(pcs[0].cur).toBe('piece:' + learning);
    expect(Cur.catalog().some(x => x.ref === want)).toBe(false);
  });
  it('is not in short sessions', () => {
    add('Recuerdos', 'learning');
    expect(Cur.planSession(10).blocks.some(b => b.type === 'piece')).toBe(false);
  });
  it('brings a learned piece back only when it is due', () => {
    const id = add('Lágrima', 'learned');
    expect(Cur.planSession(45).blocks.some(b => b.type === 'piece')).toBe(false);
    Cur.review('piece:' + id, 'good'); // stability 1 day
    at(T0 + 3 * DAY);
    const b = Cur.planSession(45).blocks.find(x => x.type === 'piece');
    expect(b && b.params.entry).toBe(id);
    expect(b.reason).toMatch(/Review/);
  });
  it('forgets a deleted piece', () => {
    const id = add('Gone', 'learning');
    Cur.review('piece:' + id, 'good');
    E.deleteLibEntry(id);
    expect(Cur.catalog().some(x => x.ref === id)).toBe(false);
    expect(Cur.upcoming().some(x => x.id === 'piece:' + id)).toBe(false);
    expect(Cur.planSession(45).blocks.some(b => b.type === 'piece')).toBe(false);
  });
  it('does not count against the daily cap on new material', () => {
    const id = add('Recuerdos', 'learning');
    const before = Cur.context().newMotorToday;
    Cur.review('piece:' + id, 'good');
    expect(Cur.context().newMotorToday).toBe(before);
    expect(Cur.context().practisedToday('piece:' + id)).toBe(1);
  });
});

describe('favourite players', () => {
  it('bring their drills and tunes in first', () => {
    Cur.setPrefs({ styles: ['jazz'], players: [] });
    const plain = Cur.choose('tune', Cur.context());
    expect(plain.item.players || []).not.toContain('sunra');
    Cur.setPrefs({ styles: ['jazz'], players: ['sunra'] });
    expect(Cur.choose('tune', Cur.context()).item.id).toBe('tune:sunravamp');
    Cur.setPrefs({ styles: [], players: ['monk'] });
    expect(Cur.choose('tune', Cur.context()).item.players).toContain('monk');
  });

describe('arpeggios in the plan', () => {
  it('lists every arpeggio and plans one in a session of 15 minutes or more, with its key, pattern and tempo', () => {
    expect(Cur.catalog().filter(x => x.kind === 'arp').length).toBe(18);
    const { blocks } = Cur.planSession(30);
    const b = blocks.find(x => x.type === 'arpwarm');
    expect(b).toBeTruthy();
    expect(b.cur).toMatch(/^arp:/);
    expect(b.params).toMatchObject({ chord: b.cur.slice(4), smart: true });
    expect(b.params.root).toBeGreaterThanOrEqual(0);
    expect(b.params.bpm).toBeGreaterThan(0);
    // the warm-ups come first: the scale, then the arpeggio
    expect(blocks[0].type).toBe('scalewarm');
    expect(blocks[1].type).toBe('arpwarm');
  });
  it('puts an arpeggio due for review in place of the scale in a short session', () => {
    const a = Cur.catalog().find(x => x.kind === 'arp'), w = Cur.catalog().find(x => x.kind === 'warm');
    Cur.review(a.id, 'good'); Cur.review(w.id, 'good');
    E.state.cur.days = {};
    item(a.id).last -= 10 * DAY;
    const { blocks } = Cur.planSession(10);
    expect(blocks.some(x => x.type === 'arpwarm' && x.cur === a.id)).toBe(true);
    expect(blocks.some(x => x.type === 'scalewarm')).toBe(false);
  });
});

});

describe('favourites in the plan', () => {
  const favBlocks = blocks => blocks.filter(b => b.fav);
  const drill = () => Cur.catalog().find(x => x.kind === 'drill');
  it('mixes one favourite into a session of 10 minutes or more, two from 45, none without stars', () => {
    expect(favBlocks(Cur.planSession(30).blocks)).toHaveLength(0);
    E.setSetting('favs', ['gym:tup3', 'tool:intervals', 'tool:tower']);
    E.setSetting('favDrills', [drill().ref]);
    expect(favBlocks(Cur.planSession(5).blocks)).toHaveLength(0);
    expect(favBlocks(Cur.planSession(15).blocks).length).toBeGreaterThanOrEqual(1);
    expect(favBlocks(Cur.planSession(60).blocks).length).toBeGreaterThanOrEqual(2);
  });
  it('opens each kind of favourite as the right block', () => {
    E.setSetting('favs', ['gym:tup3', 'tool:tower', 'tool:degrees']);
    E.setSetting('favDrills', [drill().ref]);
    const seen = {};
    for (let i = 0; i < 40; i++) favBlocks(Cur.planSession(60).blocks).forEach(b => { seen[b.fav] = b; });
    expect(seen['gym:tup3']).toMatchObject({ type: 'gym', params: { ex: 'tup3' } });
    expect(seen['tool:tower']).toMatchObject({ type: 'intervals', tool: 'tower', title: 'The Tower' });
    expect(seen['tool:degrees']).toMatchObject({ type: 'degrees' });
    expect(seen['drill:' + drill().ref]).toMatchObject({ type: 'drill', cur: 'drill:' + drill().ref, params: { drill: drill().ref } });
    Object.values(seen).forEach(b => expect(b.reason).toMatch(/favourite/));
  });
  it('keeps due reviews ahead of favourites in a short session', () => {
    // two items of each core kind learned long ago, all well overdue
    ['tech', 'rhythm', 'tune'].forEach(k => Cur.catalog().filter(c => c.kind === k).slice(0, 2).forEach(x => Cur.review(x.id, 'good')));
    E.state.cur.days = {};
    Object.values(E.state.cur.items).forEach(it => { it.last -= 10 * DAY; it.intro -= 10 * DAY; });
    E.setSetting('favs', ['tool:fretboard']);
    const blocks = Cur.planSession(15).blocks;
    expect(blocks.some(b => b.fav)).toBe(false);
    // the slots after the warm-up go to reviews and new material
    blocks.slice(1).forEach(b => expect(b.reason).toMatch(/^(Review|New)/));
    expect(blocks.some(b => b.reason.startsWith('Review'))).toBe(true);
  });
  it('rotates: the favourite played in the last session waits for the others', () => {
    E.setSetting('favs', ['tool:intervals', 'tool:degrees']);
    const first = Cur.planSession(20);
    const f1 = favBlocks(first.blocks)[0].fav;
    E.startSession({ name: 'Smart', blocks: first.blocks });
    E.state.session.blocks.forEach(b => { b.done = true; });
    Cur.logSession(E.state.session, 20);
    E.endSession();
    at(T0 + 3 * HOUR);
    for (let i = 0; i < 10; i++) {
      const f2 = favBlocks(Cur.planSession(20).blocks).map(b => b.fav);
      expect(f2).not.toContain(f1);
    }
  });
  it('a starred drill never practised does not use up the day’s new material', () => {
    E.setSetting('favDrills', [drill().ref]);
    Cur.review(drill().id, 'good');
    expect(Cur.context().newMotorToday).toBe(0);
  });
  it('puts a favourite first among the items kept fresh', () => {
    const techs = Cur.catalog().filter(c => c.kind === 'tech').slice(0, 3);
    techs.forEach(x => Cur.review(x.id, 'easy'));   // stability 3 days: not due tomorrow
    E.state.cur.days = {};
    at(T0 + DAY);
    E.setSetting('favs', ['tech:' + techs[2].ref]);
    const r = Cur.choose('tech', Cur.context(), new Set(), { newTaken: true });
    expect(r.item.id).toBe(techs[2].id);
    expect(r.why).toMatch(/favourites/);
  });
  it('offers a favourite when swapping a block', () => {
    E.setSetting('favs', ['gym:tup3']);
    const alts = Cur.alternatives({ type: 'fretboard', minutes: 8 });
    expect(alts.some(a => a.block.fav === 'gym:tup3' && a.title.includes('★'))).toBe(true);
  });
  it('skips favourites that no longer exist', () => {
    E.setSetting('favs', ['gym:nope', 'tool:nope', 'tech:nope', 'bogus']);
    E.setSetting('favDrills', ['nope']);
    expect(favBlocks(Cur.planSession(60).blocks)).toHaveLength(0);
  });
});

describe('arpeggio changes in the plan', () => {
  it('has an item per progression, easiest first, with a key, a tempo and bars', () => {
    const it0 = Cur.catalog().filter(x => x.kind === 'changes');
    expect(it0.length).toBeGreaterThan(8);
    const d = Cur.changeDetails(it0[0]);
    expect(d).toMatchObject({ prog: it0[0].ref, bars: 2, bpm: 60, smart: true });
  });
  it('comes back in another key, and at the tempo it was left at', () => {
    const it0 = Cur.catalog().find(x => x.kind === 'changes'), k = Cur.changeDetails(it0).key;
    Cur.review(it0.id, 'good', { bpm: 72, key: k });
    const d = Cur.changeDetails(it0);
    expect(d.bpm).toBe(72); expect(d.key).not.toBe(k);
  });
});

describe('a tempo per variation', () => {
  it('raises only the variation played, and keeps the best of all for the exercise', () => {
    E.setTechBpm('altpick', 80, 0); E.setTechBpm('altpick', 60, 2);
    E.techResult('altpick', true, 0);
    expect(E.techVar('altpick', 0)).toMatchObject({ bpm: 84, best: 80 });
    expect(E.techVar('altpick', 2)).toMatchObject({ bpm: 60, best: 0 });
    expect(E.techState('altpick').best).toBe(80);
  });
});

describe('the other trainers', () => {
  const TYPES = ['callresp', 'finish', 'singplay', 'rhythmid', 'rhythmdict', 'clock', 'notenames', 'chartread', 'spot', 'nearby', 'spell', 'theoryquiz', 'ivnames', 'chordread', 'notejob', 'numeral', 'lines', 'motif', 'phrasemap', 'nokey'];
  const inPlan = m => Cur.planSession(m).blocks.filter(b => TYPES.includes(b.type));
  it('leaves a short session alone and brings one into a longer one, with a reason', () => {
    for (let i = 0; i < 20; i++) expect(inPlan(8)).toHaveLength(0);
    const runs = Array.from({ length: 20 }, () => inPlan(30));
    expect(runs.filter(x => x.length).length).toBeGreaterThan(14);
    runs.flat().forEach(b => expect(b.reason).toMatch(/mastered/));
  });
  it('goes round them rather than giving the same one', () => {
    expect(new Set(Array.from({ length: 40 }, () => inPlan(45).map(b => b.type)).flat()).size).toBeGreaterThan(4);
  });
  it('waits for the skill a trainer builds on, and for lesson questions that are due', () => {
    const got = new Set(Array.from({ length: 200 }, () => Cur.trainerPick().k));
    ['chordread', 'nokey', 'nearby', 'finish', 'theory'].forEach(k => expect(got.has(k), k).toBe(false));
  });
  it('never puts two blocks of one kind of trainer in a session', () => {
    for (let i = 0; i < 40; i++) { const t = inPlan(60).map(b => b.type); expect(new Set(t).size).toBe(t.length); }
  });
});
