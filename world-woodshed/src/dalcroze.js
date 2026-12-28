/* World Woodshed — Dalcroze (eurhythmics) exercises for the Rhythm gym. Plain functions, no imports: test/dalcroze.test.js.
   Émile Jaques-Dalcroze taught rhythm by having students react at once to music that changes: "hop!" means change
   what you do, the music speeds up and you go with it, you echo a rhythm a bar late while the next one plays.
   Each exercise is `make(run)`, which gives `bar(k)` (k from 0, after the count-in), generated in order and kept,
   so a run's bars are fixed once made:
     { beats, tempo: [mul at the bar's start, at its end] (times the chosen bpm, a glide across the bar),
       hold: { beat: factor } (a beat held longer, as at a phrase's end), click: [{ pos, hi }], click sounds,
       part: [pos] (your notes: the right hand with two hands), left: [pos] | null (the left hand's, or null),
       guide: [pos] (notes the app plays with you, on the clave), app: [pos] (the app's own line to draw, when not the guide), extra: [{ pos, voice, vel }] (the music around you),
       cue: { at, text, sound } | null (a sign on beat `at`: rung and shown), sw: [pos] (where a change starts,
       for "switches caught"), hands: { l, r } (what each pad plays now, when it changes), label }
   Positions are in beats from the bar's start. */

const rng = seed => { seed = Math.abs(Math.floor(seed)) % 233280; return () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; };
const pick = (r, a) => a[Math.floor(r() * a.length)];
const range = (n, f = i => i) => Array.from({ length: n }, (_, i) => f(i));
const beatsOf = n => range(n);
const plainClick = (n, accent = false) => range(n, b => ({ pos: b, hi: accent && b === 0 }));
const memo = gen => { const bars = []; return k => { while (bars.length <= k) bars.push(gen(bars.length)); return bars[k]; }; };

/* A one-bar rhythm made of one cell per beat; the first beat always sounds on 1 */
export const CELLS = {
  eighths: [[0], [0], [0, 0.5], [0, 0.5], [0.5]],
  sixteenths: [[0], [0, 0.5], [0, 0.25, 0.5], [0, 0.5, 0.75], [0, 0.25, 0.5, 0.75], [0.25, 0.5], [0, 0.75], [0.5, 0.75], [0, 0.25]]
};
export function rhythmBar(r, cells, beats = 4) {
  const o = [];
  for (let b = 0; b < beats; b++) {
    let c = pick(r, cells);
    if (b === 0 && c[0] !== 0) c = [0].concat(c);
    c.forEach(x => o.push(b + x));
  }
  return o;
}

/* ---------- Hop! What you play in each beat, counted from the change (`since`) ---------- */
export const MODES = {
  half: { name: 'Half notes', say: 'every other beat', at: since => (since % 2 ? [] : [0]) },
  q: { name: 'Quarters', say: 'every beat', at: () => [0] },
  e: { name: 'Eighths', say: 'two in every beat', at: () => [0, 0.5] },
  t: { name: 'Triplets', say: 'three in every beat', at: () => [0, 1 / 3, 2 / 3] },
  s: { name: 'Sixteenths', say: 'four in every beat', at: () => [0, 0.25, 0.5, 0.75] },
  off: { name: 'Off-beats', say: 'only the “&”', at: () => [0.5] },
  none: { name: 'Rest', say: 'silent', at: () => [] }
};
const GEARS = ['half', 'q', 'e', 't', 's'];
/* cfg: { first: beat of the first change, gap(r): beats to the next, next(r, mode): { mode } or { rest: beats },
   cueText, sound, guideBars } */
