/* World Woodshed — the ear that follows a written line (Sight-reading's mic check).
   The analyzer (src/analyzer.js) names what it hears without knowing what is written, which is hard: a soft
   note under the click, a chord, a fast note over strings still ringing. Here the written note is known, so the
   question is an easier one: around the time it was due, did this note start? Each written note is marked right
   when the analyzer named it (in any octave: laptop mics often hear a low string an octave up), or when the
   sound that came in around its time carries its harmonics rather than those of the notes near it. A note a fret
   or two off is still wrong: it is the harmonics a half step either side that the written note has to beat.
   It also finds the mic's real delay, from the clicks it hears in the count-in and from the notes that match, so
   a guess that is out by a tenth of a second (Bluetooth, some laptops) doesn't turn right notes red, and looks
   again at the notes it judged before it knew. Pure code, testable without a browser: scripts/listen/reading.mjs
   measures it, test/readear.test.js keeps it working. All times are in seconds on the audio clock. */
import { magSpectrum } from './analyzer.js';

const NFFT = 4096;
const CLICK_BAND = { click: [[1000, 1900], [3150, 4000]], clickHi: [[1500, 2900], [4700, 6000]] };
const NEAR = [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -8, 8, -9, 9, -10, 10, -11, 11];
/* How clearly a note must be there (the logs of its lead over the notes one or two frets off, and over those
   further off), from scripts/listen/reading.mjs: a single note the analyzer didn't name, one a fifth or so over
   the note it did name (whose harmonics it shares), and each note of a chord, two of which must be there. */
const SINGLE = [0.4, 0], OVER = [0.55, 0.2], CHORD = [0, -0.3], CHORD_NAMED = [-0.1, -0.4];
const REACH = 0.1, CLICK_SKIRT = 0.2, SOFTER = 0.12;
const STRUM = 0.32;                             // …and of a strum's
const FRESH = 0.25;                             // the share of its sound that is new, not still ringing
const mod12 = x => ((x % 12) + 12) % 12;
const median = a => { const s = a.slice().sort((x, y) => x - y), k = s.length >> 1; return s.length ? (s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) : 0; };

/* How far from its time a note may land and still be that note: half the way to its neighbours, 0.1 to 0.25 s */
export const windowOf = (before, after) => Math.max(0.1, Math.min(0.25, Math.min(before, after) * 0.5));

