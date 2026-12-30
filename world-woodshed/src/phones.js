/* World Woodshed — Bluetooth earphones: how late their sound arrives, for this device (settings.phones).
   Plain functions (test/phones.test.js). The sound itself can't be hurried, so everything that has to go with it
   waits for it instead: src/audio.js counts the delay into heard() and latency() (A.setPhones, set in src/main.js),
   which moves the cursors, the lights and the time a tap is judged at, and src/listen.js into the mic's.
   phones: { on, ms, sure }: ms is what the browser doesn't already know about, sure once measured or set by hand. */
export const PHONES_MAX = 600, PHONES_USUAL = 200, STEP = 10;
export const clampMs = ms => Math.max(0, Math.min(PHONES_MAX, Math.round(+ms || 0)));
export function phonesOf(settings) {
  const p = (settings && settings.phones) || {};
  return { on: p.on === true, ms: Number.isFinite(p.ms) ? clampMs(p.ms) : null, sure: p.sure === true };
}
/* seconds the earphones add, 0 when they are off */
export const phonesDelay = settings => { const p = phonesOf(settings); return p.on ? (p.ms || 0) / 1000 : 0; };
/* Seconds taken off a tap for the device's own delay (Tap calibration). With the earphones on their delay was measured
   with taps too, so it holds the screen's already and nothing more comes off. */
export const tapLag = settings => (phonesOf(settings).on ? 0 : ((settings && settings.latencyMs) || 0) / 1000);
/* Where to start before measuring: an old tap calibration too long for a screen alone was made on earphones;
   otherwise the usual Bluetooth delay less what the browser reports (reported, seconds). */
export function firstGuess(settings, reported = 0) {
  const old = (settings && settings.latencyMs) || 0;
  return old >= 100 ? clampMs(old) : clampMs(PHONES_USUAL - reported * 1000);
}
/* The delay from tapping along: clicks and taps on the audio clock (s), beat the time between clicks. A late sound only
   makes taps late, so each click looks from a little before it to nearly the next one, further than a nearest-tap
   match could tell. → { ms, n } or { error: 'few' | 'uneven' } */
export function measure(clicks, taps, beat) {
  const early = Math.min(0.12, beat * 0.2), offs = [];
  clicks.forEach(c => { const d = taps.map(t => t - c).filter(x => x >= -early && x < beat - early).sort((a, b) => a - b)[0]; if (d !== undefined) offs.push(d * 1000); });
  if (offs.length < Math.max(6, clicks.length * 0.6)) return { error: 'few' };
  const mid = l => { const s = l.slice().sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
  const ms = mid(offs);
  if (mid(offs.map(x => Math.abs(x - ms))) > 45) return { error: 'uneven' };
  return { ms: clampMs(ms), n: offs.length };
}
