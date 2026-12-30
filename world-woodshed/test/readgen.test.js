import { describe, it, expect } from 'vitest';
import { Writer, featuresOn, featuresIn, tonesOf, holdable, problems, missing, printedSigns, tidy, cardPool, cardFor } from '../src/content/readgen.js';
import { FIGS, FAMILIES, TIMES, barOf, groupsOf, timeOk } from '../src/content/readfigures.js';
import { DEFAULTS, READY, clean, setFig, setVal, setAmount, surprise, VALUES, JUMPS, TWO, THREE, MAJORS, MINORS, PLACES } from '../src/content/readsetup.js';
import { playOrder, playLength, pieceLength, attacks } from '../src/content/reading.js';
import { parseChord } from '../src/theory.js';
import { durQ, KEYS } from '../src/notation.js';

/* Sight-reading's writer (src/content/readgen.js): what is on turns up, what is off never does, every bar adds up. */
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const make = (v, seed = 1) => new Writer(Object.assign({}, DEFAULTS, v), { rng: mulberry(seed) });
const barTicks = (p, ev) => (ev.length === 1 && ev[0].midi == null && ev[0].dur === 'w' ? barOf(p.time).ticks : Math.round(ev.reduce((a, n) => a + durQ(n) * 48, 0) * 1000) / 1000);
const notesOf = p => p.bars.flat().filter(n => n.midi != null);
/* every wrong thing in a piece, given its switches */
function wrong(p, c) {
  const out = [], bar = barOf(p.time), on = new Set(featuresOn(c)), figs = (p.figs || []).map(id => FIGS[id]);
  if (p.bars.length !== c.bars) out.push('length ' + p.bars.length);
  p.bars.forEach((ev, b) => { if (barTicks(p, ev) !== bar.ticks) out.push('bar ' + b + ' is ' + barTicks(p, ev)); });
  const figRest = figs.some(f => f.need.rests.length), figTie = figs.some(f => f.need.tie);
  featuresIn(p).forEach(f => {
    if (on.has(f)) return;
    if (f.startsWith('ra:') && figRest) return; // a figure's rests and ties fall where the figure has them
    if (f.startsWith('to:') && figTie) return;
    if (f.startsWith('k:') && (c.ex === 'rhythm' || c.noSig)) return;
    if (f.startsWith('j:') && c.ex !== 'melody') return;
    // a minor key's raised notes and a piece without its signature write their own signs
    if (f.startsWith('a:') && (c.noSig || (c.minor !== 'natural' && c.keys.some(k => KEYS[k].minor)))) return;
    out.push(f);
  });
  const flat = p.bars.flat();
  if (flat[flat.length - 1].tie) out.push('tied past the end');
  flat.forEach((n, i) => { if (n.tie && !(flat[i + 1] && flat[i + 1].midi === n.midi && String(flat[i + 1].chord) === String(n.chord))) out.push('tie to another note'); });
  if (c.ex === 'melody' || c.ex === 'chords') {
    const ok = new Set(tonesOf(c));
    notesOf(p).forEach(n => { (n.chord || [n.midi]).forEach(m => { if (!ok.has(m)) out.push('note ' + m); }); if (n.chord && !holdable(n.chord, c)) out.push('cannot hold ' + n.chord); });
  }
  if (bar.den !== 8) { // where in the beat notes start
    const at = { 0: '1', 12: 'e', 24: '&', 36: 'a' };
    let held = false;
    p.bars.forEach(ev => { let t = 0; ev.forEach(n => { if (n.midi != null && !held && !n.tup) { const s = at[Math.round(t) % 48]; if (s && !c.starts[s]) out.push('starts on ' + s); } held = n.midi != null && !!n.tie; t += durQ(n) * 48; }); });
  }
  return out;
}

