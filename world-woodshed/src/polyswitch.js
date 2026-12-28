/* World Woodshed — Polyrhythm switch: going back and forth between polyrhythms without losing the beat (Rhythm gym).
   Plain functions, no imports: test/polyswitch.test.js. Played by src/tools/dalcroze.js, beat by beat, so it makes the
   same bars as src/dalcroze.js; here a bar is one round of the polyrhythm (3 against 2 is a bar of two beats).
   A run is a list of stretches (segments), each one rhythm for some rounds. Four kinds of change between them:
     new    the beat stays, the line on top changes (3 against 2, then 4 against 3)
     inout  the plain beat, then a polyrhythm over it, and back
     swap   the sound stays and the other line becomes the beat (3:2 turns into 2:3, the click now on what was the 3)
     trade  you and the app play one line each, then change lines (with two pads, your hands change lines)
   The next rhythm is shown a round ahead and a bell rings on the last beat before it. Help fades as a rhythm comes
   back: the app plays both lines, then only the beat, then only beat 1; a missed change brings some of it back, and
   when the order is shuffled that change comes back more often. */

const rng = seed => { seed = Math.abs(Math.floor(seed)) % 233280; return () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; };
const range = (n, f = i => i) => Array.from({ length: n }, (_, i) => f(i));

/* The rhythms, by the id of their own exercise in the gym; `beat` is the plain beat */
export const RATIOS = { beat: null, p32: [3, 2], p23: [2, 3], p43: [4, 3], p34: [3, 4], p54: [5, 4], p45: [4, 5], p53: [5, 3], p74: [7, 4] };
export const ratioName = id => (RATIOS[id] ? RATIOS[id].join(':') : 'Beat');
export const KINDS = {
  new: { name: 'New rhythm', text: 'The beat stays the same and the line on top of it changes.' },
  inout: { name: 'In and out', text: 'Play the plain beat, go into a polyrhythm, then come back out to the beat.' },
  swap: { name: 'Swap the beat', text: 'The sound stays the same, but the other line becomes the beat: 3:2 turns into 2:3 and the click moves to what was the 3.' },
  trade: { name: 'Trade lines', text: 'You play one line and the app the other, then you change over. With two hands, your hands change lines.' }
};
export const EVERY = [1, 2, 4, 8, 0]; // rounds to a change; 0 is by surprise
export const HELP = { fade: 'Fades', both: 'Both lines', beat: 'Only the beat', one: 'Only beat 1' };
export const SWITCH_PRESETS = [
  { name: '3:2 ↔ 2:3', seq: ['p32', 'p23'] },
  { name: '3:2 ↔ 4:3', seq: ['p32', 'p43'] },
  { name: '3:4 ↔ 5:4', seq: ['p34', 'p54'] },
  { name: 'Everything', seq: ['beat', 'p32', 'p23', 'p43', 'p34', 'p54', 'p45', 'p53', 'p74'], random: true }
];

/* A saved or half-made choice made safe */
export function switchOpts(o) {
  o = o || {};
  const kind = KINDS[o.kind] ? o.kind : 'new';
  let seq = [...new Set((Array.isArray(o.seq) ? o.seq : []).filter(k => k in RATIOS))];
  if (!seq.some(k => RATIOS[k])) seq = SWITCH_PRESETS[0].seq.slice();
  return { kind, seq, random: !!o.random, every: EVERY.includes(o.every) ? o.every : 4, help: HELP[o.help] ? o.help : 'fade' };
}
/* The rhythms a run goes through: a new rhythm needs two to go between, so one alone takes turns with the beat; the
   beat is no polyrhythm to go into, swap or trade; and to swap, 3:2 and 2:3 are one and the same */
export function runSeq(o) {
  if (o.kind === 'new') return o.seq.length > 1 ? o.seq : ['beat'].concat(o.seq);
  const seq = o.seq.filter(k => RATIOS[k]);
  if (o.kind !== 'swap') return seq;
  const seen = new Set();
  return seq.filter(k => { const key = RATIOS[k].slice().sort().join(); if (seen.has(key)) return false; seen.add(key); return true; });
}

/* Words to say: one syllable for every place where either line sounds. The ones on your line are marked. */
const SAY = { '2,3': 'nice cup of tea', '3,4': 'pass the bread and but ter', '4,5': 'I’m look ing for a home to buy' };
export function sayFor(n, m, yours = n) {
  const text = SAY[[n, m].sort().join()];
  if (!text) return null;
  const at = [...new Set(range(n, i => i * m).concat(range(m, i => i * n)))].sort((a, b) => a - b); // in n × m small steps
  const step = yours === n ? m : n;
  return text.split(' ').map((t, i) => ({ t, on: at[i] % step === 0 }));
}

