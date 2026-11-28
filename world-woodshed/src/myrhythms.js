/* Your own rhythms for the Rhythm atlas: a run of sixteenth notes of any length (no time signature to pick),
   one row per sound, one row marked as your part. Kept in state.myRhythms by id (E.saveRhythm, deleteRhythm
   with a rhythm: tombstone). Plain functions, test/myrhythms.test.js. */

// the sounds you can pick, in the order the rows are shown (the atlas's own track names, so they play on the same kit)
export const SOUNDS = [
  ['clave', 'Clave'], ['bell', 'Bell'], ['clap', 'Clap'], ['hat', 'Hi-hat'], ['shaker', 'Shaker'],
  ['ride', 'Ride'], ['high', 'High drum'], ['mid', 'Middle drum'], ['low', 'Low drum'], ['chick', 'Guitar chop']
];
const KNOWN = new Set(SOUNDS.map(s => s[0]));
export const MIN_STEPS = 1, MAX_STEPS = 64;
export const soundName = id => (SOUNDS.find(s => s[0] === id) || [id, id])[1];

const fit = (p, n) => (p + '.'.repeat(n)).slice(0, n);
const clampSteps = n => (Number.isFinite(+n) && n !== null && n !== '' ? Math.max(MIN_STEPS, Math.min(MAX_STEPS, Math.round(+n))) : 16);

/* A new rhythm: one bar of sixteenths, a low drum on the beat and a clap for your part */
export function blankRhythm() {
  return { name: '', steps: 16, bpm: 90, target: 'clap', tracks: { clap: '................', low: 'x...x...x...x...' } };
}

/* Longer or shorter: what was written stays, new steps are rests */
export function resize(r, n) {
  const steps = clampSteps(n), tracks = {};
  Object.entries(r.tracks).forEach(([k, p]) => { tracks[k] = fit(p, steps); });
  return Object.assign({}, r, { steps, tracks });
}

/* A tap on a cell: rest → hit → loud hit → rest */
export function cycleCell(p, i) {
  const next = { '.': 'x', x: 'X', X: '.' }[p[i]] || 'x';
  return p.slice(0, i) + next + p.slice(i + 1);
}

export function addSound(r, id) {
  if (!KNOWN.has(id) || r.tracks[id] !== undefined) return r;
  return Object.assign({}, r, { tracks: Object.assign({}, r.tracks, { [id]: '.'.repeat(r.steps) }) });
}
export function removeSound(r, id) {
  const tracks = Object.assign({}, r.tracks); delete tracks[id];
  if (!Object.keys(tracks).length) return r; // a rhythm keeps one sound at least
  const target = r.target === id ? Object.keys(tracks)[0] : r.target;
  return Object.assign({}, r, { tracks, target });
}

/* What is wrong with a draft before it can be saved, or null */
export function checkRhythm(r) {
  if (!r.name || !r.name.trim()) return 'Give it a name.';
  if (!Object.values(r.tracks).some(p => /[xX]/.test(p))) return 'Tap some cells first: nothing plays yet.';
  if (!/[xX]/.test(r.tracks[r.target] || '')) return 'Your part (' + soundName(r.target) + ') has no notes yet.';
  return null;
}

/* Made safe to play, since a saved rhythm may come from another device or an older copy of the app */
export function cleanRhythm(o) {
  if (!o || typeof o !== 'object' || !o.tracks || typeof o.tracks !== 'object') return null;
  const steps = clampSteps(o.steps), tracks = {};
  Object.entries(o.tracks).forEach(([k, p]) => { if (KNOWN.has(k) && typeof p === 'string') tracks[k] = fit(p.replace(/[^xX.]/g, '.'), steps); });
  const keys = Object.keys(tracks);
  if (!keys.length) return null;
  return {
    id: String(o.id || ''), name: String(o.name || 'My rhythm').slice(0, 60), steps,
    bpm: Math.max(30, Math.min(300, Math.round(+o.bpm) || 90)),
    target: keys.includes(o.target) ? o.target : keys[0], tracks,
    created: +o.created || 0, updatedAt: +o.updatedAt || 0
  };
}

/* The shape the Rhythm atlas plays: four steps to a beat, counted 1 e & a, the last beat as long as it is */
export const MINE = 'mine:';
export function toAtlas(o) {
  const c = cleanRhythm(o);
  if (!c) return null;
  const whole = Math.floor(c.steps / 4);
  return {
    id: MINE + c.id, mine: c.id, name: c.name, region: 'mine', steps: c.steps, spb: 4, bpm: c.bpm, tier: 1,
    meter: c.steps + (c.steps === 1 ? ' sixteenth' : ' sixteenths') + (c.steps < 4 ? '' : ' (' + whole + (whole === 1 ? ' beat' : ' beats') + (c.steps % 4 ? ' and ' + (c.steps % 4) + (c.steps % 4 === 1 ? ' sixteenth' : ' sixteenths') : '') + ')'),
    target: c.target, tracks: c.tracks, note: 'Your own rhythm. Your part is the ' + soundName(c.target).toLowerCase() + '.'
  };
}
