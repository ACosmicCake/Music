/* World Woodshed — the dock: Start, tempo, the mic and a tool's options at the bottom of the screen, in the same place
   on every tool, and in a session the row that moves on to the next block (src/ui/session.js).
   A tool hands over the controls it already has: ctx.dock({ play, tempo: { label, nudge, step }, mic, extra, options, focus }).
   - play: its Start button. While it reads ■ the player is playing (body.playing) and the tabs hide.
   - tempo: the element that shows the tempo, and nudge(d) to change it by d; − and + go either side.
   - mic: its MicToggle; only the button moves, as an icon, and its hint stays on the page.
   - extra: buttons of the same weight as Start (Test).
   - options: its Set up card. On a phone it leaves the page and opens from ⋯; from 900 px wide it stays on the page.
   - focus: what you play from (the neck, the chart), or a function that finds it: brought to the top of the screen when you press Start.
   - stay: true for the click and the drone, which play on while you go to another page: the tabs stay.
   - live: true for a game's run, which has no controls here: the tabs hide while it lasts.
   ctx.dock(null) takes the dock away (a tool's list of items); leaving the tool does too.
   Everything fixed at the bottom of the screen stands on floor(): the height of the tabs and the dock, kept in the
   CSS variable --floor on the body (the toast, a live tap pad, the bar that says what is playing, the stand). */
import { h, s, hooks, typeNumber } from './core.js';
import { keepAwake } from '../native.js';
import './dock.css';

const WIDE = window.matchMedia ? window.matchMedia('(min-width: 900px)') : { matches: false, addEventListener() {} };
const TINY = window.matchMedia ? window.matchMedia('(max-width: 300px)') : { matches: false };
let now = null, watch = null, opt = null;
const main = h('div', { class: 'dk-main' }), done = h('div', { class: 'dk-done', hidden: true });
const el = h('div', { class: 'dock', role: 'group', 'aria-label': 'Controls', hidden: true }, h('div', { class: 'dk-in' }, main, done));

