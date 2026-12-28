import { describe, it, expect } from 'vitest';
import { DALCROZE, MODES, PICKUPS, Beats, beatDur, beatNotes, expectedOf, windowFor, switchesCaught } from '../src/dalcroze.js';
import { GYM, CATS } from '../src/content/gym.js';

const VOICES = ['low', 'mid', 'high', 'clave', 'bell', 'shaker', 'clap', 'chick', 'hat', 'ride', 'click', 'clickHi'];
const sorted = a => a.every((x, i) => !i || x > a[i - 1] - 1e-9);

describe('Dalcroze exercises', () => {
  it('are in the Rhythm gym under their own heading, with unique ids', () => {
    expect(CATS.dalcroze).toBeTruthy();
    DALCROZE.forEach(x => { expect(GYM).toContain(x); expect(x.cat).toBe('dalcroze'); });
    expect(new Set(GYM.map(x => x.id)).size).toBe(GYM.length);
  });

  it('make well-formed bars that stay the same once made', () => {
    for (const ex of DALCROZE) for (const run of [0, 7, 999]) {
      const bar = ex.make(run), again = ex.make(run);
      let notes = 0;
      for (let k = 0; k < 40; k++) {
        const b = bar(k);
        expect(b.beats).toBeGreaterThanOrEqual(2); expect(b.beats).toBeLessThanOrEqual(7);
        expect(b.tempo[0]).toBeGreaterThan(0.6); expect(b.tempo[1]).toBeLessThan(1.4);
        [b.part, b.guide, b.left || [], b.click.map(c => c.pos), (b.extra || []).map(e => e.pos)].forEach(line =>
          line.forEach(p => { expect(p).toBeGreaterThanOrEqual(0); expect(p).toBeLessThan(b.beats); }));
        expect(sorted(b.part)).toBe(true);
        (b.extra || []).forEach(e => expect(VOICES).toContain(e.voice));
        if (b.cue) { expect(b.cue.at).toBeLessThan(b.beats); expect(typeof b.cue.text).toBe('string'); if (b.cue.sound) expect(VOICES).toContain(b.cue.sound); }
        expect(typeof b.label).toBe('string');
        notes += b.part.length;
        expect(again(k)).toEqual(b);
      }
      expect(notes).toBeGreaterThan(20);
    }
  });

  it('Hop! changes on the beat after the sign, and catches every change', () => {
    const ex = DALCROZE.find(x => x.id === 'dz-hop1'), bar = ex.make(3);
    // the first change comes at bar 2 (beat 8): the sign rings on beat 4 of bar 1
    expect(bar(1).cue.at).toBe(3);
    expect(bar(0).part).toEqual([0, 1, 2, 3]);
    expect(bar(2).part).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
    expect(bar(2).sw).toEqual([0]);
    // a change anywhere in the bar: the sign is the beat before the switch
    const hop3 = DALCROZE.find(x => x.id === 'dz-hop3').make(5);
    let flat = [];
    for (let k = 0; k < 30; k++) { const b = hop3(k); flat.push(b); }
    flat.forEach((b, k) => { if (!b.cue) return; const B = k * 4 + b.cue.at + 1, nb = flat[Math.floor(B / 4)]; if (nb) expect(nb.sw).toContain(B % 4); });
    expect(MODES.half.at(0)).toEqual([0]); expect(MODES.half.at(1)).toEqual([]);
  });

  it('Canon plays each bar one bar later', () => {
    const bar = DALCROZE.find(x => x.id === 'dz-canon1').make(4);
    expect(bar(0).part).toEqual([]);
    for (let k = 1; k < 10; k++) expect(bar(k).part).toEqual(bar(k - 1).guide);
  });

  it('twice as slow doubles and twice as fast halves what you heard', () => {
    const slow = DALCROZE.find(x => x.id === 'dz-slow').make(2), fast = DALCROZE.find(x => x.id === 'dz-fast').make(2);
    const heard = slow(0).guide, mine = slow(1).part.concat(slow(2).part.map(x => x + 4));
    expect(mine).toEqual(heard.map(x => x * 2));
    const heard2 = fast(0).guide.concat(fast(1).guide.map(x => x + 4));
    expect(fast(2).part).toEqual(heard2.map(x => x / 2));
  });

  it('pickups land on 1 of the next bar', () => {
    PICKUPS.forEach(p => p.at.forEach(x => { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(4); }));
    const bar = DALCROZE.find(x => x.id === 'dz-pickup').make(1);
    for (let k = 0; k < 10; k += 2) { expect(bar(k).part.length).toBeGreaterThan(0); expect(bar(k + 1).part).toEqual([0]); }
  });

  it('metre changes come after a sign on the last beat, and with two hands the left beats every beat', () => {
    const bar = DALCROZE.find(x => x.id === 'dz-metre2').make(8);
    let changes = 0;
    for (let k = 1; k < 40; k++) {
      const a = bar(k - 1), b = bar(k);
      if (a.cue) { expect(a.cue.at).toBe(a.beats - 1); expect(b.beats).not.toBe(a.beats); changes++; }
      else expect(b.beats).toBe(a.beats);
      expect(b.left).toEqual([...Array(b.beats).keys()]);
      expect(b.part).toEqual([0]);
    }
    expect(changes).toBeGreaterThan(8);
  });

  it('Walk and clap swaps the hands after the sign', () => {
    const bar = DALCROZE.find(x => x.id === 'dz-hands').make(6);
    let swaps = 0;
    for (let k = 1; k < 30; k++) {
      const a = bar(k - 1), b = bar(k);
      const rhythmHand = x => (x.hands.r === 'the rhythm' ? 'r' : 'l');
      if (a.cue && a.cue.sound) { expect(rhythmHand(b)).not.toBe(rhythmHand(a)); swaps++; } else expect(rhythmHand(b)).toBe(rhythmHand(a));
    }
    expect(swaps).toBeGreaterThan(5);
  });

  it('Walk and clap plays each new rhythm first, then you play it back, every n bars or on request', () => {
    const ex = DALCROZE.find(x => x.id === 'dz-hands');
    const rh = b => (b.hands.r === 'the rhythm' ? b.part : b.left), beat = b => (b.hands.r === 'the rhythm' ? b.left : b.part);
    [2, 4, 8].forEach(every => {
      const bar = ex.make(3, { every });
      const listens = [];
      for (let k = 0; k < 40; k++) {
        const b = bar(k);
        expect(beat(b)).toEqual([0, 1, 2, 3]);
        if (b.app) { listens.push(k); expect(rh(b)).toEqual([]); expect(b.extra.map(e => e.pos)).toEqual(b.app); }
        else { expect(rh(b)).toEqual(b.rhythm); expect(b.extra).toEqual([]); }
      }
      expect(listens).toEqual([...Array(listens.length).keys()].map(i => i * (every + 1)));
      // a listening bar's rhythm is the one played back in the bars after it, and each new one differs
      listens.forEach((k, i) => { expect(rh(bar(k + 1))).toEqual(bar(k).app); if (i) expect(bar(k).app).not.toEqual(bar(listens[i - 1]).app); });
    });
    // never: one rhythm all run
    const one = ex.make(3, { every: 0 });
    for (let k = 1; k < 30; k++) { expect(one(k).app).toBe(null); expect(one(k).rhythm).toEqual(one(0).rhythm); }
    // asked for: the next bar made listens again, or brings a new one
    const ctl = {}, asked = ex.make(5, { every: 0, ctl });
    for (let k = 0; k < 5; k++) asked(k);
    ctl.again = true;
    expect(asked(5).app).toEqual(asked(0).rhythm); expect(asked(6).app).toBe(null); expect(ctl.again).toBe(false);
    ctl.fresh = true;
    expect(asked(7).app).not.toEqual(asked(0).rhythm); expect(asked(8).rhythm).toEqual(asked(7).app);
  });
});

