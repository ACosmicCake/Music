/* World Woodshed — practice session runner: timer, session bar, time-up chime, finish screen */
import A from '../audio.js';
import E from '../engine.js';
import { h, s as svg, ui, go, openTool, toast, view, renderTabs, teardown, hooks, TOOLS, remember, ROUTES } from './core.js';
import { setDone } from './dock.js';
import { paramsFor, blockTitle, describe, fmtClock, fmtMin, blockDef, kindOf } from '../routines.js';
import Cur from '../curriculum.js';
import Coach from '../rhythmcoach.js';
import { keyOfBlock } from '../rhythmmarks.js';
import { markBtns } from './rhythmmarks.js';
import D from '../data.js';
import { openSwap } from './swap.js';
import { takeNextUp } from './things.js';
import { applyOutside, creditMin, creditNote, plannedMin } from '../outside.js';
import Mic from '../listen.js';
import { keepAwake } from '../native.js';

let ticker = null, lastNow = 0, secAcc = 0, saveAcc = 0;
/* When a block's time is up it chimes and waits for Done · next, unless the player has turned on moving on by
   itself (settings.autoAdvance, one choice for every session). Even then it never cuts into a phrase: when the
   countdown ends while the mic hears you playing, or you are tapping, it waits until you have paused for this long. */
const PAUSE_MS = 2500;
let lastInput = 0, waitingForPause = false;
['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { lastInput = Date.now(); }, true));
const pill = h('button', { class: 'session-pill', hidden: true, onclick: () => runCurrent() });
{ const sync = document.getElementById('sync'); sync.parentNode.insertBefore(pill, sync); }

export const cur = () => { const s = E.session(); return s ? s.blocks[s.idx] || null : null; };
const inSessionTool = () => !!(ui.runner && ui.runner.opts && ui.runner.opts.session);
export const autoAdvanceOn = () => E.state.settings.autoAdvance === true;
export function autoAdvanceToggle() {
  return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: autoAdvanceOn() ? true : null, onchange: e => E.setSetting('autoAdvance', e.target.checked) }), 'Move on by itself when time is up');
}

