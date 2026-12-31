/* World Woodshed — the smart rhythm trainer: picks what to work on in rhythm for the minutes there are, and says why.
   Everything rhythmic the app has is in one pool (the atlas's rhythms, the gym, dictation, naming, the internal clock,
   the games). Due things come first, then the weakest, then a little that is new, at the level reached in that group;
   two from one group never follow each other when there is something else. The player steers it with More and Never
   (rhythmmarks.js). It keeps no record of its own: what was played and how it went is what the tools and the planner
   already store. Tested in test/rhythmcoach.test.js. */
import D from './data.js';
import E from './engine.js';
import Cur from './curriculum.js';
import { GYM, gymById } from './content/gym.js';
import { COACH_TOOLS, GROUPS, markOf, withMark, groupOf } from './rhythmmarks.js';

const DAY = 86400000, REST = 4 * 3600000; // played less than this ago: not again yet, if there is anything else
export const LENGTHS = [5, 10, 15, 20, 30, 0]; // 0: until I stop
export const MOST = 10; // minutes on one thing, at most
const WEAK = 0.75, MORE = 3;

const st = () => E.state.settings;
export const marks = () => st().rhythmMarks || {};
export const mark = key => markOf(marks(), key);
export const setMark = (key, v) => E.setSetting('rhythmMarks', withMark(marks(), key, v));
export const setSettingBack = was => E.setSetting('rhythmMarks', was); // undo
export const minutesNow = () => (LENGTHS.includes(st().rhythmMinutes) ? st().rhythmMinutes : 15);

/* ---------- levels ---------- */
/* The level open in one group of the gym: its lowest, and one up each time 80% of what is below was tried at 75%.
   What is marked Never isn't waited for. */
export function gymLevel(cat) {
  const items = E.skillState('tuplets').items, xs = GYM.filter(x => x.cat === cat && mark('gym:' + x.id) >= 0);
  const tiers = [...new Set(xs.map(x => x.tier))].sort((a, b) => a - b);
  let i = 0;
  for (; i < tiers.length - 1; i++) {
    const pool = xs.filter(x => x.tier <= tiers[i]), seen = pool.filter(x => items[x.id]);
    const avg = seen.length ? seen.reduce((a, x) => a + items[x.id].ema, 0) / seen.length : 0;
    if (seen.length / pool.length < 0.8 || avg < WEAK) break;
  }
  return Math.max(tiers[i] || 1, E.unlockedTier('tuplets'));
}

/* ---------- the pool ---------- */
const GRADE = [0.3, 0.55, 0.8, 0.95];
/* Everything there is: { key, group, name, tier, level (open now), last, due (1: today, more: later than that), score, order } */
export function pool(now = Date.now()) {
  const gym = E.skillState('tuplets').items, taps = E.skillState('rhythmTap').items, levels = {}, styles = Cur.prefs().styles || [];
  const box = it => (it && it.last ? { last: it.last, due: it.due <= now ? Math.max(1, (now - it.last) / Math.max(DAY / 2, it.due - it.last)) : 0, score: it.ema } : { last: 0, due: 0, score: null });
  const world = Cur.allowedTier('rhythm');
  const out = GYM.map((x, i) => Object.assign({ key: 'gym:' + x.id, group: x.cat, name: x.name, tier: x.tier, level: levels[x.cat] || (levels[x.cat] = gymLevel(x.cat)), order: i, style: 0 }, box(gym[x.id])));
  D.RHYTHMS.forEach((r, i) => {
    const it = Cur.itemState('rhythm:' + r.id), b = box(taps[r.id]), rank = styles.indexOf(r.region);
    const s = it && it.last >= b.last ? { last: it.last, due: (now - it.last) / DAY / it.s >= 0.9 ? Math.max(1, (now - it.last) / DAY / it.s) : 0, score: b.score ?? GRADE[it.g ?? 2] } : b;
    out.push(Object.assign({ key: 'rhythm:' + r.id, group: 'world', name: r.name, region: r.region, tier: r.tier, level: world, order: i, style: rank < 0 ? 0 : 1 - rank * 0.18 }, s));
  });
  Object.entries(COACH_TOOLS).forEach(([id, [group, , name, skill, game]], i) => {
    const ss = E.state.skills[skill] || {}, best = game ? E.gameScores(id) : null;
    const last = game ? Math.max(0, ...best.map(x => x.t || 0)) : ss.last || 0;
    // a quiz is due when several of its questions are; a game is never due, only rested
    out.push({ key: 'tool:' + id, group, name, tier: 1, level: 1, order: i, style: 0, last, due: !game && E.dueCount(skill) >= 3 ? 1 : 0, score: null });
  });
  return out;
}
/* What may come up now. only: just what is marked More. noGuitar: without thumb and fingers */
export function allowed(o = {}) {
  return pool(o.now).map(x => Object.assign(x, { mark: mark(x.key) })).filter(x => x.mark >= (o.only ? 1 : 0) && !(o.noGuitar && x.group === 'guitar'));
}

