import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { readScore } from '../src/score.js';
import { sectionsOf, LAYERS, spotsOf, choose, another, stageAfter, firstStage, whyOf, ideasIn, pickStaves, melodyStaff, chordOf } from '../src/study.js';
import { cleanStudy, mergeStudy, mergeStudies, newStudy } from '../src/studystate.js';
import { STARTERS, xmlOf } from '../src/studysource.js';
import { intervalHints, intervalWhy, chordHints, chordWhy, jobHints, jobWhy } from '../src/explain.js';
import { classes, chordsOf } from '../src/analysis.js';
import { intervalItems, chordItems, jobItems } from '../src/content/composing.js';

const file = id => new URL('../public/scores/' + id + '.musicxml', import.meta.url);
const songs = STARTERS.map(s => [s.id, readScore(readFileSync(file(s.id), 'utf8'))]);
const ITEMS = { intervals: intervalItems(), chords: chordItems(), jobs: jobItems() };

describe('guided score study', () => {
  it('has its starter songs, credited', () => {
    const lic = readFileSync(new URL('../public/scores/LICENSES.md', import.meta.url), 'utf8');
    STARTERS.forEach(s => { expect(existsSync(file(s.id))).toBe(true); expect(lic).toContain(s.id + '.musicxml'); });
  });
  it('cuts a score into passages that cover it once, the pickup with the first', () => {
    songs.forEach(([, s]) => { const x = sectionsOf(s); expect(x[0].from).toBe(0); expect(x[x.length - 1].to).toBe(s.bars.length); x.forEach((p, i) => { if (i) expect(p.from).toBe(x[i - 1].to); expect(p.to - p.from).toBeGreaterThanOrEqual(4); }); });
    expect(sectionsOf(songs[0][1])[0].name).toBe('Bars 1–8');
  });
  it('asks only what it can explain, each spot with its place in a quiz, in clean words', () => {
    const bare = [];
    songs.forEach(([id, s]) => sectionsOf(s).forEach(sec => {
      let n = 0;
      LAYERS.filter(l => !l.extra).forEach(l => {
        const all = spotsOf(s, sec, l.id), few = choose(all);
        expect(new Set(all.map(x => x.key)).size, id).toBe(all.length); expect(few.length).toBeLessThanOrEqual(4); n += few.length;
        few.forEach(x => {
          expect(ITEMS[l.id].some(i => i.id === x.item) || l.id !== 'jobs', x.item).toBe(true);
          const words = l.id === 'intervals' ? intervalHints(x.iv).concat(intervalWhy(x.iv)) : l.id === 'chords' ? chordHints(x.chord, classes(x.chord.tones.filter(Boolean))).concat(chordWhy(x.chord)) : jobHints(x.job, x.seg.sym).concat(jobWhy(x.job, x.seg.sym));
          const w = whyOf(s, sec, x);
          (w ? words.concat(w.ask, w.say) : words).forEach(t => expect(t, id + ' ' + x.key).not.toMatch(/undefined|null|NaN/));
          // a chord it asks about is one its own notes spell
          if (l.id === 'chords') expect(chordsOf(x.chord.tones.filter(Boolean)).some(c => c.sym === x.chord.sym), x.chord.sym).toBe(true);
        });
      });
      expect(n, id + ' ' + sec.name).toBeGreaterThanOrEqual(4);
      const ideas = ideasIn(s, sec); if (!ideas.length) bare.push(id + ' ' + sec.name); ideas.forEach(i => expect(i.text + i.try).not.toMatch(/undefined|null|NaN/));
    }));
    expect(bare).toEqual(['ich-grolle-nicht Bars 33–36']); // the piano's ending, the voice resting
  });
  it('mixes a chord tone in with the other note jobs, and finds another spot like a missed one', () => {
    const [, s] = songs[2], sec = sectionsOf(s)[0], all = spotsOf(s, sec, 'jobs'), few = choose(all);
    expect(few.some(x => x.kind === 'chord')).toBe(true); expect(few.some(x => x.kind === 'suspension')).toBe(true);
    const miss = few.find(x => x.kind === 'chord'), again = another(all, miss, few.map(x => x.key));
    expect(again.kind).toBe('chord'); expect(few.includes(again)).toBe(false);
  });
  it('helps less as you get them right, and more again after two misses running', () => {
    expect([1, 2, 3, 5].map(firstStage)).toEqual(['worked', 'joint', 'alone', 'alone']);
    let st = { stage: 'worked', miss: 0 };
    st = stageAfter(st, 'seen'); expect(st.stage).toBe('joint'); st = stageAfter(st, 'ok'); expect(st.stage).toBe('alone');
    st = stageAfter(st, 'missed'); expect(st).toEqual({ stage: 'alone', miss: 1 }); st = stageAfter(st, 'helped'); expect(st).toEqual({ stage: 'joint', miss: 0 });
  });
  it('studies only the staves picked, the melody the first of them', () => {
    const [, s] = songs[1]; expect(melodyStaff(s)).toBe(0);
    const p = pickStaves(s, [1, 2]); expect(melodyStaff(p)).toBe(1); expect(p.notes.every(n => n.staff > 0)).toBe(true);
  });
  it('gives a chord with its tones as written', () => {
    const [, s] = songs[2], x = spotsOf(s, sectionsOf(s)[0], 'chords')[0], c = chordOf(s, x.seg);
    expect(c.sym).toBe('C'); expect(c.tones.map(t => t.L)).toEqual([0, 2, 4]);
  });
  it('reads plain MusicXML files as they are', async () => {
    const xml = readFileSync(file('wiegenlied'), 'utf8');
    expect(await xmlOf('song.musicxml', new Blob([xml]))).toBe(xml);
  });
});

