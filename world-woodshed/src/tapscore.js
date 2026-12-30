/* World Woodshed — scoring taps and heard notes against a written rhythm (the Rhythm gym, the Rhythm atlas's test,
   Dalcroze). Plain functions, no imports: test/tapscore.test.js. Times are in seconds. */

/* Match taps to the expected onsets [{ t, w }]. Each takes the nearest unused tap within its own window w (or win
   when it has none), so in an exercise whose bars differ every note is judged by its own bar, not by the last one. */
export function scoreTaps(expected, taps, win) {
  const used = new Set(), errs = [], W = e => e.w || win;
  expected.forEach(e => {
    let best = -1, bd = Infinity;
    taps.forEach((tp, j) => { if (used.has(j)) return; const d = tp - e.t; if (Math.abs(d) < Math.abs(bd) && Math.abs(d) <= W(e)) { bd = d; best = j; } });
    if (best >= 0) { used.add(best); errs.push({ e, d: bd }); } else errs.push({ e, d: null });
  });
  const n = expected.length;
  // taps that were for no note: only near where notes were due, so a tap in a bar you only listen to costs nothing
  const spans = [];
  expected.forEach(e => {
    const s = spans[spans.length - 1];
    if (s && e.bar !== undefined && s.bar !== undefined && e.bar > s.bar + 1) spans.push({ a: e.t - W(e), b: e.t + W(e), bar: e.bar });
    else if (s) { s.b = Math.max(s.b, e.t + W(e)); s.bar = e.bar; } else spans.push({ a: e.t - W(e), b: e.t + W(e), bar: e.bar });
  });
  const extra = taps.filter((tp, j) => !used.has(j) && spans.some(s => tp >= s.a && tp <= s.b)).length;
  const hits = errs.filter(x => x.d !== null);
  const hitRate = n ? hits.length / n : 0;
  const meanAbs = hits.length ? hits.reduce((a, x) => a + Math.abs(x.d), 0) / hits.length : win;
  const mean = hits.length ? hits.reduce((a, x) => a + x.d, 0) / hits.length : 0;
  const sd = hits.length > 1 ? Math.sqrt(hits.reduce((a, x) => a + (x.d - mean) ** 2, 0) / (hits.length - 1)) : 0;
  // how close, as a share of each note's window
  const off = hits.length ? hits.reduce((a, x) => a + Math.abs(x.d) / W(x.e), 0) / hits.length : 1;
  const precision = Math.max(0, 1 - off / 0.9);
  const score = Math.max(0, Math.min(1, hitRate * 0.6 + precision * 0.4 - Math.min(0.3, extra * 0.04)));
  return { errs, hitRate, meanAbs, mean, sd, extra, score };
}

/* The steady delay between the notes and the taps for them, in seconds: a screen's, a speaker's or a headphone's, which
   nobody can hear or play away. The middle of the errors, so an uneven hand still shows; each note looks only half way to
   its neighbours, and there must be a tap for most of the notes. 0 when it can't tell. */
export function steadyDelay(expected, taps, max = 0.12) {
  const errs = [];
  expected.forEach((e, i) => {
    let reach = max;
    [expected[i - 1], expected[i + 1]].forEach(o => { if (o) { const gap = Math.abs(o.t - e.t); if (gap > 1e-4) reach = Math.min(reach, gap / 2); } });
    let best = null;
    taps.forEach(t => { const d = t - e.t; if (Math.abs(d) <= reach && (best === null || Math.abs(d) < Math.abs(best))) best = d; });
    if (best !== null) errs.push(best);
  });
  if (errs.length < 6 || errs.length < expected.length * 0.6) return 0;
  errs.sort((a, b) => a - b);
  const k = errs.length >> 1;
  return errs.length % 2 ? errs[k] : (errs[k - 1] + errs[k]) / 2;
}
/* Said beside a score when a delay was taken off it */
export const delayText = d => (Math.abs(d) < 0.02 ? '' : 'Your taps came a steady ' + Math.round(Math.abs(d) * 1000) + ' ms ' + (d > 0 ? 'late' : 'early') + '. That is usually the screen or speaker, so it was taken off the score.' + (d > 0.06 ? ' On Bluetooth earphones? Turn them on in Settings → Bluetooth earphones.' : ''));

