/* World Woodshed — On the go plans: what a ride session can hold without a guitar, and your own choices.
   - commuteBlocks: swaps anything in a plan that needs the guitar for something that doesn't.
   - planRide: the smart plan for a ride, keeping only the kinds of practice you include.
   - mineBlocks: your own commute (a saved list of block kinds and minutes), fitted to the ride.
   No DOM, so it can be tested (test/commuteplan.test.js). */
import D from './data.js';
import E from './engine.js';
import Cur from './curriculum.js';
import { POCKET } from './content/pocket.js';
import { BLOCKS, DRILLS, newBlock, fitTo, totalOf, blockDef } from './routines.js';

/* What a ride can hold, grouped for "What to include". 'away:<drill>' is a no-guitar drill. */
export const GO_GROUPS = {
  ear: { name: 'Ear training', keys: ['intervals', 'degrees', 'chords', 'inversions', 'progressions', 'changes', 'scales', 'dictation'] },
  rhythm: { name: 'Rhythm', keys: ['rhythms', 'gym', 'clock', 'rhythmid', 'rhythmdict'] },
  neck: { name: 'Neck & reading', keys: ['away:visualise', 'away:arps', 'fretboard', 'spot', 'nearby', 'sightread'] },
  body: { name: 'Fingers & voice', keys: ['away:fingers', 'away:konnakol', 'away:sing'] },
  tunes: { name: 'Tunes by ear', keys: ['repertoire'] },
  study: { name: 'Theory & listening', keys: ['lesson', 'listening', 'atlasquiz'] },
  // only when you say you have it with you (planRide's pocket)
  pocket: { name: 'Pocket neck', keys: POCKET.map(x => 'pocket:' + x.id), extra: true }
};
export const GO_KEYS = Object.values(GO_GROUPS).flatMap(g => g.keys);

export const keyOf = b => (b.type === 'away' ? 'away:' + ((b.settings || {}).drill || (b.params || {}).drill || 'visualise') : b.type === 'pocket' ? 'pocket:' + ((b.params || {}).ex || (b.settings || {}).drill || 'time') : b.type);
export const groupOf = b => Object.keys(GO_GROUPS).find(g => GO_GROUPS[g].keys.includes(keyOf(b))) || null;
export function keyTitle(key) {
  const [type, drill] = key.split(':');
  if (type === 'pocket') return 'Pocket neck: ' + POCKET.find(x => x.id === drill).name.toLowerCase();
  if (drill) return DRILLS[drill].split(' (')[0];
  return type === 'repertoire' ? 'Follow a tune by ear' : BLOCKS[type].name;
}
export const goTitle = b => (GO_KEYS.includes(keyOf(b)) ? keyTitle(keyOf(b)) : blockDef(b.type) ? blockDef(b.type).name : b.type);

/* A new block of one kind, set up for the phone */
export function goBlock(key, minutes) {
  const [type, drill] = key.split(':');
  if (type === 'pocket') { const b = newBlock(type, { settings: { drill }, params: { ex: drill } }); b.minutes = b.weight = Math.max(1, Math.round(minutes || 5)); return b; }
  const params = drill ? { drill } : type === 'repertoire' ? { ear: true } : type === 'sightread' ? { mode: 'notes' } : {};
  const b = newBlock(type, { settings: Object.assign({}, params), params });
  b.minutes = b.weight = Math.max(1, Math.round(minutes || Math.min(5, BLOCKS[type].minutes)));
  return b;
}

/* Swap anything that needs the guitar for something that doesn't. A swapped block no longer practises the
   planned item (tapping fingers on your leg is not the technique exercise), so it doesn't grade it either. */
