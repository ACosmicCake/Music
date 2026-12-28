/* World Woodshed — Rhythm gym exercises: tuplets, polyrhythms, the 16th-note grid, displaced clicks, echo, Dalcroze.
   Each exercise (but the Dalcroze ones, which make their own bars) gives, per bar, where the player's notes fall (in beats from the bar start), what the click
   plays, and which bars are guided (the app plays the part) or silent. The engine reads it too, so it imports plain functions only. */
// the Rhythm atlas's counting syllables, and konnakol for the divisions it has none for
const SYL = { ...SUBS, 5: ['ta', 'di', 'ki', 'na', 'tom'], 7: ['ta', 'ki', 'ta', 'ta', 'ka', 'di', 'mi'] };
const NAME = { 1: 'quarters', 2: 'eighths', 3: 'triplets', 4: 'sixteenths', 5: 'quintuplets', 6: 'sextuplets', 7: 'septuplets' };
const perBeat = (n, beats) => { const o = []; for (let b = 0; b < beats; b++) for (let k = 0; k < n; k++) o.push(b + k / n); return o; };
const overSpan = (n, span, beats) => { const o = []; for (let b0 = 0; b0 < beats; b0 += span) for (let k = 0; k < n; k++) o.push(b0 + k * span / n); return o; };
export const beatsClick = beats => Array.from({ length: beats }, (_, b) => ({ pos: b, hi: b === 0 }));
const sixteenths = (idx, beats = 4) => idx.filter(i => i < beats * 4).map(i => i / 4);

import { DALCROZE } from '../dalcroze.js';
import { POLYSWITCH } from '../polyswitch.js';
import { gridOf } from '../tapscore.js';
import { SUBS } from '../syllables.js';
import { HANDS, REAL } from './gymreal.js';

export const GYM = [];
/* exercises that were the same as another one, and the one that has them now (their results moved there in schema 18) */
export const MERGED = { htrip: 'p34', q5over4: 'p54' };
export const gymById = id => GYM.find(x => x.id === (MERGED[id] || id));
const add = (cat, x) => GYM.push(Object.assign({ cat, beats: 4, bpm: [50, 100], plan: [true, true, false, false] }, x));

// --- subdivisions and tuplets
add('tuplets', { id: 'ladder', tier: 1, name: 'Subdivision ladder: 1 to 7 per beat', bpm: [50, 80], plan: [true, false], testBars: 14,
  desc: 'Change gear every two bars: quarters, eighths, triplets, sixteenths, quintuplets, sextuplets, septuplets, and back down. Say the syllables.',
  pattern: bar => { const seq = [1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2]; const n = seq[Math.floor(bar / 2) % seq.length]; return perBeat(n, 4); },
  label: bar => { const seq = [1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2]; const n = seq[Math.floor(bar / 2) % seq.length]; return n + ' per beat (' + NAME[n] + '): ' + SYL[n].join('-'); } });
[[3, 1], [5, 3], [6, 2], [7, 4]].forEach(([n, tier]) => add('tuplets', { id: 'tup' + n, tier, name: NAME[n][0].toUpperCase() + NAME[n].slice(1) + ': ' + n + ' per beat against quarters',
  desc: n + ' even notes in every beat while the click plays quarters. Feel where they fall against the 16ths. Say ' + SYL[n].join('-') + '.', pattern: () => perBeat(n, 4), label: () => SYL[n].join('-') + ' on every beat' }));
add('tuplets', { id: 'trip8v16', tier: 2, name: 'Switch: triplets ↔ sixteenths every bar',
  desc: 'One bar of triplets, one bar of sixteenths. The hardest part is the change at the bar line.', pattern: bar => perBeat(bar % 2 ? 4 : 3, 4), label: bar => (bar % 2 ? 'Sixteenths: ta-ka-di-mi' : 'Triplets: ta-ki-da') });
add('tuplets', { id: 'qtrip', tier: 2, name: 'Quarter-note triplets: 3 over 2 beats', desc: 'Three even notes across every two beats. The second comes two thirds of the way through beat 1, just before the “a”; the third a third of the way into beat 2, just after the “e”.', pattern: () => overSpan(3, 2, 4), label: () => '3 in the time of 2 beats' });
add('tuplets', { id: 'q5over2', tier: 4, name: 'Five over two beats', desc: 'Five even notes across two beats. Count the 16th-note quintuplets (10 per 2 beats) and play every other one.', pattern: () => overSpan(5, 2, 4), label: () => '5 in the time of 2 beats' });