export function startSession(src) {
  if (!src.blocks.length) { toast('Add a block first'); return; }
  if (E.session()) discardSession(); // a session put aside or still open goes into the journal first
  // what was added to "Next session only" goes in first (src/ui/things.js), but waits for the guitar on a session without one
  const first = src.away || src.rhythm ? [] : takeNextUp().map(b => Object.assign(b, { extra: true }));
  E.startSession(first.length ? Object.assign({}, src, { blocks: first.concat(src.blocks) }) : src);
  ensureTicker();
  runCurrent();
}
/* Practice done outside your routine since it was last looked at comes off its blocks (src/outside.js) */
function countOutside(s) {
  if (!s.routineId) return;
  const b = s.blocks[s.idx], was = b && b.done, day = E.dayKey();
  const took = applyOutside(s.blocks, E.outside(day), day);
  if (!took.length) return;
  if (!s.between) {
    if (!s.blocks.some(x => !x.done && !x.skipped)) s.idx = s.blocks.length;
    else if (b && b.done && !was) s.idx = nextIndex(s);
  }
  E.sessionChanged();
  const min = Math.round(took.reduce((a, x) => a + x.sec, 0) / 60), names = [...new Set(took.map(x => blockTitle(x.block)))];
  toast('Counted ' + fmtMin(min) + ' you already practised today: ' + names.slice(0, 2).join(', ') + (names.length > 2 ? ' and ' + (names.length - 2) + ' more' : ''));
}
/* A Smart rhythm block becomes what the trainer picks for its minutes, when you get to it (src/rhythmcoach.js) */
function openMix(s) {
  const b = s.blocks[s.idx]; if (!b || b.type !== 'rhythmtrain' || b.done || s.between) return;
  const got = Coach.plan(b.minutes, Object.assign({ used: s.blocks.map(keyOfBlock).filter(Boolean) }, s.away ? { noGuitar: true } : {})).blocks.map(x => Object.assign(x, { elapsed: 0, done: false, skipped: false }, b.extra ? { extra: true } : {}));
  if (!got.length) return; // everything marked Never: its page opens, where the marks are
  s.blocks.splice(s.idx, 1, ...got); E.sessionChanged();
}
export function runCurrent() {
  const s = E.session(); if (!s) { go('routine'); return; }
  openMix(s);
  countOutside(s);
  const b = s.blocks[s.idx];
  if (!b) { finishScreen(); return; }
  if (s.between) { betweenScreen(); return; }
  if (s.paused || s.parked) { s.paused = false; s.parked = null; E.sessionChanged(); }
  ensureTicker();
  // resolve 'auto' choices once, so coming back to a block opens the same exercise or tune
  if (!b.resolved) { b.params = paramsFor(b, new Set(s.blocks.map(x => x.cur).filter(Boolean))); b.resolved = true; E.touchSession(); }
  // a favourite game runs in a block of the type whose skill it practises (src/curriculum.js), with its own tool
  openTool(b.tool && TOOLS[b.tool] ? b.tool : blockDef(b.type).tool, { session: true, params: b.params, returnTab: 'routine' });
}
export function jump(i) {
  const s = E.session(); if (!s) return;
  s.idx = Math.max(0, Math.min(s.blocks.length - 1, i)); s.autoAt = null; s.between = null;
  E.sessionChanged(); runCurrent();
}
/* ---------- grading the block's item for the smart plan ---------- */
// Tools report what they measured (a test score, notes the mic heard, Clean presses) for the current item
hooks.signal = (curId, data) => {
  const b = cur();
  if (b && (b.cur === curId || b.key === curId)) { b.signals = Object.assign(b.signals || {}, data); E.touchSession(); }
};
// A warm-up whose player picks another scale or arpeggio (or key, pattern, position) says so, and the block follows:
// its title, the item its signals count for, the rating it asks for and the key and pattern logged are what was
// played, not what was planned. A scale the plan doesn't track (Hơi Bắc) is played without a rating; a raga with
// another scale's notes counts as that scale, as the planner counts it.
const FOLLOWS = { scalewarm: 'warm', arpwarm: 'arp', arpchanges: 'changes', phrases: 'phrase' };
hooks.follow = (type, ref, params) => {
  const b = cur(); if (!b || b.type !== type || b.rated || !FOLLOWS[type]) return;
  if (b.planned === undefined) { if (!b.cur) return; b.planned = b.cur; }
  if (type === 'scalewarm') { const sc = D.SCALES.find(x => x.id === ref); if (sc && sc.same) ref = sc.same; }
  const id = FOLLOWS[type] + ':' + ref;
  const tracked = Cur.catalog().some(x => x.id === id);
  if ((tracked ? id : null) !== b.cur) {
    b.cur = tracked ? id : null; b.signals = null;
    // the planner's reason was about the item it chose
    if (b.plannedReason === undefined) b.plannedReason = b.reason || '';
    b.reason = b.cur === b.planned ? b.plannedReason : 'Your choice instead of ' + Cur.describeItem(b.planned) + (b.cur ? '. Rate it at the end and it comes back on its own schedule.' : '. Not one the plan tracks, so there is nothing to rate.');
  }
  b.params = Object.assign({}, b.params, params);
  E.sessionChanged(); render();
};
function autoGrade(b) {
  const g = b.signals || {};
  if (typeof g.score === 'number') return Cur.gradeFromScore(g.score);
  if (typeof g.micAcc === 'number' && (g.micN || 0) >= 8) return Cur.gradeFromScore(g.micAcc);
  if (g.clean || g.notClean) return g.notClean >= 2 && g.notClean > (g.clean || 0) ? 'hard' : (g.clean || 0) >= 2 ? 'easy' : g.clean ? 'good' : 'hard';
  return null;
}
// a gym exercise of the rhythm trainer isn't an item of the plan: its record is the gym's own
const gymKey = b => (!b.cur && String(b.key || '').startsWith('gym:') ? b.key : null);
const rates = b => !!(b.cur || gymKey(b));
function applyGrade(b, grade, asked) {
  if (gymKey(b)) { if (asked) Coach.rateGym(b.key, grade); b.rated = grade; b.askRating = false; return; } // what it measured is recorded already
  const g = b.signals || {}, info = {};
  if ((b.type === 'scalewarm' || b.type === 'arpwarm') && b.params) {
    const base = g.bpm || b.params.bpm || 66;
    info.bpm = g.clean || g.notClean ? base : base + ({ easy: 4, good: 2, hard: -4, again: -8 }[grade] || 0);
    info.key = b.params.tonic ?? b.params.root; info.pattern = b.params.pattern;
  }
  if (b.type === 'arpchanges' && b.params) { info.bpm = (g.bpm || b.params.bpm || 60) + ({ easy: 4, good: 2, hard: -4, again: -8 }[grade] || 0); info.key = b.params.key; }
  Cur.review(b.cur, grade, info);
  b.rated = grade; b.askRating = false;
}

