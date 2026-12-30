/* World Woodshed — Opening Night's own ladder of steps (src/tools/opening.js): each a set of Sight-reading's switches
   (src/content/readsetup.js) that the writer makes the show's lines from, one new thing at a time. Single notes only, no
   repeats, so a line is always played straight through. `bpm`, in quarters, is the tempo of a show that starts on that step.
   Pure (no DOM); test/openingsteps.test.js writes lines with every one of them. */
import { DEFAULTS, clean, setFig } from './readsetup.js';

const V = (w, h, q, e, s = 0) => ({ w, h, q, 8: e, 16: s });
const step = (name, bpm, patch, figs = []) => ({ name, bpm, cfg: clean(figs.reduce((c, f) => setFig(c, f, 1), Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), patch, { ex: 'melody', bars: 4, chord: 0, bpm }))) });
export const SHOW_STEPS = [
  step('Long notes on the top strings', 56, { vals: V(1, 1, 1, 0), strings: [3, 4, 5] }),
  step('All six strings', 58, { vals: V(1, 1, 1, 0) }),
  step('Eighths', 58, { vals: V(0, 1, 1, 1) }),
  step('Rests and dotted quarters', 60, { vals: V(0, 1, 1, 1), dots: { h: 1, q: 1, 8: 0 }, rests: 1 }),
  step('G, F and 3/4', 60, { vals: V(0, 1, 1, 1), dots: { h: 1, q: 1, 8: 0 }, rests: 1, keys: ['C', 'G', 'F'], times: ['4/4', '3/4'] }),
  step('Sharps and flats', 60, { vals: V(0, 1, 1, 1), dots: { h: 1, q: 1, 8: 0 }, rests: 1, keys: ['C', 'G', 'F'], acc: 1 }),
  step('Minor keys and ties', 60, { vals: V(0, 1, 1, 1), dots: { h: 0, q: 1, 8: 0 }, rests: 1, ties: 1, keys: ['Am', 'Em', 'Dm'] }),
  step('Pushes', 62, { vals: V(0, 1, 1, 1), rests: 1, ties: 1, sync: 1, keys: ['G', 'F', 'D', 'Am'] }, ['e1', 'p1', 'p3']),
  step('Sixteenths', 54, { vals: V(0, 0, 1, 1, 1), rests: 1, keys: ['G', 'D', 'Em'] }, ['s4']),
  step('6/8 and fifth position', 80, { vals: V(0, 0, 1, 1), dots: { h: 0, q: 1, 8: 0 }, times: ['6/8'], keys: ['G', 'D', 'C'], place: '5' }),
  step('Triplets in flat keys', 60, { vals: V(0, 1, 1, 1), keys: ['F', 'Bb', 'Eb'], acc: 1, rests: 1 }, ['t3']),
  step('Everything', 60, { vals: V(0, 1, 1, 1, 1), dots: { h: 1, q: 1, 8: 0 }, keys: ['G', 'D', 'A', 'F', 'Bb', 'Eb', 'Em', 'Gm'], times: ['4/4', '3/4', '5/4', '7/8'], rests: 1, ties: 1, sync: 1, acc: 1, place: 'all', jumps: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 0, 7: 1 } }, ['s4', 'e1', 'p3', 't3'])
];
/* the step to start on: the one picked last, else the first, or further on for someone who had read far up the old levels */
export const startStep = (saved, top) => (Number.isInteger(saved) && saved >= 0 && saved < SHOW_STEPS.length ? saved : !top || top < 8 ? 0 : top < 17 ? 3 : top < 25 ? 6 : 7);