function hop(cfg) {
  return run => {
    const r = rng(run * 7919 + cfg.seed);
    let mode = 'q', since = 0, back = null, backAt = -1, next = cfg.first, pending = null;
    return memo(k => {
      const part = [], sw = [];
      let cue = null, label = null;
      for (let j = 0; j < 4; j++) {
        const B = k * 4 + j;
        if (B === backAt) { mode = back; since = 0; back = null; sw.push(j); }
        if (B === next) {
          if (pending.rest) { back = mode; backAt = B + pending.rest; mode = 'none'; } else mode = pending.mode;
          since = 0; sw.push(j);
          next = Math.max(B + cfg.gap(r), backAt + 2);
        }
        if (B === next - 1) {
          pending = cfg.next(r, mode);
          cue = { at: j, text: 'Hop! ' + (pending.rest ? 'Rest ' + (pending.rest === 1 ? 'one beat' : pending.rest + ' beats') : '→ ' + MODES[pending.mode].name), sound: pending.sound || 'bell' };
        }
        if (j === 0) label = 'Now: ' + MODES[mode].name.toLowerCase() + ' (' + MODES[mode].say + ')';
        MODES[mode].at(since).forEach(p => part.push(j + p));
        since++;
      }
      return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part, left: null, guide: k < cfg.guideBars ? part.slice() : [], extra: [], cue, sw, label };
    });
  };
}

/* ---------- Follow me: the tempo glides, steps and slows at phrase ends; you keep the beat ---------- */
function follow(cfg) {
  return run => {
    const r = rng(run * 4111 + cfg.seed);
    const phrases = [];
    const phrase = p => {
      while (phrases.length <= p) {
        const i = phrases.length, prev = phrases[i - 1];
        let s = prev ? prev.e : 1;
        if (prev && cfg.jumps && r() < 0.35) s = Math.max(cfg.lo, Math.min(cfg.hi, s * pick(r, [0.8, 0.85, 1.18, 1.25])));
        let e = s;
        if (i > 0) for (let n = 0; n < 8 && Math.abs(e - s) < 0.12; n++) e = cfg.lo + r() * (cfg.hi - cfg.lo);
        phrases.push({ s, e: Math.round(e * 100) / 100, rhythm: range(4, () => rhythmBar(r, CELLS.eighths)) });
      }
      return phrases[p];
    };
    return memo(k => {
      const P = phrase(Math.floor(k / 4)), b = k % 4;
      // across bars 0–2 the tempo glides from s to e; with rits, bar 3 slows toward a held last beat
      const at = x => P.s + (P.e - P.s) * Math.min(1, x / (cfg.rit ? 3 : 4));
      const tempo = cfg.rit && b === 3 ? [P.e, Math.round(P.e * 0.78 * 100) / 100] : [at(b), at(b + 1)];
      const extra = [{ pos: 0, voice: 'low', vel: 0.8 }, { pos: 2, voice: 'low', vel: 0.55 }]
        .concat(P.rhythm[b].map(pos => ({ pos, voice: 'clave', vel: 0.5 })))
        .concat(cfg.click ? [] : range(8, i => ({ pos: i / 2, voice: 'shaker', vel: i % 2 ? 0.35 : 0.6 })));
      const dir = tempo[1] > tempo[0] + 0.01 ? 'Faster…' : tempo[1] < tempo[0] - 0.01 ? (cfg.rit && b === 3 ? 'Slowing to the end of the phrase…' : 'Slower…') : 'Steady';
      return { beats: 4, tempo, hold: cfg.rit && b === 3 ? { 3: 1.5 } : null, click: cfg.click ? plainClick(4, true) : [], part: beatsOf(4), left: null, guide: k < 1 ? beatsOf(4) : [], extra, cue: null, sw: [], label: dir + ' · tap every beat' };
    });
  };
}

/* ---------- Canon: the app plays a new bar every bar; you play the one before ---------- */
function canon(cfg) {
  return run => {
    const r = rng(run * 6007 + cfg.seed), R = [];
    const rh = k => { while (R.length <= k) R.push(rhythmBar(r, cfg.cells)); return R[k]; };
    return memo(k => ({ beats: 4, tempo: [1, 1], click: plainClick(4, true), part: k ? rh(k - 1).slice() : [], left: null, guide: rh(k).slice(), extra: [], cue: null, sw: [],
      label: k ? 'Play the bar you just heard, while you hear the next' : 'Listen… you come in next bar, one bar behind' }));
  };
}

