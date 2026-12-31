/* World Woodshed — UI core: DOM helpers, tabs and routing, tool runner, quiz, fretboard */
import { fitScreen } from './fit.js';
import { place } from '../places.js';
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { tapper } from '../taptempo.js';
import { relatedFor } from '../related.js';
import { favStar } from './favs.js';
import { thing } from '../things.js';
import { kindOf } from '../routines.js';
import { addBtn, toolThing, turnsUpStrip } from './things.js';

export const PAGES = {};
// filled in by other modules (session.js) to avoid import cycles
export const hooks = { dock: null, clearDock: null, closeStand: null, onSessionTick: null, afterNav: null, signal: null, openLesson: null, trainTools: null, onMini: null, stopPlaying: null, onScreen: [] };

export const view = document.getElementById('view');
const tabsEl = document.getElementById('tabs');
export const syncEl = document.getElementById('sync');
/* the save state in the top bar: one short word, which fits beside the name on a phone ("Saved on this de…"
   was cut off at 390 px), with the whole note on hover and for screen readers */
export function paintSync() {
  const note = E.storageNote();
  syncEl.textContent = /synced/i.test(note) ? 'Synced' : /saved/i.test(note) ? 'Saved' : note;
  syncEl.title = note;
  syncEl.classList.toggle('warn', !/synced|saved/i.test(note));
  syncEl.setAttribute('aria-label', note);
}

/* ---------- tiny DOM helpers ---------- */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat(Infinity).forEach(c => { if (c === null || c === undefined || c === false) return; el.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return el;
}
const svgNS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(svgNS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) { if (v !== null && v !== undefined) el.setAttribute(k, v); }
  kids.flat().forEach(c => { if (c !== null && c !== undefined) el.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return el;
}
export const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const choice = arr => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pc = m => ((Math.round(m) % 12) + 12) % 12;
export const noteName = m => D.NOTE_NAMES[pc(m)];
/* A short message over the page, one at a time (the next takes its place), up long enough to read.
   act: [label, fn], a button in it such as Undo, which keeps it up for 7 s */
let toastNow = null;
/* a question asked on the page itself (Delete …? Keep it): brought into view, clear of the tabs, and asked once */
export function askHere(box, c, after = box.lastElementChild) {
  const was = box.querySelector(':scope > .confirm'); if (after && after !== was) after.after(c); else box.append(c);
  if (was) was.remove(); c.scrollIntoView({ block: 'nearest' });
}
export function toast(msg, act) {
  if (toastNow) toastNow.remove();
  const t = toastNow = h('div', { class: 'toast' + (act ? ' has-act' : ''), role: 'status' }, h('span', { text: msg }), act ? h('button', { type: 'button', onclick: () => { t.remove(); act[1](); } }, act[0]) : null);
  document.body.append(t);
  setTimeout(() => t.remove(), act ? 7000 : Math.min(7000, Math.max(2200, 900 + String(msg).length * 55)));
}
/* ---------- when something breaks ----------
   A failure while drawing a page or a tool should never leave a blank screen with no way out: it is logged,
   said briefly, and the view offers the way back (or a reload, when Today itself failed). */
export function failure(el, e, what) {
  console.error(e);
  toast(what + ' could not open');
  const home = ui.tab === 'today' && !ui.runner
    ? h('button', { class: 'btn brass', onclick: () => location.reload() }, 'Reload the app')
    : h('button', { class: 'btn brass', onclick: () => go('today') }, 'Back to Practice');
  const card = h('div', { class: 'card', role: 'alert' },
    h('h2', { text: 'Something went wrong' }),
    h('p', { class: 'small muted', text: what + ' hit an error and could not be shown' + (e && e.message ? ' (' + e.message + ').' : '.') }),
    h('div', { class: 'row' }, home));
  el.append(card);
  home.focus();
}
/* Errors nothing else caught (an event handler, a timer, a promise): one short note, at most every few
   seconds, so a repeating error can't flood the screen. The error still reaches the console as usual. */
export function watchErrors() {
  let last = 0;
  const note = msg => {
    const now = Date.now();
    if (now - last < 8000) return;
    last = now;
    toast('Something went wrong' + (msg ? ': ' + String(msg).slice(0, 80) : '') + '. If a screen looks stuck, go back to Practice.');
  };
  window.addEventListener('error', e => {
    if (/ResizeObserver loop/.test(e.message || '')) return; // harmless browser notice, not an app error
    note(e.error && e.error.message || e.message);
  });
  window.addEventListener('unhandledrejection', e => note(e.reason && e.reason.message || e.reason));
}
/* Tap tempo: a button to tap on the beat a few times; onBpm gets the tempo from the second tap on. It reacts on
   pointerdown, not click, so the time is the moment the finger lands. Keyboard: Enter or Space on it. */
export function tapButton(onBpm, o = {}) {
  const tp = tapper(o);
  const b = h('button', { class: 'btn small tap-btn', type: 'button', title: 'Tap on the beat a few times to set the tempo', 'aria-label': 'Tap tempo' }, o.label || 'Tap');
  const hit = () => { const bpm = tp.tap(performance.now()); b.classList.remove('tapped'); void b.offsetWidth; b.classList.add('tapped'); if (bpm) onBpm(bpm); };
  b.addEventListener('pointerdown', e => { if (e.button === 0 || e.pointerType !== 'mouse') hit(); });
  b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); hit(); } });
  return b;
}
/* A screen with no mouse: keyboard hints are left out there */
export const onTouch = () => !!window.matchMedia && window.matchMedia('(hover: none)').matches;
/* A window over the page (a sheet, the search, a score): the keys are for it, not for the tool underneath */
export const covered = () => !!document.querySelector('.sheet-back, .lib-viewer');
/* A tempo you can also type: a tap on box puts a number field in the place of shown (the element with the number,
   which stays the tool's own); Enter or leaving the field sets it, Esc leaves it as it was. set(v) gets the number. */
