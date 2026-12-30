/* World Woodshed — Sight-reading's music writer: a setup's switches (src/content/readsetup.js) → a piece to read.
   Pure (no DOM, no clock); test/readgen.test.js writes thousands of pieces and checks each switch both ways.
   A piece has the shape src/notation.js draws: { key, time, bars: [[{ midi, dur, dot?, tie?, tup?, spell?, chord? }]] },
   with `grp` ('3+2') where a five or seven is grouped another way than usual, at written pitch (an octave above sounding).

   What is on turns up: a Writer keeps what its last pieces have not shown yet (`owed`) and writes that first, so what
   doesn't fit in one short piece comes in the next. What is off never does: a bar is filled only from shapes whose every
   note is switched on, and when nothing fills it there is no piece but a reason (`problems` finds it, with a fix). */
import { KEYS, keyScale, keyAlters, spell, durQ } from '../notation.js';
import { FIGS, PLAIN, IN_THREE, IN_TWO, TICKS, evTicks, barOf, GROUPINGS } from './readfigures.js';
import { OPEN, placeOf, clean, setVal, setFig, setAmount, JUMPS, TWO, THREE } from './readsetup.js';

const pickW = (arr, ws, rng) => { let r = rng() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
const pick = (a, rng) => a[Math.floor(rng() * a.length)];
const shuffle = (a, rng) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const onKeys = o => Object.keys(o).filter(k => o[k]);
const pcOf = m => ((m % 12) + 12) % 12;

/* ====================== RHYTHM ====================== */
/* is each note of a shape switched on? (triplet notes go by their figure's own switch) */
function evOk(e, c) {
  if (e.tie && !c.ties) return false;
  if (e.rest) return !!c.rests && (!!e.tup || (!!c.restLens[e.dur] && (!e.dot || !!c.dots[e.dur])));
  if (e.tup) return true;
  return e.dot ? !!c.dots[e.dur] : !!c.vals[e.dur];
}
const STARTS = { 0: '1', 12: 'e', 24: '&', 36: 'a' };
/* where in the beat a note starts, or null where the switch has no say (triplets; in eighth-note times every eighth is a beat's own) */
const startAt = (pos, e, bar) => (e.tup ? null : bar.den === 8 ? (pos % 24 ? (pos % 48 === 12 ? 'e' : 'a') : null) : STARTS[pos % 48] || null);
function startsOk(parts, pos, bar, c, held) {
  let at = pos, prev = held;
  for (const e of parts) {
    if (!e.rest && !prev) { const s = startAt(at, e, bar); if (s && !c.starts[s]) return false; }
    prev = !e.rest && !!e.tie; at += evTicks(e);
  }
  return true;
}
/* a rest on beat 1, on another beat, or off the beat; the plain shapes with a rest keep to the places switched on (a figure's rests are its own) */
const restClass = (pos, bar) => (pos === 0 ? 'one' : (bar.den === 8 ? bar.starts.has(pos) : pos % 48 === 0) ? 'beat' : 'off');
function restsOk(parts, pos, bar, c) { let at = pos; return parts.every(e => { const ok = !e.rest || !!c.restAt[restClass(at, bar)]; at += evTicks(e); return ok; }); }
/* may a plain note stand here without hiding where the beat is? inside a group, over whole groups, or up to the bar line */
function spanOk(pos, len, bar) {
  const end = pos + len, g = bar.groups.find(x => pos >= x[0] && pos < x[1]);
  if (end <= g[1]) return true;
  if (pos === g[0]) return bar.groups.some(x => x[1] === end) || (bar.den !== 8 && end % 48 === 0);
  return end === bar.ticks && pos % 48 === 0 && len >= 144 && bar.den !== 8;
}
/* where a figure may start in this time */
function figAt(f, pos, bar) {
  if (f.times && !f.times.includes(bar.time)) return false;
  if (f.at === 'whole') return pos === 0 && f.len === bar.ticks;
  if (bar.den === 8) return false;
  if (pos + f.len > bar.ticks) return false;
  switch (f.at) {
    case 'beat': return pos % 48 === 0;
    case 'half': return bar.den === 2 ? pos % 96 === 0 : bar.starts.has(pos) || (bar.ticks === 144 && pos % 48 === 0);
    case 'bar': return pos === 0 && (f.bars ? bar.ticks === f.len : true);
    case 'two': return pos === 48 && bar.ticks >= 144;
    case 'end': return pos + f.len === bar.ticks;
    default: return false;
  }
}
/* the cells a setup can use in a bar: { parts, len, w, fig?, can(pos) } */
function cellsFor(c, bar) {
  const out = [], ok = parts => parts.flat().every(e => evOk(e, c)), more = v => (v === 2 ? 3 : 1);
  const plain = (list, can) => list.forEach(x => {
    if (!ok(x.parts)) return;
    const w = x.parts[0].reduce((a, e) => a * (e.rest ? 1 : more(e.dot ? c.dots[e.dur] : c.vals[e.dur])), 1) ** (1 / x.parts[0].length);
    out.push({ parts: x.parts, len: x.len, w: x.w * w, can, single: x.parts[0].length === 1 });
  });
  const group = (n, k = 1) => pos => { const i = bar.groups.findIndex(g => g[0] === pos); return i >= 0 && i + k <= bar.groups.length && bar.groups.slice(i, i + k).every(g => g[1] - g[0] === n * 24); };
  if (bar.den === 8) {
    plain(PLAIN.three.concat(PLAIN.threeR), group(3)); plain(PLAIN.two.concat(PLAIN.twoR), group(2));
    plain([PLAIN.long[0]], group(3, 2)); plain([PLAIN.long[1]], group(2, 2));
  } else {
    PLAIN.simple.concat(PLAIN.rests).forEach(x => plain([x], pos => pos % 48 === 0 && spanOk(pos, x.len, bar)));
  }
  const figs = onKeys(c.figs).map(id => FIGS[id]).filter(f => ok(f.parts));
  figs.forEach(f => {
    const w = (c.figs[f.id] === 2 ? 3 : 1) * 1.1;
    if (bar.den === 8 && f.in) {
      IN_THREE.filter(x => x.fig === f && ok(x.parts)).forEach(x => out.push({ parts: x.parts, len: x.len, w: w * 0.6, fig: f, can: group(3) }));
      IN_TWO.filter(x => x.fig === f).forEach(x => out.push({ parts: x.parts, len: x.len, w, fig: f, can: group(2) }));
    } else out.push({ parts: f.parts, len: f.len, w, fig: f, can: pos => figAt(f, pos, bar) });
  });
  // where notes may start: "more" of a place makes the shapes that use it likelier
  const kinds = ['1', 'e', '&', 'a'].filter(k => c.starts[k] === 2);
  out.forEach(x => {
    x.sync = !!(x.fig && x.fig.sync);
    x.att = x.parts[0].filter((e, i, a) => !e.rest && !(i && a[i - 1].tie)).length;
    x.w *= Math.exp((c.busy - 1) * 0.9 * (x.att * 48 / x.len - 1.2));
    if (kinds.length) { let at = 0; x.parts[0].forEach(e => { if (!e.rest && kinds.includes(startAt(at, e, bar))) x.w *= 1.8; at += evTicks(e); }); }
  });
  return out;
}
/* The bar being written: slots { pos, cell, part } planned, the rest filled from the cells that are not syncopated */
function filler(c, bar, cells) {
  const fill = cells.filter(x => !x.sync && x.parts.length === 1 && !(x.fig && x.fig.at === 'end'));
  const fits = new Map(); // pos → cells that may stand there
  for (let p = 0; p < bar.ticks; p += 24) fits.set(p, fill.filter(x => p + x.len <= bar.ticks && x.can(p) && (x.fig || restsOk(x.parts[0], p, bar, c)) && startsOk(x.parts[0], p, bar, c, false)));
  /* can the bar be filled around the planned slots? */
  const reach = (slots, noRest) => {
    const ok = new Map([[bar.ticks, true]]), next = p => slots.filter(s => s.pos >= p).reduce((a, s) => Math.min(a, s.pos), bar.ticks);
    for (let p = bar.ticks - 12; p >= 0; p -= 12) {
      const s = slots.find(x => x.pos === p);
      if (s) { ok.set(p, !!ok.get(p + s.cell.len)); continue; }
      const lim = next(p);
      ok.set(p, (fits.get(p) || []).some(x => p + x.len <= lim && ok.get(p + x.len) && !(p === 0 && noRest && x.parts[0][0].rest)));
    }
    return ok;
  };
  return {
    fits: (slots, noRest) => !!reach(slots, noRest).get(0),
    write(slots, noRest, last, rng) {
      const ok = reach(slots, noRest); if (!ok.get(0)) return null;
      const out = []; let p = 0;
      while (p < bar.ticks) {
        const s = slots.find(x => x.pos === p);
        let x = s && s.cell;
        if (!s) {
          const lim = slots.filter(y => y.pos > p).reduce((a, y) => Math.min(a, y.pos), bar.ticks);
          const can = fits.get(p).filter(y => p + y.len <= lim && ok.get(p + y.len) && !(p === 0 && noRest && y.parts[0][0].rest));
          // the last bar comes to rest on a long note
          x = pickW(can, can.map(y => y.w * (last && p + y.len === bar.ticks && !y.parts[0][y.parts[0].length - 1].rest ? (evTicks(y.parts[0][y.parts[0].length - 1]) / 24) ** 1.6 : 1)), rng);
        }
        let at = p;
        x.parts[s ? s.part || 0 : 0].forEach((e, i) => { out.push(Object.assign({}, e, { at, fig: x.fig ? x.fig.id : null, head: i === 0 })); at += evTicks(e); });
        p += x.len;
      }
      return out;
    }
  };
}
const SHARE = [0, 0.05, 0.15, 0.3]; // of the time, rests
/* The rhythm of a piece: bars of events, or null when the time can't be filled. owed: Set of features to show first */
function writeRhythm(c, bar, nb, owed, rng) {
  const cells = cellsFor(c, bar), F = filler(c, bar, cells);
  if (!F.fits([], false)) { // only a syncopated figure may fill it: then every bar needs one
    const whole = cells.filter(x => x.parts.length === 1 && x.can(0) && !(x.fig && x.fig.at === 'end') && (x.fig || restsOk(x.parts[0], 0, bar, c)) && startsOk(x.parts[0], 0, bar, c, false) && F.fits([{ pos: 0, cell: x }], false));
    if (!whole.length) return null;
    cells.must = whole;
  }
  const pat = c.same ? Math.min(c.same, nb) : 0, n = pat || nb;
  const plan = Array.from({ length: n }, () => []), needNote = Array(n + 1).fill(false); needNote[0] = true;
  if (!F.fits([], true) && !cells.must) needNote[0] = false; // beat 1 is switched off
  const taken = b => plan[b].reduce((a, s) => a + s.cell.len, 0);
  const held = b => (b > 0 || pat) && plan[(b - 1 + n) % n].some(s => s.cell.fig && s.cell.fig.at === 'end');
  const put = (cell, first) => {
    const span = cell.parts.length, spots = [];
    for (let b = 0; b + span <= n; b++) for (let p = 0; p + cell.len <= bar.ticks; p += 24) if (cell.can(p) && (cell.fig || restsOk(cell.parts[0], p, bar, c))) spots.push([b, p]);
    const out = cell.fig && cell.fig.at === 'end';
    for (const [b, p] of shuffle(spots, rng).slice(0, 24)) {
      if (out && b === n - 1 && !pat) continue; // nothing to push into
      if (out && pat && n === nb) continue;
      let ok = true;
      for (let i = 0; i < span && ok; i++) {
        const slots = plan[b + i].concat([{ pos: p, cell, part: i }]).sort((x, y) => x.pos - y.pos);
        ok = slots.every((s, k) => !k || slots[k - 1].pos + slots[k - 1].cell.len <= s.pos) && startsOk(cell.parts[i], p, bar, c, false)
          && !(p === 0 && (needNote[b + i] || held(b + i)) && cell.parts[i][0].rest) && F.fits(slots, needNote[b + i] || held(b + i));
      }
      const nx = (b + 1) % n;
      if (ok && out) ok = F.fits(plan[nx], true) && !(plan[nx].find(s => s.pos === 0 && s.cell.parts[s.part || 0][0].rest));
      if (!ok) continue;
      for (let i = 0; i < span; i++) plan[b + i].push({ pos: p, cell, part: i });
      if (out) needNote[nx] = true;
      return true;
    }
    if (first && needNote[0] && !cell.fig) return false;
    return false;
  };
  // syncopated figures, as many as the switch says, the ones not shown lately first
  const sync = cells.filter(x => x.sync), byFig = new Map();
  sync.forEach(x => { if (!byFig.has(x.fig.id)) byFig.set(x.fig.id, []); byFig.get(x.fig.id).push(x); });
  if (sync.length && c.sync) {
    let left = Math.max(1, Math.round(n * [0, 0.25, 0.5, 0.9][c.sync]) + (c.sync < 3 && rng() < 0.4 ? 1 : 0));
    const ids = [...byFig.keys()];
    const order = shuffle(ids.filter(id => owed.has('f:' + id)), rng);
    for (let guard = 0; left > 0 && guard < 60; guard++) {
      const id = order.length ? order.shift() : pickW(ids, ids.map(x => (c.figs[x] === 2 ? 3 : 1)), rng);
      const x = pick(byFig.get(id), rng);
      if (put(x)) left -= x.parts.length === 2 ? 2 : 1;
    }
  }
  // what else has to be seen: each figure and note value not shown lately, while there is room (over half a piece stays free)
  const shows = (x, f) => (f[0] === 'f' ? x.fig && x.fig.id === f.slice(2) : f[0] === 'v' ? !x.fig && x.parts[0].some(e => !e.rest && !e.tup && !e.dot && e.dur === f.slice(2)) : f[0] === 'd' ? !x.fig && x.parts[0].some(e => !e.rest && !e.tup && e.dot && e.dur === f.slice(2)) : false);
  let room = n * bar.ticks * 0.6 - plan.reduce((a, _, b) => a + taken(b), 0);
  shuffle([...owed].filter(f => /^[fvd]:/.test(f)), rng).forEach(f => {
    const can = cells.filter(x => !x.sync && shows(x, f)); if (!can.length) return;
    const x = pickW(can, can.map(y => y.w), rng);
    if ((room > 0 || n === 1) && put(x)) room -= x.len;
  });
  const bars = [];
  for (let b = 0; b < n; b++) {
    if (cells.must && !plan[b].length) plan[b].push({ pos: 0, cell: pick(cells.must.filter(x => !(needNote[b] && x.parts[0][0].rest && cells.must.some(y => !y.parts[0][0].rest))), rng) });
    const w = F.write(plan[b], needNote[b] || held(b), b === nb - 1, rng) || F.write(plan[b], false, b === nb - 1, rng);
    if (!w) return null;
    bars.push(w);
  }
  // a phrase of a longer piece sometimes opens with the rhythm of the first one, as written music does
  if (!pat && c.tune === 'tuneful' && nb >= 8) for (let b = 4; b < nb - 1; b++) if (b % 4 < 2 && !plan[b].length && !plan[b - 4].some(s => s.cell.parts.length > 1 || (s.cell.fig && s.cell.fig.at === 'end')) && !needNote[b] && rng() < 0.3) bars[b] = bars[b - 4].map(e => Object.assign({}, e));
  addRests(c, bar, bars, owed, rng, needNote, pat);
  addTies(c, bar, bars, owed, rng, pat, nb);
  let all = bars;
  if (pat) all = Array.from({ length: nb }, (_, b) => bars[b % pat].map(e => Object.assign({}, e)));
  // nothing is held past the end
  const end = all[nb - 1][all[nb - 1].length - 1]; delete end.tie;
  return all.flat().some(e => !e.rest) ? all : null;
}
/* Rests: some plain notes become silence until they take their share of the time */
function addRests(c, bar, bars, owed, rng, needNote, pat) {
  if (!c.rests) return;
  const nb = bars.length, total = nb * bar.ticks, lens = onKeys(c.restLens);
  let want = SHARE[c.rests] * total - bars.flat().filter(e => e.rest && !e.fig).reduce((a, e) => a + evTicks(e), 0);
  if (want < 12) want = 12;
  const spots = [];
  bars.forEach((ev, b) => lens.forEach(L => {
    const t = L === 'w' ? bar.ticks : TICKS[L], step = L === 'w' ? bar.ticks : bar.den === 8 && t > 24 ? 24 : Math.min(t, 48);
    if (L === 'w' && (nb < 3 || b === 0 || b === nb - 1)) return;
    if (L !== 'w' && t >= bar.ticks && !(nb >= 3 && b > 0 && b < nb - 1)) return;
    for (let p = 0; p + t <= bar.ticks; p += step) {
      if (L !== 'w' && !(t <= 24 ? p % t === 0 : spanOk(p, t, bar))) continue;
      const cls = restClass(p, bar);
      if (!c.restAt[cls]) continue;
      if (p === 0 && (needNote[b] || (b === 0 && !pat))) continue;
      spots.push({ b, p, t, L, cls });
    }
  }));
  const owes = s => (owed.has('rl:' + s.L) ? 1 : 0) + (owed.has('ra:' + s.cls) ? 1 : 0);
  // each length has the same say, however many places it fits
  const perLen = {}; spots.forEach(s => { perLen[s.L] = (perLen[s.L] || 0) + 1; });
  const pool = spots.map(s => ({ s, k: Math.log(rng()) / ((1 + 6 * owes(s)) / perLen[s.L]) })).sort((x, y) => y.k - x.k).map(x => x.s);
  const barRest = b => bars[b].filter(e => e.rest).reduce((a, e) => a + evTicks(e), 0);
  for (const s of pool) {
    if (want <= 0) break;
    if (s.t > want * 1.7 && s.t > 48 && !owes(s)) continue;
    const ev = bars[s.b], i = ev.findIndex(e => e.at === s.p); if (i < 0) continue;
    let j = i, at = s.p, ok = true;
    while (j < ev.length && at < s.p + s.t) { const e = ev[j]; if (e.fig || e.tup || e.rest || e.tie) ok = false; at += evTicks(e); j++; }
    if (!ok || at !== s.p + s.t) continue;
    if (i > 0 && ev[i - 1].tie) continue;
    if (s.L !== 'w' && barRest(s.b) + s.t > bar.ticks * 0.6) continue;
    if (s.b === nb - 1 && j === ev.length) continue; // it ends on a note
    if (bars.flat().filter(e => !e.rest).length - (j - i) < 2) continue;
    // a rest beside a rest reads as one longer rest: only where the switch asks for many
    if (c.rests < 3 && ((i > 0 && ev[i - 1].rest) || (ev[j] && ev[j].rest))) continue;
    ev.splice(i, j - i, { dur: s.L, rest: true, at: s.p, bar: s.L === 'w', fig: null });
    want -= s.t; ['rl:' + s.L, 'ra:' + s.cls].forEach(f => owed.delete(f));
  }
}
/* Ties: a note held into the next one, across the kinds of line the switches allow */
const tieClass = (a, z, bar) => {
  if (a.b !== z.b) return 'bar';
  if (bar.den === 8) return bar.starts.has(z.e.at) ? (bar.groups.length % 2 === 0 && z.e.at === bar.groups[bar.groups.length / 2][0] ? 'mid' : 'beat') : null;
  if (z.e.at % 48) return null;
  return bar.starts.has(z.e.at) && bar.den !== 2 ? 'mid' : z.e.at % 48 === 0 ? 'beat' : null;
};
function addTies(c, bar, bars, owed, rng, pat, nbAll) {
  if (!c.ties) return;
  const flat = bars.flatMap((ev, b) => ev.map(e => ({ e, b }))), nb = bars.length;
  const have = () => flat.filter(x => x.e.tie && !x.e.fig).length;
  const cand = [];
  flat.forEach((a, i) => {
    const z = flat[i + 1]; if (!z || a.e.rest || z.e.rest || a.e.tup || z.e.tup || a.e.tie || (i && flat[i - 1].e.tie && !flat[i - 1].e.fig)) return;
    if (z.e.fig && !z.e.head) return; if (a.e.fig && flat[i + 1].e.fig === a.e.fig && !z.e.head) return;
    if (z.e.fig || z.e.tie) return; // a figure starts on its own first note
    if (i + 1 === flat.length - 1 && nb > 1) return; // the last note is struck
    const k = tieClass(a, z, bar); if (!k || !c.tieOver[k]) return;
    // within a bar a tie shows something a longer note can't: it starts off the beat, or crosses the middle
    if (k === 'beat' && bar.den !== 8 && a.e.at % 48 === 0 && !a.e.dot) return;
    // off a switched-off beat only the held note may stand, which is as good as any
    cand.push({ i, k });
  });
  let left = Math.max(rng() < nb / 4 ? 1 : 0, Math.round(nb * [0, 0.25, 0.5, 1][c.ties] * (0.8 + 0.4 * rng()))) - have();
  if (nbAll >= 4 || cand.some(x => owed.has('to:' + x.k))) left = Math.max(left, 1);
  const used = new Set();
  shuffle(cand, rng).sort((x, y) => (owed.has('to:' + y.k) ? 1 : 0) - (owed.has('to:' + x.k) ? 1 : 0)).forEach(({ i, k }, n) => {
    if (left <= 0 || used.has(i - 1) || used.has(i + 1)) return;
    flat[i].e.tie = true; used.add(i); left--;
    if (n >= 0) owed.delete('to:' + k);
  });
}

/* ====================== NOTES ====================== */
/* the written notes a setup allows: on one of its strings, inside its place on the neck and its range */
export function tonesOf(c, open = OPEN) {
  const P = placeOf(c.place), out = new Set();
  c.strings.forEach(s => { for (let f = P.lo; f <= P.hi; f++) out.add(open[s] + f); });
  return [...out].filter(m => (c.lo === null || m >= c.lo) && (c.hi === null || m <= c.hi) && c.tones[m] !== 0 && (c.ledger || (m >= 61 && m <= 80))).sort((a, b) => a - b);
}
/* on the staff or just outside it: D under it to G over it need no ledger line */
const onStaff = step => step >= 29 && step <= 39;
/* can these notes be held at once, each on its own string of the setup, in its place and within four frets? */
export function holdable(notes, c, open = OPEN) {
  const P = placeOf(c.place), ns = notes.slice().sort((a, b) => a - b);
  const go = (i, used, lo, hi) => {
    if (i === ns.length) return true;
    for (const s of c.strings) {
      const f = ns[i] - open[s];
      if (used.includes(s) || f < P.lo || f > P.hi) continue;
      const l = f ? Math.min(lo, f) : lo, h = f ? Math.max(hi, f) : hi;
      if (h - l > 3 && l !== 99) continue;
      if (go(i + 1, used.concat(s), l, h)) return true;
    }
    return false;
  };
  return go(0, [], 99, 0);
}
/* The key's notes as letters: step (octave × 7 + letter) ↔ written midi, so jumps are counted as they look on the staff */
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const midiAt = (step, alters) => Math.floor(step / 7) * 12 + 12 + LETTER_PC[((step % 7) + 7) % 7] + alters[((step % 7) + 7) % 7];
/* a minor key's 7th (and 6th) raised: which letters, as steps above the tonic's */
const canRaise = K => K.minor && K.fifths < 5; // past that it would need double sharps

/* The signs printed beside the notes, as the staff draws them: [{ i, step, alter }] (src/notation.js does the same) */
export function printedSigns(piece) {
  const alt = keyAlters((KEYS[piece.key] || KEYS.C).fifths), out = [];
  let i = 0, prev = null;
  piece.bars.forEach(ev => {
    const st = {};
    ev.forEach(n => {
      if (n.midi != null && !n.slash) (n.chord || [n.midi]).forEach(m => {
        const sp = spell(m, piece.key, n.spell), cur = sp.step in st ? st[sp.step] : alt['CDEFGAB'.indexOf(sp.letter)];
        const heldOn = prev && prev.tie && (prev.chord || [prev.midi]).includes(m);
        if (cur !== sp.alter && !heldOn) out.push({ i, step: sp.step, alter: sp.alter });
        st[sp.step] = sp.alter;
      });
      prev = n; i++;
    });
  });
  return out;
}
const SIGN = { 1: '#', '-1': 'b', 0: 'n', 2: '#', '-2': 'b' };

/* a line of steps through the allowed notes: jumps only of the sizes switched on, home at the end when it is tuneful */
const BASE_JUMP = [0.35, 3, 2.2, 1.3, 0.9, 0.6, 0.45, 0.6];
function walk(c, n, notes, K, alters, owed, rng, o) {
  // notes: [{ step, midi, w }] low to high
  const N = notes.length; if (!N) return null;
  const at = new Map(notes.map((x, i) => [x.step, i])), sizes = onKeys(c.jumps).map(Number);
  const near = notes.map(x => sizes.flatMap(d => (d ? [x.step - d, x.step + d] : [x.step])).filter(s => at.has(s)).map(s => at.get(s)));
  const tonicLetter = 'CDEFGAB'.indexOf(spell(60 + K.tonic, o.key).letter), deg = x => (((x.step - tonicLetter) % 7) + 7) % 7;
  const home = c.tune !== 'random', all = notes.map(() => true);
  const back = goal => { const r = [goal]; for (let k = 1; k < n; k++) r.unshift(notes.map((_, i) => near[i].some(j => r[0][j]))); return r; };
  let reach = home ? back(notes.map(x => deg(x) === 0)) : null;
  if (!reach || !reach[0].some(Boolean)) reach = back(all);
  if (!reach[0].some(Boolean)) return null;
  const strength = c.tune === 'tuneful' ? 1 : c.tune === 'mixed' ? 0.5 : 0;
  const mid = (notes[0].step + notes[N - 1].step) / 2, half = Math.max(3, (notes[N - 1].step - notes[0].step) / 2);
  const seq = [];
  const first = notes.map((x, i) => i).filter(i => reach[0][i]);
  seq.push(pickW(first, first.map(i => notes[i].w * (1 + 4 * strength * (deg(notes[i]) === 0 ? 1 : 0)) * Math.exp(-strength * (((notes[i].step - mid) / half) ** 2))), rng));
  const wantJumps = new Set(sizes.filter(d => owed.has('j:' + d)));
  for (let k = 1; k < n; k++) {
    const p = notes[seq[k - 1]], last = k > 1 ? p.step - notes[seq[k - 2]].step : 0;
    const cand = near[seq[k - 1]].filter(j => reach[k][j]);
    const count = {}; cand.forEach(j => { const d = Math.abs(notes[j].step - p.step); count[d] = (count[d] || 0) + 1; });
    const ws = cand.map(j => {
      const x = notes[j], d = x.step - p.step, ad = Math.abs(d), g = deg(x);
      let w = BASE_JUMP[ad], tune = 1;
      if (ad >= 3) tune *= [0, 2, 4].includes(g) ? 1.5 : 0.8;
      if (Math.abs(last) >= 3) { const turned = Math.sign(d) === -Math.sign(last); tune *= turned ? (ad < Math.abs(last) ? (ad === 1 ? 3 : 1.5) : 0.4) : ad === 1 ? 0.6 : 0.15; }
      if (!d && !last && k > 1) tune *= 0.1;
      if (o.ends[k]) tune *= [0, 2, 4].includes(g) ? 2.5 : 0.5;
      w = (w ** strength) * (tune ** strength) / count[ad] ** (1 - strength) * Math.exp(-(0.25 + 0.6 * strength) * (((x.step - mid) / half) ** 2));
      if (c.jumps[ad] === 2) w *= 3;
      if (wantJumps.has(ad)) w *= 9;
      if (c.shape === 'steps') w *= ad === 1 ? 5 : 1;
      if (c.shape === 'broken') w *= ad === 2 ? 5 : ad === 3 ? 2 : ad === 1 ? 0.35 : 1;
      if (c.shape === 'zigzag' && last && d) w *= Math.sign(d) !== Math.sign(last) ? 5 : 0.4;
      return w * x.w;
    });
    const j = pickW(cand, ws, rng); seq.push(j);
    wantJumps.delete(Math.abs(notes[j].step - p.step));
  }
  return seq.map(i => notes[i]);
}
const LEAN = [1, 8, 6, 4, 3, 2, 1, 1]; // how much oftener a melody goes to the notes a signature changes, by how many it changes

/* the two- and three-note shapes under a top note, as steps below it: { id, kind, below: [-2, -4] } */
function shapesOf(c) {
  const out = [];
  if (c.voices[2]) onKeys(c.two).forEach(k => out.push({ n: 2, id: 'two:' + k, below: [-(+k - 1)] }));
  if (c.voices[3]) onKeys(c.three).forEach(k => {
    const close = { root: [-2, -4], inv1: [-3, -5], inv2: [-2, -5] }[k];
    if (c.open !== 'spread') out.push({ n: 3, id: 'three:' + k, pos: 'close', below: close });
    // spread: root, 5th, 3rd above; 3rd, root, 5th; 5th, 3rd, root
    if (c.open !== 'close') out.push({ n: 3, id: 'three:' + k, pos: 'spread', below: { root: [-5, -9], inv1: [-4, -9], inv2: [-5, -10] }[k] });
  });
  return out;
}
/* the triad a shape spells: its root's step, from the letters (stacked in thirds) */
export function rootOf(steps) {
  const ls = [...new Set(steps.map(s => ((s % 7) + 7) % 7))];
  return ls.find(r => [2, 4].every(d => ls.includes((r + d) % 7))) ?? null;
}
const NEXT_MAJOR = { 0: [3, 4, 5, 1, 2], 1: [4, 4, 3], 2: [5, 3], 3: [4, 0, 1], 4: [0, 0, 5], 5: [1, 3, 4], 6: [0] };
const NEXT_MINOR = { 0: [3, 4, 5, 6, 2], 1: [4], 2: [5, 3], 3: [4, 0], 4: [0, 0, 5], 5: [3, 4, 2, 6], 6: [2, 0] };
const chordName = (rootMidi, third, fifth, key, pref) => { const sp = spell(rootMidi, key, pref); return sp.letter + (sp.alter > 0 ? '#' : sp.alter < 0 ? 'b' : '') + (third === 3 ? (fifth === 6 ? 'dim' : 'm') : fifth === 8 ? 'aug' : ''); };

/* the key a piece is written in: the signature shown (`key`), the notes used (`real`) and, with no signature, which signs they take */
function keyFor(c, owed, rng) {
  if (c.noSig) {
    const real = pick(['G', 'D', 'A', 'E', 'F', 'Bb', 'Eb', 'Ab'].filter(k => (KEYS[k].fifths > 0 ? c.signs['#'] : c.signs.b)).concat(c.signs['#'] || c.signs.b ? [] : ['C']), rng);
    return { key: 'C', real, pref: KEYS[real].fifths > 0 ? '#' : 'b' };
  }
  const due = c.keys.filter(k => owed.has('k:' + k)), key = pick(due.length ? due : c.keys, rng);
  return { key, real: key, pref: null };
}

/* ====================== A PIECE ====================== */
const plainNote = e => { const n = { midi: null, dur: e.bar ? 'w' : e.dur }; if (e.dot) n.dot = true; if (e.tup) n.tup = 3; return n; };
function build(c, owed, rng, o) {
  const due = shuffle(c.times.filter(t => owed.has('m:' + t)), rng), rest = shuffle(c.times.filter(t => !owed.has('m:' + t)), rng);
  let bar = null, rh = null;
  for (const t of due.concat(rest)) { bar = barOf(t, c.group); rh = writeRhythm(c, bar, c.bars, owed, rng); if (rh) break; }
  if (!rh) return { error: 'rhythm' };
  const base = { time: bar.time }; const grp = bar.groups.map(g => (g[1] - g[0]) / (192 / bar.den));
  // an uneven time in eighths always says how it is grouped (its beams and its click follow it); 5/4 and 7/4 when it isn't the usual way
  if ((bar.den === 8 && bar.num % 3) || (GROUPINGS[bar.num] && c.group[bar.num] !== GROUPINGS[bar.num][0])) base.grp = grp.join('+');
  let piece;
  if (c.ex === 'rhythm') piece = Object.assign({ key: 'C' }, base, { bars: rh.map(ev => ev.map(e => { const n = plainNote(e); if (!e.rest) { n.midi = 71; if (e.tie) n.tie = true; } return n; })) });
  else {
    const k = keyFor(c, owed, rng);
    piece = c.ex === 'chart' ? chartOf(c, rh, bar, k, rng) : melodyOf(c, rh, bar, k, owed, rng, o);
    if (!piece || piece.error) return piece || { error: 'notes' };
    piece = Object.assign({ key: k.key }, base, piece);
  }
  addMarks(c, piece, rng);
  piece.figs = [...new Set(rh.flat().map(e => e.fig).filter(Boolean))];
  return piece;
}
function melodyOf(c, rh, bar, k, owed, rng, o) {
  const K = KEYS[k.real], alters = keyAlters(K.fifths), sc = keyScale(k.real), tones = tonesOf(c, o.open), allowed = new Set(tones);
  const hot = keyAlters(K.fifths).map((a, i) => (a ? i : -1)).filter(i => i >= 0);
  const weigh = m => (c.tones[m] === 2 ? 3 : 1) * (c.missed && o.weight ? o.weight(m) : 1);
  const notes = [];
  for (let step = 21; step <= 56; step++) { const m = midiAt(step, alters); if (allowed.has(m) && (c.ledger || onStaff(step))) notes.push({ step, midi: m, w: weigh(m) * (c.ledger === 2 && !onStaff(step) ? 4 : 1) * (c.lean && hot.includes(step % 7) ? LEAN[hot.length] : 1) }); }
  // the attacks: a note held on by a tie is the same one
  const ev = rh.flatMap((x, b) => x.map(e => ({ e, b }))), att = [];
  ev.forEach((x, i) => { const p = ev[i - 1]; if (x.e.rest) return; if (p && !p.e.rest && p.e.tie) { x.a = p.a; return; } x.a = att.length; att.push(x); });
  if (!att.length) return { error: 'notes' };
  const ends = att.map((x, i) => i + 1 < att.length && x.b % 4 === 3 && att[i + 1].b !== x.b);
  if (c.ex === 'chords') return chordsOf(c, rh, bar, k, { K, alters, notes, allowed, ev, att, owed, rng, open: o.open });
  const line = walk(c, att.length, notes, K, alters, owed, rng, { key: k.real, ends });
  if (!line) return { error: 'notes' };
  const cur = line.map(x => ({ midi: x.midi, step: x.step, spell: k.pref }));
  const tonic = 'CDEFGAB'.indexOf(spell(60 + K.tonic, k.real).letter), deg = s => (((s - tonic) % 7) + 7) % 7;
  const raised = (step, midi, up) => { // a minor key's own raised notes
    if (!canRaise(K) || c.minor === 'natural') return midi;
    if (deg(step) === 6 && (c.minor === 'harmonic' || up)) return midi + 1;
    if (deg(step) === 5 && c.minor === 'melodic' && up) return midi + 1;
    return midi;
  };
  // up: the line goes on up from here to the 7th or the key note
  const goesUp = i => { const n = line[i + 1]; return !!n && n.step > line[i].step; };
  line.forEach((x, i) => { const m = raised(x.step, x.midi, goesUp(i)); if (m !== x.midi && allowed.has(m)) { cur[i].midi = m; cur[i].spell = null; } });
  const write = () => {
    let i = -1;
    return rh.map(list => list.map(e => {
      const n = plainNote(e); i++;
      if (e.rest) return n;
      const x = cur[ev[i].a]; n.midi = x.midi; if (x.spell) n.spell = x.spell; if (x.chord) n.chord = x.chord.slice(); if (e.tie) n.tie = true;
      return n;
    }));
  };
  // sharps, flats and naturals beside the notes: a note keeps its letter and moves a half step, usually into the next one
  const have = () => printedSigns({ key: k.key, bars: write() });
  const count = l => { const r = { '#': 0, b: 0, n: 0 }; l.forEach(x => { r[SIGN[x.alter]]++; }); return r; };
  if (c.acc) {
    let left = Math.max(1, Math.min(Math.floor(att.length / 2), Math.round(rh.length * [0, 0.3, 0.7, 2][c.acc] * (0.8 + 0.4 * rng()))));
    const want = new Set(['#', 'b', 'n'].filter(s => owed.has('a:' + s)));
    let before = count(have());
    const tries = [];
    line.forEach((x, i) => { if (i === 0 || i === line.length - 1 || cur[i].midi !== x.midi) return; [1, -1].forEach(d => tries.push({ i, d })); });
    const signOfTry = t => { const m = line[t.i].midi + t.d, sp = spell(m, k.key, t.d > 0 ? '#' : 'b'); return sp.step === line[t.i].step + 0 && !sc.includes(pcOf(m)) && allowed.has(m) ? SIGN[sp.alter] : null; };
    const list = shuffle(tries.map(t => Object.assign(t, { s: signOfTry(t) })).filter(t => t.s && c.signs[t.s]), rng);
    const into = t => { const nx = line[t.i + 1]; return nx && cur[t.i + 1].midi - (line[t.i].midi + t.d) === t.d; };
    let pool = list.filter(into); if (c.move === 'any') pool = list; else if (!pool.length) pool = [];
    const used = new Set();
    for (const only of [true, false]) for (const t of pool) {
      if (left <= 0) break;
      if (used.has(t.i) || used.has(t.i - 1) || used.has(t.i + 1) || (only && !want.has(t.s))) continue;
      const keep = cur[t.i]; cur[t.i] = { midi: line[t.i].midi + t.d, step: line[t.i].step, spell: t.d > 0 ? '#' : 'b', alt: true };
      const now = count(have());
      // a sign that is off must not turn up either as the one that cancels this one later in the bar
      if (['#', 'b', 'n'].some(s => !c.signs[s] && now[s] > before[s])) { cur[t.i] = keep; continue; }
      before = now; used.add(t.i); want.delete(t.s); left--;
    }
  }
  const out = {};
  if (c.chord) {
    const shapes = shapesOf(c), strong = att.map(x => bar.starts.has(x.e.at)), long = att.map((x, i) => ev.filter(y => y.a === i).reduce((a, y) => a + evTicks(y.e), 0) >= 48);
    const can = att.map((x, i) => i).filter(i => !cur[i].alt && !x3(att[i].e) && (c.chordAt === 'any' || (c.chordAt === 'strong' ? strong[i] : long[i])));
    let left = Math.max(1, Math.round(can.length * [0, 0.25, 0.5, 0.95][c.chord])), got = [];
    const place = i => {
      const opts = shapes.map(s => ({ s, ch: voice(line[i].step, s, i) })).filter(x => x.ch);
      if (!opts.length) return false;
      const was = c.acc ? count(have()) : null, x = pickW(opts, opts.map(y => (owed.has('s:' + y.s.id) ? 8 : 1) * (y.s.pos && owed.has('sp:' + y.s.pos) ? 4 : 1)), rng);
      cur[i].chord = x.ch.map(y => y.midi);
      if (was) { const now = count(have()); if (['#', 'b', 'n'].some(s => !c.signs[s] && now[s] > was[s])) { delete cur[i].chord; return false; } } // a sign cancelled inside the chord
      owed.delete('s:' + x.s.id); if (x.s.pos) owed.delete('sp:' + x.s.pos); got.push([i, x.ch]); return true;
    };
    const voice = (top, s, i) => {
      const steps = s.below.map(d => top + d), ms = steps.map(st => ({ step: st, midi: raised(st, midiAt(st, alters), c.minor === 'harmonic' || goesUp(i)) }));
      if (ms.some(x => !allowed.has(x.midi) || !(c.ledger || onStaff(x.step))) || ms.some(x => x.midi >= cur[i].midi)) return null;
      const ch = ms.concat({ step: top, midi: cur[i].midi }).sort((a, b) => a.midi - b.midi);
      return new Set(ch.map(x => x.midi)).size === ch.length && holdable(ch.map(x => x.midi), c, o.open) ? ch : null;
    };
    shuffle(can, rng).forEach(i => { if (left > 0 && place(i)) left--; });
    if (c.names) out.chords = namesOver(rh, got.map(([i, ch]) => [att[i], ch]), k);
  }
  out.bars = write();
  return out;
}
const x3 = e => !!e.tup;
/* chord symbols over the three-note chords: [[{ text, at (quarters) }] per bar] */
function namesOver(rh, got, k) {
  const out = rh.map(() => []);
  let last = '';
  got.sort((a, b) => a[0].b - b[0].b || a[0].e.at - b[0].e.at).forEach(([x, ch]) => {
    const r = rootOf(ch.map(y => y.step)); if (r === null) return;
    const root = ch.find(y => ((y.step % 7) + 7) % 7 === r), up = d => pcOf(ch.find(y => ((y.step % 7) + 7) % 7 === (r + d) % 7).midi - root.midi);
    const text = chordName(root.midi, up(2), up(4), k.key, k.pref);
    if (text !== last) out[x.b].push({ text, at: x.e.at / 48 });
    last = text;
  });
  return out;
}
/* Chords on every note: three-note chords follow a progression, home at the end; two notes at once follow it loosely */
function chordsOf(c, rh, bar, k, x) {
  const { K, alters, notes, allowed, ev, att, owed, rng } = x, shapes = shapesOf(c), nb = rh.length;
  const tonic = 'CDEFGAB'.indexOf(spell(60 + K.tonic, k.real).letter), deg = s => (((s - tonic) % 7) + 7) % 7;
  const harm = canRaise(K) && c.minor !== 'natural';
  const all = [];
  notes.forEach(t => shapes.forEach(s => {
    const steps = s.below.map(d => t.step + d).concat(t.step), root = s.n === 3 ? rootOf(steps) : null, d = root === null ? null : deg(root);
    // a minor key's V has its 3rd raised
    const ms = steps.map(st => midiAt(st, alters) + (harm && deg(st) === 6 && (s.n === 2 || d === 4 || d === 6) ? 1 : 0)).sort((a, b) => a - b);
    if (new Set(ms).size === ms.length && (c.ledger || steps.every(onStaff)) && ms.every(m => allowed.has(m)) && holdable(ms, c, x.open)) all.push({ s, ms, top: ms[ms.length - 1], d, degs: steps.map(deg), w: t.w, ch: steps.map(st => ({ step: st, midi: midiAt(st, alters) + (harm && deg(st) === 6 && (d === 4 || d === 6) ? 1 : 0) })) });
  }));
  if (all.length < 2) return { error: 'chords' };
  const three = all.filter(v => v.d !== null), has = d => three.some(v => v.d === d), plan = [];
  let d = 0;
  for (let b = 0; b < nb; b++) {
    let want = b === nb - 1 || b === 0 ? 0 : b === nb - 2 ? 4 : pick((K.minor ? NEXT_MINOR : NEXT_MAJOR)[d], rng);
    if (three.length && !has(want)) { const o = [0, 4, 3, 5, 1, 2, 6].filter(has); want = pick(o, rng); }
    plan.push(d = want);
  }
  const cur = []; let prev = null; const got = [];
  att.forEach((a, i) => {
    const pcs = [plan[a.b], (plan[a.b] + 2) % 7, (plan[a.b] + 4) % 7];
    const can = all.filter(v => (v.d !== null ? v.d === plan[a.b] : true));
    const v = pickW(can, can.map(y => {
      let w = y.w * (y.d === null ? 3 ** y.degs.filter(z => pcs.includes(z)).length : 2);
      if (prev) { const g = Math.abs(y.top - prev.top); w *= y === prev ? 0.15 : Math.exp(-(c.tune === 'random' ? 0.05 : 0.35) * g); }
      if (owed.has('s:' + y.s.id)) w *= 8; if (y.s.pos && owed.has('sp:' + y.s.pos)) w *= 5;
      return w;
    }), rng);
    prev = v; cur[i] = v; owed.delete('s:' + v.s.id); if (v.s.pos) owed.delete('sp:' + v.s.pos);
    if (v.d !== null) got.push([a, v.ch]);
  });
  let i = -1;
  const bars = rh.map(list => list.map(e => {
    const n = plainNote(e); i++;
    if (!e.rest) { const v = cur[ev[i].a]; n.midi = v.top; n.chord = v.ms.slice(); if (e.tie) n.tie = true; if (k.pref) n.spell = k.pref; }
    return n;
  }));
  const out = { bars };
  if (c.names) out.chords = namesOver(rh, got, k);
  return out;
}
/* A chord chart: slashes in the rhythm, a chord symbol over each bar (sometimes two), V then I at the end */
function chartOf(c, rh, bar, k, rng) {
  const K = KEYS[k.real], sc = keyScale(k.real), nb = rh.length;
  let d = 0;
  const name = deg => {
    const pcs = [0, 2, 4].map(x => sc[(deg + x) % 7]), min = !!K.minor;
    const third = min && deg === 4 ? 4 : pcOf(pcs[1] - pcs[0]);
    return chordName(60 + pcs[0], third, 7, k.real, k.pref) + (deg === 4 && (min || rng() < 0.5) ? '7' : '');
  };
  const NEXT = K.minor ? NEXT_MINOR : NEXT_MAJOR, step = x => { let y = pick(NEXT[x], rng); if ((K.minor && y === 1) || (!K.minor && y === 6)) y = 0; return y; };
  const mid = bar.groups.length % 2 === 0 ? bar.groups[bar.groups.length / 2][0] : null;
  const chords = rh.map((_, b) => {
    const plan = b === nb - 1 || b === 0 ? [0] : b === nb - 2 ? [4] : [step(d)];
    if (mid && b > 0 && b < nb - 2 && rng() < 0.3) plan.push(step(plan[0]));
    d = plan[plan.length - 1];
    return plan.map((x, i) => ({ text: name(x), at: i ? mid / 48 : 0 }));
  });
  return { bars: rh.map(ev => ev.map(e => { const n = plainNote(e); if (!e.rest) { n.midi = 71; n.slash = true; if (e.tie) n.tie = true; } return n; })), chords };
}
/* Accents, staccato and a repeat */
function addMarks(c, piece, rng) {
  const flat = [];
  piece.bars.forEach(ev => { let at = 0; ev.forEach(n => { const p = flat[flat.length - 1]; flat.push({ n, at, held: !!(p && p.n.tie) }); at += durQ(n) * 48; }); });
  const struck = flat.filter(x => x.n.midi != null && !x.held);
  if (c.marks.acc && struck.length) { let any = false; struck.forEach(x => { if (rng() < (x.at % 48 ? 0.22 : 0.1)) { x.n.acc = true; any = true; } }); if (!any) pick(struck, rng).n.acc = true; }
  if (c.marks.stac) { const s = struck.filter(x => !x.n.slash && !x.n.tie && !x.n.dot && !x.n.tup && (x.n.dur === 'q' || x.n.dur === '8')); let any = false; s.forEach(x => { if (rng() < 0.2) { x.n.stac = true; any = true; } }); if (!any && s.length) pick(s, rng).n.stac = true; }
  if (c.marks.rep) {
    const nb = piece.bars.length, len = nb >= 8 ? 4 : nb, a = Math.floor(rng() * Math.floor(nb / len)) * len, b = a + len - 1;
    [b, a - 1].forEach(i => { const ev = piece.bars[i]; if (ev) delete ev[ev.length - 1].tie; }); // nothing is held into or out of the jump
    piece.repeat = [a, b];
  }
}

/* ====================== WHAT IS ON, AND WHAT A PIECE SHOWS ====================== */
/* Every switch that is on, as a feature that should turn up in this exercise */
export function featuresOn(c) {
  const out = [];
  if (c.ex === 'notes' || c.ex === 'sigs') return out;
  onKeys(c.vals).forEach(v => out.push('v:' + v)); onKeys(c.dots).forEach(v => out.push('d:' + v)); Object.keys(c.figs).forEach(f => out.push('f:' + f));
  if (c.rests) { onKeys(c.restLens).forEach(v => out.push('rl:' + v)); onKeys(c.restAt).forEach(v => out.push('ra:' + v)); }
  if (c.ties) onKeys(c.tieOver).forEach(v => out.push('to:' + v));
  c.times.forEach(t => out.push('m:' + t));
  if (c.ex !== 'rhythm' && !c.noSig) c.keys.forEach(k => out.push('k:' + k));
  if (c.ex === 'melody') {
    onKeys(c.jumps).forEach(j => out.push('j:' + j));
    if (c.acc) onKeys(c.signs).forEach(s => out.push('a:' + s));
  }
  if ((c.ex === 'melody' && c.chord) || c.ex === 'chords') shapesOf(c).forEach(s => { out.push('s:' + s.id); if (s.pos) out.push('sp:' + s.pos); });
  ['acc', 'stac', 'rep'].forEach(m => { if (c.marks[m] && !(c.ex === 'chart' && m === 'stac')) out.push('x:' + m); });
  return [...new Set(out)];
}
/* What a written piece shows, read back from its notes alone, and how the writer says which figures it used (`figs`) */
export function featuresIn(piece) {
  const out = new Set((piece.figs || []).map(f => 'f:' + f)), bar = barOf(piece.time, piece.grp ? { [piece.time.split('/')[0]]: piece.grp } : {});
  out.add('m:' + piece.time); out.add('k:' + piece.key);
  let prev = null, prevMidi = null, prevB = 0;
  piece.bars.forEach((ev, b) => {
    let at = 0;
    ev.forEach(n => {
      const full = ev.length === 1 && n.midi == null && n.dur === 'w', t = full ? bar.ticks : durQ(n) * 48;
      if (n.midi == null) {
        if (!n.tup) { out.add('rl:' + n.dur); out.add('ra:' + restClass(at, bar)); }
      } else {
        if (!n.tup) out.add((n.dot ? 'd:' : 'v:') + n.dur);
        const held = prev && prev.tie;
        if (held) { const k = tieClass({ b: prevB }, { b, e: { at } }, bar); if (k) out.add('to:' + k); } else {
          if (prevMidi) { const s = x => spell(x.midi, piece.key, x.spell).step; if (!n.slash) out.add('j:' + Math.abs(s(n) - s(prevMidi))); }
          prevMidi = n;
        }
        if (n.acc) out.add('x:acc'); if (n.stac) out.add('x:stac');
        if (n.chord && n.chord.length > 1) {
          const st = n.chord.map(m => spell(m, piece.key, n.spell).step).sort((x, y) => x - y);
          if (st.length === 2) out.add('s:two:' + (st[1] - st[0] + 1));
          else { const r = rootOf(st), low = (((st[0] - r) % 7) + 7) % 7; out.add('s:three:' + (low === 0 ? 'root' : low === 2 ? 'inv1' : 'inv2')); out.add('sp:' + (st[2] - st[0] > 7 ? 'spread' : 'close')); }
        }
      }
      prev = n; prevB = b; at += t;
    });
  });
  printedSigns(piece).forEach(s => out.add('a:' + SIGN[s.alter]));
  if (piece.repeat) out.add('x:rep');
  return out;
}

/* ====================== NOTE CARDS ======================
   One note at a time (the Notes exercise): the notes to ask for, those switched to “more” (and, leaning to the
   signature, those it changes) several times over, and a card for one: its key, its note and its name. */
const signOf = a => (a > 0 ? '#' : a < 0 ? 'b' : 'n');
function cardWays(c, m) { // each way a setup may show a note: { key, spell, plain }
  const ways = [], keys = c.noSig ? ['C'] : c.keys;
  keys.forEach(key => {
    if (keyScale(key).includes(pcOf(m))) { ways.push({ key, spell: null, plain: true }); return; }
    if (!c.acc && !c.noSig) return;
    ['#', 'b'].forEach(p => { const sp = spell(m, key, p); if (Math.abs(sp.alter) < 2 && c.signs[signOf(sp.alter)] && !ways.some(w => w.key === key && w.name === sp.name)) ways.push({ key, spell: p, plain: false, name: sp.name }); });
  });
  return ways;
}
export function cardPool(c, open = OPEN) {
  const out = [];
  tonesOf(c, open).forEach(m => {
    const ways = cardWays(c, m); if (!ways.length) return;
    const hot = c.lean && ways.some(w => w.plain && spell(m, w.key).alter), beside = ways.every(w => !w.plain);
    const n = (c.tones[m] === 2 ? 3 : 1) * (hot ? 3 : 1) * (beside && c.acc === 3 ? 2 : 1);
    for (let i = 0; i < n; i++) out.push(m);
  });
  return out;
}
export function cardFor(c, m, rng = Math.random) {
  const ways = cardWays(c, m), beside = ways.filter(w => !w.plain), plain = ways.filter(w => w.plain);
  const w = pick(beside.length && (!plain.length || rng() < [0, 0.15, 0.3, 0.5][c.acc]) ? beside : plain.length ? plain : [{ key: c.noSig ? 'C' : c.keys[0], spell: null }], rng);
  const sp = spell(m, w.key, w.spell), note = { midi: m, dur: 'w' }; if (w.spell) note.spell = w.spell;
  return { key: w.key, note, letter: sp.letter, alter: sp.alter, name: sp.name };
}

/* ====================== THE WRITER ====================== */
/* new Writer(cfg, { rng, open (your open strings, written), weight(midi) }): next() → a piece, or { error } */
export class Writer {
  constructor(cfg, o = {}) { this.c = clean(cfg); this.o = Object.assign({ rng: Math.random, open: OPEN }, o); this.all = featuresOn(this.c); this.owed = new Set(this.all); this.stuck = 0; }
  next() {
    const c = this.c, rng = this.o.rng;
    let piece = null;
    for (let i = 0; i < 12; i++) {
      const owed = new Set(this.owed);
      piece = build(c, owed, rng, this.o);
      if (piece && !piece.error) break;
    }
    if (piece.error) return piece;
    const n = this.owed.size; featuresIn(piece).forEach(f => this.owed.delete(f));
    // all shown, or what is left can't come (problems says so on the page): start round again
    this.stuck = this.owed.size === n ? this.stuck + 1 : 0;
    if (!this.owed.size || this.stuck > 2) { this.owed = new Set(this.all); this.stuck = 0; }
    return piece;
  }
}

/* ---------- when the switches can't do it ----------
   problems(cfg): what can't be written, in words, each with one change that mends it: [{ text, fix: { label, cfg } | null, hard }].
   hard: no piece can be written at all; quiet: a choice inside a switch (half rests, ties over the middle of the bar)
   that has no place here while others of its kind do, which the board shows on the switch itself. Found by writing: a few pieces, and what never turned up in them. */
const NAMES = { w: 'whole', h: 'half', q: 'quarter', 8: 'eighth', 16: 'sixteenth' };
export function featureName(f) {
  const i = f.indexOf(':'), k = f.slice(0, i), v = f.slice(i + 1);
  switch (k) {
    case 'v': return NAMES[v][0].toUpperCase() + NAMES[v].slice(1) + ' notes';
    case 'd': return 'Dotted ' + NAMES[v] + ' notes';
    case 'f': return '“' + FIGS[v].name + '”';
    case 'rl': return (v === 'w' ? 'Whole-bar' : NAMES[v][0].toUpperCase() + NAMES[v].slice(1)) + ' rests';
    case 'ra': return 'Rests ' + { one: 'on beat 1', beat: 'on the other beats', off: 'off the beat' }[v];
    case 'to': return 'Ties over ' + { beat: 'a beat', mid: 'the middle of the bar', bar: 'the bar line' }[v];
    case 'm': return 'Bars of ' + v;
    case 'k': return 'The key of ' + v.replace('b', '♭').replace('#', '♯');
    case 'j': return JUMPS.find(x => x[0] === v)[1];
    case 'a': return { '#': 'Sharps', b: 'Flats', n: 'Naturals' }[v];
    case 's': { const [n, id] = v.split(':'); return n === 'two' ? TWO.find(x => x[0] === id)[1] : 'Chords in ' + THREE.find(x => x[0] === id)[1].toLowerCase(); }
    case 'sp': return v === 'spread' ? 'Spread chords' : 'Close chords';
    default: return { acc: 'Accents', stac: 'Staccato', rep: 'Repeat signs' }[v] || f;
  }
}
/* features that never turn up in n pieces, or { error } */
export function missing(c, n = 14, o = {}) {
  const W = new Writer(c, o), left = new Set(W.all);
  for (let i = 0; i < n && (left.size || !i); i++) { const p = W.next(); if (p.error) return p; featuresIn(p).forEach(f => left.delete(f)); }
  return { left: [...left] };
}
const with_ = (c, v) => clean(Object.assign(JSON.parse(JSON.stringify(c)), v));
/* one change each, the smallest first */
function fixesFor(c, f) {
  const out = [], add = (label, cfg) => out.push({ label, cfg }), k = f ? f[0] : '';
  ['q', '8', 'h'].forEach(v => { if (!c.vals[v]) add('Turn on ' + NAMES[v] + ' notes', setVal(c, 'vals', v, 1)); });
  if (!c.dots.h) add('Turn on dotted halves', setVal(c, 'dots', 'h', 1));
  if (!c.dots.q) add('Turn on dotted quarters', setVal(c, 'dots', 'q', 1));
  if (!c.vals[16]) add('Turn on sixteenths', setVal(c, 'vals', '16', 1));
  if (Object.values(c.starts).some(v => !v)) add('Let notes start anywhere in the beat', with_(c, { starts: { 1: 1, e: 1, '&': 1, a: 1 } }));
  if (!c.rests) add('Turn on a few rests', setAmount(c, 'rests', 1));
  if (c.same) add('Let the rhythm change from bar to bar', with_(c, { same: 0 }));
  if (!c.times.includes('4/4')) add('Add 4/4', with_(c, { times: c.times.concat('4/4') }));
  if (k === 'f') { const t = FIGS[f.slice(2)]; (t.times || []).forEach(x => { if (!c.times.includes(x)) out.unshift({ label: 'Add ' + x, cfg: with_(c, { times: c.times.concat(x) }) }); }); }
  if (c.bars < 8) add('Make it 8 bars', with_(c, { bars: 8 }));
  return out;
}
function noteFixes(c) {
  const out = [], add = (label, v) => out.push({ label, cfg: with_(c, v) });
  if (c.lo !== null || c.hi !== null) add('Use the whole range', { lo: null, hi: null });
  if (c.strings.length < 6) add('Use all six strings', { strings: [0, 1, 2, 3, 4, 5] });
  if (!c.ledger) add('Turn on ledger lines', { ledger: 1 });
  if (Object.values(c.tones).includes(0)) add('Bring back the notes you left out', { tones: Object.fromEntries(Object.entries(c.tones).filter(x => x[1])) });
  if (!c.jumps[1]) add('Turn on 2nds', { jumps: Object.assign({}, c.jumps, { 1: 1 }) });
  if (c.move === 'into' && c.acc) add('Let sharps and flats move anywhere', { move: 'any' });
  if (c.chordAt !== 'any') add('Let chords come anywhere', { chordAt: 'any' });
  if (!c.keys.includes('G') && c.acc) add('Add the key of G', { keys: c.keys.concat('G') });
  if (!c.keys.includes('F') && c.acc) add('Add the key of F', { keys: c.keys.concat('F') });
  if (c.place !== 'all') add('Use the whole neck', { place: 'all', lo: null, hi: null });
  return out;
}
export function problems(cfg, o = {}) {
  const c = clean(cfg); if (c.bars > 8) c.bars = 8; // as true of eight bars, and quicker to find out
  const long = p => { if (p.fix && cfg.bars > 8 && p.fix.cfg.bars === 8) p.fix = { label: p.fix.label, cfg: Object.assign({}, p.fix.cfg, { bars: cfg.bars }) }; return p; };
  return findProblems(c, o).map(long);
}
const SUB = /^(rl|ra|to|a|sp):/;
function findProblems(c, o) {
  if (c.ex === 'sigs') return [];
  if (c.ex === 'notes') return cardPool(c, o.open).length ? [] : [{ hard: true, text: 'These switches leave no note to read.', fix: noteFixes(c).find(x => cardPool(x.cfg, o.open).length) || null }];
  const out = [], works = (x, f) => { const m = missing(x.cfg, f ? 10 : 2, o); return !m.error && (!f || !m.left.includes(f)); };
  // a time that nothing fills
  c.times.forEach(t => {
    const one = with_(c, { times: [t], ex: 'rhythm' }), m = missing(one, 1, o);
    if (!m.error) return;
    const v = onKeys(c.vals).filter(x => x !== '16').map(x => NAMES[x] + ' notes').concat(onKeys(c.dots).map(x => 'dotted ' + NAMES[x] + 's'));
    const fix = fixesFor(c).find(x => !missing(with_(x.cfg, { times: [t], ex: 'rhythm' }), 1, o).error) || (c.times.length > 1 ? { label: 'Leave out ' + t, cfg: with_(c, { times: c.times.filter(x => x !== t) }) } : null);
    out.push({ hard: c.times.length === 1, text: (v.length ? v.join(', ').replace(/^./, x => x.toUpperCase()) : 'These figures') + ' alone can’t fill a bar of ' + t + '.', fix });
  });
  if (out.some(x => x.hard)) return out;
  const m = missing(c, 14, o);
  if (m.error) return out.concat({ hard: true, text: m.error === 'chords' ? 'No chord like this can be held here.' : tonesOf(c, o.open).length ? 'These jumps can’t make a line from the notes left.' : 'These switches leave no note to read.', fix: noteFixes(c).find(x => works(x)) || null });
  const bad = m.left.filter(f => !(f.startsWith('m:') && out.length)).filter(f => missing(c, 30, o).left.includes(f));
  let looked = 0;
  bad.forEach(f => {
    // one of several choices of its kind: quiet, unless none of them can come
    const kind = f.slice(0, f.indexOf(':') + 1), all = featuresOn(c).filter(x => x.startsWith(kind));
    if (SUB.test(f) && all.some(x => !bad.includes(x))) { out.push({ text: featureName(f) + ' have no place in these switches.', feature: f, fix: null, quiet: true }); return; }
    const list = /^[jas]p?:/.test(f) ? noteFixes(c).concat(fixesFor(c)) : fixesFor(c, f).concat(noteFixes(c));
    out.push({ text: featureName(f) + ' can’t come up with these switches.', feature: f, fix: looked++ < 3 ? list.find(x => works(x, f)) || null : null });
  });
  return out;
}
/* A mix with whatever can't come up in it switched off (Surprise me) */
export function tidy(cfg, o = {}) {
  let c = clean(cfg);
  for (let i = 0; i < 3; i++) {
    const short = Object.assign({}, c, { bars: Math.min(8, c.bars) }), m = missing(short, 20, o);
    if (m.error) return m.error === 'rhythm' ? clean(Object.assign({}, c, { vals: { w: 0, h: 1, q: 1, 8: 1, 16: 0 }, dots: { h: 1, q: 1, 8: 0 }, figs: {}, sync: 0 })) : clean(Object.assign({}, c, { jumps: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 0, 6: 0, 7: 0 }, chord: 0, place: 'open', lo: null, hi: null }));
    const off = m.left.filter(f => /^[fvd]:/.test(f)); if (!off.length) return c;
    off.forEach(f => { const v = f.slice(2); c = f[0] === 'f' ? setFig(c, v, 0) : setVal(c, f[0] === 'v' ? 'vals' : 'dots', v, 0); });
  }
  return c;
}