const isPlaying = () => !!(now && (now.live || (now.play && /^\s*[■❚]/.test(now.play.textContent))));
let wasOn = false;
function paint(opening) {
  const on = isPlaying();
  document.body.classList.toggle('playing', on && !now.stay);
  el.hidden = !main.children.length && done.hidden;
  document.body.classList.toggle('docked', !el.hidden);
  setFloor();
  if (on && !wasOn && opening !== true) showFocus();
  if (on) document.body.classList.add('has-played'); // the mini layout shows Clean and Not clean from the first Start
  if (on !== wasOn) keepAwake(on, 'dock'); // your hands are on the guitar: the screen stays on while it plays
  wasOn = on;
}
/* what you play from comes to the top of the screen when you start, unless all of it shows already */
function showFocus() {
  const f = typeof now.focus === 'function' ? now.focus() : now.focus; if (!f || !f.isConnected) return;
  const bar = document.querySelector('.topbar'), top = bar ? bar.getBoundingClientRect().bottom : 0, r = f.getBoundingClientRect();
  // with a tap pad under it, always: the pad stands above the dock and would cover the line you tap to
  if (r.top >= top && r.bottom <= window.innerHeight - floor() && !document.querySelector('.pad-live:not(:empty), .sr-padbox.live')) return;
  window.scrollBy({ top: r.top - top - 10, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* a tempo label with its unit small under the number, as { unit } draws it, for a unit that changes */
export const tempoText = (el, n, unit = 'bpm') => el.replaceChildren(String(n), ' ', h('span', { class: 'dk-unit', text: unit }));

/* ---------- options ---------- */
const dots = () => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [5, 12, 19].map(x => s('circle', { cx: x, cy: 12, r: 1.6, class: 'fill' })));
let optBtn = null;
/* the options card of the tool on show, while it isn't on the page (the mini layout opens it from its own menu) */
export const optionsCard = () => (now && now.options && !WIDE.matches ? now.options : null);
const homes = new WeakMap(); // where on the page each options card belongs
export function closeOptions(focus) {
  if (!opt) return;
  opt.remove(); opt = null;
  if (optBtn) { optBtn.setAttribute('aria-expanded', 'false'); if (focus && optBtn.isConnected) optBtn.focus({ preventScroll: true }); }
}
function openOptions() {
  if (opt) { closeOptions(true); return; }
  if (hooks.closeStand) hooks.closeStand();
  opt = h('section', { class: 'dk-opts', 'aria-label': 'Options', tabindex: '-1' },
    h('button', { class: 'gear dk-x', type: 'button', 'aria-label': 'Close the options', 'data-back-close': '', onclick: () => closeOptions(true) }, '✕'), now.options);
  document.body.append(opt);
  optBtn.setAttribute('aria-expanded', 'true');
  opt.focus({ preventScroll: true });
}
// on the page from 900 px wide, behind ⋯ below that
function placeOptions() {
  if (!now || !now.options) return;
  closeOptions();
  const card = now.options;
  if (!homes.has(card)) { const c = document.createComment('options'); if (card.parentNode) card.before(c); homes.set(card, c); }
  const at = homes.get(card);
  if (WIDE.matches) { if (at.parentNode && at.nextSibling !== card) at.after(card); } else card.remove();
  optBtn.hidden = WIDE.matches;
}
WIDE.addEventListener('change', placeOptions);

function openTempo(on) {
  const g = main.querySelector('.dk-tempo'); if (!g || g.classList.contains('open') === on) return;
  g.classList.toggle('open', on);
  g.querySelector('.dk-bpm').setAttribute('aria-expanded', String(on));
}

/* − and +: a tap is one step; held, the number runs on, and the tool gets the whole change when you let go (many
   tools start their click over at each change) */
function holdable(b, t, d) {
  let wait = null, sum = 0, from = 0, node = null, was = '';
  const end = go => {
    clearTimeout(wait); wait = null;
    if (!sum) return;
    const by = sum; sum = 0; node.nodeValue = was;
    b.dataset.held = '1'; setTimeout(() => { delete b.dataset.held; }, 60); // the click that follows is not one more step
    if (go && b.isConnected) t.nudge(by);
  };
  const run = () => {
    if (!sum) { node = t.label.firstChild; if (!node || node.nodeType !== 3 || !(from = parseFloat(node.nodeValue))) return; was = node.nodeValue; }
    if (from + sum + d >= 30 && from + sum + d <= 400) sum += d;
    node.nodeValue = String(from + sum);
    wait = setTimeout(run, 110);
  };
  b.addEventListener('pointerdown', e => { if (e.button) return; end(false); wait = setTimeout(run, 450); });
  b.addEventListener('pointerup', () => end(true));
  ['pointerleave', 'pointercancel'].forEach(x => b.addEventListener(x, () => end(true)));
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', () => { if (!b.dataset.held) t.nudge(d); });
  return b;
}

/* ---------- the tool's controls ---------- */
export function dock(o) {
  clearDock();
  if (!o) return;
  now = o;
  const t = o.tempo, step = (t && t.step) || 4;
  const nudge = d => holdable(h('button', { class: 'dk-btn', type: 'button', 'aria-label': (d < 0 ? 'Slower by ' : 'Faster by ') + Math.abs(d) }, d < 0 ? '−' : '+'), t, d);
  if (t) {
    // on the smallest phones the tempo is one button, and − and + open above it (dock.css)
    const box = h('div', { class: 'dk-bpm', onclick: () => { if (TINY.matches) openTempo(!group.classList.contains('open')); } }, t.label, t.unit === '' ? null : h('span', { class: 'dk-unit', text: t.unit || 'bpm' }));
    const group = h('div', { class: 'dk-tempo', role: 'group', 'aria-label': 'Tempo' }, nudge(-step), box, nudge(step));
    if (TINY.matches) { box.setAttribute('role', 'button'); box.tabIndex = 0; box.setAttribute('aria-expanded', 'false'); box.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); box.click(); } }; }
    else typeNumber(box, t.label, (v, was) => t.nudge(v - was));
    main.append(group);
  }
  if (o.play) { o.play.classList.add('dk-play'); if (!o.play.title) o.play.title = 'Space bar'; main.append(o.play); }
  (o.extra || []).filter(Boolean).forEach(b => { b.classList.add('dk-extra'); main.append(b); });
  if (o.mic) { o.mic.btn.classList.add('dk-mic'); main.append(o.mic.btn); }
  if (o.options) {
    optBtn = h('button', { class: 'dk-btn dk-more', type: 'button', 'aria-label': 'Options', title: 'Options', 'aria-expanded': 'false', onclick: openOptions }, dots());
    main.append(optBtn);
    placeOptions();
  }
  if (o.play) { watch = new MutationObserver(() => paint()); watch.observe(o.play, { childList: true, characterData: true, subtree: true }); }
  paint(true); // a drone already playing when its page opens moves nothing
}
export function clearDock() {
  closeOptions();
  if (watch) watch.disconnect();
  watch = null; now = null; optBtn = null;
  document.body.classList.remove('has-played');
  main.replaceChildren();
  paint();
}
/* a session's row under them */
export function setDone(kids) {
  done.hidden = !kids;
  done.replaceChildren(...(kids || []));
  paint();
}