describe('figures', () => {
  it('fill the length they say, and bring the switches they are written with', () => {
    Object.values(FIGS).forEach(f => {
      if (f.bars) expect(f.parts.map(ev => ev.reduce((a, e) => a + durQ(e) * 48, 0)), f.id).toEqual([192, 192]);
      expect(f.len % 24, f.id).toBe(0);
      const c = setFig(clean({}), f.id, 1);
      expect(c.figs[f.id], f.id).toBe(1);
      f.need.vals.forEach(v => expect(c.vals[v], f.id).toBeTruthy());
      if (f.need.tie) expect(c.ties).toBeTruthy();
    });
  });
  it('go when the note value they need is switched off', () => {
    let c = setFig(setFig(clean({}), 'e1', 1), 's4', 1);
    c = setVal(c, 'vals', '16', 0); expect(c.figs).toEqual({ e1: 1 });
    c = setVal(c, 'vals', 'q', 0); expect(c.figs).toEqual({}); expect(c.sync).toBe(0);
    c = setAmount(setFig(clean({}), 'p1', 1), 'ties', 0); expect(c.figs).toEqual({});
  });
  it('know their time signatures', () => {
    expect(groupsOf('7/8')).toEqual([2, 2, 3]); expect(groupsOf('7/8', { 7: '3+2+2' })).toEqual([3, 2, 2]);
    expect(groupsOf('11/8')).toEqual([3, 3, 3, 2]); expect(groupsOf('4/4')).toEqual([2, 2]);
    expect(timeOk('11/8')).toBe(true); expect(timeOk('4/3')).toBe(false); expect(timeOk('17/8')).toBe(false);
    TIMES.forEach(t => { const [n, d] = t.split('/').map(Number); expect(barOf(t).ticks).toBe(n * 192 / d); });
  });
});

describe('what is off never appears', () => {
  it('in 4,000 pieces from the ready-made setups', () => {
    READY.filter(r => !['notes', 'sigs'].includes(r.cfg.ex)).forEach((r, k) => {
      const W = new Writer(r.cfg, { rng: mulberry(k + 7) });
      for (let i = 0; i < 235; i++) { const p = W.next(); expect(p.error, r.id).toBeUndefined(); expect(wrong(p, W.c), r.id + ' ' + JSON.stringify(p)).toEqual([]); }
    });
  }, 60000);
  it('in pieces from 1,500 surprise mixes', () => {
    const rng = mulberry(99); let made = 0;
    for (let i = 0; i < 1500; i++) {
      const c = surprise(clean({ ex: ['melody', 'rhythm', 'chords'][i % 3], bars: [1, 2, 4, 8][i % 4] }), i % 3 ? ['read'] : [], rng), W = new Writer(c, { rng });
      for (let j = 0; j < 3; j++) { const p = W.next(); if (p.error) break; made++; const w = wrong(p, W.c); if (w.length) throw new Error(w + "\n" + JSON.stringify(c) + "\n" + JSON.stringify(p)); }
    }
    expect(made).toBeGreaterThan(4300);
  }, 60000);
  it('in pieces from 1,500 setups with switches thrown at random', () => {
    const rng = mulberry(5), some = (a, p) => a.filter(() => rng() < p); let made = 0;
    for (let i = 0; i < 1500; i++) {
      const flags = (o, p) => Object.fromEntries(Object.keys(o).map(k => [k, rng() < p ? 1 + (rng() < 0.3) : 0]));
      let c = clean({ ex: ['melody', 'melody', 'rhythm', 'chords', 'chart'][i % 5], bars: [1, 2, 4, 8, 16][i % 5 ? i % 4 : 4], tune: ['tuneful', 'mixed', 'random'][i % 3], same: i % 7 < 2 ? 1 + i % 2 : 0,
        vals: flags(DEFAULTS.vals, 0.5), dots: flags(DEFAULTS.dots, 0.4), starts: flags(DEFAULTS.starts, 0.85), busy: i % 3, rests: Math.floor(rng() * 4), restLens: flags(DEFAULTS.restLens, 0.5), restAt: flags(DEFAULTS.restAt, 0.6),
        ties: Math.floor(rng() * 4), tieOver: flags(DEFAULTS.tieOver, 0.6), times: some(TIMES.concat('11/8'), 0.15), group: { 5: rng() < 0.5 ? '2+3' : '3+2', 7: ['2+2+3', '3+2+2', '2+3+2'][i % 3] },
        keys: some([...MAJORS, ...MINORS], 0.1), noSig: rng() < 0.1, acc: Math.floor(rng() * 4), signs: flags(DEFAULTS.signs, 0.6), move: rng() < 0.5 ? 'into' : 'any', minor: ['natural', 'harmonic', 'melodic'][i % 3],
        place: PLACES[Math.floor(rng() * PLACES.length)].id, strings: some([0, 1, 2, 3, 4, 5], 0.8), jumps: flags(DEFAULTS.jumps, 0.6), ledger: Math.floor(rng() * 3), shape: ['mixed', 'steps', 'broken', 'zigzag'][i % 4],
        chord: rng() < 0.4 ? 1 + Math.floor(rng() * 3) : 0, voices: { 2: +(rng() < 0.6), 3: +(rng() < 0.5) }, chordAt: ['strong', 'long', 'any'][i % 3], two: flags(DEFAULTS.two, 0.5), three: flags(DEFAULTS.three, 0.6), open: ['close', 'spread', 'both'][i % 3], names: rng() < 0.3 });
      some(Object.keys(FIGS), 0.08).forEach(f => { c = setFig(c, f, 1); });
      const W = new Writer(c, { rng });
      for (let j = 0; j < 3; j++) { const p = W.next(); if (p.error) break; made++; const w = wrong(p, W.c); if (w.length) throw new Error(w + "\n" + JSON.stringify(c) + "\n" + JSON.stringify(p)); }
    }
    expect(made).toBeGreaterThan(3000);
  }, 60000);
});

