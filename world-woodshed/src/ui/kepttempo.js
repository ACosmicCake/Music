/* World Woodshed — the tempo you left a thing at, by its id (settings.tuneBpm for Repertoire tunes, settings.rhythmBpm
   for the Rhythm atlas), so it opens where you were working. One left at its own tempo keeps nothing. */
import E from '../engine.js';

export function keptBpm(key, id, own, lo, hi) {
  const v = +((E.state.settings[key] || {})[id]);
  return v > 0 ? Math.max(lo, Math.min(hi, Math.round(v))) : own;
}
export function keepBpmOf(key, id, bpm, own) {
  const all = Object.assign({}, E.state.settings[key] || {}), v = Math.round(bpm);
  if (v === own || !(v > 0)) { if (!(id in all)) return; delete all[id]; } else { if (all[id] === v) return; all[id] = v; }
  E.setSetting(key, all);
}
