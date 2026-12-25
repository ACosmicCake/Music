/* World Woodshed — practice outside the routine counts in it (Pan's request). Time in a tool opened by itself, or in
   a smart or On the go session, is kept per kind of block and practice day (state.hdev[device][day].out, in seconds;
   E.outside adds up the devices). When one of your own routines starts, or is picked up again, each block still to do
   takes the whole minutes already practised of its kind: they come off its time (b.minutes), and a block with nothing
   left is done. What a block took stays on it (b.credit: { kind, days: { day: sec }, off }) and is used up only once the
   whole session is finished (hdev[…].used), so ending one half way and starting again still counts it.
   Plain functions with no imports (engine.js uses them); kindOf in routines.js says what a tool counts for. test/outside.test.js. */

// a no-guitar stand-in counts what the block it replaces would have
const kindFor = b => b.from || b.type;
const open = b => !b.done && !b.skipped;

/* Take what was practised today off a session's open blocks, in order. out and used: seconds per kind today.
   Changes the blocks; returns those that took something, as [{ block, sec }]. */
export function applyOutside(blocks, { out = {}, used = {} }, day) {
  const left = {};
  Object.keys(out).forEach(k => { left[k] = (out[k] || 0) - (used[k] || 0); });
  blocks.forEach(b => { const c = b.credit; if (c && left[c.kind]) left[c.kind] -= c.days[day] || 0; });
  const took = [];
  blocks.forEach(b => {
    // something added by hand for this session (b.extra) was asked for as it is
    const kind = kindFor(b), pool = Math.floor((left[kind] || 0) / 60) * 60;
    if (!open(b) || b.extra || b.type === 'break' || pool <= 0) return;
    const need = b.minutes * 60 - (b.elapsed || 0) / 1000;
    if (need <= 0) return;
    const sec = Math.min(pool, need);
    left[kind] -= sec;
    if (!b.credit || b.credit.kind !== kind) b.credit = { kind, days: {} };
    b.credit.days[day] = (b.credit.days[day] || 0) + sec;
    if (need - sec < 30) b.done = true; else { b.minutes -= sec / 60; b.credit.off = (b.credit.off || 0) + sec / 60; } // off: what came off its time
    took.push({ block: b, sec });
  });
  // nothing left but breaks: there is nothing to rest from
  if (took.length && !blocks.some(b => open(b) && b.type !== 'break')) blocks.forEach(b => { if (open(b)) b.skipped = true; });
  return took;
}

/* What a finished session used up, as [{ day, kind, sec }]; nothing while blocks are still open */
export function spent(blocks) {
  if (blocks.some(open)) return [];
  return blocks.filter(b => b.done && b.credit).flatMap(b => Object.entries(b.credit.days).map(([day, sec]) => ({ day, kind: b.credit.kind, sec })));
}

/* Minutes a block took from practice outside (0 once it was swapped for another kind) */
export const creditMin = b => (b.credit && b.credit.kind === kindFor(b) ? Math.round(Object.values(b.credit.days).reduce((a, x) => a + x, 0) / 60) : 0);
/* The minutes a session was planned for, before anything came off */
export const plannedMin = blocks => blocks.reduce((a, b) => a + (b.minutes || 0) + ((b.credit && b.credit.off) || 0), 0);
/* "10 min already done", or '' */
export const creditNote = b => { const m = creditMin(b); return m ? m + ' min already done' : ''; };

/* A routine's blocks as they would start now, without changing them */
export function previewOutside(blocks, outside, day) {
  const list = blocks.map(b => Object.assign({}, b, { elapsed: 0, done: false, skipped: false }));
  applyOutside(list, outside, day);
  return list;
}
/* Minutes still to play */
export const minutesLeft = blocks => blocks.reduce((a, b) => a + (open(b) ? b.minutes : 0), 0);
