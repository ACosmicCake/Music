/* World Woodshed — Sight-reading's saved setups as they are kept (state.readSetups, by id).
   Pure (no DOM, no clock); test/readsaved.test.js.
   A record: { id, name, cfg, pin, created, updatedAt, last, best, reads: [{ t, s, b }] }: the switches under a name,
   and the readings done with them (when, the score from 0 to 1, the tempo). `best` is the fastest clean one.
   A ready-made setup (id 'r:…', src/content/readsetup.js) gets a record of its own once it is read or pinned, with
   no cfg in it: its switches stay the app's. Mix several: { mix: [ids] } in place of a cfg. */
import { READY, readyOf, clean } from './content/readsetup.js';

export const READS = 60; // kept per setup, newest last
const CLEAN = 0.9;
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const num = v => (Number.isFinite(v) && v > 0 ? v : 0);
const cleanReads = a => (Array.isArray(a) ? a : []).filter(r => isObj(r) && num(r.t) && Number.isFinite(r.s)).map(r => ({ t: r.t, s: Math.max(0, Math.min(1, r.s)), b: num(r.b) })).sort((x, y) => x.t - y.t).slice(-READS);
/* a record made safe, or null: it may come from another device or an older app */
export function cleanSetup(x) {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return null;
  const ready = readyOf(x.id); if (!ready && x.id.startsWith('r:')) return null;
  const mix = Array.isArray(x.mix) ? [...new Set(x.mix.filter(i => typeof i === 'string' && i !== x.id))].slice(0, 12) : null;
  if (!ready && !isObj(x.cfg) && !(mix && mix.length)) return null;
  const o = { id: x.id, pin: !!x.pin, created: num(x.created), updatedAt: num(x.updatedAt), last: num(x.last), best: num(x.best), reads: cleanReads(x.reads) };
  if (!ready) { o.name = String(x.name || 'My setup').slice(0, 60); if (mix && mix.length) o.mix = mix; else o.cfg = clean(x.cfg); }
  return o;
}
/* two devices' copies: the switches, name and pin of the one changed last, the readings of both */
export function mergeSetup(a, b) {
  if (!isObj(a)) return b; if (!isObj(b)) return a;
  const n = (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a, seen = new Set();
  return Object.assign({}, n, {
    created: Math.min(num(a.created) || Infinity, num(b.created) || Infinity) === Infinity ? 0 : Math.min(num(a.created) || Infinity, num(b.created) || Infinity),
    last: Math.max(num(a.last), num(b.last)), best: Math.max(num(a.best), num(b.best)),
    reads: cleanReads([].concat(a.reads || [], b.reads || [])).filter(r => !seen.has(r.t) && seen.add(r.t))
  });
}
export const mergeSetups = (a, b) => Object.fromEntries([...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].map(k => [k, mergeSetup((a || {})[k], (b || {})[k])]));
/* one more reading of it */
export function addRead(rec, read) {
  const o = Object.assign({}, rec, { reads: cleanReads((rec.reads || []).concat(read)), last: Math.max(num(rec.last), read.t) });
  if (read.s >= CLEAN && num(read.b) > num(rec.best)) o.best = read.b;
  return o;
}
/* everything there is to choose from: your own, newest first, then the ready-made ones, each with its record */
export function setupList(saved) {
  const all = Object.values(isObj(saved) ? saved : {}).map(cleanSetup).filter(Boolean), of = id => all.find(x => x.id === id);
  return all.filter(x => !x.id.startsWith('r:')).sort((a, b) => Math.max(b.last, b.updatedAt) - Math.max(a.last, a.updatedAt))
    .concat(READY.map(r => Object.assign({ pin: false, last: 0, best: 0, reads: [], updatedAt: 0, created: 0 }, of(r.id), r)));
}
export const setupOf = (saved, id) => setupList(saved).find(x => x.id === id) || null;
/* the setups a mix reads from, one after the other; the ones deleted since are left out */
export const mixOf = (saved, s) => (s && s.mix ? s.mix.map(id => setupOf(saved, id)).filter(x => x && x.cfg && x.cfg.ex !== 'notes' && x.cfg.ex !== 'sigs') : []);
/* how it has been going: the last readings' average, and the average before them */
export function progress(rec) {
  const r = rec.reads || []; if (!r.length) return null;
  const avg = a => a.reduce((x, y) => x + y.s, 0) / a.length, late = r.slice(-5), early = r.slice(0, -5).slice(-10);
  return { n: r.length, now: avg(late), before: early.length ? avg(early) : null, last: rec.last, best: rec.best };
}
/* For a planned session: the pinned one read longest ago; with none pinned, the one read last; null with neither */
export function planSetup(saved) {
  const all = setupList(saved), pins = all.filter(x => x.pin).sort((a, b) => a.last - b.last);
  if (pins.length) return pins[0];
  return all.filter(x => x.last).sort((a, b) => b.last - a.last)[0] || null;
}