describe('what is on turns up', () => {
  const soon = (v, f, n = 3) => { const c = clean(Object.assign({}, DEFAULTS, v)); for (let s = 1; s <= 12; s++) { const m = missing(c, n, { rng: mulberry(s) }); if (m.error || m.left.includes(f)) return f + ' not in ' + n + ' pieces (seed ' + s + ') ' + (m.error || ''); } return ''; };
  it('each figure, by itself in eight bars', () => {
    const bad = Object.values(FIGS).map(f => {
      const c = setFig(clean({ ex: 'rhythm', times: f.times || ['4/4'] }), f.id, 1);
      return soon(c, 'f:' + f.id, 2);
    }).filter(Boolean);
    expect(bad).toEqual([]);
  });
  it('a whole family of figures together, within four pieces of sixteen bars', () => {
    FAMILIES.forEach(fam => {
      let c = clean({ ex: 'rhythm', bars: 16, times: fam.id === 'x32' ? ['4/4', '3/2', '6/4'] : fam.id === 'grp' ? ['4/4', '6/8'] : ['4/4'] });
      fam.figs.forEach(f => { c = setFig(c, f.id, 1); });
      c = setAmount(c, 'sync', c.sync ? 3 : 0);
      for (let s = 1; s < 6; s++) expect(missing(c, 6, { rng: mulberry(s) }).left, fam.id).toEqual([]);
    });
  });
  it('each note value, dot, rest length, tie, time and key', () => {
    const bad = [];
    VALUES.forEach(([v]) => bad.push(soon(setVal(clean({}), 'vals', v, 1), 'v:' + v, 2)));
    ['h', 'q', '8'].forEach(v => bad.push(soon(setVal(clean({}), 'dots', v, 1), 'd:' + v, 2)));
    ['w', 'h', 'q', '8'].forEach(v => bad.push(soon({ rests: 1, restLens: { w: 0, h: 0, q: 0, 8: 0, 16: 0, [v]: 1 } }, 'rl:' + v, 2)));
    bad.push(soon(Object.assign(setVal(clean({}), 'vals', '16', 1), { rests: 1, restLens: { w: 0, h: 0, q: 0, 8: 0, 16: 1 } }, setFig(setFig(clean({}), 's4', 1), 'y2', 1)), 'rl:16', 3));
    ['beat', 'mid', 'bar'].forEach(v => bad.push(soon({ ties: 1, tieOver: { beat: 0, mid: 0, bar: 0, [v]: 1 } }, 'to:' + v, 3)));
    TIMES.forEach(t => bad.push(soon({ times: ['4/4', t], vals: { w: 1, h: 1, q: 1, 8: 1, 16: 0 } }, 'm:' + t, 2)));
    [...MAJORS, ...MINORS].forEach(k => bad.push(soon({ keys: ['C', k] }, 'k:' + k, 2)));
    expect(bad.filter(Boolean)).toEqual([]);
  });
  it('each jump, sign, chord and mark', () => {
    const bad = [];
    JUMPS.forEach(([j]) => bad.push(soon({ jumps: Object.assign({ 0: 0, 1: 1, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 }, { [j]: 1 }) }, 'j:' + j, 2)));
    ['#', 'b', 'n'].forEach(s => bad.push(soon({ acc: 1, signs: { '#': 0, b: 0, n: 0, [s]: 1 }, keys: s === 'n' ? ['D'] : ['C'] }, 'a:' + s, 3)));
    TWO.forEach(([k]) => bad.push(soon({ chord: 2, voices: { 2: 1, 3: 0 }, two: { 3: 0, 4: 0, 5: 0, 6: 0, 8: 0, 10: 0, [k]: 1 } }, 's:two:' + k, 3)));
    THREE.forEach(([k]) => ['close', 'spread'].forEach(open => bad.push(soon({ ex: 'chords', voices: { 2: 0, 3: 1 }, three: { root: 0, inv1: 0, inv2: 0, [k]: 1 }, open }, 's:three:' + k, 3))));
    ['acc', 'stac', 'rep'].forEach(m => bad.push(soon({ marks: { [m]: 1 } }, 'x:' + m, 1)));
    expect(bad.filter(Boolean)).toEqual([]);
  });
  it('“more” brings more of it, and the amounts grow', () => {
    const count = (v, test) => { const W = make(v, 3); let n = 0; for (let i = 0; i < 150; i++) n += test(W.next()); return n / 150; };
    const eighths = p => notesOf(p).filter(n => n.dur === '8').length;
    expect(count({ vals: { w: 0, h: 1, q: 1, 8: 2, 16: 0 } }, eighths)).toBeGreaterThan(1.2 * count({}, eighths));
    const rest = p => p.bars.flat().filter(n => n.midi == null).reduce((a, n) => a + durQ(n), 0) / (4 * p.bars.length);
    const r = [0, 1, 2, 3].map(k => count({ rests: k }, rest));
    expect(r[0]).toBe(0); expect(r[1]).toBeGreaterThan(0.02); expect(r[1]).toBeLessThan(0.09); expect(r[2]).toBeGreaterThan(0.1); expect(r[2]).toBeLessThan(0.21); expect(r[3]).toBeGreaterThan(0.22);
    const t = [0, 1, 2, 3].map(k => count({ ties: k }, p => p.bars.flat().filter(n => n.tie).length));
    expect(t[0]).toBe(0); expect(t[1]).toBeGreaterThan(1); expect(t[2]).toBeGreaterThan(t[1] * 1.4); expect(t[3]).toBeGreaterThan(t[2] * 1.3);
    const signs = [0, 1, 2, 3].map(k => count({ acc: k }, p => printedSigns(p).length));
    expect(signs[0]).toBe(0); expect(signs[1]).toBeGreaterThan(1); expect(signs[2]).toBeGreaterThan(signs[1] * 1.5); expect(signs[3]).toBeGreaterThan(signs[2] * 1.3);
  });
  it('the same rhythm in every bar when asked', () => {
    const W = make({ same: 1, bars: 8, rests: 2 }, 4), sig = ev => ev.map(n => (n.midi == null ? 'r' : '') + n.dur + (n.dot ? '.' : '')).join(' ');
    for (let i = 0; i < 40; i++) { const p = W.next(); expect(new Set(p.bars.map(sig)).size).toBe(1); }
  });
  it('a tuneful melody ends on the key note', () => {
    const W = make({ keys: ['D', 'Em', 'Bb'] }, 6);
    for (let i = 0; i < 60; i++) { const p = W.next(), n = notesOf(p); expect(n[n.length - 1].midi % 12).toBe(KEYS[p.key].tonic); }
  });
});

