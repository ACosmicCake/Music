/* World Woodshed — what Guided score study keeps (state.studies, by id), and how two devices' copies become one. Plain
   functions, test/study.test.js. A study:
     { id: 's:<starter>' | 'e:<song id>' | 'f:<song id>:<file id>', title, by, src: { starter } | { entry, file }, staves: [which staves] | null,
       at: { sec, layer } (where you were), stage: { layer: { stage, miss } },
       done: { 'section/spot key': { ok, h (hints), t } }, words: { key: { x (what you wrote), t } } ('0/notice' for a
       section's first look, '0/spot key' for a why, '0/sum' for the end), ideas: [{ id, text, try, where, t }], secs: { section: t (finished) }, updatedAt } */
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
export const MAX_WORDS = 2000;
export function cleanStudy(s) {
  if (!isObj(s) || typeof s.id !== 'string' || !isObj(s.src)) return null;
  const obj = (o, fix) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).map(([k, v]) => [k, fix(v)]).filter(([, v]) => v));
  return {
    id: s.id, title: str(s.title, 200) || 'Score', by: str(s.by, 200),
    src: s.src.starter ? { starter: str(s.src.starter, 60) } : { entry: str(s.src.entry, 80), file: str(s.src.file, 80) },
    staves: Array.isArray(s.staves) && s.staves.every(Number.isInteger) ? s.staves.slice(0, 12) : null,
    ...(s.bpm >= 30 && s.bpm <= 200 ? { bpm: Math.round(s.bpm) } : {}),
    at: isObj(s.at) ? { sec: Math.max(0, +s.at.sec || 0), layer: str(s.at.layer, 20) } : { sec: 0, layer: '' },
    stage: obj(s.stage, v => (isObj(v) ? { stage: str(v.stage, 10), miss: +v.miss || 0 } : null)),
    done: obj(s.done, v => (isObj(v) ? { ok: v.ok ? 1 : 0, h: +v.h || 0, t: +v.t || 0 } : null)),
    words: obj(s.words, v => (isObj(v) && typeof v.x === 'string' ? { x: v.x.slice(0, MAX_WORDS), t: +v.t || 0 } : null)),
    ideas: (Array.isArray(s.ideas) ? s.ideas : []).filter(i => isObj(i) && typeof i.id === 'string').map(i => ({ id: i.id, text: str(i.text, 400), try: str(i.try, 400), where: str(i.where, 80), t: +i.t || 0, gone: i.gone ? 1 : 0 })),
    secs: obj(s.secs, v => +v || 0), created: +s.created || 0, updatedAt: +s.updatedAt || 0
  };
}
/* Both copies' answers, words and ideas, each from the copy that has the later one; the rest from the newer copy */
export function mergeStudy(a, b) {
  a = cleanStudy(a); b = cleanStudy(b);
  if (!a || !b) return a || b;
  const [old, now] = a.updatedAt > b.updatedAt ? [b, a] : [a, b];
  const later = (x, y) => { const o = Object.assign({}, x); Object.entries(y).forEach(([k, v]) => { if (!o[k] || (v.t || 0) >= (o[k].t || 0)) o[k] = v; }); return o; };
  const ideas = new Map(); old.ideas.concat(now.ideas).forEach(i => { const o = ideas.get(i.id); if (!o || i.t >= o.t) ideas.set(i.id, i); });
  return Object.assign({}, now, { done: later(old.done, now.done), words: later(old.words, now.words), ideas: [...ideas.values()], secs: Object.assign({}, old.secs, now.secs), created: Math.min(a.created || b.created, b.created || a.created) });
}
export function mergeStudies(a, b) {
  const out = {};
  [a, b].forEach(x => Object.entries(isObj(x) ? x : {}).forEach(([k, v]) => { const m = out[k] ? mergeStudy(out[k], v) : cleanStudy(v); if (m) out[k] = m; }));
  return out;
}
export const newStudy = (id, src, title, by) => ({ id, src, title, by, staves: null, at: { sec: 0, layer: '' }, stage: {}, done: {}, words: {}, ideas: [], secs: {}, created: Date.now(), updatedAt: Date.now() });