export function typeNumber(box, shown, set, o = {}) {
  let field = null;
  const now = () => parseFloat(shown.textContent) || 0;
  const open = () => {
    if (field || (o.when && !o.when())) return;
    const was = now();
    field = h('input', { class: 'type-num', type: 'number', inputmode: 'numeric', step: 1, value: was || '', 'aria-label': o.label || 'Tempo' });
    const f = field, done = keep => {
      if (field !== f) return;
      field = null; const v = Math.round(+f.value);
      const here = f.isConnected; f.remove(); shown.hidden = false;
      if (keep && here && v > 0 && v !== now()) set(v, now());
    };
    f.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation(); done(e.key === 'Enter'); box.focus({ preventScroll: true });
    });
    f.addEventListener('blur', () => done(true));
    f.addEventListener('click', e => e.stopPropagation());
    shown.hidden = true; shown.before(f); f.focus({ preventScroll: true }); f.select();
  };
  box.classList.add('type-box');
  box.setAttribute('role', 'button'); box.tabIndex = 0; box.title = 'Type a tempo';
  box.addEventListener('click', open);
  box.addEventListener('keydown', e => { if (e.target === box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } });
}
export function bar(pct, cls) { return h('div', { class: 'bar ' + (cls || '') }, h('i', { style: { width: Math.max(0, Math.min(100, pct)) + '%' } })); }
export function regionName(id) { const r = D.REGIONS.find(x => x.id === id); return r ? r.name : id; }

/* ---------- tabs & routing ---------- */
export const ICONS = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/></svg>',
  routine: '<svg viewBox="0 0 24 24"><path d="M4 6h10M4 12h16M4 18h7"/><circle cx="18" cy="6" r="2"/><circle cx="15" cy="18" r="2"/></svg>',
  skills: '<svg viewBox="0 0 24 24"><path d="M5 20v-9M12 20V4M19 20v-6"/></svg>',
  world: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  ear: '<svg viewBox="0 0 24 24"><path d="M7 15c0-6 2-10 6-10s5 3 5 6-3 4-3 6-1 4-3 4-2-1-2-2"/><path d="M11 11a2 2 0 1 1 4 0"/></svg>',
  rhythm: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="8" rx="8" ry="3"/><path d="M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8"/><path d="M15 3l3-1M9 3L6 2"/></svg>'
};
// Practice (id today) holds the planner, your session and what to do next; your routines and Progress are pages under it
// (Songs, id library, is put second by src/ui/library.js); Skills and World took over from Train and Learn
export const TABS = [['today', 'Practice'], ['skills', 'Skills'], ['world', 'World']];
export const ui = { tab: 'today', cleanup: null, runner: null, plan: null, section: {} };

/* ---------- history: every screen has its own address, so Back steps back one screen ----------
   Each page, tool and sub-page calls remember(hash, restore) as it draws. A new screen is a new history entry;
   drawing the same address again (a redraw), switching sections of one tab, or one tab page to another,
   replaces it, so the tab bar doesn't pile up entries. Browser Back, the Android back button and the in-app
   ← Back all go through history. An entry this page load didn't make (after a reload) opens by its address
   through ROUTES. */
export const ROUTES = {}; // first part of the address → fn(rest, hash): draws that screen, or returns false
const navStack = [];
let navIdx = (history.state && typeof history.state.ww === 'number') ? history.state.ww : 0, restoring = false, replacing = false;
// the app draws its pages itself, so it also puts the scroll back itself (popstate below)
try { history.scrollRestoration = 'manual'; } catch (e) { /* old browser */ }
const tabPage = hash => TABS.some(t => '#' + t[0] === hash);
export function remember(hash, restore) {
  const cur = navStack[navIdx], st = history.state;
  const fresh = !(st && typeof st.ww === 'number'); // an entry the browser made itself: a typed or followed link
  const same = !!cur && (cur.hash === hash || (tabPage(cur.hash) && tabPage(hash)));
  let push = false, prev = st && st.prev; // prev: the address of the screen before this one, kept across a reload
  if (!restoring && !replacing && navStack.length) {
    if (fresh || !same) { if (cur) { cur.y = window.scrollY; prev = cur.hash; } navIdx++; navStack.length = navIdx; push = !fresh; }
  }
  navStack[navIdx] = { hash, restore };
  try { history[push ? 'pushState' : 'replaceState']({ ww: navIdx, hash, prev }, '', hash); } catch (e) { /* ignore */ }
  const still = replacing || (!!cur && cur.hash === hash && !restoring); // the same screen drawn again
  hooks.onScreen.forEach(fn => fn(ui.runner && ui.runner.id, still));
}
/* The same, but the new screen takes the place of the one on show (its key changed, a draft became a tune) */
function replaceScreen(draw) { const was = replacing; replacing = true; try { draw(); } finally { replacing = was; } }
/* A way up, such as ← Library or ← All drills: one step back when that is the screen we came from, otherwise it takes
   this screen's place, so Back never returns to the page just left. isUp(hash) says whether a screen is that one. */
export function up(isUp, draw) {
  const prev = history.state && history.state.prev;
  if (navIdx > 0 && prev && isUp(prev)) goBack(); else replaceScreen(draw);
}
export function upTab(tab, section) {
  up(p => p === '#' + tab + (section ? '/' + section : ''), () => go(tab, section));
}
export const canGoBack = () => navIdx > 0;
/* What Back closes first: a sheet, a score or a full-screen view over the page, the last one opened (their close buttons
   are marked data-back-close). The stand beside the page is not over it, so Back passes it by. */