/* Done with a block (skip: leave it out). What it taught is graded from what the tools measured, or asked for on
   the screen between blocks, which also says when it comes back and what is next. auto: moving on by itself, so the
   screen is shown only when there is something to rate. */
export function next(skip, auto) {
  const s = E.session(); if (!s) return;
  const b = s.blocks[s.idx];
  if (!b || skip) { if (b) b.skipped = true; goOn(s); advance(); return; }
  if (rates(b) && !b.rated && (b.elapsed || 0) > 20000) {
    const g = autoGrade(b);
    if (g) applyGrade(b, g); else b.askRating = true;
  }
  b.done = true; s.autoAt = null;
  goOn(s);
  if (b.askRating || (!auto && nextIndex(s) < s.blocks.length)) { s.between = true; E.sessionChanged(); betweenScreen(); }
  else advance();
}
// a session that goes on until stopped always has a next block
function goOn(s) {
  if (!s.endless || nextIndex(s) < s.blocks.length) return;
  const b = Coach.nextOne(s.blocks.map(x => Object.assign({}, x, { key: keyOfBlock(x) })));
  if (b) s.blocks.push(Object.assign(b, { elapsed: 0, done: false, skipped: false }));
}
// the next block that isn't finished yet, or the end
function nextIndex(s) {
  let i = s.idx + 1;
  while (i < s.blocks.length && s.blocks[i].done) i++;
  if (i >= s.blocks.length) { const open = s.blocks.findIndex(x => !x.done && !x.skipped); i = open >= 0 && open !== s.idx ? open : s.blocks.length; }
  return i;
}
function advance() {
  const s = E.session(); if (!s) return;
  const b = s.blocks[s.idx];
  if (b) b.askRating = false;
  s.idx = nextIndex(s); s.autoAt = null; s.between = null;
  E.sessionChanged();
  if (s.idx >= s.blocks.length) finishScreen(); else runCurrent();
}