export function commuteBlocks(blocks, pocket = false) {
  return blocks.map(b0 => {
    const b = JSON.parse(JSON.stringify(b0)), p = b.params || {};
    const as = (type, params, why, keepItem) => {
      if (!keepItem) { delete b.cur; delete b.isNew; }
      return Object.assign(b, { type, params: Object.assign({}, params), settings: Object.assign({}, params), reason: why || b.reason });
    };
    // with the pocket neck in your hands, what needs a neck stays real practice
    const onPocket = { scalewarm: 'scale', arpwarm: 'arp', arpchanges: 'arp', technique: 'fingers' }[b.type];
    if (pocket && onPocket) { as('pocket', { ex: onPocket }, 'On your pocket neck'); b.settings = { drill: onPocket }; return b; }
    switch (b.type) {
      case 'scalewarm': return as('away', Object.assign({ drill: 'visualise' }, p.scale ? { scale: p.scale } : {}, Number.isInteger(p.tonic) ? { tonic: p.tonic } : {}), 'See the scale on the neck in your head');
      case 'arpwarm': return as('away', Object.assign({ drill: 'arps' }, p.chord ? { chord: p.chord } : {}, Number.isInteger(p.root) ? { root: p.root } : {}), 'See the arpeggio on the neck in your head');
      case 'arpchanges': return as('away', { drill: 'arps', mode: 'changes' }, 'See the chord tones through the changes in your head');
      case 'constraint': return as('away', { drill: 'sing' }, 'Sing the degrees');
      case 'phrases': return as('away', { drill: 'sing' }, 'Sing the degrees');
      case 'technique': return as('away', { drill: 'fingers' }, 'Finger independence, tapping on your leg');
      case 'free': return as('away', { drill: 'visualise' });
      case 'finish': return as('spell', {}, 'Name the notes of the chords, instead of landing on them');
      case 'chartread': return as('spell', {}, 'Name the notes of the chords, instead of reading a chart');
      case 'callresp': return as('dictation', {}, 'Hear it and write it back, instead of playing it back');
      case 'drill': {
        const d = (D.DRILLS || []).find(x => x.id === p.drill);
        const r = d && d.backing && d.backing.rhythm;
        return r ? as('rhythms', { rhythm: r }, 'Tap the rhythm from ' + d.name.toLowerCase()) : as('away', { drill: 'sing' }, 'Sing the degrees');
      }
      case 'repertoire': return as('repertoire', Object.assign({}, p, { ear: true }), 'Follow the form by ear with headphones', true);
      case 'transcribe': return as('listening', {});
      case 'metronome': return as('clock', {});
      case 'sightread': { // a setup that is read without playing stays; the others become a rhythm to tap
        const r = p.setup && E.getSetup(p.setup), quiet = r && r.cfg && ['notes', 'rhythm', 'sigs'].includes(r.cfg.ex);
        if (!quiet && p.setup) delete b.title;
        return quiet ? b : as('sightread', { mode: p.setup || p.mode === 'melody' ? 'rhythm' : (p.mode || 'notes') }, b.reason, true);
      }
      default: return b;
    }
  });
}

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* The smart plan for a ride of `minutes`, without the groups in `skip`. What was left out is replaced by
   other kinds you include, so the ride stays as long and about as varied. */
export function planRide(minutes, skip = [], pocket = false) {
  const planned = Cur.planSession(minutes).blocks.filter(b => b.type !== 'break'), all = commuteBlocks(planned);
  if (pocket) {
    // the first block that needs a neck is played on it, and chord switching comes in every ride, twice from half an hour;
    // the rest of the ride stays as varied as it was
    const real = commuteBlocks(planned, true), i = real.findIndex(b => b.type === 'pocket');
    if (i >= 0) all[i] = real[i];
    if (minutes < 10 && all.length > 1) all.pop();
    all.push(goBlock('pocket:race', 4)); if (minutes >= 30) all.push(goBlock('pocket:time', 5));
  }
  const off = new Set(skip.filter(g => GO_GROUPS[g]));
  // no hand breaks on a ride: their minutes go to the rest
  if (!off.size) return fitTo(all, minutes);
  const blocks = all.filter(b => !off.has(groupOf(b)));
  const pool = shuffle(Object.keys(GO_GROUPS).filter(g => !off.has(g) && !GO_GROUPS[g].extra).flatMap(g => GO_GROUPS[g].keys).filter(k => !blocks.some(b => keyOf(b) === k)));
  while (blocks.length < all.length && pool.length) blocks.push(goBlock(pool.pop(), 4));
  return blocks.length ? fitTo(blocks, minutes) : [];
}

/* Your own commute: [{ key, minutes }] as blocks, fitted to the ride (null keeps their own lengths) */
export function mineBlocks(list, minutes) {
  const blocks = (Array.isArray(list) ? list : []).filter(x => x && GO_KEYS.includes(x.key)).map(x => goBlock(x.key, x.minutes));
  if (blocks.length && minutes && minutes !== totalOf(blocks)) fitTo(blocks, minutes);
  return blocks;
}
export const toMine = blocks => blocks.filter(b => GO_KEYS.includes(keyOf(b))).map(b => ({ key: keyOf(b), minutes: b.minutes }));

/* A first own commute, from the Commute template */
export const DEFAULT_MINE = [{ key: 'intervals', minutes: 4 }, { key: 'chords', minutes: 3 }, { key: 'away:visualise', minutes: 4 }, { key: 'listening', minutes: 4 }];
