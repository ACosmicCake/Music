/* World Woodshed — the reminders (plain functions, test/reminders.test.js), at Pan's request: a standing
   "sing it" line, and every few minutes a word about posture, anywhere in the app. Kept in settings.reminders
   ({ sing, posture, every }, every in minutes); src/ui/reminders.js draws them. */
export const EVERY = [2, 5, 10, 15, 20, 30, 45, 60];
export const DEFAULTS = { sing: true, posture: true, every: 5 };
export const SHOW_SECS = 20; // how long the posture nudge stays up
export const SING = '🎤 Sing it first, then find it on the guitar';
export const SING_SHORT = '🎤 Sing it, then find it';
export const POSTURE = '🧍 Straight back: sit tall, shoulders down, breathe';

// any saved value (maybe from another device or an older copy) made safe
export function remindersOf(v) {
  const o = v && typeof v === 'object' ? v : {};
  return {
    sing: typeof o.sing === 'boolean' ? o.sing : DEFAULTS.sing,
    posture: typeof o.posture === 'boolean' ? o.posture : DEFAULTS.posture,
    every: EVERY.includes(o.every) ? o.every : DEFAULTS.every
  };
}

/* One second of the app on screen. `c` is { sec, left }: seconds counted toward the next nudge and seconds the
   nudge still shows. Returns the new counter and what the line says now: 'posture', 'sing' or null (hidden). */
export function tick(c, r) {
  let { sec, left } = c;
  if (!r.posture) { sec = 0; left = 0; } else {
    if (left > 0) left--;
    if (++sec >= r.every * 60) { sec = 0; left = SHOW_SECS; }
  }
  return { c: { sec, left }, show: left > 0 ? 'posture' : r.sing ? 'sing' : null };
}
