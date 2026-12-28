/* World Woodshed — what the fretting hand can do: plain functions (test/hand.test.js).

   A chord shape that stays inside four frets can still be a bad one: a four-fret reach is far at the nut and
   easy at the 9th fret, the ring and little finger open less than the index and middle, and a finger can lie
   flat over neighbouring strings but not over an open or a muted one. This works out how a shape is fingered
   and how hard that is, and how far the hand travels from one shape to the next.

   Frets are measured in millimetres on a 650 mm string, from the capo, so with a capo on every reach is really
   a little shorter than it says. frets: a fret, 0 or null (muted) per string, low E side first. */

const SCALE = 650;
const at = f => SCALE * (1 - Math.pow(2, -f / 12));
/* How far apart two fingers go: [with ease, at most], in mm. The most is one fret wider than their own
   place from about the 5th fret up, and not at the nut. */
const REACH = { 12: [40, 68], 23: [36, 50], 34: [35, 49], 13: [72, 80], 24: [64, 79], 14: [78, 101] };
/* A finger lying flat: the index does it best, the middle finger worst */
const FLAT = { 1: 0.4, 2: 1.8, 3: 0.8, 4: 2.2 };

/* The strings a finger covers when it lies flat from a to b: each must sound at its fret or above */
function flatOk(frets, a, b, f) {
  for (let i = a; i <= b; i++) if (frets[i] === null || frets[i] < f) return false;
  return true;
}

const memo = new Map();
/* The easiest fingering: { fingers: a finger (1 to 4) or 0 per string, effort, barre: { finger, fret, from, to } | null },
   or null when no hand holds it. effort: about 0 to 2 falls under the hand, 3 is a full barre chord, over HARD is a strain. */
export function fingering(frets) {
  const key = frets.join(',');
  if (!memo.has(key)) { if (memo.size > 20000) memo.clear(); memo.set(key, work(frets)); }
  return memo.get(key);
}

function work(frets) {
  const on = frets.map((f, i) => (f > 0 ? i : -1)).filter(i => i >= 0);
  const base = still(frets);
  if (!on.length) return { fingers: frets.map(() => 0), effort: base, barre: null };
  const fg = frets.map(() => 0);
  let best = null;
  const walk = n => {
    if (n === on.length) {
      const e = reachCost(frets, on, fg);
      if (e !== null && (!best || base + e < best.effort - 1e-9)) best = { fingers: fg.slice(), effort: base + e, barre: barreOf(frets, on, fg) };
      return;
    }
    const s = on[n], f = frets[s];
    for (let k = 1; k <= 4; k++) {
      let ok = true;
      for (let m = 0; m < n && ok; m++) {
        const t = on[m], g = frets[t], j = fg[t];
        if (j === k) ok = g === f && flatOk(frets, t, s, f);
        else if (g === f) ok = j < k;          // side by side in one fret, the lower string has the lower finger
        else ok = (g < f) === (j < k);         // and a higher fret has a higher finger
      }
      if (!ok) continue;
      fg[s] = k; walk(n + 1); fg[s] = 0;
    }
  };
  walk(0);
  return best;
}

/* What costs effort whatever the fingers: strings to silence or clear, and the neck past the body */
function still(frets) {
  const played = frets.map((f, i) => (f === null ? -1 : i)).filter(i => i >= 0);
  let c = 0;
  for (let i = played[0]; i < played[played.length - 1]; i++) {
    if (frets[i] !== null) continue;
    c += frets[i - 1] > 0 ? 0.4 : 1.2; // the fingertip on the string below leans on it; under an open or muted string nothing does
  }
  const max = Math.max(0, ...frets.filter(f => f > 0));
  // an open string to clear, above fingers that are well up the neck
  if (max >= 4) frets.forEach((f, i) => { if (f === 0 && frets.slice(0, i).some(x => x > 0)) c += 1; });
  if (max > 12) c += (max - 12) * 1.2;
  return c;
}

function reachCost(frets, on, fg) {
  const place = new Map(); // finger -> { f, lo, hi }
  on.forEach(s => { const p = place.get(fg[s]); if (p) p.hi = s; else place.set(fg[s], { f: frets[s], lo: s, hi: s }); });
  const used = [...place.keys()].sort();
  let c = Math.max(0, used.length - 2) * 0.5;
  for (let a = 0; a < used.length; a++) {
    const p = place.get(used[a]), wide = p.hi - p.lo;
    if (wide) {
      // two or three strings side by side are easy; a wide barre, or one with other fingers standing in it, is work
      const short = used[a] === 1 && wide <= 2 && frets.slice(p.lo, p.hi + 1).every(f => f === p.f);
      c += (short ? 0.1 + wide * 0.15 : FLAT[used[a]] + (wide - 1) * 0.35) + (p.f <= 2 ? 0.5 : 0);
      if (used[a] > 1 && wide > 3) return null;
      if (frets[p.hi + 1] === 0) c += 1.5;     // the flat finger must clear the open string beside it
    }
    for (let b = a + 1; b < used.length; b++) {
      const q = place.get(used[b]), [ease, most] = REACH['' + used[a] + used[b]];
      // a higher finger on a lower string turns the wrist
      const d = at(q.f) - at(p.f) + (q.f > p.f ? Math.max(0, p.lo - q.lo) : 0);
      if (d > most) return null;
      if (q.f === p.f && (p.hi > p.lo || q.hi > q.lo)) c += 1; // one finger lies flat there already: the other isn't needed
      // the index flat across the neck while another finger reaches back to the low strings
      if (q.f - p.f > 1 && p.hi > p.lo && q.lo < p.lo) c += (p.hi - q.lo) * 0.2;
      if (d > ease) c += 0.3 + 3.2 * Math.pow((d - ease) / (most - ease), 1.3);
    }
  }
  if (used.includes(4)) c += used.includes(3) ? 0.1 : 0.25; // the little finger is the weak one
  return c;
}

function barreOf(frets, on, fg) {
  let best = null;
  for (let k = 1; k <= 4; k++) {
    const ss = on.filter(s => fg[s] === k);
    if (ss.length > 1 && (!best || ss.length > best.n)) best = { finger: k, fret: frets[ss[0]], from: ss[0], to: ss[ss.length - 1], n: ss.length };
  }
  if (best) delete best.n;
  return best;
}

/* Above this a shape is a strain: the app doesn't show it */
export const HARD = 3.45;
export const effort = frets => { const x = fingering(frets); return x ? x.effort : Infinity; };
export const holdable = frets => effort(frets) <= HARD;

/* Where the index finger is, or would be: the hand's place on the neck, null for open strings only */
export function handAt(frets, fingers) {
  let p = Infinity;
  fingers.forEach((k, s) => { if (k) p = Math.min(p, frets[s] - (k - 1)); });
  return p === Infinity ? null : Math.max(1, p);
}

/* The work of changing from one shape to the next: the hand's shift along the neck, then each finger that
   lifts and lands somewhere else. A finger that stays put is free, one that slides on its string nearly so.
   x, y: { frets, fingers, hand }, as shapes from src/chordshapes.js have them. */
export function change(x, y) {
  if (x === y) return 0;
  let c = x.hand === null || y.hand === null ? 0 : Math.abs(x.hand - y.hand) * 0.7;
  for (let k = 1; k <= 4; k++) {
    const s = x.fingers.indexOf(k), t = y.fingers.indexOf(k);
    if (t < 0) continue;
    if (s < 0) { c += 0.25; continue; }
    if (s === t) c += x.frets[s] === y.frets[t] ? 0 : 0.15;
    else c += 0.3 + Math.abs(s - t) * 0.12;
  }
  return c;
}