/* ---------- picking ---------- */
const ago = (t, now) => { const d = Math.round((now - t) / DAY), hrs = Math.round((now - t) / 3600000); return hrs < 1 ? 'just now' : hrs < 20 ? hrs + ' h ago' : d <= 1 ? 'yesterday' : d + ' days ago'; };
const pct = x => Math.round(x.score * 100) + '%';
function reasonFor(x, kind, now) {
  const more = x.mark > 0 ? ' You asked for more of this.' : '';
  if (kind === 'due') return 'Due: last played ' + ago(x.last, now) + (x.score !== null ? ', ' + pct(x) : '') + '.' + more;
  if (kind === 'weak') return 'One of your weakest: ' + pct(x) + '.' + more;
  if (kind === 'new') return 'New to you, from ' + GROUPS[x.group] + (x.group === 'world' ? ': ' + (D.REGIONS.find(r => r.id === x.region) || {}).name : '') + '.' + more;
  return 'Keep it fresh: last played ' + ago(x.last, now) + '.' + more;
}
/* The next one: { x, kind }. used: keys already in; groups: how many of each group are in; newLeft: new things still allowed */
function pickOne(list, { used, groups, newLeft, now, r }) {
  const free = list.filter(x => !used.has(x.key));
  const best = (xs, value) => xs.map(x => ({ x, v: value(x) * (x.mark > 0 ? MORE : 1) * Math.pow(0.45, groups[x.group] || 0) * (0.7 + 0.6 * r()) })).sort((a, b) => b.v - a.v)[0];
  const rested = free.filter(x => x.last && now - x.last > REST);
  const due = rested.filter(x => x.due), weak = rested.filter(x => !x.due && x.score !== null && x.score < WEAK), keep = rested.filter(x => !x.due && !weak.includes(x));
  // new things wait for their level, unless the player asked for that very one; with nothing at the level, the easiest
  let fresh = free.filter(x => !x.last && (x.tier <= x.level || marks()[x.key] === 1));
  if (!fresh.length) { const all = free.filter(x => !x.last), low = Math.min(...all.map(x => x.tier)); fresh = all.filter(x => x.tier === low); }
  const isNew = x => (1 + x.style) / (0.5 + x.tier);
  const days = x => Math.min(30, (now - x.last) / DAY);
  const stages = [['due', due, x => 1 + Math.min(3, x.due)], ['weak', weak, x => 1.2 - x.score], ['new', newLeft > 0 ? fresh : [], isNew], ['keep', keep, x => 1 + days(x)], ['new', fresh, isNew], ['keep', free.filter(x => x.last), x => 1 + days(x)]];
  for (const [kind, xs, value] of stages) if (xs.length) return { x: best(xs, value).x, kind };
  return null;
}
/* Two from one group apart, if it can be done: always one from the group with most left, unless it was just played */
export function apart(xs) {
  const left = xs.slice(), out = [];
  while (left.length) {
    const n = g => left.filter(x => x.group === g).length, prev = out.length ? out[out.length - 1].group : null;
    const ok = left.filter(x => x.group !== prev), from = ok.length ? ok : left, most = Math.max(...from.map(x => n(x.group)));
    // the order asked for, unless a group would be left over at the end
    const next = most > Math.ceil(left.length / 2) - (left.length % 2 ? 1 : 0) ? from.find(x => n(x.group) === most) : from[0];
    out.push(next); left.splice(left.indexOf(next), 1);
  }
  return out;
}