describe('what a study keeps', () => {
  const base = () => newStudy('s:x', { starter: 'x' }, 'X', 'Y');
  it('joins two devices: the later of each answer and note, every idea, and an idea taken off stays off', () => {
    const a = Object.assign(base(), { updatedAt: 10, done: { k: { ok: 0, h: 3, t: 1 }, m: { ok: 1, h: 0, t: 5 } }, words: { w: { x: 'first', t: 1 } }, ideas: [{ id: 'i', text: 't', try: 'y', where: 'w', t: 1, gone: 0 }], secs: { 0: 5 } });
    const b = Object.assign(base(), { updatedAt: 20, done: { k: { ok: 1, h: 0, t: 2 } }, words: { w: { x: 'second', t: 2 }, v: { x: 'more', t: 3 } }, ideas: [{ id: 'i', text: 't', try: 'y', where: 'w', t: 2, gone: 1 }], secs: { 1: 6 }, at: { sec: 1, layer: 'chords' } });
    for (const m of [mergeStudy(a, b), mergeStudy(b, a)]) { expect(m.done.k.ok).toBe(1); expect(m.done.m.ok).toBe(1); expect(m.words.w.x).toBe('second'); expect(m.words.v.x).toBe('more'); expect(m.ideas).toHaveLength(1); expect(m.ideas[0].gone).toBe(1); expect(m.secs).toEqual({ 0: 5, 1: 6 }); expect(m.at.sec).toBe(1); }
  });
  it('drops what makes no sense from another device', () => {
    expect(cleanStudy(null)).toBe(null); expect(cleanStudy({ id: 3 })).toBe(null);
    const s = cleanStudy({ id: 's:a', src: { starter: 'a' }, done: { x: 5, y: { ok: 1 } }, words: { z: 'no' }, ideas: 'no', staves: ['a'] });
    expect(s.done).toEqual({ y: { ok: 1, h: 0, t: 0 } }); expect(s.words).toEqual({}); expect(s.ideas).toEqual([]); expect(s.staves).toBe(null);
    expect(Object.keys(mergeStudies({ a: null }, { 's:a': s }))).toEqual(['s:a']);
  });
});
