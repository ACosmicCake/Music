/* World Woodshed — smart practice: what to practise, when, and how much new material at once.
   Every piece of practice content (a scale on the neck, a technique, a rhythm, a tune, a lesson) is an item
   with a memory stability S in days. Predicted recall after t days is R = (1 + t / 9S)^-1 (the FSRS power
   curve), so an item is due after about S days, when R falls to 0.9. Each practice grows or shrinks S
   depending on how it went and on how long it had been (gains are bigger after longer gaps; massed
   repetition on the same day adds little). New items come in slowly, in prerequisite order, from the styles
   the player ranks first, and only when reviews are under control. Sessions are planned for the time the
   player has right now and take earlier sessions on the same day into account. The player's starred favourites
   (Train → ★ Favourites) are mixed in for variety: one in most sessions, after the reviews and new material. */
import D from './data.js';
import E from './engine.js';
import { playerBoost } from './taste.js';
import { favsOf } from './favlist.js';
import { GYM } from './content/gym.js';
import { markOf } from './rhythmmarks.js';
import { autoGym } from './rhythmcoach.js';
import { BLOCKS } from './routines.js';
import { ARP_ORDER, arpPositions, PROGRESSIONS } from './arpeggios.js';
import { DAY_ENDS } from './day.js';
import { LENGTHS as PHRASE_LENGTHS } from './phrases.js';
import { planSetup } from './readsaved.js';
import { startWith } from './content/readsetup.js';

const DAY = 86400000, HOUR = 3600000;

export const PACE = {
  gentle: { name: 'Gentle', newPerDay: 1, desc: 'One new thing a day. Best if you have little time or want things to stick.' },
  steady: { name: 'Steady', newPerDay: 2, desc: 'Two new things a day, plus reviews. The default.' },
  fast: { name: 'Fast', newPerDay: 3, desc: 'Up to three new things a day if you practise most days for an hour or more.' }
};
// the progressions arpeggios go through, in the order they come up, with a level each
const CHANGE_ORDER = [['IIVV', 1], ['iiVI', 1], ['pop', 1], ['blues', 2], ['Ivi', 2], ['dorian', 2], ['minor', 3], ['andalusian', 3], ['iiivi', 3], ['cycle', 4], ['rhythm', 5]];
const MOTOR = new Set(['warm', 'arp', 'changes', 'tech', 'rhythm', 'tune', 'drill', 'piece', 'phrase']);
const KIND_NAME = { warm: 'scale', arp: 'arpeggio', changes: 'arpeggio changes', tech: 'technique', rhythm: 'rhythm', tune: 'tune', lesson: 'lesson', drill: 'style drill', piece: 'song', phrase: 'phrase length' };

/* ---------- state ---------- */
function cur() {
  const st = E.state;
  if (!st.cur) st.cur = {};
  const c = st.cur;
  if (!c.items) c.items = {};
  if (!c.prefs) c.prefs = { styles: [], pace: 'steady', goal: 30 };
  if (!c.days) c.days = {};
  return c;
}
export const prefs = () => cur().prefs;
export function setPrefs(p) { Object.assign(cur().prefs, p); E.touch(); }
function today() {
  const c = cur(), k = E.dayKey();
  if (!c.days[k]) {
    c.days[k] = { sessions: [], items: {}, fresh: [] };
    const keys = Object.keys(c.days).sort();
    while (keys.length > 45) delete c.days[keys.shift()];
  }
  return c.days[k];
}

/* ---------- catalogue ---------- */
const SCALE_ORDER = ['major', 'minpent', 'aeolian', 'majpent', 'blues', 'dorian', 'mixolydian', 'harmmin', 'phrydom', 'lydian', 'phrygian', 'melmin', 'dbharm', 'lyddom', 'hirajoshi', 'inscale', 'hungmin', 'misheberakh', 'yo', 'malkauns', 'wholetone', 'hwdim', 'altered', 'todi', 'marwa', 'purvi', 'bati', 'anchihoye'];
const TECH_ORDER = ['altpick', 'chords', 'spider', 'legato', 'travis', 'bends', 'strskip', 'hybrid', 'funkstrum', 'reststroke', 'pompe', 'pima', 'bossarh', 'picado', 'rasg', 'tremolo', 'sweep', 'konnakol'];
let catCache = null;
/* The pieces in your Library that you are learning or have learned (not the ones you only want to learn).
   They change as you add and edit entries, so they are read fresh each time rather than cached. */
export function pieces() {
  return E.listLibrary().filter(e => e.status === 'learning' || e.status === 'learned')
    .map((e, i) => ({ id: 'piece:' + e.id, kind: 'piece', ref: e.id, name: String(e.title || 'Untitled').slice(0, 200), status: e.status, tier: 1, order: i, styles: [] }));
}
export function catalog() { return baseCatalog().concat(pieces()); }
function baseCatalog() {
  if (catCache) return catCache;
  const list = [];
  const sameAs = (sid, id) => sid === id || (D.SCALES.find(x => x.id === sid) || {}).same === id;
  const stylesOfScale = id => D.REGIONS.filter(r => r.scales.some(sid => sameAs(sid, id))).map(r => r.id);
  SCALE_ORDER.forEach((id, i) => {
    const sc = D.SCALES.find(x => x.id === id);
    if (!sc || !sc.steps.every(Number.isInteger)) return;
    list.push({ id: 'warm:' + id, kind: 'warm', ref: id, name: sc.name, tier: sc.tier, order: i, styles: stylesOfScale(id) });
  });
  // arpeggios: every chord type, triads and the four jazz sevenths first (ARP_ORDER)
  ARP_ORDER.forEach((id, i) => {
    const c = D.CHORDS.find(x => x.id === id); if (!c) return;
    list.push({ id: 'arp:' + id, kind: 'arp', ref: id, name: c.name + ' arpeggio', tier: c.tier, order: i, styles: c.tier >= 3 ? ['jazz'] : [] });
  });
  // arpeggios through the changes (PROGRESSIONS in src/arpeggios.js), once a few arpeggios are under the fingers
  CHANGE_ORDER.forEach(([id, tier], i) => { const x = PROGRESSIONS.find(y => y.id === id); list.push({ id: 'changes:' + id, kind: 'changes', ref: id, name: 'Arpeggios through ' + x.name, tier, order: i * 10 + 20, styles: id === 'andalusian' ? ['flamenco'] : id === 'blues' ? ['blues'] : tier >= 2 ? ['jazz'] : [] }); });
  // phrase lengths (src/phrases.js): one- and two-bar phrases first, eight bars and mixed last
  PHRASE_LENGTHS.forEach(x => list.push({ id: 'phrase:' + x.id, kind: 'phrase', ref: x.id, name: x.name, tier: x.tier, order: x.order, styles: [] }));
  TECH_ORDER.forEach((id, i) => {
    const ex = D.EXERCISES.find(x => x.id === id); if (!ex) return;
    const g = D.TECHNIQUES.find(t => t.id === id);
    list.push({ id: 'tech:' + id, kind: 'tech', ref: id, name: ex.name, tier: 1 + Math.floor(i / 4), order: i, styles: g ? g.styles || [] : [] });
  });
  D.RHYTHMS.forEach((r, i) => list.push({ id: 'rhythm:' + r.id, kind: 'rhythm', ref: r.id, name: r.name, tier: r.tier, order: i, styles: [r.region] }));
  let jazzIdx = 0;
  D.TUNES.forEach((t, i) => {
    const tier = t.group === 'Jazz standards' ? Math.min(5, 1 + Math.floor(jazzIdx++ / 3)) : t.tier || 2;
    list.push({ id: 'tune:' + t.id, kind: 'tune', ref: t.id, name: t.name, tier, order: i, styles: [t.region || 'jazz'], players: t.players || [] });
  });
  (D.DRILLS || []).forEach((d, i) => list.push({ id: 'drill:' + d.id, kind: 'drill', ref: d.id, name: d.name, tier: d.level, order: i, styles: [d.style], players: d.players || [] }));
  D.LESSONS.forEach((l, i) => list.push({ id: 'lesson:' + l.id, kind: 'lesson', ref: l.id, name: l.title, tier: l.tier || 1 + ['Foundations', 'Intermediate', 'Advanced'].indexOf(l.level), order: i, styles: l.styles || [] }));
  catCache = list;
  return list;
}
/* An item by id: the fixed catalogue through an index (the planner looks items up many times per plan) */
let idIndex = null, indexOf = null;
const byId = id => {
  if (String(id).startsWith('piece:')) return pieces().find(x => x.id === id);
  const base = baseCatalog();
  if (indexOf !== base) { idIndex = new Map(base.map(x => [x.id, x])); indexOf = base; }
  return idIndex.get(id);
};

