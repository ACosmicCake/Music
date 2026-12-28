/* Why the Android app last closed (plain functions, test/exitreport.test.js). The app's LastExit plugin
   (ExitPlugin.java, ExitLog.java) gives Android's own reasons for its last processes ending (Android 11 and later)
   and the app's notes (a Java crash's stack, the page's process ending); `report` picks what is worth showing:
   crashes and hangs always, anything else only if the app was on screen or playing then, as Android ending a
   cached app in the background is ordinary. Text for the banner and for Copy details. */
export const REASONS = {
  0: 'for a reason Android did not record', 1: 'by itself', 2: 'stopped by a signal from Android', 3: 'for lack of memory',
  4: 'after a crash', 5: 'after a crash in native code', 6: 'because it stopped responding', 7: 'because it failed to start',
  8: 'after a permission changed', 9: 'for using too much of the phone', 10: 'by you', 11: 'by you (force stop)',
  12: 'because something it depends on ended', 13: 'by Android', 14: 'by Android\'s freezer', 15: 'after it was disabled',
  16: 'for an update'
};
const ALWAYS = new Set([4, 5, 6, 7]);
const NEVER = new Set([1, 10, 11, 15, 16]);
export function importanceText(i) {
  if (i <= 100) return 'on screen';
  if (i <= 125) return 'playing in the background';
  if (i <= 230) return 'visible';
  if (i <= 300) return 'running in the background';
  if (i < 1000) return 'in the background';
  return 'not running';
}
/* exits and notes newer than `seen` (ms; null the first time, which looks back `firstDays`) worth showing */
export function report(data, seen, now = Date.now(), firstDays = 7) {
  const since = seen == null ? now - firstDays * 864e5 : seen;
  const exits = ((data && data.exits) || []).filter(x => x && x.t > since && !NEVER.has(x.reason)
    && (ALWAYS.has(x.reason) || x.importance < 400));
  const notes = [];
  String((data && data.notes) || '').split('\n').forEach(line => {
    const m = /^(\d{10,})\s([\s\S]*)$/.exec(line);
    if (m) notes.push({ t: +m[1], text: m[2] });
    else if (notes.length && line) notes[notes.length - 1].text += '\n' + line; // a stack's next lines
  });
  const fresh = notes.filter(n => n.t > since);
  const newest = Math.max(since, ...((data && data.exits) || []).map(x => x.t || 0), ...fresh.map(n => n.t));
  return { exits, notes: fresh, newest };
}
export function headline(x, fmt = t => new Date(t).toLocaleString()) {
  return 'The app was closed ' + (REASONS[x.reason] || 'by Android') + ' at ' + fmt(x.t) + ', while it was ' + importanceText(x.importance) + '.';
}
export function details(r, fmt = t => new Date(t).toISOString()) {
  const lines = [];
  r.exits.forEach(x => {
    lines.push(fmt(x.t) + ' reason ' + x.reason + ' (' + (REASONS[x.reason] || '?') + '), importance ' + x.importance + ', status ' + x.status
      + ', memory ' + Math.round((x.pss || 0) / 1024) + ' MB' + (x.why ? ', ' + x.why : ''));
    if (x.trace) lines.push(x.trace.slice(0, 3000));
  });
  r.notes.forEach(n => lines.push(fmt(n.t) + ' ' + n.text.slice(0, 3000)));
  return lines.join('\n');
}