/* ---------- Walk and clap: left hand the beat, right hand the rhythm; on hop they swap ---------- */
/* o: { every: bars of playing before a new rhythm (0 keeps one for the run), ctl: { again, fresh } set by the page's
   Hear it again and New rhythm now; either makes the next bar made a listening bar }. A new rhythm (or one asked
   for again) is first played by the app for a bar while the beat hand walks on and the rhythm hand waits; then
   you play it back. */
export const HANDS_EVERY = [2, 4, 8, 16, 0];
function hands(cfg) {
  return (run, o = {}) => {
    const r = rng(run * 3301 + cfg.seed), every = HANDS_EVERY.includes(o.every) ? o.every : 4, ctl = o.ctl || {};
    let prev = null;
    const fresh = () => {
      let R = null;
      for (let n = 0; n < 40 && (!R || R.length < 4 || R.every(x => x % 1 === 0) || (prev && R.join() === prev.join())); n++) R = rhythmBar(r, CELLS.sixteenths);
      prev = R;
      return R;
    };
    let R = fresh(), swapped = false, nextSwap = 4, nextNew = every ? 1 + every : Infinity, heard = false;
    return memo(k => {
      let listen = k === 0, isNew = k === 0;
      if (k > 0 && ctl.fresh) { ctl.fresh = false; R = fresh(); listen = isNew = true; }
      else if (k > 0 && ctl.again) { ctl.again = false; listen = true; }
      else if (k === nextNew) { R = fresh(); listen = isNew = true; }
      if (listen && every) nextNew = k + 1 + every;
      const changed = k === nextSwap;
      if (changed) { swapped = !swapped; nextSwap = k + 2 + Math.floor(r() * 2); }
      const beat = beatsOf(4), rh = listen ? [] : R.slice();
      const swapNext = k + 1 === nextSwap, newNext = k + 1 === nextNew;
      const cue = swapNext || newNext ? { at: 3, text: [swapNext ? 'Hop! Swap hands' : '', newNext ? 'A new rhythm next bar: listen' : ''].filter(Boolean).join(' · '), sound: swapNext ? 'bell' : null } : null;
      const after = heard; heard = listen;
      const who = swapped ? { l: 'the rhythm', r: 'the beat' } : { l: 'the beat', r: 'the rhythm' };
      return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part: swapped ? beat : rh, left: swapped ? rh : beat, guide: [], app: listen ? R.slice() : null,
        extra: listen ? R.map(pos => ({ pos, voice: 'clave', vel: 0.8 })) : [], cue, sw: changed || after ? [0] : [], rhythm: R, hands: who,
        label: listen ? (isNew ? 'Listen: a new rhythm. Keep walking the beat' : 'Listen again. Keep walking the beat') : 'Left hand: ' + who.l + ' · right hand: ' + who.r };
    });
  };
}

/* ---------- Twice as slow, twice as fast: hear a rhythm, play it at half or double speed ---------- */
function stretch(cfg) {
  return run => {
    const r = rng(run * 5003 + cfg.seed), cyc = [];
    const rhythm = c => {
      while (cyc.length <= c) {
        if (cfg.slow) cyc.push(rhythmBar(r, [[0], [0, 0.5], [0, 0.5], [0.5], [0]]));
        else { const a = rhythmBar(r, [[0], [0], [0, 0.5], [], [0]]), b = rhythmBar(r, [[0], [0, 0.5], [], [0]]); cyc.push(a.concat(b.map(x => x + 4))); }
      }
      return cyc[c];
    };
    return memo(k => {
      const c = Math.floor(k / 3), b = k % 3, R = rhythm(c), guided = c === 0 || c % 4 === 3;
      if (cfg.slow) {
        if (b === 0) return bar([], R, 'Listen…', false);
        const mine = R.map(x => x * 2).filter(x => x >= (b - 1) * 4 && x < b * 4).map(x => x - (b - 1) * 4);
        return bar(mine, guided ? mine : [], 'Now twice as slow' + (b === 2 ? ' (second half)' : ''), b === 1);
      }
      if (b < 2) return bar([], R.filter(x => x >= b * 4 && x < b * 4 + 4).map(x => x - b * 4), 'Listen…' + (b ? ' (second bar)' : ''), false);
      const mine = R.map(x => x / 2);
      return bar(mine, guided ? mine : [], 'Now twice as fast: both bars in one', true);
    });
    function bar(part, guide, label, start) { return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part, left: null, guide, extra: [], cue: null, sw: start && part.length ? [0] : [], label }; }
  };
}