export function topView() {
  const over = [...document.querySelectorAll('[data-back-close]')].filter(x => !(document.body.classList.contains('stand-docked') && x.closest('.st-panel')));
  return over.pop() || null;
}
let byApp = false, holding = false; // a step back the app takes itself; coming forward again after Back closed a view
export function goBack() { byApp = true; history.back(); }
/* the in-app ← Back: one screen back, or to fallback when this is the first screen of the visit */
export function back(fallback) {
  if (navIdx > 0) goBack(); else if (fallback) fallback(); else go('today');
}
export function openRoute(hash) {
  const raw = (hash || '').replace(/^#/, ''), [head, ...rest] = raw.split('/');
  try {
    if (ROUTES[head] && ROUTES[head](rest.map(decodeURIComponent), '#' + raw) !== false) return true;
  } catch (e) { console.error(e); }
  if (TABS.some(t => t[0] === place(head)[0])) { go(head, rest[0] || undefined); return true; }
  return false;
}
ROUTES.tool = ([id, ...rest]) => { if (!TOOLS[id]) return false; openTool(id, { returnTab: TOOLS[id].tab, params: itemParams(TOOLS[id], rest) }); };
ROUTES.routine = () => { go('routine'); };
/* A tool that opens one thing at a time (a tune, a drill, a scale) names the params that say which in def.item, and
   that thing has its own address: #tool/repertoire/<tune>. */
function itemParams(t, parts) {
  const p = {};
  (t.item || []).forEach((k, i) => { if (parts[i]) p[k] = k === 'tonic' ? +parts[i] : parts[i]; });
  return p;
}
function toolHash(t, p) {
  const parts = [];
  for (const k of t.item || []) { if (!p || p[k] === undefined || p[k] === null || p[k] === '') break; parts.push(encodeURIComponent(p[k])); }
  return ['#tool/' + t.id, ...parts].join('/');
}
window.addEventListener('popstate', e => {
  const st = e.state;
  if (!st || typeof st.ww !== 'number') return; // a typed link: the hashchange listener in main.js opens it
  const own = byApp; byApp = false;
  if (holding) { holding = false; if (st.ww === navIdx) return; }
  // the browser's Back (a swipe, on a phone) with a view open closes the view and stays on this screen
  const over = !own && st.ww < navIdx && topView();
  if (over) { holding = true; history.go(navIdx - st.ww); over.click(); return; }
  // a sheet open over the screen we leave goes with it
  document.querySelectorAll('.sheet-back').forEach(b => { const x = b.matches('[data-back-close]') ? b : b.querySelector('[data-back-close]'); if (x) x.click(); });
  if (navStack[navIdx]) navStack[navIdx].y = window.scrollY;
  navIdx = st.ww;
  restoring = true;
  try {
    const entry = navStack[navIdx];
    if (entry && entry.hash === st.hash) entry.restore();
    else if (!openRoute(st.hash || location.hash)) go('today');
    // back to where you were on a long list, once it has its height
    if (entry && entry.y) { const y = entry.y, at = navStack[navIdx]; nextFrame(() => { if (navStack[navIdx] === at) window.scrollTo(0, y); }); }
  } finally { restoring = false; }
});

/* Compact layout for small phones (e.g. 3-inch screens): automatic below 380 x 640 CSS px, or chosen in
   Settings → Display. Text size is separate. Both are per device. */
/* The mini layout (src/ui/mini.js) is the compact one on a 3-inch screen such as the Jelly Star's (240 px wide, or
   turned on its side): one slim bar, what you play from, and the rest behind •••. Choosing Compact in Settings asks for it
   on any phone. The keyboard opening must not turn a bigger phone into one, so a short screen counts only while it is narrow too. */
export const isMini = () => document.documentElement.classList.contains('mini');
export function isCompact() { return document.documentElement.classList.contains('compact'); }
export function applyDisplay() {
  const st = E.state.settings || {}, mode = st.display || 'auto';
  const { z, w, tall } = fitScreen(mode !== 'roomy'); // a 3-inch screen is laid out 240 px across and scaled up
  const small = w <= 380 || tall <= 640;
  document.documentElement.classList.toggle('compact', mode === 'compact' || (mode === 'auto' && small));
  document.documentElement.dataset.text = st.textSize || 'm';
  const was = isMini();
  const on = mode === 'compact' ? Math.min(w, tall) <= 480 : mode === 'auto' && (z > 1 || w <= 340 || (tall <= 340 && w <= 600));
  document.documentElement.classList.toggle('mini', on);
  document.documentElement.classList.toggle('mini-side', on && w > tall && w >= 380); // on its side, not a keyboard over half the screen
  if (on !== was && hooks.onMini) { hooks.onMini(on); if (!ui.runner && view.children.length) go(ui.tab); }
}
export function renderTabs() {
  document.body.classList.toggle('in-tool', !!ui.runner);
  document.body.classList.toggle('in-settings', !!ui.runner && ui.runner.id === 'settings');
  // the Sing it line shows on the practice pages and inside tools, not on Songs, World or Settings
  document.body.classList.toggle('remind-here', ui.runner ? !!TOOLS[ui.runner.id] && ui.runner.id !== 'lesson' : ui.tab === 'today' || ui.tab === 'routine');
  tabsEl.innerHTML = '';
  TABS.forEach(([id, label]) => {
    // inside a tool, the tab it was opened from stays marked (not as the current page), so you know where Back goes
    const back = ui.runner && ((ui.runner.opts && ui.runner.opts.returnTab) || (TOOLS[ui.runner.id] ? TOOLS[ui.runner.id].tab || 'today' : ui.tab));
    const from = !!back && (back === 'routine' ? 'today' : place(back)[0]) === id;
    const here = ui.tab === id || (id === 'today' && ui.tab === 'routine'); // your routines are a page of Practice
    const b = h('button', { class: 'tab' + (from ? ' from' : ''), 'aria-current': here && !ui.runner ? 'page' : null, onclick: () => go(id) });
    b.innerHTML = ICONS[id];
    b.append(h('span', { text: label }));
    tabsEl.append(b);
  });
}
export function teardown() {
  if (ui.cleanup) { try { ui.cleanup(); } catch (e) { console.error(e); } }
  ui.cleanup = null;
  if (hooks.clearDock) hooks.clearDock();
  A.stopLoops();
  A.stopAll();
  Mic.unmute(); // whatever it was told not to hear has stopped too
}
/* After a navigation, move keyboard and screen-reader focus to the new view's heading (without scrolling),
   so the next Tab starts in the new content instead of on the button that was just removed. */
function viewHeading() {
  const hd = view.querySelector('h1') || view.querySelector('h2');
  if (hd && !hd.hasAttribute('tabindex')) hd.setAttribute('tabindex', '-1');
  return hd;
}
export function focusView() {
  const hd = viewHeading();
  if (hd) hd.focus({ preventScroll: true });
}
/* Escape leaves a tool or a sub-page, like its back button; it leaves open sheets and dialogs to close
   themselves, and never fires while typing in a field. */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || !ui.runner) return;
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (document.querySelector('[role="dialog"]')) return;
  if (hooks.stopPlaying && hooks.stopPlaying()) return; // what plays stops first; Escape again leaves
  const bk = view.querySelector('.rh-back');
  if (bk) bk.click(); else back();
});
export function go(tab, section) {
  [tab, section] = place(tab, section);
  if (section && tab === 'skills') { hooks.openSkill(section); return; } // a skill has a page of its own
  teardown();
  ui.tab = tab; ui.runner = null;
  remember('#' + tab, () => go(tab));
  renderTabs();
  view.innerHTML = '';
  window.scrollTo(0, 0);
  try { PAGES[tab](); focusView(); } catch (e) { view.innerHTML = ''; failure(view, e, (TABS.find(t => t[0] === tab) || [null, 'This page'])[1]); }
  if (hooks.afterNav) hooks.afterNav();
}
/* Today redraws when progress changes: a setting tapped on the page, a synced copy arriving, the saved
   copy loading after the first paint. It is rebuilt, then every top-level section that came out the same
   is kept as it was, so it doesn't flash, lose focus or fold shut. A section that changed keeps its
   folds open or shut, and focus goes back to the same place in it. Several changes in a frame redraw once. */