describe('pieces are played as written', () => {
  it('a repeat twice through, with nothing tied across the jump', () => {
    [4, 8, 16].forEach(bars => {
      const W = make({ marks: { acc: 0, stac: 0, rep: 1, tab: 0 }, ties: 3, bars }, bars); let seen = 0;
      for (let i = 0; i < 20; i++) {
        const m = W.next(); if (!m.repeat) continue; seen++;
        const [a, b] = m.repeat, ats = attacks(m);
        expect(playOrder(m)).toEqual([...Array(b + 1).keys()].concat([...Array(bars - a).keys()].map(k => k + a)));
        expect(playLength(m)).toBeCloseTo(pieceLength(m) * (bars + b - a + 1) / bars, 6);
        expect(m.bars[b][m.bars[b].length - 1].tie).toBeFalsy();
        for (let k = 1; k < ats.length; k++) expect(ats[k].q).toBeGreaterThan(ats[k - 1].q);
      }
      expect(seen).toBeGreaterThan(10);
    });
  });
  it('a chord chart: slashes on the middle line, a chord the app can play over every bar, home at the end', () => {
    const W = new Writer(READY.find(r => r.id === 'r:chart').cfg, { rng: mulberry(8) });
    for (let i = 0; i < 40; i++) {
      const m = W.next(), last = m.chords[m.chords.length - 1];
      expect(m.chords).toHaveLength(m.bars.length);
      m.chords.forEach(cs => { expect(cs.length).toBeGreaterThan(0); cs.forEach(c => expect(parseChord(c.text), c.text).toBeTruthy()); });
      m.bars.flat().forEach(n => { if (n.midi != null) { expect(n.slash).toBe(true); expect(n.midi).toBe(71); } });
      expect(parseChord(last[last.length - 1].text).root).toBe(KEYS[m.key].tonic);
      attacks(m).forEach(a => { expect(a.slash).toBe(true); expect(a.sym).toBeTruthy(); });
    }
  });
});

