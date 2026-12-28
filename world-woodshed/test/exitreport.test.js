import { describe, it, expect } from 'vitest';
import { report, headline, details, importanceText } from '../src/exitreport.js';

const now = Date.UTC(2026, 11, 28, 12);
const ago = m => now - m * 60000;

describe('why the app last closed', () => {
  it('shows crashes and closes while on screen or playing, not a cached app ended in the background', () => {
    const data = { exits: [
      { t: ago(5), reason: 4, importance: 100, why: 'crash', status: 0 },
      { t: ago(10), reason: 3, importance: 125, status: 0 },
      { t: ago(20), reason: 13, importance: 400, status: 0 }, // ordinary: cached in the background
      { t: ago(30), reason: 10, importance: 100, status: 0 }, // swiped away by the player
      { t: ago(40), reason: 6, importance: 400, status: 0, trace: 'main thread stuck' }
    ], notes: '' };
    const r = report(data, ago(60), now);
    expect(r.exits.map(x => x.reason)).toEqual([4, 3, 6]);
    expect(r.newest).toBe(ago(5));
    expect(details(r)).toContain('main thread stuck');
  });
  it('shows nothing it has shown before, and looks back a week the first time', () => {
    const data = { exits: [{ t: ago(5), reason: 4, importance: 100 }, { t: now - 8 * 864e5, reason: 4, importance: 100 }], notes: '' };
    expect(report(data, ago(5), now).exits).toEqual([]);
    expect(report(data, null, now).exits.length).toBe(1);
  });
  it('reads the app\'s own notes, a Java crash\'s stack over several lines included', () => {
    const notes = ago(90) + ' old note\n' + ago(2) + ' Java crash on main: java.lang.IllegalStateException\n\tat x.y(Z.java:1)\n';
    const r = report({ exits: [], notes }, ago(60), now);
    expect(r.notes.map(n => n.text)).toEqual(['Java crash on main: java.lang.IllegalStateException\n\tat x.y(Z.java:1)']);
    expect(r.newest).toBe(ago(2));
  });
  it('says it plainly', () => {
    expect(headline({ t: ago(1), reason: 3, importance: 125 }, () => '4:10')).toBe('The app was closed for lack of memory at 4:10, while it was playing in the background.');
    expect(importanceText(400)).toBe('in the background');
  });
});