// --- feel changes: one steady beat, the feel underneath it changes every few bars. You mix your own: pick the feels,
// their order (or shuffle) and 1, 2 or 4 bars per feel. The bar before a change shows the next feel and rings a bell on
// its last beat; the first bar of each feel is guided. Choices are { seq, random, seg }, kept in settings.gymFeel.
// a feel's notes in one bar: `pos`, the same every bar, or `at(b)` for one that runs across the bar line (dotted
// quarters and dotted eighths), b counted from the bar its feel came in, so it always starts on 1
const running = step => b => { const o = []; for (let i = 0; i < 16; i++) if ((b * 16 + i) % step === 0) o.push(i / 4); return o; };
export const FEEL_GROUPS = { even: 'Even notes', across: 'Across the beat', groove: 'Grooves' };
export const FEELS = {
  hn: { group: 'even', name: 'Half notes', short: 'Halves', say: 'on 1 and 3', pos: [0, 2] },
  q: { group: 'even', name: 'Quarters', short: 'Quarters', say: 'ta', pos: perBeat(1, 4) },
  e: { group: 'even', name: 'Eighths', short: 'Eighths', say: 'ta-di', pos: perBeat(2, 4) },
  t: { group: 'even', name: 'Triplets', short: 'Triplets', say: 'ta-ki-da', pos: perBeat(3, 4) },
  s: { group: 'even', name: 'Sixteenths', short: '16ths', say: 'ta-ka-di-mi', pos: perBeat(4, 4) },
  q5: { group: 'even', name: 'Quintuplets', short: '5s', say: 'ta-di-ki-na-tom', pos: perBeat(5, 4) },
  x6: { group: 'even', name: 'Sextuplets', short: '6s', say: 'ta-va-ki-di-da-ma', pos: perBeat(6, 4) },
  dq: { group: 'across', name: 'Dotted quarters', short: 'Dotted ¼s', say: 'every 3rd eighth, across the bar line; home on 1 every 3 bars', at: running(6) },
  d8: { group: 'across', name: 'Dotted eighths', short: 'Dotted 8ths', say: 'every 3rd sixteenth, across the beat; home on 1 every 3 beats', at: running(3) },
  q3: { group: 'across', name: '3 against 2 (quarter-note triplets)', short: '3:2', say: '3 even notes across every 2 beats', pos: overSpan(3, 2, 4) },
  h3: { group: 'across', name: '3 against 4 (half-note triplets)', short: '3:4', say: '3 even notes across the bar', pos: overSpan(3, 4, 4) },
  q54: { group: 'across', name: '5 against 4 (quarter-note quintuplets)', short: '5:4', say: '5 even notes across the bar', pos: overSpan(5, 4, 4) },
  sw: { group: 'groove', name: 'Swing eighths', short: 'Swing', say: 'ta – ta (the 1st and 3rd of each triplet)', pos: perBeat(3, 4).filter((_, i) => i % 3 !== 1) },
  off: { group: 'groove', name: 'Off-beat eighths', short: 'Off-beats', say: 'only the “&”: 1 & 2 & 3 & 4 &', pos: [0.5, 1.5, 2.5, 3.5] },
  t332: { group: 'groove', name: '3 + 3 + 2 (tresillo)', short: '3+3+2', say: 'eighths grouped 3, 3, 2: on 1, the & of 2, and 4', pos: [0, 1.5, 3] },
  gal: { group: 'groove', name: 'Gallop (8th and two 16ths)', short: 'Gallop', say: 'ta – di-mi on every beat', pos: sixteenths([0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]) }
};
export const feelPos = (f, b) => (f.at ? f.at(b) : f.pos);
export const SEGS = [1, 2, 4];
export const FEEL_PRESETS = [
  { name: 'Up the gears', seq: ['q', 'e', 't', 's', 't', 'e'] },
  { name: 'Eighths ↔ triplets', seq: ['e', 't'] },
  { name: 'Quarters ↔ 3:2', seq: ['q', 'q3'] },
  { name: 'Triplets ↔ 3:2', seq: ['t', 'q3'] },
  { name: 'Straight ↔ swing', seq: ['e', 'sw'] },
  { name: '16ths ↔ dotted 8ths', seq: ['s', 'd8'] },
  { name: 'Over the bar', seq: ['q', 'q3', 'h3', 'q3'] },
  { name: 'Quarters ↔ dotted ¼s', seq: ['q', 'dq'] },
  { name: 'Halves to 6s', seq: ['hn', 'q', 'e', 't', 's', 'q5', 'x6'] },
  { name: 'Grooves', seq: ['e', 'off', 't332', 'gal', 'sw'] },
  { name: 'Surprise me', seq: ['q', 'e', 't', 's', 'sw', 'q3', 'h3', 'd8', 'dq', 'off'], random: true }
];
// a saved or half-made choice made safe: known feels only, never empty, 1, 2 or 4 bars
export const feelOpts = o => {
  const seq = (o && Array.isArray(o.seq) ? o.seq : []).filter(k => FEELS[k]).slice(0, 16);
  return { seq: seq.length ? seq : FEEL_PRESETS[0].seq.slice(), random: !!(o && o.random), seg: o && SEGS.includes(o.seg) ? o.seg : 2 };
};
const surprise = new Map(); // run + feels → feels chosen so far, so a change never lands on the same feel twice running
function feelSeq(o, i, run) {
  const seq = o.seq;
  if (!o.random || seq.length < 2) return seq[i % seq.length];
  const key = run + ':' + seq.join(',');
  let got = surprise.get(key);
  if (!got) { if (surprise.size > 20) surprise.clear(); got = [seq[0]]; surprise.set(key, got); }
  while (got.length <= i) {
    const rng = seeded(run * 131 + got.length * 17 + 5), prev = seq.indexOf(got[got.length - 1]);
    rng();
    got.push(seq[(prev + 1 + Math.floor(rng() * (seq.length - 1))) % seq.length]);
  }
  return got[i];
}
export const feelAt = (bar, run = 0, opts) => { const o = feelOpts(opts); return FEELS[feelSeq(o, Math.floor(bar / o.seg), run)]; };
export const nextFeel = (bar, run = 0, opts) => { const o = feelOpts(opts); return bar % o.seg === o.seg - 1 ? FEELS[feelSeq(o, Math.floor(bar / o.seg) + 1, run)] : null; };
add('feel', {
  id: 'feel-mix', tier: 1, name: 'Feel changes: mix your own', feels: true, bpm: [50, 90],
  desc: 'Keep the beat steady while the feel underneath changes: half notes to sextuplets, dotted quarters and eighths, 3 against 2, swing, off-beats, tresillo and more. Pick the feels, their order and how many bars each lasts. The bar before each change shows the next feel and rings a bell on its last beat.',
  pattern: (bar, run, o) => feelPos(feelAt(bar, run, o), bar % feelOpts(o).seg),
  label: (bar, run, o) => { const f = feelAt(bar, run, o), n = nextFeel(bar, run, o); return f.name + ': ' + f.say + (n && n !== f ? '  →  next: ' + n.name : ''); },
  cue: (bar, run, o) => { const n = nextFeel(bar, run, o); return !!n && n !== feelAt(bar, run, o); },
  // the first bar of each feel is guided; with one bar per feel, guided and alone take turns a whole pass at a time
  guided: (bar, opts) => { const o = feelOpts(opts); return o.seg === 1 ? Math.floor(bar / (o.random ? 4 : o.seq.length)) % 2 === 0 : bar % o.seg < o.seg / 2; }
});

