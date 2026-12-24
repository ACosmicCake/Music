import { describe, it, expect } from 'vitest';
import { miniScale, viewportTag, MINI_W } from '../src/ui/fit.js';

describe('fitting the mini layout to a 3-inch screen', () => {
  it('lays the Jelly Star out at the width the layout is drawn for, whatever its display size', () => {
    for (const across of [320, 350, 360, 384]) {
      const z = miniScale(across, 480 / across);
      expect(across / z).toBeCloseTo(MINI_W, 0);
    }
    expect(miniScale(240, 2)).toBe(1);
  });
  it('leaves other phones and desktop windows alone', () => {
    expect(miniScale(360, 3)).toBe(1);
    expect(miniScale(360, 2)).toBe(1);
    expect(miniScale(390, 3)).toBe(1);
    expect(miniScale(320, 2)).toBe(1);
    expect(miniScale(400, 1)).toBe(1);
    expect(miniScale(0, 2)).toBe(1);
  });
  it('never forbids zooming, which would make Android ignore the scale', () => {
    expect(viewportTag(1.458)).toContain('initial-scale=1.458');
    expect(viewportTag(1.458)).not.toContain('user-scalable');
    expect(viewportTag(1)).toContain('width=device-width');
  });
});