/* How a block of the rhythm trainer went, in a few words: what the app measured, and when it comes back */
function wentLine(b) {
  const x = Coach.resultOf(b), days = x.back ? Math.max(0, Math.round((x.back - Date.now()) / 86400000)) : null;
  return (x.score !== null ? ' ' + Math.round(x.score * 100) + '%.' : b.rated && b.rated !== 'skipped' ? ' ' + Cur.GRADE_LABEL[b.rated] + '.' : '') + (days === null ? '' : ' It comes back ' + inDays(days) + '.');
}
/* ---------- between blocks ---------- */
const inDays = d => (d <= 0 ? 'today' : d === 1 ? 'tomorrow' : 'in ' + d + ' days');
ROUTES.next = () => { const s = E.session(); if (s && s.between) betweenScreen(); else if (s) runCurrent(); else go('today'); };
export function betweenScreen() {
  const s = E.session(), b = cur(); if (!s || !b) { go('today'); return; }
  teardown(); ui.runner = { id: 'session-next', opts: { session: true } }; ui.tab = 'today'; remember('#next', betweenScreen); renderTabs();
  view.innerHTML = ''; window.scrollTo(0, 0);
  const n = s.blocks[nextIndex(s)];
  const done = s.blocks.filter(x => x.done).length;
  const what = b.cur ? Cur.describeItem(b.cur) : blockTitle(b), key = keyOfBlock(b);
  const top = h('div', { class: 'bt-top' }, h('span', { class: 'eyebrow', text: done + ' of ' + s.blocks.length + ' done' }));
  if (b.askRating) {
    const gk = gymKey(b), back = ok => E.previewBack('tuplets', gk.slice(4), ok), days = gk ? { again: back(false), hard: back(false), good: back(true), easy: back(true) } : Cur.previewDays(b.cur);
    top.append(h('h1', { text: 'How did ' + what + ' go?' }), h('p', { class: 'muted', text: 'Your answer sets when it comes back' + (n ? ', and takes you on.' : '.') }),
      h('div', { class: 'bt-rate' }, ['again', 'hard', 'good', 'easy'].map(g => h('button', { class: 'bt-grade rate-' + g, type: 'button', onclick: () => { if (b.askRating) applyGrade(b, g, true); advance(); } }, h('b', { text: Cur.GRADE_LABEL[g] }), h('span', { text: inDays(days[g]) })))));
  } else {
    const it = b.cur && Cur.itemState(b.cur), graded = b.rated && b.rated !== 'skipped' && it;
    top.append(h('h1', { text: what + ' is done.' }),
      graded ? h('p', { class: 'muted', text: 'Logged as ' + Cur.GRADE_LABEL[b.rated].toLowerCase() + ' from what the app measured. It comes back ' + inDays(Math.max(0, Math.round(Cur.dueInDays(it)))) + '.' })
        : h('p', { class: 'muted', text: fmtClock((b.elapsed || 0) / 1000) + ' played.' + (gymKey(b) ? wentLine(b) : '') }));
  }
  if (key) top.append(markBtns(key));
  view.append(h('div', { class: 'bt' }, top,
    n ? h('div', { class: 'card bt-next cat-' + blockDef(n.type).cat },
      h('span', { class: 'eyebrow', text: 'Next · ' + fmtMin(n.minutes) }), h('h2', { text: blockTitle(n) }), h('p', { class: 'small muted', text: describe(n) }),
      creditNote(n) ? h('p', { class: 'small', text: creditNote(n) + ' outside the routine today, so this is what is left.' }) : null,
      n.reason && n.smart !== false && n.reason !== describe(n) ? h('p', { class: 'small', text: n.reason }) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn brass bt-go', onclick: advance }, b.askRating ? '▶ Go on without rating' : '▶ Go on'),
        h('button', { class: 'btn ghost', onclick: () => swapNext(s, n) || openSwap({ block: n, used: s.blocks.map(x => x.cur).filter(Boolean), onPick: nb => { s.blocks[s.blocks.indexOf(n)] = Object.assign(nb, { elapsed: 0, done: false, skipped: false, resolved: false, minutes: n.minutes, credit: n.credit }); E.sessionChanged(); betweenScreen(); } }) }, '⇄ Swap'))) : null,
    n ? h('button', { class: 'btn ghost bt-stop', onclick: finishEarly }, s.endless ? 'Finish here' : 'Finish here, keep the rest for later') : h('button', { class: 'btn ghost bt-stop', onclick: advance }, 'Finish without rating')));
  render();
}
// the trainer's own swap: another pick, straight away
const fresh = b => Object.assign(b, { elapsed: 0, done: false, skipped: false, resolved: false });
const otherFor = (s, b) => (s.rhythm && b.key ? Coach.another(s.blocks, b) : null);
function swapNext(s, n) {
  const nb = otherFor(s, n); if (!nb) return false;
  s.blocks[s.blocks.indexOf(n)] = fresh(nb); E.sessionChanged(); betweenScreen(); return true;
}
/* Replace the current block: the time already spent stays on the old one, the rest goes to the new one */
export function swapCurrent(nb) {
  const s = E.session(); if (!s) return;
  const b = s.blocks[s.idx]; if (!b) return;
  const spentMin = (b.elapsed || 0) / 60000;
  Object.assign(nb, { elapsed: 0, done: false, skipped: false, resolved: false });
  nb.minutes = Math.max(2, Math.round(b.minutes - spentMin));
  if (b.credit) { nb.credit = b.credit; delete b.credit; } // what it already counted goes with the time left
  if (spentMin < 1) s.blocks[s.idx] = nb;
  else { b.skipped = true; b.swapped = true; b.minutes = Math.max(1, Math.round(spentMin)); s.blocks.splice(s.idx + 1, 0, nb); s.idx++; }
  s.autoAt = null;
  E.sessionChanged();
  runCurrent();
}
export function swapPrompt() {
  const s = E.session(), b = cur(); if (!s || !b) return;
  const nb = otherFor(s, b);
  if (nb) swapCurrent(nb); else openSwap({ block: b, used: s.blocks.map(x => x.cur).filter(Boolean), onPick: swapCurrent });
}
export function togglePause() {
  const s = E.session(); if (!s) return;
  s.paused = !s.paused; s.autoAt = null;
  E.sessionChanged(); updateWake(); render();
}
export function addMinutes(n) {
  const b = cur(); if (!b) return;
  b.minutes = Math.max(1, b.minutes + n);
  if (b.elapsed < b.minutes * 60000) b.timeUp = false;
  const s = E.session(); s.autoAt = null;
  E.sessionChanged(); render();
}
/* Finish for now: put the session aside to pick up later, from Today or the Routine tab. Time already counts as
   practice (tick adds it every few seconds); this adds the last few seconds and grades the current block's item
   from what the tools measured (never asks). The session stays paused and parked (s.parked) on this device, kept
   for PARK_DAYS, until Resume carries on from the same block or End it closes it into the journal. */
