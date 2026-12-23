import { describe, it, expect } from 'vitest';
import './env.js';
import E from '../src/engine.js';
import { keptBpm, keepBpmOf } from '../src/ui/kepttempo.js';

describe('the tempo a tune was left at', () => {
  it('comes back, within its range, and is forgotten at its own tempo', () => {
    expect(keptBpm('tuneBpm', 'autumn', 140, 40, 300)).toBe(140);
    keepBpmOf('tuneBpm', 'autumn', 90, 140);
    expect(keptBpm('tuneBpm', 'autumn', 140, 40, 300)).toBe(90);
    expect(keptBpm('tuneBpm', 'autumn', 140, 100, 300)).toBe(100);
    expect(keptBpm('tuneBpm', 'blues', 120, 40, 300)).toBe(120);
    keepBpmOf('tuneBpm', 'autumn', 140, 140);
    expect(E.state.settings.tuneBpm).toEqual({});
  });
  it('ignores a broken value from another device', () => {
    E.state.settings.rhythmBpm = { son32: 'x' };
    expect(keptBpm('rhythmBpm', 'son32', 90, 40, 200)).toBe(90);
  });
});
