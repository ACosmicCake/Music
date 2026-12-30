/* World Woodshed — Sight-reading's rhythm figures and time signatures (pure data and functions, test/readgen.test.js).
   A figure is a shape the switchboard turns on or off (src/content/readsetup.js); the writer (src/content/readgen.js)
   puts it into bars. Shapes are written as text, a note each: length (w h q 8 16), t for a triplet note, . for a dot,
   ~ for a tie to the next note, and r in front for a rest: 'q. 8~ h', 'r8 q 8'. Everything is counted in ticks, 48 to
   a quarter, so sixteenths (12) and every triplet (8, 16, 32, 64) land on whole numbers. */
export const TICKS = { w: 192, h: 96, q: 48, 8: 24, 16: 12 };
export const evTicks = e => TICKS[e.dur] * (e.dot ? 1.5 : 1) * (e.tup ? 2 / 3 : 1);

export function parseShape(text) {
  return text.trim().split(/\s+/).map(t => {
    const m = /^(r?)(w|h|q|8|16)(t?)(\.?)(~?)$/.exec(t);
    if (!m) throw new Error('figure note: ' + t);
    const e = { dur: m[2] };
    if (m[1]) e.rest = true; if (m[3]) e.tup = 3; if (m[4]) e.dot = true; if (m[5]) e.tie = true;
    return e;
  });
}
const len = ev => ev.reduce((a, e) => a + evTicks(e), 0);

/* ---------- time signatures ---------- */
export const TIMES = ['2/2', '3/2', '4/2', '2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8'];
export const timeOk = t => { const m = /^(\d{1,2})\/(2|4|8)$/.exec(String(t)); return !!m && +m[1] >= 1 && +m[1] <= 16 && +m[1] / +m[2] >= 0.25 && +m[1] / +m[2] <= 4; };
/* how fives and sevens can be felt; the first is the usual one */
export const GROUPINGS = { 5: ['3+2', '2+3'], 7: ['2+2+3', '3+2+2', '2+3+2'] };
/* A bar's groups in beats of its bottom number: 7/8 is [2, 2, 3], 4/4 [2, 2], 6/8 [3, 3], 3/2 one half each */
export function groupsOf(time, prefer = {}) {
  const [n, d] = String(time).split('/').map(Number);
  if (d === 2) return Array(n).fill(1);
  if (GROUPINGS[n]) return (GROUPINGS[n].includes(prefer[n]) ? prefer[n] : GROUPINGS[n][0]).split('+').map(Number);
  if (d === 4) return n === 3 ? [3] : n === 6 ? [3, 3] : n === 1 ? [1] : n % 2 ? [...Array((n - 3) / 2).fill(2), 3] : Array(n / 2).fill(2);
  // eighths: threes, with twos at the end for what is left (8 is 3+3+2, 10 is 3+3+2+2)
  if (n < 3) return [n];
  const r = n % 3, twos = r === 0 ? 0 : r === 2 ? 1 : 2;
  return [...Array((n - twos * 2) / 3).fill(3), ...Array(twos).fill(2)];
}
/* The bar as the writer needs it: ticks in it, its bottom number, and where each group starts and ends */
export function barOf(time, prefer) {
  const [n, d] = String(time).split('/').map(Number), unit = 192 / d, groups = [];
  let at = 0;
  groupsOf(time, prefer).forEach(g => { groups.push([at, at + g * unit]); at += g * unit; });
  return { time, num: n, den: d, ticks: at, groups, starts: new Set(groups.map(g => g[0])) };
}

/* ---------- the figures ----------
   shape: the text above; bars: [first, second] for a two-bar figure. at: where it may start: 'beat' (any quarter),
   'half' (a half note's place), 'bar' (it is the whole bar), 'two' (beat 2), 'end' (the last quarter, tied into the next
   bar). In 6/8 and the like only the shapes inside one quarter (in: true) are used, with an eighth beside them.
   sync: its share follows the Syncopation switch. trip: the triplet switch it belongs to. */
