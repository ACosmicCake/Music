/* World Woodshed — the things the app is made of, and how they are linked (plain functions; test/things.test.js).
   A thing is { kind, id }: a scale, a rhythm, a tune, a drill, a technique exercise, a Rhythm gym exercise, a lesson,
   a style, a chord, a tool, a song of yours. Each has a name, one line about it, a page (src/ui/things.js opens it)
   and, where it can be practised, a routine block (`blockOf`), so "Add to a routine" is the same everywhere.
   `turnsUp(kind, id)` lists where a thing is used, both ways: a scale knows its tunes and a tune its scales.
   Everything is worked out from the content, so new content is linked by itself. */
import D from './data.js';
import { GYM, CATS as GYM_CATS } from './content/gym.js';
import { parseSym, pretty } from './chordsym.js';
import { PLAYERS } from './taste.js';

export const KINDS = {
  scale: 'Scale', chord: 'Chord', rhythm: 'Rhythm', tune: 'Tune', drill: 'Drill', tech: 'Technique',
  gym: 'Rhythm gym', lesson: 'Lesson', style: 'Style', tool: 'Tool', piece: 'Song', song: 'Recording', setup: 'Reading setup'
};
const by = (list, id) => (list || []).find(x => x.id === id) || null;
const region = id => by(D.REGIONS, id);
const regionName = id => (region(id) || {}).name || '';

/* The scales outside D.SCALES (the library, loaded on demand) and the player's own things are handed in by the
   pages that hold them: extra.scale(id) and so on. */
export const extra = {};

/* { kind, id, name, sub, block } or null when there is no such thing */
export function thing(kind, id, p = {}) {
  const make = (name, sub, block) => ({ kind, id, name, sub, block: block || null });
  switch (kind) {
    case 'scale': {
      const sc = by(D.SCALES, id) || (extra.scale && extra.scale(id)); if (!sc) return null;
      const tonic = Number.isInteger(p.tonic) ? p.tonic : sc.own ? sc.tonic : 0, known = !!by(D.SCALES, id);
      const whole = sc.steps.every(Number.isInteger), name = D.NOTE_NAMES[tonic] + ' ' + sc.name;
      // quarter tones have no warm-up: a scale of the app is improvised with over its drone, one of the library opened on the neck
      const block = whole ? { type: 'scalewarm', settings: known ? { scale: id, tonic } : {}, params: known ? {} : { scale: id, tonic }, title: known ? undefined : name }
        : known ? { type: 'drone', settings: { scale: id, tonic } } : { type: 'explorer', tool: 'scale', params: { id, tonic }, title: name };
      return make(sc.name, sc.aka || sc.region || '', block);
    }
    case 'chord': { const c = parseSym(id); return c ? make(pretty(id), c.name, null) : null; }
    case 'rhythm': {
      const r = by(D.RHYTHMS, id) || (extra.rhythm && extra.rhythm(id)); if (!r) return null;
      return make(r.name, [r.mine ? 'Your rhythm' : regionName(r.region), String(r.meter || '').replace(/\s*\(.*\)/, '')].filter(Boolean).join(' · '), { type: 'rhythms', settings: { rhythm: id } });
    }
    case 'tune': {
      const t = by(D.TUNES, id) || (extra.tune && extra.tune(id)); if (!t) return null;
      return make(t.name, [t.mine ? 'Your tune' : t.group, (D.GROOVES[t.groove] || {}).name].filter(Boolean).join(' · '), { type: 'repertoire', settings: { tune: id } });
    }
    case 'drill': { const d = by(D.DRILLS, id); return d ? make(d.name, regionName(d.style) + ' · level ' + d.level, { type: 'drill', settings: { drill: id }, minutes: d.minutes }) : null; }
    case 'tech': {
      const ex = by(D.EXERCISES, id); if (ex) return make(ex.name, 'Tempo ladder · ' + ex.unit, { type: 'technique', settings: { exercise: id } });
      const g = by(D.TECHNIQUES, id); return g ? make(g.name, 'Guide · ' + g.family, null) : null; // a guide with no ladder of its own
    }
    case 'gym': { const g = by(GYM, id); return g ? make(g.name, GYM_CATS[g.cat] + ' · level ' + g.tier, { type: 'gym', params: { ex: id }, title: g.name }) : null; }
    case 'lesson': { const l = by(D.LESSONS, id); return l ? make(l.title, 'Theory · ' + l.minutes + ' min', { type: 'lesson', settings: { lesson: id }, minutes: l.minutes }) : null; }
    case 'style': { const r = region(id); return r ? make(r.name, r.places, { type: 'listening', settings: { style: id } }) : null; }
    default: { const f = extra[kind] && extra[kind](id); return f ? make(f.name, f.sub, f.block) : null; }
  }
}
export const keyOf = x => x.kind + ':' + x.id;