/* ---------- Pickups into 1: anacrusis (the lead-in), crusis (the landing), metacrusis (the follow-through) ---------- */
export const PICKUPS = [
  { name: '4', at: [3] },
  { name: '&', at: [3.5] },
  { name: 'a', at: [3.75] },
  { name: '3 4', at: [2, 3] },
  { name: '4 &', at: [3, 3.5] },
  { name: '& 4 &', at: [2.5, 3, 3.5] },
  { name: 'e & a', at: [3.25, 3.5, 3.75] },
  { name: '4 trip-let', at: [3, 3 + 1 / 3, 3 + 2 / 3] },
  { name: '3 & 4 &', at: [2, 2.5, 3, 3.5] },
  { name: '2 & 3 & 4 &', at: [1, 1.5, 2, 2.5, 3, 3.5] }
];
function pickups(cfg) {
  return run => {
    const r = rng(run * 2503 + cfg.seed), P = [];
    const at = c => { while (P.length <= c) { let p; do p = pick(r, PICKUPS); while (P.length && p === P[P.length - 1]); P.push(p); } return P[c]; };
    return memo(k => {
      const c = Math.floor(k / 2), p = at(c), guided = c < 2 || c % 2 === 0;
      if (k % 2 === 0) return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part: p.at.slice(), left: null, guide: guided ? p.at.slice() : [], extra: [], cue: null, sw: [], label: 'Pickup “' + p.name + '” → land on 1' };
      const n = at(c + 1);
      return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part: [0], left: null, guide: guided ? [0] : [], extra: [{ pos: 0, voice: 'low', vel: 0.9 }, { pos: 0.02, voice: 'ride', vel: 0.6 }], cue: { at: 1, text: 'Next pickup: “' + n.name + '”', sound: null }, sw: [],
        label: 'Land on 1, then let it ring' };
    });
  };
}

/* ---------- Metre on a sign: bars of 2 to 7 beats; tap every 1 (with two hands, the left hand every beat) ---------- */
function metre(cfg) {
  return run => {
    const r = rng(run * 9001 + cfg.seed);
    let m = cfg.metres.includes(4) ? 4 : cfg.metres[0], next = 2, nm = null;
    return memo(k => {
      const changed = k === next;
      if (changed) { m = nm; next = k + cfg.every(r); }
      let cue = null;
      if (k === next - 1) { do nm = pick(r, cfg.metres); while (nm === m); cue = { at: m - 1, text: 'Next: ' + nm + ' beats', sound: 'bell' }; }
      const guided = k < 1 || (cfg.guideNew && changed);
      return { beats: m, tempo: [1, 1], click: plainClick(m, guided), part: [0], left: beatsOf(m), guide: guided ? [0] : [], extra: [], cue, sw: changed ? [0] : [],
        label: m + ' beats in a bar' + (cue ? '  →  next: ' + nm : '') };
    });
  };
}