/* ---------- memory model ---------- */
export const recall = (it, now = Date.now()) => (it && it.last ? Math.pow(1 + (now - it.last) / DAY / (9 * it.s), -1) : 0);
const overdue = (it, now = Date.now()) => (it.last ? (now - it.last) / DAY / it.s : 0); // 1 = due now
const GRADES = { again: 0, hard: 1, good: 2, easy: 3 };
export const GRADE_LABEL = { again: 'Lost it', hard: 'Hard', good: 'Good', easy: 'Easy' };

/* The stability (days until it is due) a grade gives: g 0 to 3; it is null for something new */
function nextStability(it, g, now, kind) {
  let st;
  if (!it) st = [0.3, 0.5, 1, 3][g];
  else {
    const days = (now - it.last) / DAY;
    if (g === 0) st = Math.max(0.5, it.s * 0.3);
    else if (days < 2 / 24) st = it.s * 1.05;              // massed: barely helps long-term
    else if (days < 0.5) st = it.s * (g >= 2 ? 1.15 : 1);  // same day: the real spaced review is tomorrow
    // spacing: reviewing near or after the due point grows stability most
    else st = it.s * (1 + Math.max(0.25, Math.min(1.5, days / it.s)) * [0, 0.2, 1.5, 2.5][g]);
  }
  return Math.min(st, MOTOR.has(kind) ? 90 : 365);
}
/* When it would come back after each grade, in whole days (0: later today), without changing anything */
export function previewDays(id, now = Date.now()) {
  const it = cur().items[id] || null, kind = (byId(id) || {}).kind;
  return Object.fromEntries(Object.entries(GRADES).map(([k, g]) => { const d = nextStability(it, g, now, kind); return [k, d < 0.75 ? 0 : Math.round(d)]; }));
}
/* Update an item after practising it. grade: again | hard | good | easy */
export function review(id, grade, info = {}) {
  const c = cur(), now = Date.now(), g = GRADES[grade] ?? 2;
  let it = c.items[id];
  const isNew = !it, kindOf = (byId(id) || {}).kind;
  if (!it) {
    it = c.items[id] = { s: nextStability(null, g, now, kindOf), last: now, n: 1, lapses: 0, intro: now, g };
    // a Library piece or a starred favourite is your own choice, so it doesn't use up the day's budget of new material
    today().fresh.push({ id, t: now, motor: MOTOR.has(kindOf) && kindOf !== 'piece' && !isFavItem(id) });
  } else {
    it.s = nextStability(it, g, now, kindOf);
    if (g === 0) it.lapses++;
    it.last = now; it.n++; it.g = g;
  }
  if (info.bpm) it.bpm = info.bpm;
  if (info.key !== undefined) { it.keys = it.keys || {}; it.keys[info.key] = now; }
  if (info.pattern) it.pattern = info.pattern;
  const d = today();
  (d.items[id] = d.items[id] || []).push(now);
  E.touch();
  return { item: it, isNew };
}
/* Turn measured results into a grade: a score 0..1 (quiz, test, notes heard by the mic) */
export function gradeFromScore(score) { return score >= 0.9 ? 'easy' : score >= 0.72 ? 'good' : score >= 0.5 ? 'hard' : 'again'; }

/* What the player marked More or Never in rhythm (Skills → Rhythm → What to train, src/rhythmmarks.js): never
   planned here either, or sooner than the rest. Everything that isn't rhythm practice is 0. */
const rhythmMark = id => markOf((E.state.settings || {}).rhythmMarks, id);
const ruledOut = id => String(id).startsWith('rhythm:') && rhythmMark(id) < 0;
const TOOL_OF = { rhythmId: 'tool:rhythmid', rhythmDict: 'tool:rhythmdict', clock: 'tool:clock' };

/* ---------- style priorities ---------- */
function styleWeight(item) {
  const order = prefs().styles || [];
  // the drills and tunes of your favourite players (Settings → Your learning plan, or from Spotify) come first
  const fav = playerBoost(item, prefs().players) * 0.5;
  if (!order.length || !item.styles || !item.styles.length) return 0.3 + fav;
  let w = 0.12;
  item.styles.forEach(s => { const i = order.indexOf(s); if (i >= 0) w = Math.max(w, 1 - i * 0.18); });
  return w + fav;
}
export function focusStyle() {
  const order = prefs().styles || [];
  return order.length ? D.REGIONS.find(r => r.id === E.regionOfWeek().id) || null : null;
}

/* ---------- favourites ----------
   What the player starred (src/favlist.js): technique exercises and style drills are catalogue items like any
   other ('tech:<id>', 'drill:<id>'), so they keep their memory schedule; Rhythm gym exercises, Train tools and
   games open as a block of their own. A favourite is never chosen ahead of a due review or new material: it gets
   a nudge in those queues, first place among the items kept fresh, and a slot of its own in sessions of 10 minutes
   or more (two from 45), rotating to the one played longest ago. */