describe('Dalcroze timing', () => {
  it('Follow me glides the tempo and holds the last beat of a phrase', () => {
    const bar = DALCROZE.find(x => x.id === 'dz-follow2').make(11);
    let moved = false;
    for (let k = 0; k < 24; k++) {
      const b = bar(k);
      if (Math.abs(b.tempo[1] - b.tempo[0]) > 0.02) moved = true;
      if (k % 4 === 3) { expect(b.hold[3]).toBe(1.5); expect(b.tempo[1]).toBeLessThan(b.tempo[0]); }
      if (k) expect(bar(k).tempo[0]).toBeGreaterThan(0.6);
    }
    expect(moved).toBe(true);
    // a beat lasts 60/bpm at tempo 1, and its tempo is read at its middle
    expect(beatDur({ beats: 4, tempo: [1, 1] }, 0, 120)).toBeCloseTo(0.5);
    expect(beatDur({ beats: 4, tempo: [1, 2] }, 0, 60)).toBeCloseTo(60 / (60 * 1.125));
    expect(beatDur({ beats: 4, tempo: [1, 1], hold: { 3: 1.5 } }, 3, 60)).toBeCloseTo(1.5);
  });

  it('lays out the count-in and every note in time', () => {
    const ex = DALCROZE.find(x => x.id === 'dz-metre1'), bar = ex.make(2);
    const B = Beats(bar, () => 120);
    expect(B.beat(0).k).toBe(-1);
    expect(B.beat(4).k).toBe(0);
    expect(B.beat(4).t).toBeCloseTo(2);
    expect(B.count(3)).toBe(4 + bar(0).beats + bar(1).beats + bar(2).beats);
    const exp = expectedOf(bar, 120, 6);
    expect(exp.length).toBe(6);
    expect(exp[0].t).toBeCloseTo(2);
    const two = expectedOf(bar, 120, 6, true);
    expect(two.filter(e => e.hand === 'l').length).toBe(B.count(6) - 4);
    expect(beatNotes(B.beat(0), true)).toEqual([]);
    const w = windowFor(DALCROZE.find(x => x.id === 'dz-canon2').make(1), 90);
    expect(w).toBeGreaterThanOrEqual(0.035); expect(w).toBeLessThanOrEqual(0.09);
  });

  it('counts a change caught only when its first beat is all on time', () => {
    const e = (k, beat, sw) => ({ k, beat, hand: 'r', sw });
    expect(switchesCaught([{ e: e(2, 0, true), d: 0.01 }, { e: e(2, 0, true), d: 0 }, { e: e(5, 1, true), d: 0 }, { e: e(5, 1, true), d: null }, { e: e(5, 2, false), d: null }])).toEqual({ caught: 1, of: 2 });
  });
});