export const PARK_DAYS = 7;
export function finishEarly() {
  const s = E.session(); if (!s) return;
  // on the last block's rating there is nothing left to keep for later: finish
  if (s.between && nextIndex(s) >= s.blocks.length) { advance(); return; }
  const b = cur();
  if (b && secAcc >= 1000) { addBlockTime(s, b); secAcc = 0; }
  if (b && rates(b) && !b.rated && (b.elapsed || 0) > 20000) { const g = autoGrade(b); if (g) applyGrade(b, g); }
  // one that goes on until stopped has nothing to keep for later: this is its end
  if (s.endless) {
    if (b && !b.done) { if ((b.elapsed || 0) > 20000) b.done = true; else b.skipped = true; }
    s.blocks = s.blocks.filter(x => x.done || x.skipped); s.idx = s.blocks.length; s.between = null; s.autoAt = null;
    E.sessionChanged(); finishScreen(); return;
  }
  // finished between two blocks: pick up at the next one
  if (s.between && nextIndex(s) < s.blocks.length) s.idx = nextIndex(s);
  if (b) b.askRating = false;
  s.between = null; s.autoAt = null; s.paused = true; s.parked = Date.now();
  E.sessionChanged(); updateWake();
  toast('Session saved for later. Pick it up from Practice.');
  go('today');
}
export function stay() { const s = E.session(); if (s) { s.autoAt = null; render(); } }

/* ---------- ticker ---------- */
// a smart or On the go session is practice outside your own routines, so it counts for them too
function addBlockTime(s, b) { const skill = blockDef(b.type).skill; E.addTime(Math.round(secAcc / 1000), skill, s.routineId ? null : kindOf(b.type, skill)); }
function ensureTicker() {
  if (ticker || !E.session()) return;
  lastNow = Date.now();
  ticker = setInterval(tick, 500);
  updateWake();
}
function tick() {
  const s = E.session();
  if (!s) { clearInterval(ticker); ticker = null; updateWake(); render(); return; }
  const now = Date.now();
  const dt = Math.min(now - lastNow, 15 * 60000); // a sleeping device shouldn't add hours
  lastNow = now;
  const b = s.blocks[s.idx];
  if (!s.paused && !s.between && b) {
    b.elapsed = (b.elapsed || 0) + dt;
    secAcc += dt; saveAcc += dt;
    if (secAcc >= 5000) { addBlockTime(s, b); secAcc = 0; }
    if (saveAcc >= 10000) { E.touchSession(); saveAcc = 0; }
    if (!b.timeUp && b.elapsed >= b.minutes * 60000) timeUp(s, b);
  }
  if (s.autoAt && !autoAdvanceOn()) s.autoAt = null; // turned off during the countdown
  if (s.autoAt && now >= s.autoAt) {
    waitingForPause = now - Math.max(Mic.lastHeard, lastInput) < PAUSE_MS || !!document.querySelector('.sheet-back'); // or a sheet about this block is open
    if (waitingForPause) s.autoAt = now + 500;
    else { s.autoAt = null; if (inSessionTool()) next(false, true); }
  }
  render();
}
function timeUp(s, b) {
  b.timeUp = true;
  try {
    A.ensure();
    const t = A.now() + 0.05;
    [76, 81, 88].forEach((m, i) => A.note(m, t + i * 0.16, 0.5, 1.4));
  } catch (e) { /* audio unavailable */ }
  try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) { /* ignore */ }
  const nxt = s.blocks[nextIndex(s)];
  if (autoAdvanceOn() && inSessionTool() && nxt) { s.autoAt = Date.now() + 10000; waitingForPause = false; }
  E.touchSession();
}

/* Keep the screen on while a session runs (you're holding a guitar, not the phone) */
function updateWake() {
  return keepAwake(!!(E.session() && !E.session().paused), 'session');
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastNow = lastNow || Date.now(); } updateWake(); });