/* ---------- the floor ---------- */
const shown = x => x && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden';
// the tabs, when they are at the bottom (on a laptop they are a menu at the left, skills.css)
const tabBar = () => { const t = document.querySelector('.tabs'); return shown(t) && t.getBoundingClientRect().top > 60 ? t : null; };
export function floor() {
  if (document.documentElement.classList.contains('mini-side')) return 0; // both stand at the right of a small phone on its side
  const top = [tabBar(), el].filter(shown).reduce((t, x) => Math.min(t, x.getBoundingClientRect().top), window.innerHeight);
  return Math.max(0, Math.round(window.innerHeight - top));
}
export function setFloor() {
  // the dock stands on the tabs when they show
  const tabs = document.documentElement.classList.contains('mini-side') ? null : tabBar();
  el.style.bottom = (tabs ? Math.round(tabs.getBoundingClientRect().height) : 0) + 'px';
  el.classList.toggle('at-edge', !tabs);
  const f = floor() + 'px';
  if (document.body.style.getPropertyValue('--floor') === f) return;
  document.body.style.setProperty('--floor', f);
  window.dispatchEvent(new Event('ww-floor')); // Transcribe's own deck stands on it too
}
export function bootDock() {
  document.body.append(el);
  hooks.dock = dock; hooks.clearDock = clearDock;
  // Escape while the tool plays presses its Stop (core.js)
  hooks.stopPlaying = () => { if (!isPlaying() || now.live || now.play.disabled) return false; now.play.click(); return true; };
  hooks.onScreen.push(() => setFloor());
  window.addEventListener('resize', setFloor);
  if (window.ResizeObserver) { const ro = new ResizeObserver(setFloor); ro.observe(el); ro.observe(document.querySelector('.tabs')); }
  window.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') openTempo(false);
    if (!opt || ev.key !== 'Escape' || document.querySelector('.sheet-back')) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); closeOptions(true);
  }, true);
  /* On a keyboard, Space presses the tool's Start (or Stop) and + and − change the tempo, unless the tool has its own
     use for the key, a window is open over it or the key belongs to what has the focus. Right after Space was a tap
     on a pad it does nothing, so the last tap of a test or a game never starts the next. */
  let tapped = -1e9;
  window.addEventListener('keydown', ev => {
    if (ev.key === ' ' && ev.defaultPrevented) { tapped = performance.now(); return; }
    if (ev.defaultPrevented || !now || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector('.sheet-back, [role="dialog"]')) return;
    const on = ev.target && ev.target.closest ? ev.target : document.body;
    if (on.closest('input, select, textarea, [contenteditable]')) return;
    if (ev.key === ' ') {
      if (!now.play || on.closest('button, a, summary, [role="button"]')) return;
      ev.preventDefault();
      if (!ev.repeat && !now.play.disabled && performance.now() - tapped > 1500) now.play.click();
    } else if (now.tempo && (ev.key === '+' || ev.key === '=' || ev.key === '-')) { ev.preventDefault(); now.tempo.nudge(ev.key === '-' ? -(now.tempo.step || 4) : now.tempo.step || 4); }
  });
  document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.dk-tempo')) openTempo(false); }, true);
  // a tap on the page outside closes the options
  document.addEventListener('pointerdown', ev => { if (opt && !opt.contains(ev.target) && !el.contains(ev.target) && !ev.target.closest('.sheet-back, .toast')) closeOptions(); }, true);
}