/* ---------- which thing a tool shows ---------- */
const OF_TOOL = { scale: ['scale', 'id'], rhythms: ['rhythm', 'rhythm'], repertoire: ['tune', 'tune'], drill: ['drill', 'drill'], technique: ['tech', 'exercise'], gym: ['gym', 'ex'], lesson: ['lesson', 'lesson'] };
export function thingOf(tool, params = {}) {
  const m = OF_TOOL[tool]; if (!m || !params || !params[m[1]]) return null;
  return thing(m[0], params[m[1]], params);
}

/* ---------- links ---------- */
/* Scales named in a sentence about a tune ("G harmonic minor over D7; G Dorian over Gm6"): their ids */
const NAMED = [['harmonic minor', 'harmmin'], ['melodic minor', 'melmin'], ['natural minor', 'aeolian'], ['minor pentatonic', 'minpent'], ['major pentatonic', 'majpent'],
  ['lydian dominant', 'lyddom'], ['whole-tone', 'wholetone'], ['whole tone', 'wholetone'], ['altered', 'altered'], ['blues scale', 'blues'], ['dorian', 'dorian'],
  ['mixolydian', 'mixolydian'], ['phrygian dominant', 'phrydom'], ['hijaz', 'phrydom'], ['phrygian', 'phrygian'], ['kurd', 'phrygian'], ['lydian', 'lydian'], ['nahawand', 'harmmin'], ['major', 'major']];
