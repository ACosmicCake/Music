import { describe, it, expect } from 'vitest';
import './env.js';
import { SHORT, SHORT_MAX, shortOf } from '../src/shortdesc.js';
import { readFileSync } from 'node:fs';

/* the tools and games on the Skills tab, read from its source (the page itself needs a browser) */
const src = readFileSync(new URL('../src/ui/skills.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('SKILL_PAGES = ['), src.indexOf('];', src.indexOf('SKILL_PAGES = [')));
const ids = block.split('\n').filter(l => /^\s+\['/.test(l)).flatMap(l => {
  const [tools, games] = [...l.matchAll(/\[([^[\]]*)\]/g)].map(m => m[1]);
  return [tools, games].flatMap(s => [...s.matchAll(/'([^']+)'/g)].map(m => m[1]));
});

describe('one line about each tool', () => {
  it('covers every tool and game on Skills', () => {
    expect(ids.length).toBeGreaterThan(35);
    expect(ids.filter(id => !SHORT[id])).toEqual([]);
  });
  it('fits one line', () => {
    Object.entries(SHORT).forEach(([id, t]) => { expect(t.length, id).toBeLessThanOrEqual(SHORT_MAX); expect(t, id).not.toMatch(/\.$/); });
  });
  it('falls back on the description', () => {
    expect(shortOf('new-tool', { desc: 'Long.' })).toBe('Long.');
    expect(shortOf('new-tool')).toBe('');
  });
});