// games run in a block of the type whose skill they practise, so their time counts there
const GAMES = { tower: ['intervals', 'The Tower'], lighthouse: ['degrees', 'Lighthouse Keeper'], firefly: ['fretboard', 'Firefly Hunt'], tightrope: ['gym', 'Tightrope'], twodrums: ['gym', 'Two Drums'], parrot: ['gym', 'Parrot'], formgame: ['repertoire', 'Lost in the Form'], opening: ['sightread', 'Opening Night'] };
// tools that need something chosen elsewhere, or are the plan's own kinds, aren't offered as a bare favourite block
const NO_FAV_BLOCK = new Set(['piece', 'transcribe', 'free', 'lesson', 'listening', 'away', 'break', 'rhythmtrain']);
const FAV_ITEM_KINDS = { tech: 'tech', drill: 'drill' };
export const favourites = () => favsOf(E.state.settings || {});
export function isFavItem(id) {
  const i = String(id).indexOf(':'), kind = String(id).slice(0, i), ref = String(id).slice(i + 1);
  return !!FAV_ITEM_KINDS[kind] && favourites().some(f => f.kind === kind && f.id === ref);
}
/* A favourite as something the planner can schedule, or null when it no longer exists or can't be a block */
function favSpec(f) {
  const key = f.kind + ':' + f.id;
  if (FAV_ITEM_KINDS[f.kind]) { const item = byId(key); return item ? { key, kind: f.kind, item, name: item.name } : null; }
  if (f.kind === 'gym') { const x = GYM.find(g => g.id === f.id); return x ? { key, kind: 'fav', type: 'gym', params: { ex: x.id }, name: x.name, title: 'Rhythm gym: ' + x.name } : null; }
  if (f.kind === 'tool') {
    if (GAMES[f.id]) { const [type, name] = GAMES[f.id]; return { key, kind: 'fav', type, tool: f.id, params: {}, name, title: name }; }
    const def = BLOCKS[f.id];
    return def && def.tool === f.id && !NO_FAV_BLOCK.has(f.id) ? { key, kind: 'fav', type: f.id, params: {}, name: def.name } : null;
  }
  return null;
}
/* When each favourite was last practised: its memory item, or a session block it was played in */
function favLastTimes() {
  const out = {};
  Object.values(cur().days).forEach(d => (d.sessions || []).forEach(s => (s.favs || []).forEach(k => { out[k] = Math.max(out[k] || 0, s.end || s.start || 0); })));
  Object.entries(cur().items).forEach(([id, it]) => { if (it.last) out[id] = Math.max(out[id] || 0, it.last); });
  return out;
}
/* The favourite for this session's favourite slot: one not in the session yet and not practised today, a due one
   first, then the one played longest ago (a never-played one counts as two weeks), with a little chance. */