/* ---------- a session ---------- */
/* A picked exercise as a session block. key says what it is (marks, grading); a rhythm is an item of the plan too (cur) */
export function blockOf(x, kind, minutes, now = Date.now()) {
  const id = x.key.slice(x.key.indexOf(':') + 1), b = { id: E.uid('b'), minutes, settings: {}, params: {}, key: x.key, title: x.name, reason: reasonFor(x, kind, now) };
  if (kind === 'new') b.isNew = true;
  if (x.key.startsWith('gym:')) return Object.assign(b, { type: 'gym', params: { ex: id } });
  if (x.key.startsWith('rhythm:')) return Object.assign(b, { type: 'rhythms', params: { rhythm: id }, cur: x.key });
  const [, type, , , tool] = COACH_TOOLS[id];
  return Object.assign(b, { type }, tool ? { tool } : {});
}
const opts = o => Object.assign({ only: !!st().rhythmOnly, noGuitar: !!st().rhythmNoGuitar, now: Date.now(), r: Math.random }, o);
/* A session for the minutes there are: { blocks, minutes, short }. short: what the marks leave is too little to fill it */
export function plan(minutes, o = {}) {
  const c = opts(o), total = minutes || 16, list = allowed(c), n = Math.max(1, Math.round(total / (total <= 10 ? 3 : 4)));
  const used = new Set(o.used || []), groups = {}, got = [], wanted = list.filter(x => x.mark > 0);
  let newLeft = total < 20 ? 1 : 2;
  while (got.length < n) {
    // a third of the session comes from what is marked More, whatever else is due
    const o2 = { used, groups, newLeft, now: c.now, r: c.r }, p = (got.length < n / 3 && pickOne(wanted, o2)) || pickOne(list, o2); if (!p) break;
    used.add(p.x.key); groups[p.x.group] = (groups[p.x.group] || 0) + 1; if (p.kind === 'new') newLeft--;
    got.push(p);
  }
  // something you can do first, what is new or hardest in the middle, listening and games last
  const place = p => (p.x.group === 'games' || p.x.group === 'listen' ? 3 : p.kind === 'new' ? 2 : 1 - (p.x.score ?? 0.5));
  const order = apart(got.sort((a, b) => place(a) - place(b)).map(p => Object.assign({}, p.x, { kind: p.kind })));
  const each = order.length ? Math.min(MOST, Math.floor(total / order.length)) : 0;
  let left = Math.min(total, order.length * MOST) - each * order.length;
  const blocks = order.map(x => blockOf(x, x.kind, each + (left-- > 0 ? 1 : 0), c.now));
  const sum = blocks.reduce((a, b) => a + b.minutes, 0);
  return { blocks, minutes: sum, short: sum < total };
}
/* One more for a session that has these blocks, not next to its own group if it can be helped */
function pickFor(blocks, beside, c, not = []) {
  const groups = {};
  blocks.forEach(x => { const g = groupOf(x.key); if (g) groups[g] = (groups[g] || 0) + 1; });
  const near = new Set(beside.map(x => x && groupOf(x.key)).filter(Boolean)), used = new Set([...blocks.map(x => x.key), ...not]);
  const list = allowed(c), far = list.filter(x => !near.has(x.group)), o = { used, groups, newLeft: blocks.some(x => x.isNew) ? 0 : 1, now: c.now, r: c.r };
  return pickOne(far, o) || pickOne(list, o);
}
/* Another one in place of a block, for the same minutes: never one already there. not: keys to leave out as well */
export function another(blocks, b, o = {}) {
  const c = opts(o), i = blocks.indexOf(b), p = pickFor(blocks.filter(x => x !== b), [blocks[i - 1], blocks[i + 1]], c, [b.key, ...(o.not || [])]);
  return p ? blockOf(p.x, p.kind, b.minutes, c.now) : null;
}
/* The next block of a session that goes on until stopped: something not played in it, else the one played longest ago */
export function nextOne(blocks, o = {}) {
  const c = opts(o), last = blocks[blocks.length - 1], p = pickFor(blocks, [last], c);
  if (p) return blockOf(p.x, p.kind, 4, c.now);
  const keys = blocks.map(x => x.key), again = allowed(c).filter(x => keys.includes(x.key)).sort((x, y) => keys.lastIndexOf(x.key) - keys.lastIndexOf(y.key))[0];
  return again ? Object.assign(blockOf(again, 'keep', 4, c.now), { reason: 'Round again: everything you left on has been played.' }) : null;
}

/* The gym exercise for a block that leaves it to the app (a smart session, your own routine): by the marks and by
   each group's level. Null when every one is marked Never. */
export function autoGym() {
  const xs = allowed().filter(x => x.key.startsWith('gym:'));
  if (!xs.length) return null;
  const open = xs.filter(x => x.last || x.tier <= x.level), by = new Map((open.length ? open : xs).map(x => [x.key.slice(4), x]));
  const it = E.pick('tuplets', E.universe('tuplets').filter(x => by.has(x.id)), { weight: x => (by.get(x.id).mark > 0 ? MORE : 1) });
  return it ? it.id : null;
}
/* How many things are due in rhythm, without what is marked Never */
export const dueCount = () => allowed().filter(x => x.due).length;

/* ---------- how it went ---------- */
/* { score, back } of a finished block: the score the app measured (0 to 1, or null) and when it comes back (ms, or null) */
export function resultOf(b) {
  const sig = b.signals || {}, id = String(b.key || '').slice(4);
  const score = typeof sig.score === 'number' ? sig.score : null;
  if (b.cur) { const it = Cur.itemState(b.cur); return { score, back: b.rated && it ? it.last + it.s * DAY : null }; }
  if (!String(b.key).startsWith('gym:') || !gymById(id) || (score === null && !b.rated)) return { score, back: null };
  const it = E.skillState('tuplets').items[id];
  return { score, back: it ? it.due : null };
}
/* A gym exercise the app couldn't score (nothing tapped, no mic), from the player's own answer */
export const GRADES = { again: 0.3, hard: 0.6, good: 0.8, easy: 0.95 };
export const rateGym = (key, grade) => E.record('tuplets', key.slice(4), GRADES[grade] >= 0.7, { score: GRADES[grade] });

export default { LENGTHS, marks, mark, setMark, setSettingBack, minutesNow, gymLevel, pool, allowed, plan, another, nextOne, autoGym, dueCount, resultOf, rateGym, blockOf, apart };