// --- polyrhythms: going between them (src/polyswitch.js), then each on its own: the click plays one side, you play the other
GYM.push(POLYSWITCH);
[[3, 2, 1], [2, 3, 2], [4, 3, 3], [3, 4, 3], [5, 4, 4], [4, 5, 4], [5, 3, 5], [7, 4, 5]].forEach(([n, m, tier]) => add('poly', {
  id: 'p' + n + m, tier, beats: m, bpm: [50, 110], name: n + ' against ' + m + ({ p34: ' (half-note triplets)', p54: ' (quarter-note quintuplets)' }['p' + n + m] || ''), poly: [n, m],
  desc: 'The click plays ' + m + ' even beats; you play ' + n + ' evenly across them. ' + (n * m <= 12 ? 'Both line up only on beat 1. Count the ' + n * m + ' tiny pulses where they meet.' : 'Feel the long cycle; land together on 1.'),
  pattern: () => overSpan(n, m, m), label: () => n + ':' + m }));

// --- polyrhythms on the guitar, and inside real music (src/content/gymreal.js)
HANDS.forEach(x => add('guitar', Object.assign({ label: () => x.say[0].toUpperCase() + x.say.slice(1) }, x)));
REAL.forEach(x => add('real', x));

// --- the 16th-note grid
const POS = { e: [1], and: [2], a: [3], ea: [1, 3], ena: [1, 2, 3], one_a: [0, 3], one_e: [0, 1] };
[['and', 'Only the “&”', 1], ['e', 'Only the “e”', 2], ['a', 'Only the “a”', 2], ['ea', 'The “e” and the “a”', 3], ['one_a', 'Dotted: 1 and “a”', 2], ['one_e', 'Snap: 1 and “e”', 3], ['ena', 'Everything but the beat', 3]].forEach(([k, nm, tier]) => add('grid16', {
  id: 'pos-' + k, tier, name: nm + ' of every beat', desc: 'Sixteenths: 1 e & a. Play only ' + nm.toLowerCase().replace('only ', '') + ' while the click marks the beat. It trains you to place notes anywhere in the 16th grid, not only on the beat.',
  pattern: () => { const o = []; for (let b = 0; b < 4; b++) POS[k].forEach(i => o.push(b + i / 4)); return o; }, label: () => nm }));
