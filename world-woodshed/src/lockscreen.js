/* World Woodshed — sound with the screen locked, on an iPhone or iPad (test/lockscreen.test.js).
   Web Audio plays on out of sight there when the page's audio session is 'playback' (src/audio.js). iOS still puts
   a page to sleep when it seems to have gone quiet, as in a rhythm's solo break or between slow clicks, so while
   something plays a silent recording loops beside it. That also puts what is playing, with a stop, on the lock
   screen. Nowhere else: other browsers don't need it, and the Android app has its own notification (src/native.js). */
const nav = () => (typeof navigator !== 'undefined' ? navigator : {});
// an iPad says it is a Mac, but one with a touch screen
export const isIOS = (n = nav()) => /iPhone|iPad|iPod/.test(n.userAgent || '') || (/Macintosh/.test(n.userAgent || '') && n.maxTouchPoints > 1);

/* a silent looping <audio>: it keeps a media session alive, so the lock screen and headphone buttons reach us */
export function silentAudio(secs = 1) {
  const sr = 8000, n = sr * secs, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  const a = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
  a.loop = true; a.volume = 0.01;
  return a;
}

const ACTIONS = ['pause', 'stop'];
let silent = null, wanted = false, off = null, mine = null;
const begin = () => { if (wanted && silent && silent.paused) { const p = silent.play(); if (p && p.catch) p.catch(() => {}); } }; // refused outside a tap: the next one tries again
/* on: something started that plays until stopped; stop: what the lock screen's button does */
export function lockScreenSound(on, title, stop) {
  if (!isIOS()) return;
  clearTimeout(off); off = null;
  const ms = nav().mediaSession;
  if (on) {
    wanted = true;
    if (!silent) {
      silent = silentAudio(10);
      ['touchend', 'click'].forEach(t => document.addEventListener(t, begin, { capture: true, passive: true }));
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') begin(); });
    }
    begin();
    // Transcribe and hands-free practice put their own title and buttons there
    if (ms && (!ms.metadata || ms.metadata === mine)) {
      try {
        ms.metadata = new MediaMetadata({ title, artist: 'World Woodshed' });
        mine = ms.metadata;
        ACTIONS.forEach(a => ms.setActionHandler(a, stop));
      } catch (e) { /* not supported */ }
    }
    return;
  }
  // a tool that changes tempo stops its loop and starts it again at once
  off = setTimeout(() => {
    off = null; wanted = false;
    if (silent) silent.pause();
    if (mine && ms) {
      if (ms.metadata === mine) { ms.metadata = null; ACTIONS.forEach(a => { try { ms.setActionHandler(a, null); } catch (e) { /* ignore */ } }); }
      mine = null;
    }
  }, 1500);
}