export function scalesIn(text) {
  let t = ' ' + String(text || '').toLowerCase() + ' ';
  const out = [];
  // the longest names first, each taken out once found, so "Lydian dominant" is not also Lydian
  NAMED.forEach(([word, id]) => { const w = new RegExp('(^|[^a-z])' + word + '(?![a-z])', 'g'); if (w.test(t)) { out.push(id); t = t.replace(w, ' '); } });
  return [...new Set(out)];
}
/* The root a sentence gives a scale ("G Dorian over Gm6" → 7), so a tune opens its scale in its own key */
const LETTER = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function tonicIn(text, id) {
  for (const [word, x] of NAMED) {
    if (x !== id) continue;
    const m = new RegExp('(?:^|[^a-z])([a-g])([♯#♭b]?) ' + word + '(?![a-z])').exec(String(text || '').toLowerCase());
    if (m) return (LETTER[m[1]] + (/[♯#]/.test(m[2]) ? 1 : m[2] ? 11 : 0)) % 12;
  }
  return null;
}
const symsOf = t => [...new Set((t.bars || []).join(' ').split(/\s+/).filter(x => x && x !== '%'))];

/* Every pair of things that belong together, once: [a, b] as keys. Rebuilt when asked after more content has loaded. */
function pairs() {
  const out = [], add = (ak, ai, bk, bi) => { if (ai && bi && thing(ak, ai) && thing(bk, bi)) out.push([ak + ':' + ai, bk + ':' + bi]); };
  D.REGIONS.forEach(r => {
    (r.rhythms || []).forEach(x => add('style', r.id, 'rhythm', x));
    (r.scales || []).forEach(x => add('style', r.id, 'scale', x));
  });
  D.RHYTHMS.forEach(r => add('style', r.region, 'rhythm', r.id));
  D.TUNES.forEach(t => {
    const pl = (t.players || []).map(x => by(PLAYERS, x)).find(Boolean);
    add('style', t.region || (pl ? pl.style : t.group === 'Jazz standards' ? 'jazz' : ''), 'tune', t.id);
    ((t.harmony || {}).sections || []).forEach(s => scalesIn(s.scale).forEach(id => add('tune', t.id, 'scale', id)));
    // the tune's groove is a rhythm of the atlas when that rhythm's own part is in it
    const g = D.GROOVES[t.groove];
    if (g && g.perc && t.region) D.RHYTHMS.filter(r => r.region === t.region && r.steps === g.steps && Object.values(g.perc).includes(r.tracks[r.target])).forEach(r => add('tune', t.id, 'rhythm', r.id));
  });
  (D.DRILLS || []).forEach(d => {
    if (d.backing && d.backing.rhythm) add('drill', d.id, 'rhythm', d.backing.rhythm);
    add('style', d.style, 'drill', d.id);
  });
  D.LESSONS.forEach(l => {
    (l.practice || []).forEach(p => { const t = thingOf(p.tool, p.params); if (t) add('lesson', l.id, t.kind, t.id); else if (p.params && p.params.scale) add('lesson', l.id, 'scale', p.params.scale); });
    (l.styles || []).forEach(x => add('style', x, 'lesson', l.id));
  });
  D.TECHNIQUES.forEach(t => (t.styles || []).forEach(x => add('style', x, 'tech', t.id)));
  return out;
}
let graph = null, sizeSeen = '';
function links() {
  const size = [D.TUNES.filter(t => t.harmony).length, D.DRILLS.length, D.LESSONS.length].join();
  if (graph && size === sizeSeen) return graph;
  graph = new Map(); sizeSeen = size;
  pairs().forEach(([a, b]) => { [[a, b], [b, a]].forEach(([x, y]) => { if (!graph.has(x)) graph.set(x, new Set()); graph.get(x).add(y); }); });
  return graph;
}
/* Where a thing turns up: things, tunes first, then drills, lessons, styles and the rest */
const ORDER = ['piece', 'tune', 'rhythm', 'scale', 'drill', 'lesson', 'tech', 'gym', 'style'];
const split = k => { const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1)]; };
export function turnsUp(kind, id) {
  if (kind === 'chord') { // the tunes that hold this very chord
    const c = parseSym(id); if (!c) return [];
    const same = s => { const x = parseSym(s); return !!x && x.root === c.root && x.iv.join() === c.iv.join(); };
    return D.TUNES.filter(t => symsOf(t).some(same)).map(t => thing('tune', t.id));
  }
  const more = kind === 'scale' && !by(D.SCALES, id) && extra.scale ? ((extra.scale(id) || {}).styles || []).map(x => 'style:' + x) : [];
  const secs = kind === 'tune' ? ((by(D.TUNES, id) || {}).harmony || {}).sections || [] : [];
  const inKey = (k, i) => { // a tune's scales in the tune's key
    const tonic = k === 'scale' ? secs.map(s => tonicIn(s.scale, i)).find(x => x !== null) : undefined;
    const t = thing(k, i, { tonic }); if (t && tonic !== undefined) { t.params = { tonic }; t.name = D.NOTE_NAMES[tonic] + ' ' + t.name; } return t;
  };
  const yours = extra.usedIn ? extra.usedIn(kind, id).filter(Boolean) : []; // the song of yours it is part of
  return yours.concat([...new Set([...(links().get(kind + ':' + id) || []), ...more])].map(k => inKey(...split(k))).filter(Boolean))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/* ---------- Add to a routine ---------- */
/* What a routine does with a block of this thing: a block of its type that is still left to the app takes it
   (the Repertoire block plays this tune), otherwise it goes in as a new block at the end. */
export function placeIn(routine, block) {
  const pinned = Object.keys(block.settings || {})[0];
  if (!pinned || block.tool) return { fill: -1 };
  return { fill: routine.blocks.findIndex(b => b.type === block.type && !b.tool && !(b.params && Object.keys(b.params).length) && [undefined, null, '', 'auto'].includes((b.settings || {})[pinned])) };
}