let todayQueued = false;
const nextFrame = fn => (window.requestAnimationFrame ? requestAnimationFrame(fn) : setTimeout(fn, 16));
function pathTo(el) {
  const path = [];
  for (let n = el; n && n !== view; n = n.parentElement) { if (!n.parentElement) return null; path.unshift([...n.parentElement.children].indexOf(n)); }
  return path;
}
// the page's sections, those in its two columns (src/ui/layout.js) one by one
const sectionsOn = () => [...view.children].flatMap(n => (n.classList.contains('cols') ? [...n.children].flatMap(c => [...c.children]) : [n]));
function redrawToday() {
  todayQueued = false;
  if (ui.runner || ui.tab !== 'today') return;
  const y = window.scrollY, old = sectionsOn();
  const focused = view.contains(document.activeElement) ? document.activeElement : null, fpath = focused && pathTo(focused);
  view.innerHTML = '';
  try { PAGES.today(); } catch (e) { view.innerHTML = ''; failure(view, e, 'Practice'); window.scrollTo(0, y); return; }
  viewHeading(); // as the first draw left it, so an unchanged heading compares equal
  sectionsOn().forEach((n, i) => {
    const o = old[i];
    if (!o || o.tagName !== n.tagName) return;
    const od = [...o.querySelectorAll('details')].concat(o.tagName === 'DETAILS' ? [o] : []);
    const nd = [...n.querySelectorAll('details')].concat(n.tagName === 'DETAILS' ? [n] : []);
    if (od.length === nd.length) nd.forEach((d, k) => { d.open = od[k].open; });
    if (o.isEqualNode(n)) n.replaceWith(o);
  });
  if (focused && !focused.isConnected && fpath) {
    let t = view;
    for (const i of fpath) { t = t && t.children[i]; }
    if (t && t.tagName === focused.tagName && typeof t.focus === 'function') t.focus({ preventScroll: true });
  }
  window.scrollTo(0, y);
}
E.onChange(() => {
  paintSync();
  if (!ui.runner && ui.tab === 'today' && !todayQueued) { todayQueued = true; nextFrame(redrawToday); }
});

/* ---------- tool registry ---------- */
export const TOOLS = {};
export function tool(id, def) { TOOLS[id] = Object.assign({ id }, def); }