/* ---------- in a session's block: one line at the top, and the way on in the dock ---------- */
hooks.afterNav = () => render();
const clock = h('button', { class: 'sl-clock mono', type: 'button', onclick: () => togglePause() });
const ribbon = h('div', { class: 'sl-ribbon', 'aria-hidden': 'true' });
const what = h('button', { class: 'sl-what', type: 'button', 'aria-haspopup': 'dialog', title: 'This session', onclick: () => planSheet() });
const line = h('div', { class: 'sessline', hidden: true },
  h('div', { class: 'sess-row' },
    h('button', { class: 'gear sl-x', type: 'button', 'aria-label': 'Finish for now', title: 'Finish for now: pick the session up later', onclick: () => finishEarly() }, '✕'),
    what, clock,
    h('button', { class: 'gear sl-stand', type: 'button', 'aria-label': 'The stand: tuner, click, drone, Name it, recorder', title: 'The stand', onclick: () => document.getElementById('stand-btn').click() },
      svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M4 4h16l-2 9H6z' }), svg('path', { d: 'M12 13v8M8 21h8' }))),
    h('button', { class: 'gear sl-more', type: 'button', 'aria-label': 'More', onclick: () => hooks.miniMenu() }, '•••')),
  ribbon);
document.querySelector('.topbar').prepend(line);

const leftOf = b => b.minutes * 60 - (b.elapsed || 0) / 1000;
const clockText = left => (left >= 0 ? fmtClock(left) : '+' + fmtClock(-left));
let lineSig = '', doneSig = '';
function paintLine(s, b) {
  const on = !!(s && b && inSessionTool());
  document.body.classList.toggle('in-session', on);
  line.hidden = !on;
  if (!on) { if (doneSig) { doneSig = ''; setDone(null); } lineSig = ''; return; }
  const sig = [s.idx, s.paused, s.between, b.timeUp, blockTitle(b), s.blocks.map(x => x.minutes + (x.done ? 'd' : '')).join()].join('|');
  if (sig !== lineSig) {
    lineSig = sig;
    line.className = 'sessline cat-' + blockDef(b.type).cat + (s.paused ? ' paused' : '') + (b.timeUp ? ' over' : '');
    what.replaceChildren(h('b', { text: s.between ? 'Between blocks' : blockTitle(b) }), h('span', { text: (s.idx + 1) + ' of ' + s.blocks.length }));
    clock.hidden = !!s.between;
    clock.setAttribute('aria-label', s.paused ? 'Paused. Resume the timer' : 'Time left. Pause the timer');
    ribbon.replaceChildren(...s.blocks.map((x, i) => h('i', { class: 'cat-' + blockDef(x.type).cat + (x.done ? ' done' : x.skipped ? ' skipped' : ''), style: { flexGrow: x.minutes } }, i === s.idx && !x.done ? h('b') : null)));
  }
  clock.textContent = (s.paused ? '❚❚ ' : '') + clockText(leftOf(b));
  const fill = ribbon.querySelector('b');
  if (fill) fill.style.width = Math.min(100, 100 * (b.elapsed || 0) / (b.minutes * 60000)) + '%';
  // the dock's row: on to the next block. Between blocks the screen itself has the way on
  if (s.between) { if (doneSig !== '-') { doneSig = '-'; setDone(null); } return; }
  const n = s.blocks[nextIndex(s)];
  const wait = s.autoAt ? (waitingForPause ? ', when you pause' : ', in ' + Math.max(0, Math.ceil((s.autoAt - Date.now()) / 1000)) + ' s') : '';
  const words = (b.timeUp ? (s.autoAt ? 'Next' : 'Time’s up') : 'Done') + (n ? (s.autoAt ? ': ' : '. Next: ') + blockTitle(n) : '. Finish') + wait;
  const dsig = words + !!s.autoAt + b.timeUp;
  if (dsig === doneSig) return;
  doneSig = dsig;
  setDone([
    b.timeUp ? (s.autoAt ? h('button', { class: 'btn', type: 'button', onclick: stay }, 'Stay') : h('button', { class: 'btn', type: 'button', onclick: () => addMinutes(5) }, '+5 min')) : null,
    h('button', { class: 'btn dk-next ' + (b.timeUp ? 'brass' : 'ghost'), type: 'button', onclick: () => next(false) }, words)].filter(Boolean));
}

/* The session in a sheet, from its line: what is in it, and what you may do with the block you are on */
export function planSheet() {
  const s = E.session(), b = cur(); if (!s || !b) return;
  const close = () => { back.remove(); document.removeEventListener('keydown', esc, true); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  const act = (label, fn, cls = '') => h('button', { class: 'btn small ' + cls, type: 'button', onclick: () => { close(); fn(); } }, label);
  const why = b.reason && b.smart !== false && b.reason !== describe(b) ? b.reason : '';
  const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'This session' },
      h('div', { class: 'spread' }, h('h2', { text: s.name }), h('button', { class: 'btn small ghost', type: 'button', 'data-back-close': '', onclick: close }, 'Close')),
      s.between ? null : h('div', { class: 'ps-now' }, h('b', { text: blockTitle(b) }), h('p', { class: 'small muted', text: describe(b) }), creditNote(b) ? h('p', { class: 'small', text: creditNote(b) + ' outside the routine' }) : null, why ? h('p', { class: 'small', text: why }) : null,
        h('div', { class: 'row' }, act(s.paused ? '▶ Resume the timer' : '❚❚ Pause the timer', togglePause), act('+1 min', () => addMinutes(1)), act('+5 min', () => addMinutes(5)), act('⇄ Swap', swapPrompt), act('Skip', () => next(true))),
        keyOfBlock(b) ? markBtns(keyOfBlock(b), v => { if (v < 0) { close(); next(true); } }) : null),
      h('div', { class: 'ps-list' }, s.blocks.map((x, i) => h('button', { class: 'ps-block cat-' + blockDef(x.type).cat + (x.done ? ' done' : ''), type: 'button', 'aria-current': i === s.idx ? 'step' : null, onclick: () => { close(); jump(i); } },
        h('span', { class: 'dot' }), h('span', {}, h('b', { text: blockTitle(x) }), h('span', { class: 'small muted', text: [creditNote(x), describe(x)].filter(Boolean).join(' · ') })), h('span', { class: 'mono small', text: x.done ? '✓' : x.skipped ? 'skipped' : fmtMin(x.minutes) })))),
      h('div', { class: 'row' }, autoAdvanceToggle()),
      h('div', { class: 'row' }, act(s.endless ? 'Finish' : 'Finish for now', finishEarly), s.rhythm ? act('What to train', () => openTool('rhythmtrain', { params: { what: 1 }, returnTab: 'skills' }), 'ghost') : act('Edit the routine', () => go('routine'), 'ghost'))));
  document.addEventListener('keydown', esc, true);
  document.body.append(back);
  back.querySelector('button').focus({ preventScroll: true });
}
function render() {
  const s = E.session(), b = cur();
  paintLine(s, b);
  pill.hidden = !s || !b || !!s.parked || inSessionTool() || (ui.runner && ui.runner.id === 'session-end');
  if (!pill.hidden) {
    const left = b.minutes * 60 - b.elapsed / 1000;
    pill.className = 'session-pill cat-' + blockDef(b.type).cat + (s.paused ? ' paused' : '');
    // a long name is cut, never the time
    pill.replaceChildren(h('span', { text: s.paused ? '❚❚' : '●' }), h('span', { class: 'sp-name', text: blockTitle(b) }), h('span', { text: clockText(left) }));
    pill.setAttribute('aria-label', 'Back to your session: ' + blockTitle(b) + ', ' + clockText(left));
    pill.title = 'Back to your session';
  }
  if (typeof hooks.onSessionTick === 'function') hooks.onSessionTick();
}