const MISS_WEIGHT = 2, MISS_MAX = 3;
export const changeKey = (a, b) => a + ' → ' + b;
/* What one stretch is called in a list of changes: 3:2, Beat, or which line is yours when trading */
export const segName = g => (!g.n ? 'Beat' : g.role === 'beat' ? g.n + ':' + g.m + ' (the ' + g.m + ')' : g.trade ? g.n + ':' + g.m + ' (the ' + g.n + ')' : g.n + ':' + g.m);

/* The stretches of a run: { id, n, m, mul (the beat's speed against the chosen tempo), role: 'line' | 'beat' (which
   line is yours), rounds, visit }. ctl.miss ({ change: times missed }) weighs a shuffled order as the run goes on. */
function planner(o, r, ctl) {
  const seq = runSeq(o), segs = [], visits = {};
  let turn = 0, last = null;
  const nextId = from => {
    if (seq.length < 2) return seq[0];
    if (!o.random) return seq[turn++ % seq.length];
    const pool = seq.filter(k => k !== last);
    // a new rhythm: this very change; the other kinds: any change in or out of that rhythm
    const missed = k => Object.entries(ctl.miss || {}).reduce((a, [ch, c]) => a + ((o.kind === 'new' ? ch === changeKey(from, ratioName(k)) : ch.includes(ratioName(k))) ? c : 0), 0);
    const w = pool.map(k => 1 + MISS_WEIGHT * Math.min(MISS_MAX, missed(k)));
    let x = r() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < pool.length - 1 && (x -= w[i]) >= 0) i++;
    return pool[i];
  };
  const put = (id, extra) => {
    const [n, m] = RATIOS[id] || [0, 0], key = id + (extra && extra.role === 'beat' ? '*' : '') + (extra && extra.mul ? '~' : '');
    const g = Object.assign({ id, n, m, mul: 1, role: 'line', rounds: o.every || 2 + Math.floor(r() * 6), visit: visits[key] || 0, key }, extra);
    visits[key] = g.visit + 1;
    segs.push(g);
  };
  const more = () => {
    const from = segs.length ? segName(segs[segs.length - 1]) : '';
    const id = nextId(from);
    last = id;
    if (o.kind === 'inout') { put('beat'); put(id); return; }
    if (o.kind === 'trade') { put(id, { trade: 1 }); put(id, { trade: 1, role: 'beat' }); return; }
    if (o.kind === 'swap') {
      const [n, m] = RATIOS[id];
      put(id); put(id, { n: m, m: n, mul: n / m });
      // home again before another rhythm, so the beat it starts on is the one you began with
      if (seq.length > 1) put(id);
      return;
    }
    put(id);
  };
  return i => {
    while (segs.length <= i) more();
    // the plain beat counts in the bars of the rhythm after it, so going in is on its 1
    if (!segs[i].m) { while (segs.length <= i + 1) more(); segs[i].m = segs[i + 1].m || 4; }
    return segs[i];
  };
}

const beatsLine = m => range(m);
const lineOf = (n, m) => range(n, i => i * m / n);
/* How much the app plays on round q of a stretch: 2 both lines, 1 the beat, 0 only beat 1 */
export function helpAt(o, g, q, back = 0) {
  if (o.help !== 'fade') return { both: 2, beat: 1, one: 0 }[o.help];
  const level = Math.max(0, Math.min(3, g.visit) - back);
  if (level === 0) return q < Math.ceil(g.rounds / 2) ? 2 : 1;
  if (level === 1) return 1;
  return level === 2 && q === 0 ? 1 : 0;
}

/* The bars. opts: switchOpts' choices, with `two` (two pads) and ctl: { miss: { change: n }, back: { key: levels of help
   to bring back } }, read as each bar is made. Without ctl a run is the same every time. */
