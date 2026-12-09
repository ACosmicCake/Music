import { describe, it, expect } from 'vitest';
import { remindersOf, tick, SHOW_SECS, DEFAULTS } from '../src/reminders.js';

describe('reminders', () => {
  it('cleans saved values', () => {
    expect(remindersOf(null)).toEqual(DEFAULTS);
    expect(remindersOf({ sing: false, posture: 'x', every: 7 })).toEqual({ sing: false, posture: true, every: 5 });
    expect(remindersOf({ every: 10 }).every).toBe(10);
  });
  it('nudges every n minutes for a while, then goes back to the sing line', () => {
    const r = { sing: true, posture: true, every: 2 };
    let c = { sec: 0, left: 0 }, show;
    for (let i = 0; i < 119; i++) ({ c, show } = tick(c, r));
    expect(show).toBe('sing');
    ({ c, show } = tick(c, r));
    expect(show).toBe('posture');
    for (let i = 0; i < SHOW_SECS - 1; i++) ({ c, show } = tick(c, r));
    expect(show).toBe('posture');
    ({ c, show } = tick(c, r));
    expect(show).toBe('sing');
  });
  it('hides when both are off, and posture off stops the count', () => {
    let { c, show } = tick({ sec: 100, left: 3 }, { sing: false, posture: false, every: 5 });
    expect(show).toBe(null); expect(c).toEqual({ sec: 0, left: 0 });
    ({ show } = tick({ sec: 299, left: 0 }, { sing: false, posture: true, every: 5 }));
    expect(show).toBe('posture');
  });
});
