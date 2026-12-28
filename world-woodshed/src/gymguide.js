/* World Woodshed — how much the Rhythm gym helps while you practise, and what your practice does (Pan: the guide came and
   went too fast, and only tests counted). The app plays your part until you have it, then leaves you alone for longer and
   longer stretches; or in equal stretches of a length you pick. What you play on your own counts toward the exercise, and
   the tempo can grow with it. Plain functions, no imports: test/gymguide.test.js. */

export const GUIDES = { need: 'Until I have it', 2: '2 bars on, 2 off', 4: '4 on, 4 off', 8: '8 on, 8 off' };
export const guideOf = v => (GUIDES[v] ? String(v) : 'need');
const HAVE = 0.7, LOST = 0.4, LONGEST = 4;
/* A stretch is at least four bars and sixteen beats, whatever a bar is: two bars of 3 against 2 are only four beats */
export const stretchOf = beats => Math.max(4, Math.ceil(16 / beats));

/* One run. bar(k), asked in order as the bars are made, says whether the app plays along: { guided, len, n: the bar's place
   in its stretch }. heard(k, hit) tells it how bar k went (the share of notes on time, or null when nothing was
   played), which reaches it a bar or two late, as the next bars are made ahead. */
export function GuideRun(beats, mode = 'need') {
  const base = stretchOf(beats), fixed = mode === 'need' ? 0 : +mode, plan = [], hits = [];
  let grown = 1, silent = true;
  const avg = (from, to) => { const v = hits.slice(from, to).filter(x => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  function next(k) {
    const p = plan[k - 1];
    if (!p) return { guided: true, start: 0, len: fixed || base };
    const done = k - p.start >= p.len;
    if (fixed) return done ? { guided: !p.guided, start: k, len: fixed } : p;
    if (p.guided) {
      if (!done) return p;
      const got = avg(Math.max(p.start, k - base), k);
      // nothing heard at all (playing without the mic, or only listening): take turns, as nobody can say how it goes
      if (silent || got === null || got >= HAVE) return { guided: false, start: k, len: base * grown };
      return Object.assign({}, p, { len: p.len + 2 });
    }
    // on your own: lost for two bars running, and the app comes back
    const a = hits[k - 2], b = hits[k - 3];
    if (!silent && k - p.start >= 3 && a !== undefined && b !== undefined && (a || 0) < LOST && (b || 0) < LOST) { grown = 1; return { guided: true, start: k, len: base }; }
    if (!done) return p;
    const got = avg(p.start, k); if (got !== null && got >= HAVE) grown = Math.min(LONGEST, grown * 2);
    return { guided: true, start: k, len: Math.max(2, base / 2) };
  }
  return {
    bar(k) { while (plan.length <= k) plan.push(next(plan.length)); const p = plan[k]; return { guided: p.guided, len: p.len, n: k - p.start }; },
    heard(k, hit) { hits[k] = hit; if (hit) silent = false; }
  };
}

/* What you play on your own, gathered into stretches of sixteen beats or more: add(bar, beats) as each bar is over, null or
   the bars of a stretch to judge. A bar the app plays along with ends a stretch (kept if it is long enough). */
export function Stretches(least = 16) {
  let bars = [], n = 0;
  const take = () => { const v = bars; bars = []; n = 0; return v; };
  return { add(k, beats, alone) { if (!alone) return n >= least ? take() : (take(), null); bars.push(k); n += beats; return n >= least ? take() : null; } };
}

/* The tempo after a stretch on your own: up a little when nearly every note was on time, down when most were not, between
   the exercise's own tempos (or the one you set, if that was already beyond them) */
export function grow(bpm, score, [lo, hi]) {
  const step = Math.max(2, Math.round(bpm * 0.04));
  if (score >= 0.85) return bpm >= hi ? bpm : Math.min(hi, bpm + step);
  if (score < 0.45) return bpm <= lo ? bpm : Math.max(lo, bpm - step);
  return bpm;
}