export function switchRun(run, opts = {}) {
  const o = switchOpts(opts), ctl = opts.ctl || {}, two = !!opts.two;
  const seg = planner(o, rng(run * 7919 + 61), ctl);
  const bars = [];
  let i = 0, q = 0;
  const name = g => {
    if (!g.n) return 'Just the beat';
    if (g.trade) return two ? (g.role === 'beat' ? 'Left ' + g.n + ', right ' + g.m : 'Right ' + g.n + ', left ' + g.m) : 'You ' + (g.role === 'beat' ? g.m : g.n) + ', app ' + (g.role === 'beat' ? g.n : g.m);
    return g.n + ' against ' + g.m;
  };
  // short beside the name, so it stays on one line of a small phone; the sign on the last beat says more
  const swaps = (g, nx) => nx.id === g.id && nx.n && nx.key !== g.key;
  const coming = (g, nx) => (!nx.n ? 'the beat' : nx.trade && swaps(g, nx) ? 'swap' : nx.n + ':' + nx.m);
  const sign = (g, nx) => (!nx.n ? 'Just the beat' : !swaps(g, nx) ? nx.n + ':' + nx.m : nx.trade ? (two ? 'Hands swap' : 'Swap lines') : 'The ' + nx.m + ' is the beat') + '!';
  const make = () => {
    const g = seg(i), last = q === g.rounds - 1, nx = seg(i + 1), changes = nx.key !== g.key;
    const beats = beatsLine(g.m), line = g.n ? lineOf(g.n, g.m) : beats, mine = g.role === 'beat' ? beats : line, other = g.role === 'beat' ? line : beats;
    const help = helpAt(o, g, q, (ctl.back && ctl.back[g.key]) || 0);
    const extra = [];
    // trading, the other line is the app's own part, whatever help is left
    if (g.trade && !two) other.forEach(pos => extra.push({ pos, voice: g.role === 'beat' ? 'high' : 'low', vel: 0.8 }));
    const bar = {
      beats: g.m, tempo: [g.mul, g.mul], sub: g.n || 4, count: g.n * g.m > 0 && g.n * g.m <= 12,
      click: help ? beats.map(b => ({ pos: b, hi: b === 0 })) : [{ pos: 0, hi: true }],
      part: mine, left: g.trade && g.role === 'beat' ? line : beats, guide: help === 2 ? (two ? line : mine) : [], extra,
      app: g.trade && !two && g.role === 'beat' ? line : null,
      cue: last && changes ? { at: g.m - 1, text: sign(g, nx), sound: 'bell' } : null,
      sw: q === 0 && i > 0 && seg(i - 1).key !== g.key ? beats : [],
      hands: g.trade ? { l: 'the ' + (g.role === 'beat' ? g.n : g.m), r: 'the ' + (g.role === 'beat' ? g.m : g.n) } : { l: 'the beat', r: g.n ? 'the ' + g.n : 'the beat too' },
      label: name(g) + (last && changes && o.every ? ' · next: ' + coming(g, nx) : ''),
      say: g.n ? sayFor(g.n, g.m, g.role === 'beat' ? g.m : g.n) : null,
      change: q === 0 && i > 0 && seg(i - 1).key !== g.key ? changeKey(segName(seg(i - 1)), segName(g)) : null, key: g.key, help
    };
    if (!bars.length) bar.countIn = g.m * Math.ceil(4 / g.m);
    if (last) { i++; q = 0; } else q++;
    return bar;
  };
  return k => { while (bars.length <= k) bars.push(make()); return bars[k]; };
}

/* A test: every change of the mix, two rounds to a rhythm (one when you chose one), help fading as it goes */
export function switchTest(opts) {
  const o = switchOpts(opts), n = runSeq(o).length, every = o.every === 1 ? 1 : 2;
  const segs = { new: 2 * n + 1, inout: 4 * n, swap: n > 1 ? 3 * n : 5, trade: n > 1 ? 2 * n + 1 : 5 }[o.kind];
  return { bars: Math.max(12, Math.min(30, segs * every)), opts: Object.assign({}, o, { every, two: !!opts.two }) };
}

/* Which changes landed, from the scored notes ({ e: { k, sw }, d }) of a run: a change lands when its whole first round
   is in time, one slip allowed in a round of five notes or more. → [{ k, change, ok }] in order */
export function landings(errs, barAt) {
  const by = new Map();
  errs.forEach(x => { if (!x.e.sw) return; const g = by.get(x.e.k) || { n: 0, miss: 0 }; g.n++; if (x.d === null) g.miss++; by.set(x.e.k, g); });
  return [...by].sort((a, b) => a[0] - b[0]).map(([k, g]) => ({ k, change: barAt(k).change, ok: g.miss <= (g.n >= 5 ? 1 : 0) }));
}
/* The change missed most often: { change, missed, of } or null when all landed */
export function hardest(list) {
  const by = {};
  list.forEach(x => { const g = by[x.change] = by[x.change] || { change: x.change, missed: 0, of: 0 }; g.of++; if (!x.ok) g.missed++; });
  return Object.values(by).filter(g => g.missed).sort((a, b) => b.missed / b.of - a.missed / a.of || b.missed - a.missed)[0] || null;
}
/* The two rhythms of a change by their ids, to practise only those; null for a swap or a trade within one rhythm */
export function pairOf(change) {
  const id = nm => Object.keys(RATIOS).find(k => ratioName(k) === nm);
  const p = String(change).split(' → ').map(id);
  return p.length === 2 && p[0] && p[1] && p[0] !== p[1] ? p : null;
}

export const POLYSWITCH = {
  id: 'poly-switch', cat: 'poly', dz: true, switch: true, tier: 2, name: 'Polyrhythm switch: back and forth', beats: 4, bpm: [60, 110], plan: [false], testBars: 12, hands: 'may',
  handLabels: { l: 'the beat', r: 'the line on top' }, make: switchRun, test: switchTest,
  desc: 'Go back and forth between polyrhythms without losing the beat. Knowing 3 against 2 and 4 against 3 one at a time isn’t the same as changing from one to the other in a piece. Pick the rhythms, one of four kinds of change and how many rounds each rhythm lasts. The next one is shown a round ahead and a bell rings on the last beat before it.'
};
