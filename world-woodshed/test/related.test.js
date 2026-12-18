import { describe, it, expect } from 'vitest';
import { RELATED, relatedFor } from '../src/related.js';
import LESSONS from '../src/content/lessons.js';

describe('Related strip', () => {
  it('never lists a tool beside itself or twice', () => {
    Object.entries(RELATED).forEach(([id, list]) => {
      expect(list, id).not.toContain(id);
      expect(new Set(list).size, id).toBe(list.length);
    });
  });
  it('leaves out tools this build does not have', () => {
    const r = relatedFor('intervals', { has: t => t !== 'tower' });
    expect(r.map(x => x.id)).toEqual(['degrees', 'dictation']);
  });
  it('adds the lessons that send you to the tool, those not done first', () => {
    const lessons = [{ id: 'a', practice: [{ tool: 'drone' }] }, { id: 'b', practice: [{ tool: 'drone' }] }, { id: 'c', practice: [{ tool: 'tuner' }] }];
    const r = relatedFor('drone', { lessons, done: id => id === 'a' });
    expect(r.filter(x => x.kind === 'lesson').map(x => x.id)).toEqual(['b', 'a']);
  });
  it('finds lessons for the course content', () => {
    const r = relatedFor('explorer', { lessons: LESSONS });
    expect(r.some(x => x.kind === 'lesson')).toBe(true);
  });
});