/* ---------- Keep it going: the click drops out for a few beats at a time; keep every beat and land when it comes back ---------- */
function gaps(cfg) {
  return run => {
    const r = rng(run * 1201 + cfg.seed);
    let gapFrom = 6, gapTo = 6, n = 0, was = false;
    const silent = B => {
      while (B >= gapTo) {
        const len = Math.min(cfg.max, 1 + Math.floor(r() * (2 + n / 2)));
        gapFrom = gapTo + 4 + Math.floor(r() * 5); gapTo = gapFrom + len; n++;
      }
      return B >= gapFrom && B < gapTo;
    };
    return memo(k => {
      const click = [], sw = [];
      let quiet = 0;
      for (let j = 0; j < 4; j++) {
        const B = k * 4 + j;
        if (silent(B)) { quiet++; was = true; continue; }
        click.push({ pos: j, hi: j === 0 });
        if (was) sw.push(j);
        was = false;
      }
      return { beats: 4, tempo: [1, 1], click, part: beatsOf(4), left: null, guide: [], extra: [], cue: null, sw,
        label: quiet ? 'The click is gone: keep every beat going' : 'Tap every beat' };
    });
  };
}

/* ---------- Fill the gaps: the app plays a rhythm; you play every note of the grid it leaves out (complementary rhythm) ---------- */
function fill(cfg) {
  return run => {
    const r = rng(run * 7717 + cfg.seed), R = [];
    const grid = range(4 * cfg.per, i => i / cfg.per);
    const rh = c => {
      while (R.length <= c) {
        let a;
        do a = grid.filter((x, i) => i === 0 || r() < cfg.dens); while (a.length < cfg.min || a.length > grid.length - cfg.min || (R.length && a.join() === R[R.length - 1].join()));
        R.push(a);
      }
      return R[c];
    };
    return memo(k => {
      // each rhythm sounds by itself for a bar first, then you have cfg.every bars to fill it
      const cyc = cfg.every + 1, j = k % cyc, c = Math.floor(k / cyc), app = rh(c), mine = grid.filter(x => !app.includes(x));
      const first = j === 0, fresh = j === 1;
      return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part: first ? [] : mine, left: null, guide: k === 1 ? mine.slice() : [], app,
        extra: app.map(pos => ({ pos, voice: 'clave', vel: 0.7 })), cue: j === cyc - 1 ? { at: 3, text: 'Next bar: listen, a new rhythm', sound: 'bell' } : null,
        sw: fresh ? [0] : [], label: first ? 'Listen, and hear the holes… then play every ' + cfg.unit + ' it leaves out' : 'Play only where the app is silent' };
    });
  };
}

/* ---------- Your bar against the band's: the band counts 4, you count n (polymetre); tap the 1 of your own bar ---------- */
function polymetre(cfg) {
  return () => {
    const cyc = cfg.n;  // bars of 4 before both 1s meet again
    return memo(k => {
      const part = [];
      for (let j = 0; j < 4; j++) if ((k * 4 + j) % cfg.n === 0) part.push(j);
      const guided = Math.floor(k / cyc) % 2 === 0 && k < cyc * 4 || k < cyc;
      return { beats: 4, tempo: [1, 1], click: plainClick(4, true), part, left: [0], guide: guided ? part.slice() : [], extra: [], cue: null, sw: k % cyc === 0 && k ? [0] : [],
        label: (guided ? 'With you: ' : 'On your own: ') + 'your bar is ' + cfg.n + ' beats against the band’s 4, together again every ' + cyc + ' bars' };
    });
  };
}

