import { describe, it, expect, vi } from 'vitest';
import { isIOS, lockScreenSound } from '../src/lockscreen.js';

describe('sound on an iPhone’s lock screen', () => {
  it('knows an iPhone and an iPad, and no other', () => {
    expect(isIOS({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' })).toBe(true);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 })).toBe(true);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 })).toBe(false);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(false);
  });
  it('loops silence while something plays, and names it with a Stop', () => {
    vi.useFakeTimers();
    const made = [], acts = {}, stop = vi.fn();
    const ms = { metadata: null, setActionHandler: (a, fn) => { acts[a] = fn; } };
    vi.stubGlobal('navigator', { userAgent: 'iPhone', mediaSession: ms });
    vi.stubGlobal('document', { addEventListener() {} });
    vi.stubGlobal('MediaMetadata', class { constructor(o) { Object.assign(this, o); } });
    vi.stubGlobal('Audio', class { constructor() { this.paused = true; made.push(this); } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } });
    lockScreenSound(true, 'Click at 90', stop);
    expect(made[0].paused).toBe(false); expect(made[0].loop).toBe(true);
    expect(ms.metadata.title).toBe('Click at 90');
    acts.pause(); expect(stop).toHaveBeenCalled();
    // a change of tempo stops and starts at once: nothing is taken down
    lockScreenSound(false); lockScreenSound(true, 'Click at 95', stop); vi.advanceTimersByTime(3000);
    expect(made[0].paused).toBe(false); expect(ms.metadata.title).toBe('Click at 95');
    lockScreenSound(false); vi.advanceTimersByTime(3000);
    expect(made[0].paused).toBe(true); expect(ms.metadata).toBe(null); expect(acts.pause).toBe(null);
    // Transcribe's own title stays
    ms.metadata = { title: 'A song' };
    lockScreenSound(true, 'Transcribe', stop); expect(ms.metadata.title).toBe('A song');
    lockScreenSound(false); vi.advanceTimersByTime(3000); expect(ms.metadata.title).toBe('A song');
    vi.useRealTimers(); vi.unstubAllGlobals();
  });
});