/* The window for a line of notes (positions in beats): under half its closest two notes, 35 to 90 ms */
export function windowOf(line, beats, beatSecs) {
  const p = line && line.length ? line.slice().sort((a, b) => a - b) : [0, 1];
  let g = beats;
  for (let i = 1; i < p.length; i++) g = Math.min(g, p[i] - p[i - 1]);
  return Math.max(0.035, Math.min(0.09, g * beatSecs * 0.42));
}

/* ---------- Is it the real rhythm, or the nearest sixteenths? ----------
   At a fast tempo a triplet and its rounding to sixteenths lie closer together than any window a person can play
   in, so a window alone lets the wrong rhythm pass. Averaged over a whole test the difference shows: a hand's
   scatter cancels out, a wrong shape doesn't. Each note's error is compared with what it would be if the line
   were rounded to sixteenths (to the nearest, down or up), the steady delay taken off both first.
   → { lean: 0 (the written rhythm) … 1 (played as sixteenths), ms: how far apart the two are on average, n } or
   null when the line has no notes off the sixteenth grid, or there are too few of them to tell. */
const ROUND = [x => Math.round(x), x => Math.floor(x + 1e-6), x => Math.ceil(x - 1e-6)];
export function sixteenthLean(errs, beatSecs) {
  const rows = errs.filter(x => x.d !== null && x.e.pos !== undefined);
  let best = null;
  for (const R of ROUND) {
    // the rounding must keep every note of a bar apart, or nobody would play it
    const bars = new Map(); let ok = true;
    errs.forEach(x => {
      if (x.e.pos === undefined) return;
      const k = R(x.e.pos * 4), b = bars.get(x.e.bar) || new Set();
      if (b.has(k)) ok = false;
      b.add(k); bars.set(x.e.bar, b);
      x.k = k;
    });
    if (!ok) continue;
    const v = rows.map(x => (x.k / 4 - x.e.pos) * (x.e.beatSecs || beatSecs)); // a note may carry its own beat
    const moved = v.filter(a => Math.abs(a) > 1e-3).length;
    if (moved < 6) continue;
    const mv = v.reduce((a, b) => a + b, 0) / v.length, md = rows.reduce((a, x) => a + x.d, 0) / rows.length;
    let sv = 0, vv = 0;
    rows.forEach((x, i) => { sv += (x.d - md) * (v[i] - mv); vv += (v[i] - mv) ** 2; });
    if (vv < 1e-7) continue;
    const lean = Math.max(0, Math.min(1.2, sv / vv));
    if (!best || lean > best.lean) best = { lean, ms: Math.sqrt(vv / rows.length) * 1000, n: moved };
  }
  errs.forEach(x => { delete x.k; });
  return best;
}
export const LEAN = 0.5, LEAN_CAP = 0.6;
/* A score with the shape taken into account: a line played nearer to sixteenths than to what is written can't pass */
export function withShape(res, beatSecs) {
  const l = sixteenthLean(res.errs, beatSecs), off = !!l && l.lean > LEAN;
  return Object.assign({}, res, { lean: l, sixteenths: off, score: off ? Math.min(res.score, LEAN_CAP) : res.score });
}

/* ---------- The small notes under a line ----------
   How many equal parts of the beat every note of the line falls on: 3 for 3 against 2 (six in the two beats), 5 for
   quintuplets, 4 (sixteenths) for anything on the sixteenth grid. */
export function gridOf(line) {
  for (let s = 1; s <= 12; s++) if (line.every(p => Math.abs(p * s - Math.round(p * s)) < 1e-6)) return s <= 2 ? 4 : s;
  return 4;
}
