/* World Woodshed — the ways to play a chord on the guitar: plain functions (test/chordshapes.test.js).

   voicings.js finds full grips with the root at the bottom (open chords and barre shapes). A jazz guitarist
   has more ways than that, and this lists them on the six strings of your tuning, each a fret (or null for a
   muted string) per string, low E side first, frets counted from the capo as E.STRINGS has them:

   - triads: the three notes in close position on four sets of adjacent strings, root position and inversions;
   - shells: root, 3rd and 7th (Freddie Green's three-note shapes), and shell plus one colour on top;
   - drop 2: four notes in close position with the second from the top dropped an octave, on the three sets of
     four adjacent strings (the chord-melody workhorse); drop 3: the third from the top dropped, the bass on
     the 6th or 5th string with one string skipped;
   - rootless: four notes without the root (the bassist has it), 3rd or 7th at the bottom: Bill Evans's A and
     B forms, with a 9th or 13th in place of the root;
   - upper structures: the 3rd and 7th low with a major or minor triad of the chord's tensions above, the way
     altered and extended dominants are often thought of (A over C7 is C13♭9);
   - over the bass: a slash chord's bass note low with three of the chord's tones above.

   Every shape carries its fingering (`fingers`, `barre`) and how hard it is to hold (`effort`), from src/hand.js,
   and one that a hand can't hold without a strain is left out, whatever family it is from.

   For chords of five or more notes, the four played are chosen as a pianist or guitarist would: the 3rd and
   7th, then the tensions that name the chord (altered ones first), then the 5th, then the root. */
import { voicings } from './voicings.js';
import { pcOf } from './chordsym.js';
import { fingering, handAt, change, effort, HARD } from './hand.js';

const MAXF = 15, SPAN = 3; // SPAN: the most frets between the lowest and highest fretted notes
const DEG = { 0: 'R', 2: '2', 3: '♭3', 4: '3', 5: '4', 6: '♭5', 7: '5', 8: '♯5', 9: '6', 10: '♭7', 11: '7', 13: '♭9', 14: '9', 15: '♯9', 17: '11', 18: '♯11', 20: '♭13', 21: '13' };
/* which tensions go in first when only four notes fit */
const PRIORITY = [15, 20, 13, 18, 8, 6, 21, 17, 14, 2, 5];

export const FAMILIES = [
  { id: 'slash', name: 'Over the bass', about: 'The bass note the chart asks for on a low string, three of the chord’s tones above it.' },
  { id: 'grip', name: 'Full grips', about: 'Open-position and barre shapes with the root at the bottom: strum them.' },
  { id: 'triad', name: 'Triads', about: 'Three notes on three neighbouring strings: root position and both inversions, all over the neck.' },
  { id: 'shell', name: 'Shells', about: 'Root, 3rd and 7th only, the big-band rhythm guitarist’s chord; with a colour note on top where the chord has one.' },
  { id: 'drop2', name: 'Drop 2', about: 'Four notes close together with the second from the top dropped an octave: one shape per note on top, on each set of four strings.' },
  { id: 'drop3', name: 'Drop 3', about: 'The third note from the top dropped an octave: bass on the 6th or 5th string, one string skipped. Wide and warm.' },
  { id: 'rootless', name: 'Rootless', about: 'No root: the bass plays it. 3rd and 7th at the bottom (A and B forms) with the 9th or 13th in its place.' },
  { id: 'upper', name: 'Upper structures', about: 'The 3rd and 7th low, a simple triad of the tensions on top. Think the triad, hear the altered chord.' }
];

/* The chord's guide tones and colours, as semitones above the root */
export function partsOf(c) {
  const iv = c.iv;
  const g3 = [4, 3, 5, 2, 17].find(x => iv.includes(x));
  const s7 = c.seventh !== null && iv.includes(c.seventh) ? c.seventh : null;
  const fifth = iv.includes(7) ? 7 : iv.includes(6) ? 6 : iv.includes(8) ? 8 : null;
  const colours = iv.filter(x => x !== 0 && x !== g3 && x !== s7 && x !== fifth)
    .sort((a, b) => PRIORITY.indexOf(a) - PRIORITY.indexOf(b));
  return { g3: g3 === undefined ? null : g3, s7, fifth, colours };
}