/* ---------- The exercises ---------- */
export const DALCROZE = [
  { id: 'dz-hop1', tier: 1, name: 'Hop! Quarters ↔ eighths', bpm: [60, 110], make: hop({ seed: 11, first: 8, guideBars: 2, gap: r => 8 + 4 * Math.floor(r() * 2), next: (r, mode) => ({ mode: mode === 'q' ? 'e' : 'q' }) }),
    desc: 'Tap the beat. Every time the bell rings (“hop!”), switch between quarters and eighths on the next bar. Your ear does the work: the change comes a beat after the bell.' },
  { id: 'dz-hop2', tier: 2, name: 'Hop! Up and down the gears', bpm: [50, 90], make: hop({ seed: 23, first: 6, guideBars: 1, gap: r => 4 + Math.floor(r() * 6),
    next: (r, mode) => { const i = GEARS.indexOf(mode), up = i === 0 || (i < GEARS.length - 1 && r() < 0.5); return { mode: GEARS[i + (up ? 1 : -1)], sound: up ? 'bell' : 'low' }; } }),
    desc: 'Half notes, quarters, eighths, triplets, sixteenths. A bell means one gear faster, a low drum one gear slower, starting on the very next beat, anywhere in the bar.' },
  { id: 'dz-hop3', tier: 3, name: 'Hop! Read the sign', bpm: [50, 90], make: hop({ seed: 37, first: 5, guideBars: 1, gap: r => 3 + Math.floor(r() * 5),
    next: (r, mode) => { const x = r(); if (x < 0.12) return { rest: 1 }; if (x < 0.2) return { rest: 4 }; let m; do m = pick(r, ['half', 'q', 'e', 't', 'off']); while (m === mode || (mode === 'none' && m === 'q')); return { mode: m }; } }),
    desc: 'The sign tells you what to do from the next beat: halves, quarters, eighths, triplets, off-beats, skip a beat or rest a whole bar. You have one beat to react.' },
  { id: 'dz-follow1', tier: 1, name: 'Follow me: faster and slower', bpm: [70, 110], make: follow({ seed: 5, lo: 0.75, hi: 1.3, click: true, rit: false, jumps: false }),
    desc: 'The music glides faster and slower (accelerando, ritardando). Tap every beat and stay with it: you are judged against the moving beat, not a fixed one.' },
  { id: 'dz-follow2', tier: 3, name: 'Follow me: no click, with rubato', bpm: [70, 110], make: follow({ seed: 9, lo: 0.75, hi: 1.3, click: false, rit: true, jumps: true }),
    desc: 'No click: only the band’s bass, shaker and clave. The tempo glides, sometimes jumps at a new phrase, and slows into a held last beat at the end of every four bars. Find the beat in the music and tap it.' },
  { id: 'dz-canon1', tier: 2, name: 'Canon: one bar behind', bpm: [60, 100], make: canon({ seed: 3, cells: CELLS.eighths }),
    desc: 'The app plays a new rhythm every bar without stopping. Play each one a bar later, while you are already hearing the next. Quarters and eighths.' },
  { id: 'dz-canon2', tier: 4, name: 'Canon by ear: sixteenths', bpm: [55, 90], hide: true, make: canon({ seed: 7, cells: CELLS.sixteenths }),
    desc: 'The canon with sixteenth rhythms and no dots to read: remember each bar by ear and play it back one bar behind while the next one plays.' },
  { id: 'dz-hands', tier: 2, name: 'Walk and clap: hands swap on hop', bpm: [55, 95], hands: 'need', make: hands({ seed: 13 }), rhythmCtl: true, handLabels: { l: 'the beat, then the rhythm', r: 'the rhythm, then the beat' },
    desc: 'Your left hand walks the beat while your right hand claps a short rhythm. The app plays each new rhythm for a bar first, then you play it back; pick how often a new one comes, or ask to hear it again. When the bell rings, the hands swap on the next bar: the left takes the rhythm, the right the beat.' },
  { id: 'dz-slow', tier: 2, name: 'Twice as slow (augmentation)', bpm: [60, 110], make: stretch({ seed: 17, slow: true }),
    desc: 'Hear a one-bar rhythm, then play it twice as slow across the next two bars: every eighth becomes a quarter.' },
  { id: 'dz-fast', tier: 3, name: 'Twice as fast (diminution)', bpm: [55, 90], make: stretch({ seed: 19, slow: false }),
    desc: 'Hear a two-bar rhythm, then play all of it twice as fast in one bar: every quarter becomes an eighth, every eighth a sixteenth.' },
  { id: 'dz-pickup', tier: 2, name: 'Pickups into 1 (anacrusis)', bpm: [60, 110], make: pickups({ seed: 29 }),
    desc: 'Play the pickup notes and land on 1 with the band. The lead-in prepares, the 1 lands, the ring after it lets go: anacrusis, crusis, metacrusis. A new pickup every two bars.' },
  { id: 'dz-metre1', tier: 2, name: 'Metre on a sign: 2, 3 and 4', bpm: [60, 120], hands: 'may', handLabels: { l: 'every beat', r: 'the 1' }, make: metre({ seed: 31, metres: [2, 3, 4], every: r => 2 + Math.floor(r() * 2), guideNew: true }),
    desc: 'The click is even, with no accent. Tap only the 1 of every bar while the bar changes length: the bell on the last beat says the next metre. With two hands, the left taps every beat, as a conductor’s beat.' },
  { id: 'dz-metre2', tier: 4, name: 'Odd metres on a sign: 2 to 7', bpm: [60, 120], hands: 'may', handLabels: { l: 'every beat', r: 'the 1' }, make: metre({ seed: 41, metres: [2, 3, 4, 5, 6, 7], every: r => 1 + Math.floor(r() * 3), guideNew: false }),
    desc: 'Bars of 2 to 7 beats, changing every one to three bars, an even click and no help on the new 1. Count, and land every 1.' },
  { id: 'dz-gaps', tier: 2, name: 'Keep it going: the click drops out', bpm: [60, 110], make: gaps({ seed: 43, max: 6 }),
    desc: 'Tap every beat. Without warning the click goes quiet for one beat, then longer stretches up to six. Keep the beat inside you and land right on the click when it comes back.' },
  { id: 'dz-fill8', tier: 3, name: 'Fill the gaps: eighths', bpm: [55, 100], make: fill({ seed: 47, per: 2, dens: 0.5, min: 3, every: 4, unit: 'eighth' }),
    desc: 'The app plays a rhythm on the eighths; you play exactly the eighths it leaves out, so together you make a steady stream. A new rhythm every four bars (complementary rhythm).' },
  { id: 'dz-fill16', tier: 4, name: 'Fill the gaps: sixteenths', bpm: [50, 85], make: fill({ seed: 53, per: 4, dens: 0.5, min: 6, every: 4, unit: 'sixteenth' }),
    desc: 'The same on sixteenths: the app’s rhythm and yours fit together like two hands of one drummer. A new rhythm every four bars.' },
  { id: 'dz-poly3', tier: 3, name: 'Your bar of 3 against the band’s 4', bpm: [60, 110], hands: 'may', handLabels: { l: 'the band’s 1', r: 'your 1' }, make: polymetre({ n: 3 }),
    desc: 'The band counts 1 2 3 4; you count 1 2 3 over the same beats and tap only your 1. The two 1s meet again every three bars (polymetre). With two hands, the left also taps the band’s 1.' },
  { id: 'dz-poly5', tier: 4, name: 'Your bar of 5 against the band’s 4', bpm: [60, 110], hands: 'may', handLabels: { l: 'the band’s 1', r: 'your 1' }, make: polymetre({ n: 5 }),
    desc: 'You count in 5 across the band’s 4 and tap only your 1; you meet on the band’s 1 every five bars. With two hands, the left also taps the band’s 1.' }
].map(x => Object.assign({ cat: 'dalcroze', dz: true, beats: 4, plan: [false], testBars: 12 }, x));
DALCROZE.forEach(x => {
  if (/canon|slow|fast|poly3/.test(x.id)) x.testBars = 9;
  if (/fill/.test(x.id)) x.testBars = 10;
  if (x.id === 'dz-poly5') x.testBars = 10;
  if (x.id === 'dz-pickup') x.testBars = 8;
});