add('grid16', { id: 'moving16', tier: 2, name: 'The moving sixteenth', plan: [true, false], testBars: 8, desc: 'One note per beat that moves through the beat: on 1 for a bar, then on the e, the &, the a. Say “1 e & a” and only play the moving one.',
  pattern: bar => { const i = Math.floor(bar / 2) % 4; return [0, 1, 2, 3].map(b => b + i / 4); }, label: bar => 'On the ' + ['beat', '“e”', '“&”', '“a”'][Math.floor(bar / 2) % 4] });
add('grid16', { id: 'g332', tier: 2, name: '3+3+2 in sixteenths (tresillo, twice a bar)', desc: 'Accents grouped 3+3+2 over sixteenths, twice per bar. The same shape as tresillo, at double speed: the root of reggaeton, dembow and much funk.', pattern: () => sixteenths([0, 3, 6, 8, 11, 14]), label: () => '3 + 3 + 2 | 3 + 3 + 2' });
[[3, 3, 'over three bars'], [5, 4, 'over five bars'], [7, 5, 'over seven bars']].forEach(([g, tier, over]) => add('grid16', {
  id: 'group' + g, tier, name: 'Groups of ' + g + ' over sixteenths', plan: [true, true, false, false], cycleBars: g,
  desc: 'Accent every ' + g + (g === 3 ? 'rd' : 'th') + ' sixteenth while the 16ths run on. The accent drifts across the beat and comes home ' + over + '. A konnakol and progressive rock classic.',
  pattern: bar => { const o = []; for (let i = 0; i < 16; i++) if ((bar * 16 + i) % g === 0) o.push(i / 4); return o; }, label: bar => 'Group of ' + g + ' · bar ' + (bar % g + 1) + ' of ' + g }));

// --- displaced click: the click moves off the beat, you keep the beat
[['and', 0.5, 'the “&”', 2], ['e', 0.25, 'the “e”', 3], ['a', 0.75, 'the “a”', 4]].forEach(([k, off, nm, tier]) => add('displace', {
  id: 'disp-' + k, tier, name: 'Click on ' + nm + ', you play the beat', plan: [true, true, false, false], bpm: [60, 110],
  desc: 'The click sounds on ' + nm + ' of every beat. Hear it as off-beat and play the beats themselves. If the click starts to feel like the beat, slow down.',
  click: () => [0, 1, 2, 3].map(b => ({ pos: b + off, hi: false })), countIn: true, pattern: () => [0, 1, 2, 3], label: () => 'Click on ' + nm }));
add('displace', { id: 'disp-24', tier: 1, name: 'Click on 2 and 4 only', desc: 'The click plays only the backbeat, like a hi-hat in jazz or a snare in rock. Play all four beats and let 2 and 4 sit in the click.', click: () => [{ pos: 1, hi: false }, { pos: 3, hi: false }], countIn: true, pattern: () => [0, 1, 2, 3], label: () => 'Backbeat click' });
add('displace', { id: 'disp-bar', tier: 3, name: 'One click per two bars', plan: [true, true, false, false, false, false], desc: 'The click only sounds on beat 1 of every other bar. Play every beat in between and land with it. The app plays the beats with you for two bars, then leaves you alone for four.', click: bar => (bar % 2 ? [] : [{ pos: 0, hi: true }]), countIn: true, pattern: () => [0, 1, 2, 3], label: bar => (bar % 2 ? 'No click this bar' : 'Click on 1') });