/* Tool runner: header, block progress, activity time tracking */
export function openTool(id, opts = {}) {
  teardown();
  const t = TOOLS[id];
  ui.runner = { id, opts };
  // a session's block keeps the tool's own address: which thing it opens belongs to the plan
  const planned = !!(opts.block || opts.session);
  const hashOf = p => (planned ? '#tool/' + id : toolHash(t, p));
  remember(hashOf(opts.params), () => openTool(id, opts));
  renderTabs();
  view.innerHTML = '';
  window.scrollTo(0, 0);
  const block = opts.block || null;
  // back, eyebrow, title, description; the compact layout puts back, title and an ⓘ (for the description) on one row
  const head = h('div', { class: 'runner-head' });
  const backLabel = opts.session ? 'Plan' : opts.block ? 'Routine' : 'Back';
  const home = () => go(opts.returnTab || t.tab || 'today');
  // a session's block goes back to the plan; anything else goes back one screen
  const backBtn = h('button', { class: 'btn ghost small rh-back', 'aria-label': backLabel, onclick: () => (opts.session || opts.block ? home() : back(home)) }, '← ', h('span', { class: 'rh-lbl', text: backLabel }));
  const desc = t.desc && !block && !opts.session ? h('p', { class: 'muted rh-desc', text: t.desc }) : null;
  const info = desc ? h('button', { class: 'btn ghost small rh-info', 'aria-label': 'About this tool', 'aria-expanded': 'false', onclick: () => { const open = head.classList.toggle('desc-open'); info.setAttribute('aria-expanded', String(open)); } }, 'ⓘ', h('span', { class: 'rh-lbl', text: ' About' })) : null;
  /* Every tool has the same frame: Back, eyebrow, the title and, for a tool listed in Train, its ☆, then a row with
     Add to a routine and ⓘ. When it shows one thing (a tune, a drill, a scale: ctx.head), the title is that thing's name,
     with its own star, one line about it, Add to a routine for just that thing, and a button to the whole list. */
  const title = h('h1', { class: 'rh-title', text: t.title });
  const starred = !block && !opts.session && hooks.trainTools && hooks.trainTools.has(id);
  const eyebrow = h('span', { class: 'eyebrow rh-eyebrow', text: t.eyebrow || '' }), titleRow = h('div', { class: 'rh-titlerow' }, title);
  const sub = h('p', { class: 'small muted rh-sub', hidden: true }), acts = h('div', { class: 'row rh-acts' });
  const own = !block && !opts.session; // a session's block has its own way on, and is in a routine already
  // a small phone has one row: what adds to a routine, lists the rest and explains the tool is behind ⋯
  const more = own ? h('button', { class: 'btn ghost small rh-more', 'aria-label': 'More about this', 'aria-expanded': 'false', onclick: () => { const open = head.classList.toggle('more-open'); more.setAttribute('aria-expanded', String(open)); } }, '⋯') : null;
  function setHead(o) {
    head.classList.remove('more-open'); if (more) more.setAttribute('aria-expanded', 'false');
    head.classList.toggle('rh-item', !!o);
    title.textContent = o ? o.title : t.title;
    eyebrow.textContent = o ? o.eyebrow || t.title : t.eyebrow || '';
    sub.textContent = (o && o.sub) || ''; sub.hidden = !sub.textContent;
    titleRow.replaceChildren(...[title, o ? (o.star ? favStar(o.star[0], o.star[1], o.title) : null) : starred ? favStar('tool', id, t.title) : null, more].filter(Boolean));
    acts.replaceChildren(...(own ? [...((o && o.actions) || []), addBtn(o ? o.thing : toolThing(id)), o ? (o.all ? h('button', { class: 'btn small ghost rh-all', onclick: o.all[1] }, o.all[0]) : null) : info].filter(Boolean) : []));
    acts.hidden = !acts.children.length;
  }
  head.append(backBtn, eyebrow, titleRow, sub, acts);
  setHead(null);
  if (opts.session) head.classList.add('rh-session'); // the session's own line at the top names the block
  if (desc) head.append(desc);
  const blockBar = h('div', { class: 'blockbar', hidden: !block });
  head.append(blockBar);
  const body = h('div', { class: 'section' });
  view.append(head, body);

  // at the foot: where the thing on show turns up, then what goes with the tool (not in a session's block, which has its own Next)
  const foot = h('div', { class: 'rh-foot' }), related = own ? relatedStrip(id, opts.returnTab || t.tab) : null;
  function paintFoot(x) { foot.replaceChildren(...[own && x ? turnsUpStrip(x.kind, x.id) : null, related].filter(Boolean)); }
  paintFoot(null);

  let lastAct = Date.now(), active = false, finished = false;
  const markAct = () => { lastAct = Date.now(); };
  // reading a score or page by scrolling it (wheel, trackpad, a swipe) counts as being there, as taps and keys do
  const ACT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll'];
  ACT_EVENTS.forEach(ev => document.addEventListener(ev, markAct, { capture: true, passive: true }));
  const unitIsTime = block && !block.questions;
  function renderBlockBar() {
    if (!block) return;
    blockBar.innerHTML = '';
    const target = unitIsTime ? block.minutes * 60 : block.questions;
    const prog = Math.min(block.progress || 0, target);
    const plan = ui.plan;
    const idx = plan ? plan.blocks.indexOf(block) : -1;
    const label = unitIsTime ? Math.floor(prog / 60) + ' of ' + block.minutes + ' min' : prog + ' of ' + target;
    blockBar.append(h('div', { class: 'spread' }, h('b', { text: (plan && plan.kind === 'placement' ? 'Placement ' : 'Block ') + (idx + 1) + ' of ' + (plan ? plan.blocks.length : 1) }), h('span', { class: 'mono', text: label })));
    blockBar.append(bar(100 * prog / target, 'brass'));
    if (block.reason) blockBar.append(h('span', { class: 'small muted', text: block.reason }));
    if (block.done || prog >= target) {
      const next = plan ? plan.blocks.find(b => !b.done && b !== block) : null;
      blockBar.append(h('div', { class: 'row' },
        h('b', { text: 'Block complete.' }),
        next ? h('button', { class: 'btn brass small', onclick: () => runBlock(next) }, 'Next: ' + (E.SKILLS[next.skill] ? E.SKILLS[next.skill].name : TOOLS[next.tool].title) + ' →')
          : h('button', { class: 'btn brass small', onclick: () => finishPlan() }, plan && plan.kind === 'placement' ? 'See my results →' : 'Finish routine →')));
    }
  }
  function completeIfDone() {
    if (!block || finished) return;
    const target = unitIsTime ? block.minutes * 60 : block.questions;
    if ((block.progress || 0) >= target) {
      finished = true; block.done = true;
      if (ui.plan && ui.plan.kind === 'routine') E.blockProgress(block.id, block.progress, true);
      toast('Block complete');
    }
  }
  const ctx = {
    params: Object.assign({}, block ? block.params : {}, opts.params || {}),
    block,
    skill: t.skill,
    tick(n = 1) {
      if (!block || unitIsTime) return;
      block.progress = (block.progress || 0) + n;
      if (ui.plan && ui.plan.kind === 'routine') E.blockProgress(block.id, block.progress, false);
      completeIfDone(); renderBlockBar();
    },
    setActive(v) { active = v; },
    /* The tool shows one thing: { title, sub, eyebrow, star: [kind, id], thing (src/things.js), actions: [buttons],
       all: ['All tunes', () => …] }; null when it shows its list again. */
    head(o) { setHead(o); paintFoot(o && o.thing); },
    // the same from the thing itself, its name and line taken from src/things.js
    thing(kind, tid, o = {}) { const x = thing(kind, tid, o.params); if (x) ctx.head(Object.assign({ title: x.name, sub: x.sub, thing: x, star: ['drill', 'tech', 'gym'].includes(kind) ? [kind, tid] : null }, o)); },
    // the tool's Start, tempo, mic and options, at the bottom of the screen (src/ui/dock.js); null takes them away
    dock(o) { if (hooks.dock) hooks.dock(o); },
    /* The tool shows one thing (p, the params in def.item): give it its address, before drawing it. replace: it takes
       the place of what was on show (another key of the same scale). */
    showItem(p, replace) {
      const hash = hashOf(p);
      if (planned || (navStack[navIdx] || {}).hash === hash) return;
      const set = () => remember(hash, () => openTool(id, Object.assign({}, opts, { params: p })));
      if (replace) replaceScreen(set); else { set(); window.scrollTo(0, 0); }
    },
    // the tool's own ← All tunes, ← All drills: back to its list
    toList(draw) {
      if (planned) { draw(); return; }
      up(p => p === '#tool/' + id, () => { ctx.showItem(null); draw(); window.scrollTo(0, 0); });
    },
    get blockDone() { return !!(block && block.done); }
  };
  const timer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (!active && Date.now() - lastAct > 45000) return;
    const skill = (ctx.timeSkill) || t.skill;
    // a session counts its own wall-clock time, in its tools and in any other tool opened while it runs
    const ses = E.session(), sessionCounts = opts.session || !!(ses && !ses.paused && ses.blocks[ses.idx]);
    // a tool that isn't practice (the Club) counts no time of its own
    if (!sessionCounts && !t.noTime) E.addTime(5, skill, kindOf(id, skill));
    if (block && unitIsTime) {
      block.progress = (block.progress || 0) + 5;
      if (ui.plan && ui.plan.kind === 'routine' && block.progress % 30 === 0) E.blockProgress(block.id, block.progress, false);
      completeIfDone(); renderBlockBar();
    }
  }, 5000);
  renderBlockBar();
  if (hooks.afterNav) hooks.afterNav();
  let toolCleanup = null;
  // a tool that failed keeps focus on its way back (failure() focuses it); otherwise focus the tool's title
  try { toolCleanup = t.render(body, ctx); focusView(); } catch (e) { failure(body, e, t.title || 'This tool'); }
  // what goes with this tool, at its foot (not inside a session block, which has its own Next)
  view.append(foot);
  ui.cleanup = () => {
    clearInterval(timer);
    ACT_EVENTS.forEach(ev => document.removeEventListener(ev, markAct, { capture: true }));
    if (typeof toolCleanup === 'function') toolCleanup();
    if (block && ui.plan && ui.plan.kind === 'routine') E.blockProgress(block.id, block.progress || 0, block.done);
  };
}