const F = (id, name, count, shape, o = {}) => Object.assign({ id, name, count, shape }, o);
export const FAMILIES = [
  { id: 'e8', name: 'Eighth-note syncopation', sync: true, figs: [
    F('e1', 'Short, long, short', '1 & (2) &', '8 q 8', { at: 'beat' }),
    F('e2', 'Off-beats only', '(1) & (2) &', 'r8 8 r8 8', { at: 'beat' }),
    F('e3', 'Quarters from the “and”', '1 & (2) & (3) & (4) &', '8 q 8~ 8 q 8', { at: 'bar' }),
    F('e4', 'Charleston', '1 (2) &', 'q. 8 rh', { at: 'bar' }),
    F('e5', 'Charleston from the “and”', '(1) & (2) 3', 'r8 8~ q q rq', { at: 'bar' })
  ] },
  { id: 'push', name: 'Pushes', sync: true, figs: [
    F('p1', 'Beat 1 early', '4 & (1)', '8 8~', { at: 'end' }),
    F('p3', 'Beat 3 early', '2 & (3)', '8 8~ q', { at: 'two' }),
    F('p1a', 'Beat 1 a sixteenth early', '4 & a (1)', '8 16 16~', { at: 'end' }),
    F('p3a', 'Beat 3 a sixteenth early', '2 & a (3)', '8 16 16~ q', { at: 'two' })
  ] },
  { id: 's16', name: 'Sixteenths inside a beat', figs: [
    F('s4', 'Four sixteenths', '1 e & a', '16 16 16 16', { at: 'beat', in: true }),
    F('s8s', 'Eighth, two sixteenths', '1 & a', '8 16 16', { at: 'beat', in: true }),
    F('ss8', 'Two sixteenths, eighth', '1 e &', '16 16 8', { at: 'beat', in: true }),
    F('d8s', 'Dotted eighth, sixteenth', '1 a', '8. 16', { at: 'beat', in: true }),
    F('sd8', 'Sixteenth, dotted eighth', '1 e', '16 8.', { at: 'beat', in: true })
  ] },
  { id: 'sy16', name: 'Syncopated sixteenths', sync: true, figs: [
    F('y1', 'Sixteenth, eighth, sixteenth', '1 e a', '16 8 16', { at: 'beat', in: true }),
    F('y2', 'Rest, then “e & a”', '(1) e & a', 'r16 16 16 16', { at: 'beat', in: true }),
    F('y3', 'Only “e” and “a”', '(1) e (&) a', 'r16 16 r16 16', { at: 'beat', in: true }),
    F('y4', '“a” tied into the next beat', '1 e & a (2) &', '16 16 16 16~ 8 8', { at: 'beat' }),
    F('y5', 'One funk hit on “e”', '(1) e', 'r16 16 r8', { at: 'beat', in: true }),
    F('y6', 'One funk hit on “a”', '(1) a', 'r8 r16 16', { at: 'beat', in: true })
  ] },
  { id: 't8', name: 'Triplets inside a beat', figs: [
    F('t3', 'Three even', '1 trip let', '8t 8t 8t', { at: 'beat', trip: '8' }),
    F('tsh', 'Shuffle: long, short', '1 (trip) let', 'qt 8t', { at: 'beat', trip: '8' }),
    F('tr1', 'Rest on the first', '(1) trip let', 'r8t 8t 8t', { at: 'beat', trip: '8' }),
    F('tr2', 'Rest on the middle', '1 (trip) let', '8t r8t 8t', { at: 'beat', trip: '8' }),
    F('tr3', 'Rest on the last', '1 trip (let)', '8t 8t r8t', { at: 'beat', trip: '8' }),
    F('tov', 'Tied over the beat', '1 trip let (2)', '8t 8t 8t~ q', { at: 'beat', trip: '8' }),
    F('t6', 'Six to the beat', '1 la li & la li', '16t 16t 16t 16t 16t 16t', { at: 'beat', trip: '16' }),
    F('t6a', 'Quick three, then an eighth', '1 la li &', '16t 16t 16t 8', { at: 'beat', trip: '16' })
  ] },
  { id: 'x32', name: 'Three against two', figs: [
    F('tq', 'Quarter triplets', '1 (2) in three', 'qt qt qt', { at: 'half', trip: 'q' }),
    F('tq2', 'Quarter triplets from beat 2', '2 (3) in three', 'qt qt qt', { at: 'two', trip: 'q' }),
    F('th', 'Half-note triplets', 'a bar in three', 'ht ht ht', { at: 'bar', trip: 'h' }),
    F('hem', '3/2 felt as 6/4', '1 (2) (3) 4', 'h. h.', { at: 'whole', times: ['3/2'] }),
    F('hem6', '6/4 felt as 3/2', '1 3 5', 'h h h', { at: 'whole', times: ['6/4'] })
  ] },
  { id: 'grp', name: 'Groups across the beat', sync: true, figs: [
    F('g332', '3+3+2 in eighths', '1 (2) & (3) 4', 'q. 8~ q q', { at: 'bar' }),
    F('g332s', '3+3+2 in sixteenths', '1 a (2) &', '8. 16~ 8 8', { at: 'beat' }),
    F('g3r', 'Dotted eighths rolling over', '1 a & e', '8. 16~ 8 8~ 16 8.', { at: 'beat' }),
    F('g33', '3+3+3+3+2+2 in sixteenths', '1 a & e 4 &', '8. 16~ 8 8~ 16 8. 8 8', { at: 'bar' }),
    F('g68', 'Three quarters across 6/8', '1 3 5', 'q q q', { at: 'whole', times: ['6/8'] })
  ] },
  { id: 'wor', name: 'World rhythms', sync: true, figs: [
    F('son32', 'Son clave 3-2', 'two bars', null, { bars: ['q. 8~ q q', 'rq q q rq'], at: 'bar' }),
    F('son23', 'Son clave 2-3', 'two bars', null, { bars: ['rq q q rq', 'q. 8~ q q'], at: 'bar' }),
    F('rumba', 'Rumba clave 3-2', 'two bars', null, { bars: ['q. 8~ q r8 8', 'rq q q rq'], at: 'bar' }),
    F('bossa', 'Bossa clave', 'two bars', null, { bars: ['q. 8~ q q', 'rq q r8 8 rq'], at: 'bar' }),
    F('casc', 'Cáscara', 'two bars', null, { bars: ['q 8 8~ 8 8~ 8 8', 'q q 8 8~ 8 8'], at: 'bar' }),
    F('cinq', 'Cinquillo', '1 2 & (3) & 4', 'q 8 8~ 8 8 q', { at: 'bar' }),
    F('haba', 'Habanera', '1 a 2 &', '8. 16 8 8', { at: 'half' }),
    F('baiao', 'Baião', '1 a 2', '8. 16 q', { at: 'half' }),
    F('choro', 'Maxixe and choro', '1 e a 2 &', '16 8 16 8 8', { at: 'half' }),
    F('maqs', 'Maqsum', '1 & (2) & 3 4', '8 8~ 8 8 q q', { at: 'bar' })
  ] }
];
export const FIGS = {};
FAMILIES.forEach(fam => fam.figs.forEach(f => {
  f.fam = fam.id; f.sync = !!fam.sync;
  f.parts = (f.bars || [f.shape]).map(parseShape); f.len = len(f.parts[0]);
  // the switches a figure brings with it: turning it on turns these on, and turning one of these off turns it off
  const need = { vals: new Set(), dots: new Set(), rests: new Set(), tie: false, trip: f.trip || null };
  f.parts.flat().forEach(e => {
    if (e.tie) need.tie = true;
    if (e.tup) return;
    if (e.rest) need.rests.add(e.dur); else (e.dot ? need.dots : need.vals).add(e.dur);
  });
  f.trips = f.parts.flat().some(e => e.tup && e.rest);
  f.need = { vals: [...need.vals], dots: [...need.dots], rests: [...need.rests], tie: need.tie, trip: need.trip, restIn: f.trips };
  FIGS[f.id] = f;
}));
/* the figure a note value starts with when it is turned on by itself: sixteenths can't fill a beat without a shape */
export const FIRST_FIG = { val16: 's4', dot8: 'd8s', trip8: 't3', trip16: 't6', tripq: 'tq', triph: 'th' };