// --- echo: hear a bar, play it back
const seeded = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
function randomBar(rng, tier) {
  // a musical 16th rhythm: each beat picks a cell; harder tiers allow syncopated cells
  const easy = [[0], [0, 2], [0, 1, 2, 3], [0, 2, 3], [0, 1, 2]], hard = [[0, 3], [1, 2], [0, 1, 3], [2], [1, 3], [3], [0, 1]];
  const cells = tier >= 3 ? easy.concat(hard) : easy;
  const o = [];
  for (let b = 0; b < 4; b++) cells[Math.floor(rng() * cells.length)].forEach(i => o.push(b + i / 4));
  return o;
}
[[2, 'Echo: sixteenth rhythms'], [4, 'Echo: syncopated sixteenths']].forEach(([tier, nm]) => add('echo', {
  id: 'echo' + tier, tier, name: nm, plan: [true, false], testBars: 8, hear: true, bpm: [60, 100],
  desc: 'The app plays a one-bar rhythm on the 16th grid; you play it straight back in the next bar. A new rhythm every two bars. Hearing, remembering and placing 16ths in one exercise.',
  pattern: (bar, run) => randomBar(seeded(1000 * run + Math.floor(bar / 2) * 7 + 3), tier), label: bar => (bar % 2 ? 'Your turn: play it back' : 'Listen…') }));

/* What a test plays: how many bars, which are guided, and the choices it runs with. Most take eight bars with less and
   less help. An exercise whose bars differ goes through all of it instead, on its own plan: the ladder all the way to
   seven, echo four rhythms (each heard, then played back), Feel changes every feel in the mix, two bars each. */
export function testOf(ex, opts) {
  if (ex.feels) {
    const o = feelOpts(opts), n = o.seq.length * 2;
    const own = Object.assign({}, o, { seg: Math.min(2, o.seg) });
    return { bars: n * Math.ceil(8 / n), guided: k => ex.guided(k, own), opts: own };
  }
  if (ex.testBars) return { bars: ex.testBars, guided: k => (ex.guided ? ex.guided(k) : ex.plan[k % ex.plan.length]), opts };
  const plan = [true, true, false, false, true, false, false, false];
  return { bars: plan.length, guided: k => plan[k], opts };
}
/* The soft small notes under an exercise: how many to a beat. They follow the line itself (six under 3 against 2, not
   eight sixteenths), and there are none under a displaced click, where they would give the beat away. */
export const pulseOf = (ex, pattern) => (ex.cat === 'displace' ? 0 : ex.cat === 'real' && pattern.every(p => Math.abs(p * 3 - Math.round(p * 3)) < 1e-6) ? 3 : ex.poly ? ex.poly[0] : gridOf(pattern));
/* Two hands: in polyrhythms and tuplets your part runs against the beat, so the player may tap each line with its own hand:
   the left keeps the beat (what the click plays), the right plays the part. Null for exercises that are one line. */
export function handsOf(ex) {
  if (ex && ex.tab) { const t = ex.tab(0); return { left: t.thumb.map(x => x.pos), right: t.fingers.map(x => x.pos), l: 'thumb', r: 'fingers' }; }
  if (!ex || ex.dz || (ex.cat !== 'poly' && ex.cat !== 'tuplets')) return null;
  return { left: perBeat(1, ex.beats), l: 'the beat', r: ex.poly ? ex.poly[0] + ' against ' + ex.poly[1] : 'your part' };
}
// Dalcroze: react at once to music that changes (src/dalcroze.js; played by src/tools/dalcroze.js, beat by beat)
GYM.push(...DALCROZE);

export const gymItems = () => GYM.map(x => ({ id: x.id, label: x.name, tier: x.tier }));
export const CATS = { tuplets: 'Subdivisions & tuplets', feel: 'Feel changes', poly: 'Polyrhythms', real: 'Polyrhythms in real music', guitar: 'Thumb and fingers: polyrhythms on the guitar', grid16: 'The 16th-note grid', displace: 'Displaced click', echo: 'Echo', dalcroze: 'Dalcroze: react to the music' };