describe('more Dalcroze exercises', () => {
  it('Keep it going drops the click, never your beat, and marks the landing', () => {
    const bar = DALCROZE.find(x => x.id === 'dz-gaps').make(4);
    let quiet = 0, landings = 0;
    for (let k = 0; k < 40; k++) {
      const b = bar(k);
      expect(b.part).toEqual([0, 1, 2, 3]);
      quiet += 4 - b.click.length;
      b.sw.forEach(j => { expect(b.click.map(c => c.pos)).toContain(j); landings++; });
    }
    expect(quiet).toBeGreaterThan(10); expect(landings).toBeGreaterThan(5);
    expect(bar(0).click.length).toBe(4);
  });

  it('Fill the gaps: yours and the app’s make the whole grid, never overlapping', () => {
    [['dz-fill8', 2], ['dz-fill16', 4]].forEach(([id, per]) => {
      const bar = DALCROZE.find(x => x.id === id).make(9);
      expect(bar(0).part).toEqual([]);
      for (let k = 1; k < 20; k++) {
        const b = bar(k); if (k % 5 === 0) { expect(b.part).toEqual([]); expect(b.app.length).toBeGreaterThan(2); continue; } // a new rhythm, heard once first
        const all = b.part.concat(b.app).sort((x, y) => x - y);
        expect(all).toEqual([...Array(4 * per).keys()].map(i => i / per));
        expect(b.part.length).toBeGreaterThan(1); expect(b.app[0]).toBe(0);
        expect(b.extra.map(e => e.pos)).toEqual(b.app);
      }
    });
  });

  it('Your bar against the band’s taps every n beats across the bar lines', () => {
    [3, 5].forEach(n => {
      const bar = DALCROZE.find(x => x.id === 'dz-poly' + n).make(1), ones = [];
      for (let k = 0; k < n * 2; k++) bar(k).part.forEach(j => ones.push(k * 4 + j));
      expect(ones).toEqual([...Array(Math.ceil(8 * n / n)).keys()].map(i => i * n).filter(b => b < n * 8));
      expect(bar(n).part).toContain(0);
      expect(bar(n).sw).toEqual([0]);
    });
  });
});