/* ---------- finish ---------- */
const went = b => { const t = b.key && b.done ? wentLine(b).trim() : ''; return t ? h('span', { class: 'small muted endwent', text: t }) : null; };
/* The one thing to work on next, from a rhythm session: its lowest score */
function focusCard(s) {
  const xs = s.rhythm ? s.blocks.filter(b => b.key && b.done).map(b => ({ b, r: Coach.resultOf(b) })).filter(o => o.r.score !== null).sort((x, y) => x.r.score - y.r.score) : [];
  if (!xs.length) return null;
  const { b, r } = xs[0], pc = Math.round(r.score * 100) + '%';
  return h('div', { class: 'card' }, h('h3', { text: 'Work on next' }), h('p', { text: r.score >= 0.85 ? 'Everything you were scored on went well. ' + blockTitle(b) + ' was the closest call, at ' + pc + '.' : blockTitle(b) + ', ' + pc + '. ' + (r.score < 0.5 ? 'Take it slower next time, and let the app play along until you have it.' : 'Nearly there: the same tempo once more, then up.') }));
}
ROUTES.finish = () => finishScreen();
export function finishScreen() {
  const s = E.session(); if (!s) { go('today'); return; }
  teardown(); ui.runner = { id: 'session-end', opts: {} }; ui.tab = 'today'; remember('#finish', finishScreen); renderTabs();
  view.innerHTML = ''; window.scrollTo(0, 0);
  const sec = s.blocks.reduce((a, b) => a + (b.elapsed || 0), 0) / 1000;
  const done = s.blocks.filter(b => b.done).length;
  const before = s.blocks.reduce((a, b) => a + (b.done ? creditMin(b) : 0), 0); // counted from outside the routine
  const early = s.blocks.some(b => !b.done && !b.skipped);
  const nothing = !done && sec < 60; // every block skipped, or closed at once
  const note = h('textarea', { rows: 4, id: 'journal-note', placeholder: 'What went well? What to fix next time? Tempos reached, songs learned…' });
  // leaving this screen any other way than Back to the session saves the session as it is, with the note typed,
  // rather than leaving it half open until it times out hours later
  let saved = false;
  const save = () => { if (saved || E.session() !== s) return; saved = true; Cur.logSession(s, sec / 60); E.endSession(note.value); updateWake(); };
  ui.cleanup = () => save();
  render();
  view.append(
    h('div', { class: 'hero done-hero' },
      h('span', { class: 'eyebrow', text: nothing ? 'Session closed' : early ? 'Finished early' : 'Session complete' }),
      h('h1', { text: nothing ? 'Nothing played this time.' : 'Nice work.' }),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', { class: 'mono', text: fmtMin(sec / 60 + before) }), h('span', { text: 'practised' + (before ? ', ' + before + ' before' : '') })),
        h('div', { class: 'stat' }, h('b', { class: 'mono', text: done + '/' + s.blocks.length }), h('span', { text: 'blocks done' })),
        h('div', { class: 'stat' }, h('b', { class: 'mono', text: E.streak() }), h('span', { text: 'day streak' })),
        h('div', { class: 'stat' }, h('b', { class: 'mono', text: fmtMin(plannedMin(s.blocks)) }), h('span', { text: 'planned' })))),
    h('div', { class: 'card' },
      h('h3', { text: 'What you did' }),
      h('div', { class: 'stack' }, s.blocks.map(b => h('div', { class: 'endrow cat-' + blockDef(b.type).cat },
        h('span', { class: 'dot' }), h('span', { text: blockTitle(b) }),
        h('span', { class: 'mono small muted', text: b.done ? (creditMin(b) ? (b.elapsed >= 1000 ? fmtClock(b.elapsed / 1000) + ' + ' : '') + fmtMin(creditMin(b)) + ' before' : fmtClock(b.elapsed / 1000)) : b.skipped ? 'skipped' : (b.elapsed || 0) >= 1000 ? fmtClock(b.elapsed / 1000) + ' of ' + fmtClock(b.minutes * 60) : 'not done' }),
        went(b))))),
    focusCard(s) || '',
    h('div', { class: 'card' },
      h('label', { class: 'stack', for: 'journal-note' }, h('h3', { text: 'Practice journal' }), h('span', { class: 'small muted', text: 'A line or two for future you. It shows on your Progress page.' })), note,
      h('div', { class: 'row' },
        h('button', { class: 'btn brass', onclick: () => { save(); toast('Session saved'); go('today'); } }, 'Save & finish'),
        h('button', { class: 'btn ghost', onclick: () => { saved = true; const st = E.session(); const i = st.blocks.findIndex(b => !b.done); jump(i >= 0 ? i : 0); } }, 'Back to the session'))));
}

export function discardSession() {
  const s = E.session();
  if (s) { const sec = s.blocks.reduce((a, b) => a + (b.elapsed || 0), 0) / 1000; if (sec > 120) Cur.logSession(s, sec / 60); }
  E.endSession(''); updateWake(); render();
}

/* After a reload (call after E.init): a session the app was closed in the middle of comes back paused, so it
   doesn't count time or take over until you resume it; one left untouched for hours is closed into the journal. */
const IDLE_PAUSE = 15 * 60000, IDLE_END = 3 * 3600000;
export function bootSession() {
  const s = E.state.session;
  if (s) {
    const idle = Date.now() - (s.lastTick || s.started || 0);
    // the app was closed on the finish screen: save it now (a reload of that screen shows it again)
    if ((s.idx >= s.blocks.length && location.hash !== '#finish') || idle > (s.parked ? PARK_DAYS * 86400000 : IDLE_END)) discardSession();
    else if (idle > IDLE_PAUSE && !s.paused) { s.paused = true; s.autoAt = null; E.sessionChanged(); }
  }
  if (E.session()) ensureTicker();
  render();
}
E.onChange(() => { if (E.session()) ensureTicker(); render(); });
export { render as renderSession };