/* Related: the tools and lessons that go with this one (src/related.js), as a row of small tiles */
function relatedStrip(id, returnTab) {
  const list = relatedFor(id, { has: x => !!TOOLS[x], lessons: hooks.openLesson ? D.LESSONS : [], done: l => E.lessonDone(l) });
  if (!list.length) return null;
  return h('section', { class: 'related', 'aria-label': 'Related' }, h('h2', { class: 'eyebrow', text: 'Goes well with' }),
    h('div', { class: 'related-row' }, list.map(x => {
      if (x.kind === 'lesson') {
        const l = D.LESSONS.find(y => y.id === x.id);
        return h('button', { class: 'rel-tile', onclick: () => hooks.openLesson(l) }, h('span', { class: 'small muted', text: 'Lesson · ' + l.minutes + ' min' }), h('b', { text: l.title }));
      }
      const tt = TOOLS[x.id];
      return h('button', { class: 'rel-tile' + (tt.game ? ' game' : ''), onclick: () => openTool(x.id, { returnTab }) }, h('span', { class: 'small muted', text: tt.game ? 'Game' : (tt.eyebrow || '').split(' · ')[0] }), h('b', { text: tt.title }));
    })));
}

/* ---------- Plans: routine and placement ---------- */
export function runBlock(block) {
  openTool(block.tool, { block, returnTab: 'today' });
}
export function startRoutine() {
  const r = E.routineToday(); if (!r) return;
  ui.plan = { kind: 'routine', blocks: r.blocks };
  const next = r.blocks.find(b => !b.done) || r.blocks[0];
  runBlock(next);
}
export function startPlacement() {
  ui.plan = { kind: 'placement', blocks: E.placementPlan() };
  runBlock(ui.plan.blocks[0]);
}
function finishPlan() {
  const plan = ui.plan;
  if (plan && plan.kind === 'placement') { E.finishPlacement(); E.makeRoutine(); toast('Placement saved. Your first routine is ready.'); }
  else toast('Routine finished. Nice work.');
  ui.plan = null;
  go('today');
}

/* ---------- Shared: item picking with test/region modes ---------- */
export function pickFor(skill, ctx, regionFilter) {
  const p = ctx.params || {};
  if (p.test) return E.pick(skill, E.universe(skill), { uniform: true });
  // a contrast drill: only the two items you confuse
  if (Array.isArray(p.contrast)) {
    const pool = E.universe(skill).filter(x => p.contrast.includes(x.id));
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
  }
  if (p.region && regionFilter && Math.random() < 0.65) {
    const pool = E.universe(skill).filter(x => regionFilter(x, p.region));
    if (pool.length) return E.pick(skill, pool);
  }
  return E.pick(skill);
}