export function chooseFav(ctx, used = new Set(), types = new Set()) {
  const c = cur(), now = ctx.now, last = favLastTimes();
  const all = favourites().map(favSpec).filter(Boolean).filter(f => !used.has(f.key) && rhythmMark(f.key) >= 0 && !(f.kind === 'fav' && types.has(f.tool || f.type + ':' + (f.params.ex || ''))));
  const scored = all.map(f => {
    const it = c.items[f.key], t = last[f.key] || 0;
    if (t && now - t < 12 * HOUR) return null;
    if (f.item && ctx.practisedToday(f.key)) return null;
    const days = t ? Math.min(14, (now - t) / DAY) : 14;
    return { f, it, days, score: days + (it && overdue(it, now) >= 0.9 ? 10 : 0) + Math.random() * 1.5 };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  const { f, it, days } = scored[0];
  const ago = !last[f.key] ? null : days < 1.5 ? 'yesterday' : Math.round(days) + ' days ago';
  const why = '★ One of your favourites, mixed in for variety' + (it && overdue(it, now) >= 0.9 ? ', and due for review'
    : f.item && !it ? '. You starred it and haven’t practised it yet; it gets its own review schedule from here' : ago ? ': last played ' + ago : '') + '.';
  return { spec: f, why };
}

/* ---------- picking ---------- */
function introduced(kind) { const c = cur(); return catalog().filter(x => x.kind === kind && c.items[x.id]); }
export function allowedTier(kind) {
  const c = cur();
  const est = introduced(kind).filter(x => c.items[x.id].s >= 4);
  return Math.max(1, ...est.map(x => x.tier)) + (est.length >= 2 ? 1 : 0);
}
function newCandidates(kind) {
  const c = cur();
  if (kind === 'lesson') { const l = D.LESSONS.find(x => !E.lessonDone(x.id) && !c.items['lesson:' + x.id]); return l ? [byId('lesson:' + l.id)] : []; }
  const cap = allowedTier(kind);
  // the styles you ranked first may reach one level further
  return catalog().filter(x => x.kind === kind && !c.items[x.id] && !ruledOut(x.id) && (x.tier <= cap || (x.tier <= cap + 1 && styleWeight(x) >= 0.8)))
    .map(x => ({ x, score: styleWeight(x) * 2 - x.tier * 0.35 - x.order * 0.01 + (isFavItem(x.id) ? 0.6 : 0) + rhythmMark(x.id) + Math.random() * 0.05 }))
    .sort((a, b) => b.score - a.score).map(o => o.x);
}

/* Planning context for a session that starts now */
export function context() {
  const d = today(), now = Date.now();
  const sessions = d.sessions.slice();
  const lastEnd = sessions.length ? Math.max(...sessions.map(s => s.end || s.start)) : 0;
  const freshMotor = d.fresh.filter(f => f.motor);
  const c = cur();
  const dueBacklog = Object.entries(c.items).filter(([id, it]) => overdue(it, now) > 1.3 && !ruledOut(id) && MOTOR.has((byId(id) || {}).kind)).length;
  const dueNow = Object.entries(c.items).filter(([id, it]) => overdue(it, now) >= 0.9 && !ruledOut(id) && MOTOR.has((byId(id) || {}).kind)).length;
  const established = Object.values(c.items).filter(it => it.s >= 7).length;
  const hour = new Date().getHours();
  return {
    now, sessionNo: sessions.length + 1, minutesToday: Math.round(sessions.reduce((a, s) => a + (s.minutes || 0), 0)),
    sinceLast: lastEnd ? (now - lastEnd) / HOUR : null,
    newToday: d.fresh.length, newMotorToday: freshMotor.length,
    lastNewMotorAgo: freshMotor.length ? (now - Math.max(...freshMotor.map(f => f.t))) / HOUR : null,
    dueBacklog, dueNow, level: established < 5 ? 'beginner' : established < 15 ? 'intermediate' : 'advanced', evening: hour >= 19 || hour < DAY_ENDS, budget: PACE[prefs().pace || 'steady'].newPerDay,
    practisedToday: id => (d.items[id] || []).length,
    firstToday: id => (d.items[id] || [])[0] || null,
    freshToday: d.fresh
  };
}

/* A Library piece for this session. Pieces are your own choice, so they skip the daily cap on new material:
   a piece due for review comes first, then one you are learning and haven't practised yet, then the
   learning piece you are most likely to have forgotten. A learned piece only comes back when it is due. */
function choosePiece(ctx, used) {
  const c = cur(), now = ctx.now;
  const all = pieces().filter(x => !used.has(x.id) && !ctx.practisedToday(x.id));
  const due = all.filter(x => c.items[x.id] && overdue(c.items[x.id], now) >= 0.9).sort((a, b) => overdue(c.items[b.id], now) - overdue(c.items[a.id], now));
  if (due.length) {
    const x = due[0], it = c.items[x.id];
    return { item: x, why: 'Review: “' + x.name + '” from your songs, predicted recall ' + Math.round(recall(it, now) * 100) + '%.', tag: 'review' };
  }
  const learning = all.filter(x => x.status === 'learning');
  const fresh = learning.filter(x => !c.items[x.id]);
  if (fresh.length) return { item: fresh[0], why: 'From your songs: you are learning “' + fresh[0].name + '”. Rate it at the end and it comes back on its own schedule.', tag: 'new' };
  const keep = learning.sort((a, b) => recall(c.items[a.id], now) - recall(c.items[b.id], now));
  if (keep.length) return { item: keep[0], why: 'Keep it going: “' + keep[0].name + '” from your songs.', tag: 'maintain' };
  return null;
}

/* Choose the item of one kind for this session, with the reason */
export function choose(kind, ctx, used = new Set(), opts = {}) {
  if (kind === 'piece') return choosePiece(ctx, used);
  const c = cur(), now = ctx.now;
  const mine = introduced(kind).filter(x => !used.has(x.id) && !ruledOut(x.id));
  const fmtAgo = t => { const hh = (now - t) / HOUR; return hh < 1 ? 'under an hour ago' : hh < 24 ? Math.round(hh) + ' h ago' : Math.round(hh / 24) + ' days ago'; };
  // 1. something new earlier today, now at least an hour old: a spaced same-day review
  const sameDay = mine.filter(x => ctx.practisedToday(x.id) === 1 && c.items[x.id].intro > now - DAY && now - ctx.firstToday(x.id) > 4 * HOUR);
  if (sameDay.length && !opts.noSameDay) {
    const x = sameDay[0];
    return { item: x, why: 'Same-day review: new ' + fmtAgo(ctx.firstToday(x.id)) + '. Coming back after a gap makes it stick.', tag: 'review' };
  }
  // 2. due reviews, most overdue first (weighted a little toward your styles and your favourites)
  const dueScore = x => overdue(c.items[x.id], now) + styleWeight(x) * 0.3 + (isFavItem(x.id) ? 0.3 : 0) + rhythmMark(x.id) * 0.5;
  const due = mine.filter(x => overdue(c.items[x.id], now) >= 0.9 && !ctx.practisedToday(x.id))
    .sort((a, b) => dueScore(b) - dueScore(a));
  if (due.length) {
    const x = due[0], it = c.items[x.id];
    return { item: x, why: 'Review: last practised ' + fmtAgo(it.last) + ', predicted recall ' + Math.round(recall(it, now) * 100) + '%.', tag: 'review' };
  }
  // 3. something new, if the budget, the backlog and the clock allow
  const isMotor = MOTOR.has(kind);
  // the first item of each kind is free (there is nothing to review yet): two per session, three from 25 minutes
  // and four from 45, so a new player's long first sessions are full rather than all ear training and reading
  const most = opts.maxStarters || 2;
  const starter = !mine.length && !introduced(kind).length && (opts.starters || 0) < most && ctx.newMotorToday + (opts.starters || 0) < most + 1;
  let block = null;
  if (starter) { if (opts.onStarter) opts.onStarter(); }
  else {
    if (kind === 'lesson') { if (ctx.newToday - ctx.newMotorToday >= 1) block = 'one new lesson a day is plenty'; }
    else if (ctx.newMotorToday >= ctx.budget) block = 'today’s ' + ctx.budget + ' new item' + (ctx.budget > 1 ? 's are' : ' is') + ' already in';
    else if (ctx.dueBacklog > 8 || (ctx.dueNow || 0) > (ctx.reviewRoom || 99)) block = 'reviews first: ' + Math.max(ctx.dueBacklog, ctx.dueNow || 0) + ' items are due';
    else if (isMotor && ctx.lastNewMotorAgo !== null && ctx.lastNewMotorAgo < 4) block = 'a new motor skill was learned under 4 hours ago; give it time to settle';
    else if (opts.newTaken) block = 'one new item per session';
  }
  if (!block) {
    const nc = newCandidates(kind).filter(x => !used.has(x.id));
    if (nc.length) {
      const x = nc[0], st = (prefs().styles || []).find(s => x.styles.includes(s));
      const sn = st ? (D.REGIONS.find(r => r.id === st) || {}).name : null;
      return { item: x, isNew: true, why: 'New ' + KIND_NAME[kind] + (sn ? ', from your focus on ' + sn : '') + '. Practised on its own first, then mixed in later.', tag: 'new' };
    }
  }
  // 4. keep things moving: a favourite not done today, else the least recently practised item
  const keep = mine.filter(x => !ctx.practisedToday(x.id)).sort((a, b) => (isFavItem(b.id) - isFavItem(a.id)) || (rhythmMark(b.id) - rhythmMark(a.id)) || recall(c.items[a.id], now) - recall(c.items[b.id], now));
  if (keep.length) {
    const x = keep[0];
    return { item: x, why: (isFavItem(x.id) ? '★ One of your favourites: practised ' : 'Keep it fresh: practised ') + fmtAgo(c.items[x.id].last) + '.' + (block ? ' No new ' + KIND_NAME[kind] + ' now: ' + block + '.' : ''), tag: 'maintain', fav: isFavItem(x.id) };
  }
  if (mine.length) return { item: mine[0], why: 'Another round today.' + (block ? ' No new ' + KIND_NAME[kind] + ' now: ' + block + '.' : ''), tag: 'maintain' };
  return null;
}

/* ---------- content details for a scale warm-up: key, pattern, position and tempo rotate ---------- */
const KEY_ORDER = [9, 4, 7, 2, 0, 5, 11, 10, 3, 8, 1, 6]; // A E G D C F B B♭ E♭ A♭ D♭ G♭: guitar-friendly first
export function warmDetails(item) {
  const it = cur().items[item.id];
  const s = it ? it.s : 0;
  const allowed = KEY_ORDER.slice(0, Math.min(12, 3 + Math.floor(s / 3)));
  const used = (it && it.keys) || {};
  const key = allowed.slice().sort((a, b) => (used[a] || 0) - (used[b] || 0))[0];
  const pats = s < 3 ? ['updown'] : s < 7 ? ['updown', 'thirds'] : s < 14 ? ['thirds', 'fours', 'threes'] : ['thirds', 'fours', 'threes', 'sixths'];
  const pattern = pats.filter(p => p !== (it && it.pattern))[0] || pats[0];
  // positions: where the root sits on the 6th, 5th or 4th string, rotating once the scale is settled
  // (starting no higher than fret 8: the neck drawn is frets 0–12)
  const starts = [];
  // (on the strings as they are tuned now: drop D or a capo moves the root)
  E.STRINGS.slice(0, 3).map(x => x.midi).forEach(open => { let f = ((key - open) % 12 + 12) % 12; [f, f + 12].forEach(ff => { const st = Math.max(0, ff - 1); if (st <= 8 && !starts.includes(st)) starts.push(st); }); });
  starts.sort((a, b) => a - b);
  const start = s < 5 ? starts.find(x => x >= 0 && x <= 7) ?? starts[0] : starts[Math.floor(Math.random() * starts.length)];
  const bpm = Math.round((it && it.bpm) || (pattern === 'updown' ? 66 : 60));
  return { scale: item.ref, tonic: key, pattern, start, bpm, smart: true, autoPos: s >= 10 };
}

/* The same for an arpeggio: key, pattern, position and tempo rotate as it settles */
export function arpDetails(item) {
  const it = cur().items[item.id];
  const s = it ? it.s : 0;
  const allowed = KEY_ORDER.slice(0, Math.min(12, 3 + Math.floor(s / 3)));
  const used = (it && it.keys) || {};
  const key = allowed.slice().sort((a, b) => (used[a] || 0) - (used[b] || 0))[0];
  const pats = s < 3 ? ['updown'] : s < 7 ? ['updown', 'downup'] : s < 14 ? ['inversions', 'thirds', 'downup'] : ['inversions', 'thirds', 'fours'];
  const pattern = pats.filter(p => p !== (it && it.pattern))[0] || pats[0];
  const starts = arpPositions(key, E.STRINGS.map(x => x.midi));
  const start = s < 5 ? starts.find(x => x <= 7) ?? starts[0] : starts[Math.floor(Math.random() * starts.length)];
  const bpm = Math.round((it && it.bpm) || 60);
  return { chord: item.ref, root: key, pattern, start, bpm, smart: true, autoPos: s >= 10 };
}

/* Arpeggio changes: two bars a chord at first, then one; a new key each time, more keys as it holds, at the tempo it was left at */
export function changeDetails(item) {
  const it = cur().items[item.id], s = it ? it.s : 0, used = (it && it.keys) || {};
  const key = KEY_ORDER.slice(0, Math.min(12, 2 + Math.floor(s / 3))).sort((a, b) => (used[a] || 0) - (used[b] || 0))[0];
  return { prog: item.ref, key, bars: s < 5 ? 2 : 1, bpm: Math.round((it && it.bpm) || 60), smart: true };
}

/* ---------- planning a session ---------- */
const EAR_TOOLS = ['intervals', 'chords', 'degrees', 'progressions', 'scales', 'dictation', 'changes', 'inversions'];
function earPick(ctx, exclude) {
  const doneToday = new Set((today().sessions || []).flatMap(s => s.types || []));
  return Object.keys(E.SKILLS).filter(k => EAR_TOOLS.includes(E.SKILLS[k].tool) && !exclude.has(k) && E.ready(k)).map(k => {
    const m = E.mastery(k), days = E.daysSince(k), due = E.dueCount(k);
    return { k, p: (1 - m / 100) + Math.min(days, 10) / 10 * 0.6 + Math.min(due, 10) / 10 * 0.6 - (doneToday.has(E.SKILLS[k].tool) ? 0.8 : 0) + Math.random() * 0.1, m, due };
  }).sort((a, b) => b.p - a.p)[0];
}

/* The other trainers, by group: one joins a session of 20 minutes or more, two (from different groups) from an hour. The one that
   needs it most comes first: little of it mastered, long since the last time, answers due. A trainer waits for the skill it
   builds on (E.ready), and the lesson questions for something to be due. */
const TRAINERS = [['callresp', 'finish', 'singplay'], ['rhythmId', 'rhythmDict', 'clock'], ['notenames', 'chartread'], ['neckname', 'nearby'], ['spell', 'theory'], ['ivnames', 'chordread', 'notejob', 'numeral', 'lines', 'motif', 'phrasemap', 'nokey']];
export function trainerPick(not = new Set()) {
  const doneToday = new Set((today().sessions || []).flatMap(s => s.types || []));
  return TRAINERS.flatMap((g, i) => g.filter(k => !not.has(i) && E.ready(k) && rhythmMark(TOOL_OF[k]) >= 0 && (k !== 'theory' || E.dueCount(k) >= 3)).map(k => {
    const m = E.mastery(k), due = E.dueCount(k), days = E.daysSince(k);
    return { k, group: i, m, due, p: (1 - m / 100) * 0.7 + Math.min(days, 14) / 14 * 0.8 + Math.min(due, 10) / 10 * 0.6 + rhythmMark(TOOL_OF[k]) * 0.4 - (doneToday.has(E.SKILLS[k].tool) ? 1 : 0) + Math.random() * 0.3 };
  })).sort((a, b) => b.p - a.p)[0];
}

/* Build a session for the minutes the player has now. Returns blocks ready for the session runner. */
export function planSession(minutes) {
  minutes = Math.max(5, Math.round(minutes));
  const ctx = context();
  const used = new Set();
  let newTaken = false, starters = 0;
  const maxStarters = minutes >= 45 ? 4 : minutes >= 25 ? 3 : 2;
  // which kind gets this session's one new item: the one with the least introduced so far, relative to its size
  const kinds = ['warm', 'arp', 'tech', 'rhythm', 'tune'].filter(k => k !== 'rhythm' || newCandidates(k).length).concat((D.DRILLS || []).length ? ['drill'] : [], minutes >= 20 ? ['phrase'] : [], minutes >= 20 && introduced('arp').length >= 4 ? ['changes'] : []);
  const share = k => introduced(k).length / Math.max(1, catalog().filter(x => x.kind === k).length) + Math.random() * 0.02;
  const newKind = kinds.slice().sort((a, b) => share(a) - share(b))[0];
  // fewer, longer blocks for beginners; more variety (interleaving) as the player advances
  const blockLen = { beginner: 7.5, intermediate: 6.5, advanced: 5.5 }[ctx.level];
  // every block gets at least two minutes, so a 5-minute ride has room for two, not three
  const nBlocks = Math.min(Math.floor(minutes / 2), Math.max(3, Math.min(10, Math.round(minutes / blockLen))));
  ctx.reviewRoom = Math.floor(nBlocks / 2);
  const blocks = [];
  const add = (kind, weight, extra) => blocks.push(Object.assign({ kind, weight }, extra || {}));
  const pickItem = (kind, opts) => {
    const motorBlocked = MOTOR.has(kind) && kind !== newKind;
    const r = choose(kind, ctx, used, Object.assign({ newTaken: newTaken || motorBlocked, starters, maxStarters, onStarter: () => { starters++; } }, opts || {}));
    if (r) { used.add(r.item.id); if (r.isNew) newTaken = true; }
    return r;
  };

  // evening, with a new motor skill learned earlier today: a short rerun before sleep helps it consolidate
  const freshTech = ctx.freshToday.filter(f => f.motor && ctx.now - f.t > 2 * HOUR).map(f => byId(f.id)).filter(Boolean);
  let rerun = ctx.evening && ctx.sessionNo > 1 && freshTech.length ? freshTech[0] : null;

  // 1. warm-up: a scale on the neck
  // and an arpeggio: a warm-up block of its own from 15 minutes; in a shorter session it takes the scale's
  // place only when it is due for review and the scale isn't
  const short = minutes < 15;
  const isReview = kind => (choose(kind, ctx, used, { newTaken: true }) || {}).tag === 'review';
  if (short && isReview('arp') && !isReview('warm')) { const a = pickItem('arp'); if (a) add('arp', 0.13, a); }
  else {
    const w = pickItem('warm');
    if (w) add('warm', 0.13, w);
    if (!short) { const a = pickItem('arp'); if (a) add('arp', 0.09, a); }
  }
  // 2. the core, ranked by need
  const cands = [];
  const tech = pickItem('tech'); if (tech) cands.push(['tech', 0.17, tech]);
  const rh = pickItem('rhythm'); if (rh) cands.push(['rhythm', 0.15, rh]);
  const ear1 = earPick(ctx, new Set()); if (ear1) cands.push(['ear', 0.14, { ear: ear1 }]);
  // tuplets and the 16th grid: spaced like the ear trainers, more often when the rhythm skill is weak
  if (minutes >= 15 && autoGym()) cands.push(['gym', 0.1 + (1 - E.mastery('tuplets') / 100) * 0.06, {}]);
  const tune = pickItem('tune'); if (tune) cands.push(['tune', 0.2, tune]);
  // a piece from your Library you are learning: your own repertoire, so it gets as much room as a tune
  if (minutes >= 15) { const pc = choosePiece(ctx, used); if (pc) { used.add(pc.item.id); cands.push(['piece', pc.tag === 'review' ? 0.2 : 0.18, pc]); } }
  // style drills: the deepest material for the styles you put first
  if ((D.DRILLS || []).length && minutes >= 15) { const dr = pickItem('drill'); if (dr) cands.push(['drill', 0.16, dr]); }
  if (minutes >= 20 && E.SKILLS.reading) cands.push(['reading', 0.11, {}]);
  // arpeggios moving through a progression, once at least four arpeggios have been practised by themselves
  if (minutes >= 20 && introduced('arp').length >= 4) { const ch = pickItem('changes'); if (ch) cands.push(['changes', 0.12, ch]); }
  // phrase lengths: soloing in phrases of one bar, then two, four and eight (src/phrases.js)
  if (minutes >= 20) { const ph = pickItem('phrase'); if (ph) cands.push(['phrase', 0.12, ph]); }
  if (minutes >= 25) {
    const les = pickItem('lesson', { noSameDay: true });
    if (les) cands.push(['lesson', 0.11, les]);
    else cands.push(['listen', 0.09, {}]);
  }
  if (minutes >= 40) { const ear2 = earPick(ctx, new Set([ear1 && ear1.k])); if (ear2) cands.push(['ear', 0.1, { ear: ear2 }]); }
  if (minutes >= 40) cands.push(['fret', 0.07, {}]);
  if (minutes >= 50) { const sg = E.listSongs().find(x => x.lastOpened && Date.now() - x.lastOpened < 30 * DAY); if (sg) cands.push(['transcribe', 0.14, { song: sg }]); }
  if (minutes >= 60) cands.push(['listen', 0.08, {}]);
  // your favourites, for variety: after the reviews and new material, ahead of the rest. A favourite the plan
  // already picked for its own reasons counts; a favourite gym exercise or ear trainer takes that slot's place.
  const favWant = minutes >= 45 ? 2 : minutes >= 10 ? 1 : 0;
  let favHave = cands.filter(c => c[2] && c[2].item && isFavItem(c[2].item.id)).length;
  const SLOT_TYPE = { reading: 'sightread:', fret: 'fretboard:', gym: 'gym:' };
  for (let n = 0; favHave < favWant && n < 3; n++) {
    const types = new Set(cands.flatMap(c => c[0] === 'fav' ? [c[2].spec.tool || c[2].spec.type + ':' + (c[2].spec.params.ex || '')] : c[0] === 'ear' ? [E.SKILLS[c[2].ear.k].tool + ':'] : SLOT_TYPE[c[0]] ? [SLOT_TYPE[c[0]]] : []));
    const fv = chooseFav(ctx, used, types);
    if (!fv) break;
    const f = fv.spec;
    used.add(f.key); favHave++;
    if (f.item) { used.add(f.item.id); cands.push([f.kind, 0.16, { item: f.item, why: fv.why, tag: 'fav', fav: f.key }]); continue; }
    // a favourite gym exercise replaces the plan's own gym block; an ear trainer, the same trainer picked for need
    if (f.type === 'gym' && !f.tool) { const g = cands.findIndex(c => c[0] === 'gym'); if (g >= 0) cands.splice(g, 1); }
    cands.push(['fav', 0.14, { spec: f, why: fv.why, tag: 'fav', fav: f.key }]);
  }
  // new items and reviews first, then favourites, then the rest; keep within the block count
  const rank = c => (c[2] && c[2].isNew ? 2 : 0) + (c[2] && c[2].tag === 'review' ? 1 : 0) + (c[2] && (c[2].tag === 'fav' || c[2].fav) ? 0.5 : 0) + c[1];
  cands.sort((a, b) => rank(b) - rank(a));
  if (rerun && (used.has(rerun.id) || nBlocks - blocks.length < 2)) rerun = null; // the rerun only when a core block still fits
  const room = nBlocks - blocks.length - (rerun ? 1 : 0);
  cands.slice(0, Math.max(1, room)).forEach(c => add(c[0], c[1], c[2]));
  // the trainers come on top of the block count, a few minutes each, so they take nobody's place
  if (minutes >= 20) {
    const not = new Set(TRAINERS.flatMap((g, i) => blocks.some(b => (b.ear && g.includes(b.ear.k)) || (b.spec && g.some(k => E.SKILLS[k].tool === (b.spec.tool || b.spec.type)))) ? [i] : []));
    const t1 = trainerPick(not), t2 = t1 && minutes >= 60 ? trainerPick(new Set([...not, t1.group])) : null;
    [t1, t2].filter(Boolean).forEach(t => add('trainer', 0.09, { trainer: t }));
  }
  if (rerun) add('rerun', 0.07, { item: rerun, why: 'Before sleep: a few minutes on today’s new ' + KIND_NAME[rerun.kind] + '. Sleep helps lock in what you practised today.' });

  // order: warm-up, then new material while fresh, then alternate kinds, study at the end
  const pos = b => b.kind === 'warm' || b.kind === 'arp' ? 0 : b.isNew ? 1 : b.kind === 'rerun' ? 9 : ['lesson', 'listen'].includes(b.kind) ? 8 : 2;
  blocks.sort((a, b) => pos(a) - pos(b));
  for (let i = 2; i < blocks.length - 1; i++) {
    if (blocks[i].kind === blocks[i - 1].kind) { const j = blocks.findIndex((x, k) => k > i && x.kind !== blocks[i].kind && pos(x) === pos(blocks[i])); if (j > 0) [blocks[i], blocks[j]] = [blocks[j], blocks[i]]; }
  }
  // minutes: by weight, with a floor; new items get enough time to settle
  const sum = blocks.reduce((a, b) => a + b.weight, 0);
  const brk = minutes >= 45 ? Math.floor(minutes / 27) : 0; // 2-minute hand breaks, roughly every 25 minutes
  const playMin = minutes - brk * 2;
  blocks.forEach(b => { b.minutes = Math.max(b.isNew && minutes >= 20 ? 5 : 2, Math.round(playMin * b.weight / sum)); });
  let diff = playMin - blocks.reduce((a, b) => a + b.minutes, 0);
  const flex = blocks.slice().sort((a, b) => b.minutes - a.minutes);
  for (let k = 0; diff !== 0 && k < 50; k++) { const b = flex[k % flex.length]; if (diff > 0) { b.minutes++; diff--; } else if (b.minutes > 2) { b.minutes--; diff++; } }
  const out = blocks.map(toBlock);
  if (brk) {
    let run = 0;
    for (let i = 0; i < out.length - 1; i++) {
      run += out[i].minutes;
      if (run >= 24 && out.filter(b => b.type === 'break').length < brk) { out.splice(i + 1, 0, { id: E.uid('b'), type: 'break', minutes: 2, settings: {}, params: {}, reason: 'A short break: rest the hands. Gains often show up during rests.' }); run = 0; i++; }
    }
    const left = minutes - out.reduce((a, b) => a + b.minutes, 0);
    if (left) out.filter(b => b.type !== 'break').sort((a, b) => b.minutes - a.minutes)[0].minutes += left;
  }
  return { ctx, blocks: out };
}

/* A planned slot as a session block for the runner */
function toBlock(b) {
  const out = { id: E.uid('b'), minutes: b.minutes, settings: {}, params: {}, smart: true };
  const it = b.item;
  switch (b.kind) {
    case 'warm': Object.assign(out, { type: 'scalewarm', params: warmDetails(it), cur: it.id, reason: b.why }); break;
    case 'arp': Object.assign(out, { type: 'arpwarm', params: arpDetails(it), cur: it.id, reason: b.why }); break;
    case 'tech': Object.assign(out, { type: 'technique', params: { exercise: it.ref }, cur: it.id, reason: b.why }); break;
    case 'rhythm': Object.assign(out, { type: 'rhythms', params: { rhythm: it.ref }, cur: it.id, reason: b.why }); break;
    case 'tune': Object.assign(out, { type: 'repertoire', params: { tune: it.ref }, cur: it.id, reason: b.why }); break;
    case 'lesson': Object.assign(out, { type: 'lesson', params: { lesson: it.ref }, cur: it.id, reason: b.why }); break;
    case 'drill': Object.assign(out, { type: 'drill', params: { drill: it.ref }, cur: it.id, reason: b.why }); break;
    case 'piece': Object.assign(out, { type: 'piece', params: { entry: it.ref }, cur: it.id, reason: b.why }); break;
    case 'changes': Object.assign(out, { type: 'arpchanges', params: changeDetails(it), cur: it.id, reason: b.why }); break;
    case 'phrase': Object.assign(out, { type: 'phrases', params: { len: it.ref, smart: true }, cur: it.id, reason: b.why }); break;
    case 'rerun': {
      const t = { warm: 'scalewarm', arp: 'arpwarm', changes: 'arpchanges', tech: 'technique', rhythm: 'rhythms', tune: 'repertoire', drill: 'drill', piece: 'piece', phrase: 'phrases' }[it.kind];
      Object.assign(out, { type: t, params: it.kind === 'warm' ? warmDetails(it) : it.kind === 'arp' ? arpDetails(it) : it.kind === 'changes' ? changeDetails(it) : it.kind === 'phrase' ? { len: it.ref, smart: true } : { exercise: it.ref, rhythm: it.ref, tune: it.ref, drill: it.ref, entry: it.ref }, cur: it.id, reason: b.why });
      break;
    }
    case 'ear': Object.assign(out, { type: E.SKILLS[b.ear.k].tool, params: Object.assign({}, E.SKILLS[b.ear.k].params), reason: 'Ear: ' + Math.round(b.ear.m) + '% mastered' + (b.ear.due >= 3 ? ', ' + b.ear.due + ' items due' : '') + '. Missed items come back sooner.' }); break;
    case 'trainer': { const k = b.trainer.k, s = E.SKILLS[k]; Object.assign(out, { type: s.tool, params: Object.assign({}, s.params, k === 'chartread' ? { auto: true } : {}), reason: s.name + ': ' + Math.round(b.trainer.m) + '% mastered' + (b.trainer.due >= 3 ? ', ' + b.trainer.due + ' due' : '') + '. The plan goes round these trainers, the one that needs it most first.' }); break; }
    case 'reading': {
      // the setup you pinned that waited longest, or the one you read last (src/readsaved.js); with neither, the first ready-made one
      const r = planSetup(E.state.readSetups) || E.getSetup(startWith((E.state.skills.reading || {}).top));
      Object.assign(out, { type: 'sightread', params: { setup: r.id }, reason: 'Sight-reading: ' + r.name + (r.pin ? ', one of your pinned setups.' : '. Pin the setups you want in your sessions with the ☆ in All setups.') });
      break;
    }
    case 'gym': Object.assign(out, { type: 'gym', params: { auto: true }, reason: 'Rhythm gym: tuplets, polyrhythms and the 16th grid at your level (' + Math.round(E.mastery('tuplets')) + '% mastered). Silent bars make you keep time alone.' }); break;
    case 'fret': Object.assign(out, { type: 'fretboard', reason: 'Fretboard notes, spaced by how well you know each one.' }); break;
    case 'listen': { const r = focusStyle() || E.regionOfWeek(); Object.assign(out, { type: 'listening', params: { region: r.id }, reason: 'Listening: the next record from ' + r.name + '.' }); break; }
    case 'transcribe': Object.assign(out, { type: 'transcribe', params: { song: b.song.id }, reason: 'Transcribe: keep going on “' + b.song.title + '”.' }); break;
    case 'fav': {
      const f = b.spec;
      Object.assign(out, { type: f.type, params: Object.assign({}, f.params), reason: b.why });
      if (f.tool) out.tool = f.tool;   // a game, opened in place of its block type's tool
      if (f.title) out.title = f.title;
      break;
    }
  }
  if (b.isNew) out.isNew = true;
  const favKey = b.fav || (b.item && isFavItem(b.item.id) ? b.item.id : null);
  if (favKey) out.fav = favKey;
  return out;
}

/* One-time: routines made before the smart plan pinned the warm-up scale and technique; let it rotate them */
export function migrate() {
  if (E.state.settings.smartMigrated) return;
  E.routines().forEach(r => {
    let changed = false;
    r.blocks.forEach(b => {
      if (b.type === 'scalewarm' && b.settings && b.settings.scale) { b.settings = {}; changed = true; }
      if (b.type === 'technique' && b.settings && b.settings.exercise) { b.settings = {}; changed = true; }
    });
    if (changed) E.saveRoutine(r);
  });
  E.setSetting('smartMigrated', true);
}

/* ---------- swapping a block ---------- */
const KIND_OF = { scalewarm: 'warm', arpwarm: 'arp', arpchanges: 'changes', technique: 'tech', rhythms: 'rhythm', repertoire: 'tune', lesson: 'lesson', drill: 'drill', piece: 'piece', phrases: 'phrase' };
/* A block for a chosen type and (optionally) specific content, wired for grading */
export function blockFor(type, ref, minutes) {
  const kind = KIND_OF[type];
  if (kind && ref) {
    const item = byId(kind + ':' + ref);
    if (item) return toBlock({ kind, item, minutes, why: 'Your choice.' });
  }
  if (kind && !ref) {
    const r = choose(kind, context(), new Set());
    if (r) return toBlock({ kind, item: r.item, minutes, why: r.why, isNew: r.isNew });
  }
  if (type === 'gym') return Object.assign(toBlock({ kind: 'gym', minutes }), ref ? { params: { ex: ref }, reason: 'Your choice.' } : {});
  // one of your own tunes: not in the catalogue, so the block just opens it, ungraded
  const params = type === 'repertoire' && ref ? { tune: ref } : {};
  return { id: E.uid('b'), type, minutes, settings: {}, params, reason: 'Your choice.' };
}
/* The plan's own alternatives for a block: same kind, a style drill, or the area that needs it most */
export function alternatives(b, usedIds = []) {
  const ctx = context(), used = new Set(usedIds.concat(b.cur ? [b.cur] : []).filter(Boolean)), out = [];
  const minutes = b.minutes;
  const kind = KIND_OF[b.type];
  if (kind) {
    const r = choose(kind, ctx, used);
    if (r) out.push({ title: 'Another ' + KIND_NAME[kind], block: toBlock({ kind, item: r.item, minutes, why: r.why, isNew: r.isNew }) });
  }
  const fv = chooseFav(ctx, new Set([...used].concat(b.fav ? [b.fav] : [])));
  if (fv) {
    const f = fv.spec;
    out.push({ title: '★ ' + f.name, block: f.item ? toBlock({ kind: f.kind, item: f.item, minutes, why: fv.why, fav: f.key }) : toBlock({ kind: 'fav', spec: f, minutes, why: fv.why, fav: f.key }) });
  }
  if (b.type !== 'drill' && (D.DRILLS || []).length) {
    const r = choose('drill', ctx, used);
    if (r) out.push({ title: 'A style drill', block: toBlock({ kind: 'drill', item: r.item, minutes, why: r.why, isNew: r.isNew }) });
  }
  // the weakest area not in this session's block type
  const areas = [];
  const ear = earPick(ctx, new Set()); if (ear && !EAR_TOOLS.includes(b.type)) areas.push({ m: ear.m, block: toBlock({ kind: 'ear', ear, minutes }), title: 'Ear: ' + E.SKILLS[ear.k].name });
  const tr = trainerPick(); if (tr && E.SKILLS[tr.k].tool !== b.type) areas.push({ m: tr.m, block: toBlock({ kind: 'trainer', trainer: tr, minutes }), title: E.SKILLS[tr.k].name });
  if (b.type !== 'gym' && autoGym()) areas.push({ m: E.mastery('tuplets'), block: toBlock({ kind: 'gym', minutes }), title: 'Rhythm gym' });
  if (b.type !== 'sightread' && E.SKILLS.reading) areas.push({ m: E.mastery('reading'), block: toBlock({ kind: 'reading', minutes }), title: 'Sight-reading' });
  if (b.type !== 'fretboard') areas.push({ m: E.mastery('fretboard'), block: toBlock({ kind: 'fret', minutes }), title: 'Fretboard notes' });
  areas.sort((a, c) => a.m - c.m).slice(0, 2).forEach(a => { a.block.reason = (a.block.reason || '') + ' Your weakest area right now (' + Math.round(a.m) + '% mastered).'; out.push(a); });
  return out.slice(0, 4);
}

/* Sessions in the day log (called when a session ends) */
export function logSession(s, minutes) {
  const d = today();
  const done = s.blocks.filter(b => b.done);
  const favs = done.map(b => b.fav).filter(Boolean);
  d.sessions.push(Object.assign({ start: s.started, end: Date.now(), minutes, types: done.map(b => b.type) }, favs.length ? { favs } : {}));
  E.touch();
}

/* One item's memory state (or null if never practised): for the Library's practice card */
export function itemState(id) { return cur().items[id] || null; }
export const dueInDays = (it, now = Date.now()) => (it ? (it.last + it.s * DAY - now) / DAY : 0);

/* What the item looks like for a prompt or a list */
export function describeItem(id) { const x = byId(id); return x ? x.name : id; }
export function stats() {
  const c = cur(), now = Date.now();
  const items = Object.entries(c.items).map(([id, it]) => ({ id, it, x: byId(id) })).filter(o => o.x);
  return {
    learned: items.length,
    due: items.filter(o => overdue(o.it, now) >= 0.9 && !ruledOut(o.id) && MOTOR.has(o.x.kind)).length,
    strong: items.filter(o => o.it.s >= 21).length,
    byKind: ['warm', 'arp', 'changes', 'tech', 'rhythm', 'tune', 'drill', 'piece', 'phrase', 'lesson'].filter(k => (k !== 'drill' || (D.DRILLS || []).length) && (k !== 'piece' || pieces().length)).map(k => ({ kind: k, name: KIND_NAME[k], n: items.filter(o => o.x.kind === k).length, total: catalog().filter(x => x.kind === k).length }))
  };
}
export function upcoming(n = 6) {
  const c = cur(), now = Date.now();
  return Object.entries(c.items).filter(([id]) => byId(id) && !ruledOut(id)).map(([id, it]) => ({ id, name: describeItem(id), dueIn: (it.last + it.s * DAY - now) / DAY, s: it.s }))
    .sort((a, b) => a.dueIn - b.dueIn).slice(0, n);
}
/* Everything the planner will treat as a due review at time t (the rule choose() uses), most overdue first */
export function dueAt(t = Date.now()) {
  const c = cur();
  return Object.entries(c.items).map(([id, it]) => ({ id, it, x: byId(id) })).filter(o => o.x && !ruledOut(o.id) && overdue(o.it, t) >= 0.9)
    .map(o => ({ id: o.id, name: o.x.name, kind: o.x.kind, kindName: KIND_NAME[o.x.kind], recall: recall(o.it, t), overdue: overdue(o.it, t) }))
    .sort((a, b) => b.overdue - a.overdue);
}

export default { alternatives, favourites, chooseFav, isFavItem, blockFor, migrate, PACE, prefs, setPrefs, catalog, pieces, itemState, dueInDays, review, previewDays, gradeFromScore, choose, allowedTier, context, planSession, trainerPick, warmDetails, arpDetails, changeDetails, logSession, describeItem, stats, upcoming, dueAt, recall, GRADE_LABEL, focusStyle };