/* Four notes for drop 2, drop 3 and the like (root last to go in), or null for a chord of fewer notes */
export function fourTones(c) {
  const { g3, s7, fifth, colours } = partsOf(c);
  const out = [g3, s7].filter(x => x !== null);
  for (const x of colours) if (out.length < 4 && !out.some(y => pcOf(y) === pcOf(x))) out.push(x);
  const fifthClash = colours.some(x => x === 20 || x === 8 || x === 6);
  if (out.length < 4 && fifth !== null && (!fifthClash || fifth !== 7)) out.push(fifth);
  if (out.length < 4) out.push(0);
  return out.length === 4 && new Set(out.map(pcOf)).size === 4 ? out : null;
}

/* Four notes without the root (a 9th, 11th or 13th goes in its place), or null */
export function rootlessTones(c) {
  const { g3, s7, fifth, colours } = partsOf(c);
  if (g3 === null || s7 === null || c.kind === 'dim') return null;
  const out = [g3, s7];
  for (const x of colours) if (out.length < 4 && !out.some(y => pcOf(y) === pcOf(x))) out.push(x);
  const flat9 = c.iv.some(x => x === 13 || x === 15);
  if (out.length < 4 && !flat9 && !c.iv.includes(14) && c.kind !== 'half') out.push(14);
  if (out.length < 4 && c.kind === 'half' && !c.iv.includes(17)) out.push(17);
  if (out.length < 4 && fifth !== null) out.push(fifth);
  if (out.length < 4 && c.kind === 'dominant' && !c.iv.includes(21) && !c.iv.includes(20)) out.push(21);
  return out.length === 4 && new Set(out.map(pcOf)).size === 4 ? out : null;
}

const degOf = (c, x) => { const i = c.iv.indexOf(x); return i >= 0 ? c.degs[i] : DEG[x] || DEG[pcOf(x)] || '?'; };

/* Every way to put these tones on these strings, one tone per string, low to high in pitch, within a
   four-fret stretch (open strings only low on the neck). test(notes) keeps the ones of the right shape. */
function place(rootPc, tones, strings, tuning, test, span = SPAN) {
  const out = [], notes = [], used = new Array(tones.length).fill(false);
  const walk = (i, lo, hi) => {
    if (i === strings.length) {
      const fretted = notes.filter(n => n.f > 0).map(n => n.f);
      if (notes.some(n => n.f === 0) && fretted.some(f => f > 5)) return;
      if (fretted.length && Math.min(...fretted) >= 12) return; // the same shape is there an octave down
      if (!test || test(notes)) out.push(notes.map(n => ({ ...n })));
      return;
    }
    const s = strings[i], open = tuning[s];
    for (let k = 0; k < tones.length; k++) {
      if (used[k]) continue;
      for (let f = 0; f <= MAXF; f++) {
        if (pcOf(open + f) !== pcOf(rootPc + tones[k])) continue;
        const midi = open + f;
        if (notes.length && midi <= notes[notes.length - 1].midi) continue;
        const nlo = f > 0 ? Math.min(lo, f) : lo, nhi = f > 0 ? Math.max(hi, f) : hi;
        if (nlo !== Infinity && nhi - nlo > span) continue;
        used[k] = true; notes.push({ s, f, midi, k, t: tones[k] });
        walk(i + 1, nlo, nhi);
        notes.pop(); used[k] = false;
      }
    }
  };
  walk(0, Infinity, -Infinity);
  return out;
}