describe('switches that can’t be done together', () => {
  const V = o => Object.assign({ w: 0, h: 0, q: 0, 8: 0, 16: 0 }, o);
  it('are said in words, with one change that mends them', () => {
    const a = problems({ vals: V({ w: 1 }), times: ['3/4'] });
    expect(a[0].hard).toBe(true); expect(a[0].text).toContain('3/4'); expect(a[0].fix).toBeTruthy(); expect(new Writer(a[0].fix.cfg).next().error).toBeUndefined();
    const b = problems({ vals: V({ h: 1 }), times: ['4/4', '3/4'] }); expect(b[0].hard).toBe(false); expect(b[0].fix).toBeTruthy();
    const d = problems({ strings: [0], place: 'open', jumps: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 1 } }); expect(d[0].hard).toBe(true); expect(d[0].fix).toBeTruthy();
    const e = problems({ acc: 1, signs: { '#': 0, b: 0, n: 1 }, keys: ['C'] }); expect(e.map(x => x.feature)).toContain('a:n'); expect(e[0].fix).toBeTruthy();
    const f = problems({ vals: V({ q: 1, h: 1 }), rests: 1, restLens: { w: 0, h: 0, q: 0, 8: 1, 16: 0 } }); expect(f.map(x => x.feature)).toContain('rl:8');
    const g = problems({ times: ['3/4'], rests: 1, restLens: { w: 0, h: 1, q: 1, 8: 0, 16: 0 }, vals: V({ h: 1, q: 1 }), same: 1, bars: 32 }); g.forEach(p => { if (p.fix) expect(p.fix.cfg.bars).toBe(32); });
  });
  it('the ready-made setups have none', () => { READY.forEach(r => expect(problems(r.cfg).filter(p => !p.quiet), r.id).toEqual([])); });
  it('a surprise mix has nothing left in it that can’t come up', () => {
    const rng = mulberry(31);
    for (let i = 0; i < 60; i++) { const c = tidy(surprise(clean({}), [], rng), { rng }); expect(problems(c, { rng }).filter(p => p.hard || /^[vdf]:/.test(p.feature || '')).map(p => p.text + ' ' + c.times + JSON.stringify(c.vals)).slice(0, 1).length, i).toBeLessThanOrEqual(1); expect(new Writer(c, { rng }).next().error).toBeUndefined(); }
  });
  it('a mended setup really mends it, for setups thrown at random', () => {
    const rng = mulberry(12);
    for (let i = 0; i < 120; i++) {
      const c = clean({ vals: V({ [['w', 'h', 'q', '8'][i % 4]]: 1 }), times: [TIMES[Math.floor(rng() * TIMES.length)]] });
      problems(c).filter(p => p.hard).forEach(p => { expect(p.fix, c.times + JSON.stringify(c.vals)).toBeTruthy(); expect(new Writer(p.fix.cfg).next().error).toBeUndefined(); });
    }
  });
});

describe('note cards', () => {
  it('ask only for the notes and signs switched on, named the way the key writes them', () => {
    const c = clean({ ex: 'notes', keys: ['D'], strings: [4, 5] }), pool = cardPool(c);
    expect(pool.length).toBeGreaterThan(5);
    pool.forEach(m => { const k = cardFor(c, m, mulberry(m)); expect(k.key).toBe('D'); expect(k.note.spell).toBeUndefined(); expect(tonesOf(c)).toContain(m); });
    expect(cardFor(c, 78).name).toBe('F♯');
    const flat = clean({ ex: 'notes', keys: ['C'], acc: 2, signs: { '#': 0, b: 1, n: 0 } });
    expect(new Set(cardPool(flat)).size).toBeGreaterThan(new Set(cardPool(clean({ ex: 'notes', keys: ['C'] }))).size);
    cardPool(flat).forEach(m => expect(cardFor(flat, m, mulberry(m)).alter).toBeLessThanOrEqual(0));
  });
  it('come oftener for notes set to more, and for those the signature changes when leaning to them', () => {
    const n = (c, m) => cardPool(clean(Object.assign({ ex: 'notes' }, c))).filter(x => x === m).length;
    expect(n({ tones: { 67: 2 } }, 67)).toBe(3); expect(n({}, 67)).toBe(1); expect(n({ tones: { 67: 0 } }, 67)).toBe(0);
    expect(n({ keys: ['G'], lean: true }, 66)).toBe(3); expect(n({ keys: ['G'], lean: true }, 67)).toBe(1);
  });
});