export function ReadEar(sr, { onVerdict = () => {}, offset = 0 } = {}) {
  const ds = sr > 32000 ? 2 : 1, dsr = sr / ds, df = dsr / NFFT;
  const RING = Math.ceil(5 * dsr), ring = new Float32Array(RING);
  let n = 0, tEnd = 0, acc = 0, accN = 0;      // samples kept, the time after the newest
  let off = offset;                             // the mic's delay beyond what the times given already allow for
  const exp = [], notes = [], onsets = [], clicks = [], cents = [], strums = [];
  let floor = null, fromNotes = false;
  const cache = new Map();

  function spectrum(t0, len) {                  // Hann window of len samples starting at time t0
    const i0 = Math.round((t0 - tEnd) * dsr) + n;
    if (i0 < 0 || i0 < n - RING || i0 + len > n) return null;
    const key = i0 + ':' + len;
    if (cache.has(key)) return cache.get(key);
    const x = new Float32Array(len); for (let i = 0; i < len; i++) x[i] = ring[(i0 + i) % RING];
    const m = magSpectrum(x, NFFT), k = 1024 / len; // same scale for either window
    if (k !== 1) for (let i = 0; i < m.length; i++) m[i] *= k;
    cache.set(key, m); if (cache.size > 160) cache.delete(cache.keys().next().value);
    return m;
  }
  const bandsAt = (a, b) => { const out = []; for (const c of clicks) if (c.t + off - 0.02 < b && c.t + off + 0.16 > a) out.push(...CLICK_BAND[c.kind]); return out; };
  const tuning = () => (cents.length >= 4 ? Math.max(-0.35, Math.min(0.35, median(cents.slice(-24)))) : 0);

  /* What came in at `at`: the spectrum after it less the one before (each bin's neighbours counted, so a string
     that goes on ringing leaves nothing behind) */
  function added(at, len) {
    const A = spectrum(at + 0.004, len); if (!A) return null;
    const B = spectrum(at - 0.004 - len / dsr, len), N = new Float32Array(A.length);
    for (let k = 3; k < A.length - 3; k++) {
      let b = 0; if (B) for (let j = k - 2; j <= k + 2; j++) if (B[j] > b) b = B[j];
      N[k] = Math.max(0, A[k] - b);
    }
    return { A, N, bands: bandsAt(at, at + len / dsr) };
  }
  const peakAt = (S, f, w) => { let m = 0; for (let k = Math.max(1, Math.floor((f - w) / df)), e = Math.ceil((f + w) / df); k <= e && k < S.length; k++) if (S[k] > m) m = S[k]; return m; };
  /* The harmonics of midi m against those of each note near it: the smallest lead it has (natural log, + for m) */
  function lead(X, m, others) {
    const f0 = 440 * Math.pow(2, (m + tuning() - 69) / 12), H = Math.min(10, Math.floor(4200 / f0));
    let on = 0, all = 0, near = Infinity, far = Infinity;
    const row = [];
    for (let h = 1; h <= H; h++) {
      const f = h * f0; if (f < 75 || X.bands.some(([lo, hi]) => f > lo && f < hi)) continue;
      const w = Math.max(df, f * 0.011), a = peakAt(X.N, f, w); // ±19 cents, or a bin
      row.push([h, a, w]); on += a; all += peakAt(X.A, f, w);
    }
    if (!row.length) return { near: -1, far: -1, fresh: 0, loud: 0 };
    const eps = noise();
    for (const d of NEAR) {
      // a note of the same chord a few steps off is meant to be there
      if (others && others.some(o => o !== m && (mod12(o - m - d) === 0))) continue;
      const r = Math.pow(2, d / 12); let s = 0, sw = 0;
      for (const [h, a, w] of row) {
        const b = peakAt(X.N, h * f0 * r, w), g = Math.sqrt(Math.max(a, b));
        s += g * Math.max(-1.6, Math.min(1.6, Math.log((a + eps) / (b + eps)))); sw += g;
      }
      const v = sw > 0 ? s / sw : -1;
      if (Math.abs(d) <= 2) near = Math.min(near, v); else far = Math.min(far, v);
    }
    return { near, far, fresh: all > 0 ? on / all : 0, loud: on / (row.length * eps) };
  }
  const noise = () => (floor === null ? 1e-3 : Math.max(1e-4, floor));

  const winOf = j => windowOf(j > 0 ? exp[j].t - exp[j - 1].t : 9, j + 1 < exp.length ? exp[j + 1].t - exp[j].t : 9);
  const named = (e, midi) => e.any || e.want.some(w => mod12(Math.round(midi) - w) === 0);

  /* the sound around a written note's time: its best moment, for each of its notes */
  function listen(T, w, e) {
    const at = onsets.filter(o => o.t > T - w - 0.02 && o.t < T + w + 0.02).map(o => o.t);
    // an attack with no onset of its own (a soft note over loud ones): the whole window, step by step
    const steps = []; for (let t = T - Math.min(w, 0.12); t <= T + Math.min(w, 0.16); t += 0.02) steps.push(t);
    const best = e.want.map(m => {
      const len = m < 50 ? 2048 : 1024;
      let b = null;
      const tryAt = (t, onset) => {
        const X = added(t, len); if (!X) return;
        const L = lead(X, m, e.want); L.at = t;
        L.score = Math.min(L.near, L.far) + (onset ? 0.1 : 0);
        if (L.loud > 1.2 && L.fresh > FRESH && (!b || L.score > b.score)) b = L;
      };
      at.forEach(t => tryAt(t, true)); steps.forEach(t => tryAt(t, false));
      return b;
    });
    return best;
  }

  /* a strum on a slash: a moment when much of the sound between a fan's rumble and the app's
     click (300 to 960 Hz) is new, and not much softer than the strums before it */
  function strum(T, w) {
    let best = null;
    for (let t = T - Math.min(w, REACH); t <= T + Math.min(w, REACH); t += 0.02) {
      const X = added(t, 1024); if (!X) continue;
      let s = 0, all = 0, c = 0; for (let k = Math.ceil(300 / df); k < 960 / df; k++) { s += X.N[k]; all += X.A[k]; c++; }
      const fresh = s / (all + 1e-9);
      // with the click in the window, more than its own skirt reaches down here
      let click = 0; for (const [lo, hi] of X.bands) click = Math.max(click, peakAt(X.N, (lo + hi) / 2, (hi - lo) / 2));
      if (s / c > Math.max(1.5 * noise(), CLICK_SKIRT * click, SOFTER * median(strums.slice(-12))) && fresh > STRUM && (!best || fresh > best.fresh)) best = { t, fresh, level: s / c };
    }
    return best;
  }

  function judge(j, last) {
    const e = exp[j]; if (e.right) return;
    const T = e.t + off, w = winOf(j), many = e.want.length > 1 && !e.any;
    // the analyzer named it: the nearest note of that name not already given to another written note
    let hit = null, other = null;
    for (const nt of notes) {
      const d = Math.abs(nt.t - T);
      if (d > w + 0.02 || (nt.used !== undefined && nt.used !== j)) continue;
      if (named(e, nt.midi)) { if (!hit || d < Math.abs(hit.t - T)) hit = nt; } else if (!other || d < Math.abs(other.t - T)) other = nt;
    }
    if (hit && !many) { yes(j, hit.t - T, Math.round(hit.midi), hit); return; }
    if (!last) return;
    if (e.any) { const o = strum(T, w); if (o) { strums.push(o.level); yes(j, o.t - T, null); return; } } else {
      const heard = listen(T, w, e), clear = ([near, far]) => heard.filter(b => b && b.near > near && b.far > far && b.fresh > FRESH);
      const over = other && !many && [7, 0].includes(mod12(e.want[0] - Math.round(other.midi))) && e.want[0] > other.midi;
      const ok = clear(many ? (hit ? CHORD_NAMED : CHORD) : over ? OVER : SINGLE);
      if (ok.length >= (many ? 2 : 1)) { yes(j, (hit ? hit.t : ok[0].at) - T, many || !hit ? e.want[e.want.length - 1] : Math.round(hit.midi), hit); return; }
    }
    if (hit) other = hit; // one note of a chord, the others not there
    if (!e.done) say(j, { right: false, d: other ? other.t - T : null, got: other ? Math.round(other.midi) : null });
    e.done = true;
  }
  function yes(j, d, got, nt) { if (nt) nt.used = j; exp[j].right = exp[j].done = true; say(j, { right: true, d, got }); }
  const say = (j, v) => onVerdict(Object.assign({ id: exp[j].id }, v));

  function setOffset(v) { const was = off; off = v; if (Math.abs(off - was) > 0.03) again(); }
  /* the delay that best lines the named notes up with the written ones, over the last couple of dozen */
  function learn() {
    const diffs = [];
    for (const nt of notes.slice(-30)) for (let j = Math.max(0, exp.length - 30); j < exp.length; j++) {
      const d = nt.t - exp[j].t; if (Math.abs(d) < 0.4 && !exp[j].any && named(exp[j], nt.midi)) diffs.push(d);
    }
    const support = c => { let s = 0; for (const d of diffs) { const u = (d - c) / 0.05; if (Math.abs(u) < 1) s += 1 - u * u; } return s; };
    let best = off, bs = support(off);
    for (const c of diffs) { const s = support(c) - 0.4 * Math.min(1, Math.abs(c - off) / 0.1); if (s > bs + 0.02) { bs = s; best = c; } }
    if (bs < 2.2) return;
    fromNotes = true;
    setOffset(median(diffs.filter(d => Math.abs(d - best) < 0.05)));
  }
  /* before there are notes to go by: the app's own clicks, which the speakers play into the mic. Three or more
     heard equally late (within a few ms, steadier than a hand) give the delay; with headphones there are none */
  function learnClicks() {
    if (fromNotes) return;
    const diffs = [];
    clicks.forEach((c, i) => onsets.forEach(o => { const d = o.t - c.t; if (d > -0.03 && d < 0.4) diffs.push([d, i]); }));
    let best = null, most = 2;
    for (const [d] of diffs) { const near = diffs.filter(x => Math.abs(x[0] - d) < 0.006), k = new Set(near.map(x => x[1])).size; if (k > most) { most = k; best = median(near.map(x => x[0])); } }
    if (best !== null) setOffset(best);
  }
  function again() { for (let j = Math.max(0, exp.length - 30); j < exp.length; j++) if (exp[j].done && !exp[j].right) judge(j, exp[j].t + off > tEnd - 4); }

  let hop = 0;
  function due(all) {
    for (let j = Math.max(0, exp.length - 40); j < exp.length; j++) {
      const e = exp[j]; if (e.done || e.right) continue;
      // the end of its window, and time for the sound after it (and for the analyzer to name a late one)
      if (all || (tEnd > e.t + off + winOf(j) + 0.2 && (j + 1 < exp.length || tEnd > e.t + off + 0.6))) judge(j, true);
    }
  }
  return {
    get offset() { return off; },
    push(block, t0) {
      for (let i = 0; i < block.length; i++) {
        acc += block[i];
        if (++accN === ds) { ring[n % RING] = acc / ds; n++; acc = 0; accN = 0; }
      }
      tEnd = t0 + block.length / sr;
      hop += block.length / sr;
      if (hop > 0.1) {
        hop = 0;
        // the room: the quietest the spectrum's middle has been, as a level per bin
        const S = spectrum(tEnd - 1024 / dsr - 0.002, 1024);
        if (S) { let s = 0, c = 0; for (let k = Math.floor(300 / df); k < 3000 / df; k += 3) { s += S[k]; c++; } s = s / c; floor = floor === null || s < floor ? s : floor * 1.002; }
        due(false);
      }
    },
    note(ev) {
      notes.push({ t: ev.t, midi: ev.midi }); if (notes.length > 200) notes.shift();
      const c = ev.midi - Math.round(ev.midi); if (!ev.legato) cents.push(c);
      learn();
      for (let j = Math.max(0, exp.length - 30); j < exp.length; j++) if (Math.abs(exp[j].t + off - ev.t) < 0.4) judge(j, false);
    },
    onset(ev) { onsets.push({ t: ev.t }); if (onsets.length > 200) onsets.shift(); learnClicks(); },
    click(t, kind = 'click') { clicks.push({ t, kind: CLICK_BAND[kind] ? kind : 'click' }); if (clicks.length > 64) clicks.shift(); },
    /* a written note: id, t (when it sounds, the known delay added), want (its sounding midi notes), any: a
       strummed slash, where any note counts */
    expect(e) { exp.push(Object.assign({ want: [], right: false, done: false }, e)); },
    // how clearly these notes are there around a time (for the tests and the bench)
    probe(t, w, want) { return listen(t + off, w, { want }); },
    finish() { due(true); }
  };
}
export default ReadEar;