function shapeOf(c, fam, notes, tuning, extra = {}) {
  const frets = new Array(tuning.length).fill(null);
  notes.forEach(n => { frets[n.s] = n.f; });
  const fretted = notes.filter(n => n.f > 0).map(n => n.f);
  const list = notes.map(n => ({ s: n.s, f: n.f, midi: n.midi, deg: degOf(c, n.t), root: pcOf(n.t) === 0 && extra.bassPc == null }));
  const hold = fingering(frets) || { fingers: null, effort: Infinity, barre: null };
  return Object.assign({
    fingers: hold.fingers, effort: hold.effort, barre: hold.barre, hand: hold.fingers ? handAt(frets, hold.fingers) : null,
    fam, frets, notes: list, midis: notes.map(n => n.midi),
    pos: fretted.length ? Math.min(...fretted) : 0, top: list[list.length - 1].deg, bottom: list[0].deg,
    strings: notes.map(n => n.s), order: list.map(n => n.deg).join(' ')
  }, extra);
}
const spanOf = ns => ns[ns.length - 1].midi - ns[0].midi;
const sortShapes = list => list.sort((a, b) => a.strings[0] - b.strings[0] || a.strings[a.strings.length - 1] - b.strings[b.strings.length - 1] || a.pos - b.pos);
/* only what a hand can hold, and the same frets twice (two tones of one pitch class) once */
const unique = list => { const seen = new Set(); return list.filter(x => { if (x.effort > HARD) return false; const k = x.frets.join(','); if (seen.has(k)) return false; seen.add(k); return true; }); };
/* a few per string set, spread up the neck: the easiest to hold from each stretch of it */
function thin(list, per) {
  const by = new Map();
  list.forEach(x => { const k = x.strings.join(); if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
  const out = [];
  by.forEach(xs => { xs.sort((a, b) => a.pos - b.pos); if (xs.length <= per) out.push(...xs); else for (let i = 0; i < per; i++) out.push(xs.slice(Math.floor(i * xs.length / per), Math.floor((i + 1) * xs.length / per)).reduce((a, b) => (b.effort < a.effort ? b : a))); });
  return out;
}

const SETS3 = [[0, 1, 2], [1, 2, 3], [2, 3, 4], [3, 4, 5]];
const SETS4 = [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
const DROP3_SETS = [[0, 2, 3, 4], [1, 3, 4, 5]];

/* Every family that suits this chord: { [family id]: [shape] } in FAMILIES order.
   c: a parsed chord (src/chordsym.js parseSym); tuning: six open-string MIDI notes, low to high. */
export function shapesFor(c, tuning) {
  if (tuning.length !== 6) return { grip: grips(c, tuning) };
  const out = {};
  const { g3, s7, colours } = partsOf(c);
  if (c.bass !== null && c.bass !== undefined) {
    const s = overBass(c, tuning); if (s.length) out.slash = s;
  }
  const g = grips(c, tuning); if (g.length) out.grip = g;
  const distinct = new Set(c.iv.map(pcOf)).size;
  if (distinct === 3) {
    const tr = sortShapes(unique(SETS3.flatMap(set => place(c.root, c.iv, set, tuning, ns => spanOf(ns) < 12)
      .map(ns => shapeOf(c, 'triad', ns, tuning, { inv: ns[0].t === 0 ? 'root position' : ns[0].t === g3 ? '1st inversion' : '2nd inversion' })))));
    if (tr.length) out.triad = tr;
  }
  if (g3 !== null && s7 !== null && c.kind !== 'dim') {
    const sh = [];
    [[0, 1, 2], [0, 2, 3], [1, 2, 3], [1, 3, 4]].forEach(set => place(c.root, [0, g3, s7], set, tuning, ns => ns[0].t === 0 && spanOf(ns) <= 16)
      .forEach(ns => sh.push(shapeOf(c, 'shell', ns, tuning))));
    if (colours.length) [[0, 2, 3, 4], [1, 2, 3, 4]].forEach(set => place(c.root, [0, g3, s7, colours[0]], set, tuning, ns => ns[0].t === 0 && ns[3].t === colours[0])
      .forEach(ns => sh.push(shapeOf(c, 'shell', ns, tuning, { plus: degOf(c, colours[0]) }))));
    const list = thin(sortShapes(unique(sh)), 2);
    if (list.length) out.shell = list;
  }
  const four = fourTones(c);
  if (four) {
    const d2 = sortShapes(unique(SETS4.flatMap(set => place(c.root, four, set, tuning, ns => {
      const n = ns.map(x => x.midi);
      return n[3] - n[1] < 12 && n[2] < n[0] + 12 && n[0] + 12 < n[3];
    }).map(ns => shapeOf(c, 'drop2', ns, tuning)))));
    if (d2.length) out.drop2 = thin(d2, 4);
    const d3 = sortShapes(unique(DROP3_SETS.flatMap(set => place(c.root, four, set, tuning, ns => {
      const n = ns.map(x => x.midi);
      return n[3] - n[1] < 12 && n[1] < n[0] + 12 && n[0] + 12 < n[2];
    }, 4).map(ns => shapeOf(c, 'drop3', ns, tuning)))));
    if (d3.length) out.drop3 = thin(d3, 4);
  }
  const rl = rootlessTones(c);
  if (rl) {
    const list = sortShapes(unique([[1, 2, 3, 4], [2, 3, 4, 5], [0, 1, 2, 3]].flatMap(set => place(c.root, rl, set, tuning, ns => (ns[0].t === g3 || ns[0].t === s7) && spanOf(ns) <= 14)
      .map(ns => shapeOf(c, 'rootless', ns, tuning, { form: ns[0].t === g3 ? 'A' : 'B' })))));
    if (list.length) out.rootless = thin(list, 3);
  }
  const ups = upper(c, tuning);
  if (ups.length) out.upper = ups;
  return out;
}

/* Full grips from voicings.js: the root and up to four more of the chord's notes. The easiest to hold comes
   first, even when it leaves the 5th out: C6 is x32210 and C7 x32310, as everyone plays them. */
function grips(c, tuning) {
  const four = fourTones(c);
  const iv = new Set(c.iv.length <= 4 ? c.iv : [0].concat(four || c.iv.slice(1, 5)));
  const list = voicings(c.root, [...iv], tuning).filter(v => effort(v.frets) <= HARD)
    .map(v => ({ ...v, rank: v.cost - v.omitted * 17 + effort(v.frets) * 0.5 })).sort((a, b) => a.rank - b.rank);
  const seen = new Set(), out = [];
  for (const v of list) {
    if (out.length >= 6) break;
    const hi = Math.max(0, ...v.frets.filter(f => f > 0));
    if (hi > 5 && v.frets.includes(0)) continue; // an open string ringing under a shape high on the neck
    const k = v.pos + ':' + v.frets.findIndex(f => f !== null);
    if (seen.has(k)) continue; seen.add(k);
    const notes = v.frets.map((f, s) => (f === null ? null : { s, f, midi: tuning[s] + f, t: pcOf(tuning[s] + f - c.root) })).filter(Boolean)
      .map(n => ({ ...n, t: [...iv].find(x => pcOf(x) === n.t) ?? n.t }));
    out.push(shapeOf(c, 'grip', notes, tuning, { omitted: v.omitted }));
  }
  return out.sort((a, b) => a.pos - b.pos);
}

/* Slash chords: the bass note low, three of the chord's tones above it */
function overBass(c, tuning) {
  const { g3, s7, fifth, colours } = partsOf(c);
  const want = [g3, s7].concat(colours, [fifth, 0]).filter(x => x !== null && pcOf(c.root + x) !== c.bass);
  const top = []; for (const x of want) if (top.length < 3 && !top.some(y => pcOf(y) === pcOf(x))) top.push(x);
  // a triad over its own 3rd or 5th (F/A) has two other notes: the bass note comes again above them
  if (top.length === 2) top.push(...c.iv.filter(x => pcOf(c.root + x) === c.bass).slice(0, 1));
  if (top.length < 3) return [];
  const tones = [pcOf(c.bass - c.root)].concat(top);
  const out = [];
  [[0, 2, 3, 4], [1, 2, 3, 4], [0, 1, 2, 3], [1, 3, 4, 5]].forEach(set => place(c.root, tones, set, tuning, ns => ns[0].k === 0 && spanOf(ns.slice(1)) < 14)
    .forEach(ns => out.push(shapeOf(c, 'slash', ns, tuning, { bassPc: c.bass }))));
  out.forEach(x => { x.notes[0].deg = 'bass'; x.bottom = 'bass'; x.order = x.notes.map(n => n.deg).join(' '); });
  return thin(sortShapes(unique(out)), 3);
}

/* Major or minor triads made of the chord's own tones, at least two of them tensions, over its 3rd and 7th */
export function upperTriads(c) {
  const { g3, s7, colours } = partsOf(c);
  if (c.kind !== 'dominant' || g3 === null || s7 === null || !colours.length) return [];
  const have = new Map(c.iv.map(x => [pcOf(x), x]));
  const col = new Set(colours.map(pcOf));
  const out = [];
  for (let r = 0; r < 12; r++) for (const [q, minor] of [[[0, 4, 7], false], [[0, 3, 7], true]]) {
    const pcs = q.map(x => pcOf(r + x));
    if (!pcs.every(p => have.has(p))) continue;
    if (pcs.filter(p => col.has(p)).length < 2) continue;
    out.push({ r, minor, tones: pcs.map(p => have.get(p)) });
  }
  return out;
}
function upper(c, tuning) {
  const { g3, s7 } = partsOf(c);
  const out = [];
  upperTriads(c).forEach(tr => {
    const tones = [g3, s7].concat(tr.tones);
    [[1, 2, 3, 4, 5], [0, 1, 2, 3, 4]].forEach(set => place(c.root, tones, set, tuning, ns => ns[0].k < 2 && ns[1].k < 2 && spanOf(ns.slice(2)) < 12, 4)
      .forEach(ns => out.push(shapeOf(c, 'upper', ns, tuning, { triad: { pc: pcOf(c.root + tr.r), minor: tr.minor, r: tr.r } }))));
  });
  return thin(sortShapes(unique(out)), 3).slice(0, 9);
}

/* One shape per chord for a chart, chosen together: each falls under the hand, and the changes between them
   are small, the quick ones most of all (the cheapest path through the chart, not the nearest next step).
   chords: [{ c, beats }] as played (c from parseSym, or null for none); shapesOf(c): its shapes, as shapesFor gives
   them; fams: families to choose from, the ones wanted most first; pull: how much the order of fams counts. */
export function planShapes(chords, shapesOf, fams, pull = 0.5) {
  const cands = new Map(), full = fams[0] === 'grip';
  const candidates = c => {
    if (!cands.has(c.sym)) {
      const all = shapesOf(c), out = [];
      const list = all.slash ? ['slash'] : fams; // a slash chord's bass note is part of the chord
      list.forEach((f, i) => (all[f] || []).forEach(x => out.push({ x, own: own(x, full) + i * pull })));
      if (!out.length) Object.values(all).forEach(l => l.forEach(x => out.push({ x, own: own(x, full) })));
      cands.set(c.sym, out.sort((a, b) => a.own - b.own).slice(0, 24));
    }
    return cands.get(c.sym);
  };
  let prev = null;
  const steps = chords.map(({ c, beats }) => {
    const list = c ? candidates(c) : [];
    if (!list.length) return null;
    const rush = Math.min(2, Math.max(0.6, 3 / (prev ? prev.beats : 4)));
    const cur = { beats, at: list.map(({ x, own: o }) => {
      let cost = o, from = -1;
      if (prev) {
        let bc = Infinity;
        prev.at.forEach((p, i) => {
          const v = p.cost + change(p.x, x) * rush + Math.abs(topOf(p.x) - topOf(x)) * 0.06;
          if (v < bc) { bc = v; from = i; }
        });
        cost += bc;
      }
      return { x, cost, from };
    }) };
    prev = cur;
    return cur;
  });
  const out = new Array(chords.length).fill(null);
  let k = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (!steps[i]) continue;
    const { at } = steps[i];
    if (k < 0) k = at.reduce((b, p, j) => (p.cost < at[b].cost ? j : b), 0);
    out[i] = at[k].x; k = at[k].from;
  }
  return out;
}
const topOf = x => x.midis[x.midis.length - 1];
/* A shape by itself: the effort, a hand far from the middle of the neck, a chord all on the low strings (muddy).
   Where full grips are wanted, one with few strings is thin; otherwise shapes that move are, not open strings. */
const own = (x, full) => x.effort + (full ? Math.max(0, 5 - x.strings.length) * 0.8 : x.frets.filter(f => f === 0).length * 0.5) + (x.hand > 7 ? (x.hand - 7) * 0.25 : 0) + (x.strings[x.strings.length - 1] < 4 ? 1.5 : 0);