/* ---------- plain cells: what the note values make by themselves ----------
   w: how often, before the player's own "more". */
const C = (shape, w) => ({ parts: [parseShape(shape)], len: len(parseShape(shape)), w });
export const PLAIN = {
  // quarter and half note times
  simple: [C('w', 0.7), C('h.', 0.7), C('h', 1.3), C('q', 1.8), C('q. 8', 1), C('8 8', 1.8)],
  // a rest beside a note where nothing else fills the beat, or to keep off a beat that is switched off
  rests: [C('rh', 0.02), C('rq', 0.03), C('r8 8', 0.05), C('8 r8', 0.04)],
  // eighth-note times: groups of three and of two eighths
  three: [C('q.', 1.6), C('q 8', 2), C('8 q', 0.6), C('8 8 8', 2)],
  two: [C('q', 1.4), C('8 8', 1.6)],
  long: [C('h.', 0.8), C('h', 0.5)],
  threeR: [C('rq.', 0.02), C('rq 8', 0.03), C('r8 8 8', 0.03), C('8 r8 8', 0.03), C('8 8 r8', 0.02), C('q r8', 0.03), C('r8 q', 0.03)],
  twoR: [C('rq', 0.03), C('r8 8', 0.04), C('8 r8', 0.04)]
};
/* a sixteenth figure in an eighth-note time: with an eighth after or before it in a group of three, alone in a two */
export const IN_THREE = Object.values(FIGS).filter(f => f.in).flatMap(f => [[...f.parts[0], ...parseShape('8')], [...parseShape('8'), ...f.parts[0]]].concat(f.id === 's4' ? [parseShape('16 16 16 16 16 16')] : [])
  .map(ev => ({ parts: [ev], len: 72, fig: f })));
export const IN_TWO = Object.values(FIGS).filter(f => f.in).map(f => ({ parts: f.parts, len: 48, fig: f }));