/* ---------- Time: the beats of a run, laid out from the bars' tempo glides and held beats ---------- */
/* How long beat j of a bar lasts at `bpm`: the glide's tempo at the beat's middle, times any hold */
export function beatDur(bar, j, bpm) {
  const [a, b] = bar.tempo || [1, 1], mul = a + (b - a) * (j + 0.5) / bar.beats;
  return 60 / (bpm * mul) * ((bar.hold && bar.hold[j]) || 1);
}
/* A walk through a run's beats: a count-in bar (the first bar's length and starting tempo, clicked), then the bars.
   beat(i) gives { k, j, bar, dur, t } with t in seconds from the first beat; k is -1 in the count-in. */
export function Beats(barFn, bpm) {
  const list = [];
  const first = barFn(0), inBeats = first.countIn || first.beats; // a round of two beats still gets a whole bar's count-in
  const countIn = { beats: inBeats, tempo: [first.tempo[0], first.tempo[0]], click: plainClick(inBeats, true), sub: first.sub, part: [], left: null, guide: [], extra: [], cue: null, sw: [], label: 'Count-in…' };
  let k = -1, t = 0;
  const grow = i => {
    while (list.length <= i) {
      const bar = k < 0 ? countIn : barFn(k);
      for (let j = 0; j < bar.beats; j++) { const dur = beatDur(bar, j, bpm()); list.push({ k, j, bar, dur, t }); t += dur; }
      k++;
    }
  };
  return {
    beat(i) { grow(i); return list[i]; },
    /* how many beats the count-in and the first n bars take */
    count(n) { let c = inBeats; for (let q = 0; q < n; q++) c += barFn(q).beats; return c; }
  };
}
/* The notes of one beat (from Beats().beat): { off (seconds after the beat), k, beat, hand, ghost (the app doesn't
   play it with you), sw (the first beat of a change) }. The right hand's line is the part; the left's only with two hands. */