/* ---------- Generic quiz component ---------- */
export function Quiz(container, ctx, gen, opts = {}) {
  const card = h('div', { class: 'card quiz' });
  container.append(card);
  let asked = 0, right = 0; // in this sitting, shown beside the question in the mini layout
  let q = null, t0 = 0, answered = false, autoTimer = null, alive = true, nextBtn = null;
  // every sound the quiz plays starts over: whatever the last button played stops first
  const hear = fn => () => { A.ensure(); A.fresh(); return fn(); };
  function next() {
    clearTimeout(autoTimer);
    if (!alive) return;
    const keepFocus = q !== null && (card.contains(document.activeElement) || document.activeElement === nextBtn);
    answered = false;
    q = gen();
    const pair = ctx.params && Array.isArray(ctx.params.contrast) ? ctx.params.contrast : null;
    if (pair && q.choices) { // a contrast drill offers just the two you confuse
      const keep = q.choices.filter(c => pair.some(x => x === c.id || String(x).split(':')[0] === c.id));
      if (keep.length >= 2) q.choices = keep;
    }
    card.innerHTML = ''; card.classList.remove('answered');
    if (pair) card.append(h('div', { class: 'callout contrast-banner' }, h('b', { text: 'Contrast drill' }), h('span', { class: 'small', text: ' Just these two, in random order. Listen for what makes them different; when you get most right, go back to the full mix.' })));
    const top = h('div', { class: 'stack qz-top' });
    if (q.eyebrow) top.append(h('span', { class: 'eyebrow', text: q.eyebrow }));
    top.append(h('div', { class: 'prompt', text: q.prompt }), h('span', { class: 'qz-score small muted', text: asked ? right + ' of ' + asked + ' right' : '' }));
    if (q.sub) top.append(h('p', { class: 'muted small', text: q.sub }));
    card.append(top);
    const ctrl = h('div', { class: 'row qz-ctrl' });
    // Play again and Next are in the dock, under the thumb on every question
    nextBtn = h('button', { class: 'btn brass', disabled: true, onclick: next }, 'Next →');
    ctx.dock({ play: q.play ? h('button', { class: 'btn primary', onclick: hear(q.play) }, '▶ ' + (q.replayLabel || 'Play again')) : null, extra: [nextBtn], mic: opts.mic });
    (q.extraButtons || []).forEach(b => ctrl.append(h('button', { class: 'btn small', onclick: hear(b.onclick) }, b.label)));
    const hintBox = h('div', { class: 'hint', hidden: true });
    if (q.hint && q.hint.text) {
      if (q.hint.mode === 'auto') { hintBox.hidden = false; hintBox.textContent = q.hint.text; }
      else if (q.hint.mode === 'button') ctrl.append(h('button', { class: 'btn small ghost', onclick: () => { hintBox.hidden = false; hintBox.textContent = q.hint.text; } }, 'Hint'));
    }
    card.append(ctrl, hintBox);
    const grid = h('div', { class: 'choices' + (q.wide ? ' wide' : '') + (q.choices.length > 8 ? ' many' : '') });
    q.choices.forEach(c => {
      const b = h('button', { class: 'choice' + (q.wide ? ' wide' : ''), 'data-id': c.id, onclick: () => answer(c.id, b) }, h('b', { text: c.label }), c.sub ? h('span', { text: c.sub }) : null);
      grid.append(b);
    });
    card.append(grid);
    const fb = h('div', { class: 'feedback', hidden: true, role: 'status', 'aria-live': 'polite' });
    card.append(fb);
    if (q.after) card.append(q.after);
    // keyboard users keep their place: the next question starts on its first answer
    if (keepFocus) { const first = grid.querySelector('.choice'); if (first) first.focus({ preventScroll: true }); }
    A.ensure();
    const mine = q;
    setTimeout(() => { if (alive && q === mine && q.play && !q.noAutoplay) hear(q.play)(); t0 = performance.now(); }, 120);
    t0 = performance.now();
  }
  function answer(id) {
    if (answered) return;
    answered = true;
    const wasInCard = card.contains(document.activeElement);
    const rt = performance.now() - t0;
    const correct = id === q.answer;
    asked++; if (correct) right++;
    card.classList.add('answered');
    card.querySelectorAll('.choice').forEach(b => {
      b.disabled = true;
      if (b.dataset.id === q.answer) b.classList.add('correct');
      else if (b.dataset.id === id) b.classList.add('wrong');
    });
    q.onResult && q.onResult(correct, id, rt);
    ctx.tick(1);
    const fb = card.querySelector('.feedback');
    fb.hidden = false; fb.className = 'feedback ' + (correct ? 'ok' : 'no');
    fb.innerHTML = '';
    const ex = q.explain ? q.explain(correct, id) : null;
    fb.append(h('b', { text: correct ? 'Correct.' : 'Not quite.' }));
    if (ex) fb.append(typeof ex === 'string' ? h('span', { text: ex }) : ex);
    const row = h('div', { class: 'row' });
    if (!correct && q.compare) {
      row.append(h('button', { class: 'btn small', onclick: hear(() => q.compare(id)) }, 'Hear yours'));
      if (q.play) row.append(h('button', { class: 'btn small', onclick: hear(() => q.play()) }, 'Hear correct'));
    }
    nextBtn.disabled = false;
    if (row.children.length) fb.append(row);
    // the answer buttons are now disabled, which would drop keyboard focus to the page: put it on Next
    if (wasInCard) nextBtn.focus({ preventScroll: true });
    if (correct && !opts.noAuto) autoTimer = setTimeout(next, q.autoDelay || 1300);
  }
  function onKey(e) {
    if (covered() || (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
    // Enter and Space on a focused button (an answer, Next, Hear yours) belong to that button
    if (e.target && e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
    // with Ctrl, Cmd or Alt held the key is the browser's (Ctrl+1 switches tab, Cmd+R reloads), not an answer
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const n = parseInt(e.key, 10);
    if (!answered && n >= 1 && q && n <= q.choices.length) answer(q.choices[n - 1].id);
    else if (answered && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); next(); }
    else if (!answered && (e.key === 'r' || e.key === ' ') && q && q.play) { e.preventDefault(); hear(q.play)(); }
  }
  document.addEventListener('keydown', onKey);
  next();
  // the cleanup, with a way for a tool to answer by other means (the mic) or ask again after a choice
  return Object.assign(() => { alive = false; clearTimeout(autoTimer); document.removeEventListener('keydown', onKey); }, { answer, answered: () => answered, next });
}

/* ---------- Fretboard ---------- */
const FB = { W: 700, H: 250, nut: 44, fw: 54.6, top: 22, gap: 40 };
// a fractional fret (a note between two frets, as a quarter tone is) sits between the two frets' dots
function fretX(f) {
  if (f !== Math.floor(f)) { const a = Math.floor(f); return fretX(a) + (f - a) * (fretX(a + 1) - fretX(a)); }
  return f === 0 ? FB.nut / 2 : FB.nut + (f - 0.5) * FB.fw;
}
function strY(si) { return FB.top + (5 - si) * FB.gap; }
export function Fretboard(opts = {}) {
  // left-handed players see the neck mirrored: nut on the right
  const lefty = !!(E.state.settings && E.state.settings.lefty), capo = (E.state.settings && E.state.settings.capo) || 0;
  const X = x => (lefty ? FB.W - x : x);
  const svg = s('svg', { viewBox: `0 0 ${FB.W} ${FB.H}`, class: 'fretboard' + (lefty ? ' lefty' : ''), role: 'img', 'aria-label': opts.label || 'Guitar fretboard, frets 0 to 12' + (capo ? ', capo at ' + capo : '') + (lefty ? ', left-handed' : '') });
  const base = s('g'), hl = s('g'), dots = s('g');
  base.append(s('rect', { class: 'wood', x: lefty ? 0 : FB.nut, y: FB.top - 12, width: FB.W - FB.nut, height: FB.gap * 5 + 24, rx: 4 }));
  [3, 5, 7, 9].forEach(f => base.append(s('circle', { class: 'inlay', cx: X(fretX(f)), cy: FB.top + FB.gap * 2.5, r: 7 })));
  base.append(s('circle', { class: 'inlay', cx: X(fretX(12)), cy: FB.top + FB.gap * 1.5, r: 7 }), s('circle', { class: 'inlay', cx: X(fretX(12)), cy: FB.top + FB.gap * 3.5, r: 7 }));
  for (let f = 1; f <= 12; f++) base.append(s('line', { class: 'fret', x1: X(FB.nut + f * FB.fw), x2: X(FB.nut + f * FB.fw), y1: FB.top - 12, y2: FB.top + FB.gap * 5 + 12 }));
  base.append(s('line', { class: 'nut' + (capo ? ' capo' : ''), x1: X(FB.nut), x2: X(FB.nut), y1: FB.top - 12, y2: FB.top + FB.gap * 5 + 12 }));
  for (let si = 0; si < 6; si++) base.append(s('line', { class: 'str', x1: X(4), x2: X(FB.W), y1: strY(si), y2: strY(si), 'stroke-width': 1 + (5 - si) * 0.35 + 0.4 }));
  for (let f = 0; f <= 12; f++) base.append(s('text', { class: 'fnum', x: X(fretX(f)), y: FB.H - 4 }, f === 0 && capo ? 'C' + capo : String(f)));
  svg.append(base, hl, dots);
  function highlightString(si) {
    hl.innerHTML = '';
    if (si === null || si === undefined) return;
    hl.append(s('rect', { class: 'hl', x: 0, y: strY(si) - FB.gap / 2 + 2, width: FB.W, height: FB.gap - 4, rx: 6 }));
  }
  /* the frets a drill is about, lo to hi (0: the open strings), lit across all six strings */
  function highlightFrets(lo, hi) {
    hl.innerHTML = '';
    const x1 = lo ? FB.nut + (lo - 1) * FB.fw : 0, x2 = FB.nut + hi * FB.fw;
    hl.append(s('rect', { class: 'hl', x: lefty ? FB.W - x2 : x1, y: FB.top - 12, width: x2 - x1, height: FB.gap * 5 + 24, rx: 6 }));
  }
  function mark(list, keep) {
    if (!keep) dots.innerHTML = '';
    list.forEach(m => {
      const filled = ['root', 'g3', 'good', 'bad'].some(k => (m.kind || '').split(' ').includes(k));
      // a note between the frets (m.f fractional): a diamond, so it reads as off the frets at a glance
      if (m.f !== Math.floor(m.f)) dots.append(s('rect', { class: 'dot micro ' + (m.kind || 'tone'), x: X(fretX(m.f)) - 11, y: strY(m.s) - 11, width: 22, height: 22, rx: 3, transform: `rotate(45 ${X(fretX(m.f))} ${strY(m.s)})` }));
      else dots.append(s('circle', { class: 'dot ' + (m.kind || 'tone'), cx: X(fretX(m.f)), cy: strY(m.s), r: 14 }));
      if (m.label) dots.append(s('text', { class: 'lbl' + (filled ? ' on' : ''), x: X(fretX(m.f)), y: strY(m.s) }, m.label));
    });
    // on a narrow screen the neck scrolls sideways: bring the marked notes into view, but never move the neck
    // under the player's finger once they have tapped it while a marked note is still in view (the finders
    // redraw on every tap, and a neck that slid to centre the marks made the next tap land somewhere else)
    if (list.length) requestAnimationFrame(() => {
      if (wrap.scrollWidth <= wrap.clientWidth + 2) return;
      const xs = list.map(m => X(fretX(m.f)));
      if (tapped) {
        const k = wrap.scrollWidth / FB.W, lo = wrap.scrollLeft, hi = lo + wrap.clientWidth;
        if (xs.some(x => x * k >= lo && x * k <= hi)) return;
      }
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      wrap.scrollLeft = Math.max(0, mid / FB.W * wrap.scrollWidth - wrap.clientWidth / 2);
    });
  }
  svg.addEventListener('click', ev => {
    if (!opts.onTap) return;
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const ctm = svg.getScreenCTM(); if (!ctm) return;
    const p = pt.matrixTransform(ctm.inverse());
    const px = X(p.x);
    let si = Math.round(5 - (p.y - FB.top) / FB.gap); si = Math.max(0, Math.min(5, si));
    let f = px < FB.nut ? 0 : Math.ceil((px - FB.nut) / FB.fw); f = Math.max(0, Math.min(12, f));
    // opts.micro (a function, or true): a tap on or right beside a fret wire is the quarter tone between the frets
    if (opts.micro && (typeof opts.micro !== 'function' || opts.micro())) {
      const u = (px - FB.nut) / FB.fw, k = Math.round(u);
      if (k >= 0 && k <= 11 && Math.abs(u - k) < 0.17) f = k + 0.5;
    }
    tapped = true;
    opts.onTap(si, f, ev);
  });
  let tapped = false;
  const wrap = h('div', { class: 'fretwrap' }); wrap.append(svg);
  return { el: wrap, mark, clear: () => { dots.innerHTML = ''; }, highlightString, highlightFrets };
}
export function positionsOfPc(pcs, maxFret = 12, kindFn) {
  const out = [];
  E.STRINGS.forEach((st, si) => {
    for (let f = 0; f <= maxFret; f++) {
      const p = (st.midi + f) % 12;
      if (pcs.includes(p)) out.push({ s: si, f, p, kind: kindFn ? kindFn(p) : 'tone', label: D.NOTE_NAMES[p] });
    }
  });
  return out;
}

/* the gear that opens Settings (Practice's heading and the stand) */
export function gearIcon() {
  const p = d => s('path', { d });
  return s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 12, r: 3.2 }),
    p('M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1'));
}
