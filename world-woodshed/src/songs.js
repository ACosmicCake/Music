/* World Woodshed — a song is one thing (plain functions, test/songs.test.js): its recording in Transcribe, its score and
   files in the Library, its chords for the band and its melody, on one page (src/ui/songs.js).
   The Library entry is the song. What belongs to it is a link on the entry, `links: { 'rec:<Transcribe song>': t,
   'tune:<tune>': t, 'take:<Library entry>': t }`, t the time it was joined, or -t when it was taken off again, so two
   devices agree (mergeLinks). A recording or a chart that is in no entry yet is a song too, by its own key ('rec:…',
   'tune:…'), and gets an entry when it needs one. Joining only adds a link: nothing is moved or deleted. */
import { norm, nearly } from './search.js';

const KIND = /^(rec|tune|take):(.+)$/;
export const cleanLinks = l => {
  const out = {};
  Object.entries(l && typeof l === 'object' && !Array.isArray(l) ? l : {}).slice(0, 200).forEach(([k, v]) => { if (KIND.test(k) && k.length < 120 && Number.isFinite(v) && v) out[k] = v; });
  return out;
};
export const linked = (e, kind) => Object.entries((e && e.links) || {}).filter(([k, v]) => v > 0 && k.startsWith(kind + ':')).sort((a, b) => a[1] - b[1]).map(([k]) => k.slice(kind.length + 1));
export const withLink = (e, key, on = true, now = Date.now()) => Object.assign({}, e, { links: Object.assign({}, cleanLinks(e.links), { [key]: on ? now : -now }) });
/* Two devices' links: for each, whatever was done last */
export function mergeLinks(a, b) {
  const x = cleanLinks(a), y = cleanLinks(b), out = Object.assign({}, x);
  Object.entries(y).forEach(([k, v]) => { if (!out[k] || Math.abs(v) > Math.abs(out[k])) out[k] = v; });
  return out;
}

/* Every song: { key, title, by, entry, recs, tune, takes, t }. entries: Library entries; recs: Transcribe songs;
   mine: your own tunes; preset(id): a tune of the app. A tune made from a recording belongs with it by itself. */
export function listOf(entries, recs, mine, preset = () => null) {
  const rec = new Map(recs.map(r => [r.id, r])), own = new Map(mine.map(t => [t.id, t])), usedRec = new Set(), usedTune = new Set();
  const all = entries.map(e => {
    const rs = linked(e, 'rec').map(id => rec.get(id)).filter(Boolean);
    let tune = linked(e, 'tune').map(id => own.get(id) || preset(id)).filter(Boolean).pop() || null;
    if (!tune) tune = mine.find(t => t.song && rs.some(r => r.id === t.song) && !((e.links || {})['tune:' + t.id] < 0)) || null;
    // a chart made from a recording that this song doesn't have yet brings it along
    if (tune && tune.song && rec.has(tune.song) && !rs.some(r => r.id === tune.song) && !((e.links || {})['rec:' + tune.song] < 0)) rs.push(rec.get(tune.song));
    rs.forEach(r => usedRec.add(r.id)); if (tune) usedTune.add(tune.id);
    return { key: e.id, title: e.title, by: e.by, entry: e, recs: rs, tune, takes: linked(e, 'take'), t: Math.max(e.updatedAt || 0, ...rs.map(r => r.lastOpened || 0)) };
  });
  recs.filter(r => !usedRec.has(r.id)).forEach(r => {
    const tune = mine.find(t => t.song === r.id && !usedTune.has(t.id)) || null; if (tune) usedTune.add(tune.id);
    all.push({ key: 'rec:' + r.id, title: r.title || 'Untitled', by: '', entry: null, recs: [r], tune, takes: [], t: r.lastOpened || r.created || 0 });
  });
  mine.filter(t => !usedTune.has(t.id)).forEach(t => all.push({ key: 'tune:' + t.id, title: t.name, by: '', entry: null, recs: [], tune: t, takes: [], t: t.updatedAt || t.created || 0 }));
  return all;
}

/* A title without what files and videos add to it: track numbers, (Live), [Official Video], feat. … */
const bare = x => norm(String(x || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/^\s*\d{1,2}[\s._-]+(?=\D)/, '').replace(/[([][^)\]]*[)\]]/g, ' ')
  .replace(/\b(official|audio|video|lyrics?|remaster(ed)?|live|cover|backing track|sheet music|lead sheet|score|feat(\.|uring)?\s.*|ft\.? .*)\b/gi, ' ')).replace(/^(the|a) /, '');
/* How surely two titles name one song: 1 the same, 0.8 one inside the other or a letter off, 0 not */
export function alike(a, b) {
  const parts = x => { const l = String(x || '').split(/\s+[-–—|]\s+/); return (l.length > 1 ? l.concat([x]) : l).map(bare).filter(s => s.length > 1); };
  let best = 0;
  parts(a).forEach(x => parts(b).forEach(y => {
    if (x === y) { best = 1; return; }
    const [s, l] = x.length < y.length ? [x, y] : [y, x];
    if (s.length > 5 && nearly(s, l)) best = Math.max(best, 0.8);
    if ((s.includes(' ') || s.length > 8) && (' ' + l + ' ').includes(' ' + s + ' ')) best = Math.max(best, 0.8);
  }));
  return best;
}
export const pairKey = (a, b) => [a, b].sort().join('|');
/* Songs that look like one song, best first: [{ a, b, how }] with b the one to join to a (a recording, a chart, or
   { preset } for one of the app's tunes). apart: the pairs the player said are different (pairKey). */
export function matches(songs, presets = [], apart = []) {
  const no = new Set(apart), out = [];
  const loose = songs.filter(s => !s.entry);
  songs.forEach(a => {
    loose.forEach(b => {
      if (a === b || no.has(pairKey(a.key, b.key))) return;
      if (!a.entry && songs.indexOf(a) > songs.indexOf(b)) return; // two loose ones: once
      if (a.tune && b.tune) return; // a song has one chart
      const how = alike(a.title, b.title); if (how) out.push({ a, b, how });
    });
    if (a.tune || !a.entry && !a.recs.length) return;
    const t = presets.find(x => alike(a.title, x.name) === 1);
    if (t && !no.has(pairKey(a.key, 'tune:' + t.id))) out.push({ a, preset: t, how: 0.9 });
  });
  return out.sort((x, y) => y.how - x.how);
}
/* the section furthest from its written tempo: [{ from, to, best, of }] → one of them, or null when all are up to it */
export const weakest = secs => secs.filter(s => s.of > 0 && s.best < s.of).sort((a, b) => a.best / a.of - b.best / b.of || a.from - b.from)[0] || null;