export function beatNotes(x, twoHands = false) {
  if (x.k < 0) return [];
  const out = [];
  const add = (line, hand) => line.filter(p => p >= x.j && p < x.j + 1).forEach(p => out.push({ off: (p - x.j) * x.dur, pos: p, k: x.k, beat: x.j, hand, ghost: !x.bar.guide.includes(p), sw: x.bar.sw.some(s => s <= p && p < s + 1) }));
  add(x.bar.part, 'r');
  if (twoHands && x.bar.left) add(x.bar.left, 'l');
  return out;
}
/* Every place a note is expected, in seconds from the count-in's first beat, for the first n bars */
export function expectedOf(barFn, bpm, n, twoHands = false) {
  const B = Beats(barFn, () => bpm), out = [], total = B.count(n);
  for (let i = 0; i < total; i++) { const x = B.beat(i); beatNotes(x, twoHands).forEach(e => out.push(Object.assign({ t: x.t + e.off }, e))); }
  return out;
}
/* The timing window for a run: under half the closest two notes of a hand's line at the chosen tempo, 35 to 90 ms */
export function windowFor(barFn, bpm, twoHands = false) {
  let g = 1;
  for (let k = 0; k < 16; k++) {
    const b = barFn(k);
    [b.part].concat(twoHands && b.left ? [b.left] : []).forEach(line => {
      const p = line.slice().sort((x, y) => x - y);
      for (let i = 1; i < p.length; i++) g = Math.min(g, p[i] - p[i - 1]);
    });
  }
  return Math.max(0.035, Math.min(0.09, g * 60 / bpm * 0.42));
}
/* Switches caught: a change counts when every note of its first beat was hit */
export function switchesCaught(errs) {
  const by = new Map();
  errs.forEach(x => { if (!x.e.sw) return; const key = x.e.k + ':' + x.e.hand + ':' + x.e.beat; by.set(key, (by.get(key) !== false) && x.d !== null); });
  const all = [...by.values()];
  return { caught: all.filter(Boolean).length, of: all.length };
}
