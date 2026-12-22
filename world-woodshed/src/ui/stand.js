/* World Woodshed — the stand: the tuner, a click, a drone, Name it and the recorder, over whatever page is open.
   A panel at the bottom of the screen (at the side on a laptop, where it stays open as you move between pages) that
   leaves the page as it was: nothing is torn down to tune a string. The tuner and the recorder are their own tools,
   drawn here (TOOLS.tuner, TOOLS.recorder); Name it is src/ui/nameit.js; the click and drone are src/ui/keep.js.
   Opened from the top bar: the tuning fork (Tuner) and the stand (the part used last), and from Transcribe (K).
   What is still playing or recording shows in a small bar above the tabs (npBar) while its controls are out of sight. */
import { h, ui, openTool, TOOLS, hooks, gearIcon } from './core.js';
import { Click, Drone, ClickCard, DroneCard, onKeep, stopKeep, keepLabel } from './keep.js';
import { NameItPane, hasSong } from './nameit.js';
import { Take } from './recorder.js';
import { floor as dockFloor, closeOptions } from './dock.js';
import { settingsPage } from '../pages.js';
import './stand.css';

const KEY = 'ww-stand';
const PARTS = [['tuner', 'Tuner'], ['click', 'Click'], ['drone', 'Drone'], ['name', 'Name it'], ['record', 'Record']];
const DOCK = window.matchMedia ? window.matchMedia('(min-width: 1180px) and (min-height: 560px)') : { matches: false, addEventListener() {} };
let last = 'tuner';
try { const x = localStorage.getItem(KEY); if (PARTS.some(p => p[0] === x)) last = x; } catch (e) { /* private mode */ }

let panel = null, body = null, part = null, pane = null, timer = 0, from = null;
const fullView = () => !!document.querySelector('.sr-fs, .lib-viewer') || document.body.classList.contains('tr-fs-on');
const docked = () => DOCK.matches && !fullView();

/* a tool drawn in the panel: its own render, without its page's frame, address or practice time */
function toolPane(id) {
  const el = h('div', { class: 'section' });
  const done = TOOLS[id].render(el, { params: {}, block: null, skill: null, tick() {}, setActive() {}, showItem() {}, toList(draw) { draw(); } });
  return { el, cleanup: done };
}
const MAKE = {
  tuner: () => toolPane('tuner'),
  click: () => ClickCard(),
  drone: () => DroneCard({ more: () => openTool('drone', { params: { tonic: Drone.tonic }, returnTab: ui.tab }) }),
  name: opts => NameItPane(Object.assign({ frame: panel }, opts)),
  record: () => toolPane('recorder')
};
function setPart(id, opts) {
  if (pane) { pane.cleanup && pane.cleanup(); pane = null; }
  part = last = id;
  try { localStorage.setItem(KEY, id); } catch (e) { /* private mode */ }
  panel.classList.remove('small');
  panel.dataset.part = id;
  panel.querySelectorAll('.st-parts button').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.k === id));
    if (b.dataset.k === id) b.parentNode.scrollLeft = b.offsetLeft - b.parentNode.offsetLeft - 30; // a tiny phone's row slides
  });
  body.replaceChildren();
  pane = MAKE[id](opts || {});
  body.append(pane.el);
  panel.scrollTop = 0;
  if (pane.start) pane.start();
  paintButtons();
}
/* above the tab bar and the dock, or Transcribe's deck */
function floor() {
  const deck = document.querySelector('.tr-deck');
  if (deck && deck.getClientRects().length) return Math.max(0, Math.round(window.innerHeight - deck.getBoundingClientRect().top));
  return fullView() ? 0 : dockFloor();
}
function place() {
  const side = !!panel && docked();
  document.body.classList.toggle('stand-docked', side);
  document.body.classList.toggle('stand-open', !!panel);
  const y = floor();
  if (panel) {
    panel.classList.toggle('side', side);
    panel.style.bottom = side ? '0' : y + 'px';
    const top = document.querySelector('.topbar');
    panel.style.top = side && top ? Math.max(0, Math.round(top.getBoundingClientRect().bottom)) + 'px' : '';
  }
  if (npBar && !npBar.hidden) npBar.style.bottom = (y + 8) + 'px';
}

export const standOpen = id => !!panel && (!id || part === id);
export function openStand(id, opts) {
  id = id || last;
  closeOptions();
  if (!panel) {
    from = document.activeElement;
    body = h('div', { class: 'st-body' });
    panel = h('section', { class: 'card st-panel', 'aria-label': 'The stand', tabindex: '-1' },
      h('div', { class: 'st-top' },
        h('div', { class: 'st-parts', role: 'group', 'aria-label': 'On the stand' }, PARTS.map(([k, t]) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (part !== k) setPart(k); } }, t))),
        h('button', { class: 'gear st-set', type: 'button', 'aria-label': 'Settings', title: 'Settings', onclick: () => { settingsPage(); closeIfOver(); } }, gearIcon()),
        h('button', { class: 'gear st-x', type: 'button', 'aria-label': 'Close the stand', 'data-back-close': '', onclick: () => closeStand(true) }, '✕')),
      body);
    document.body.append(panel);
    timer = setInterval(place, 250);
    requestAnimationFrame(() => panel && panel.classList.add('in'));
  }
  if (part !== id) setPart(id, opts); else if (pane && pane.update) pane.update(opts || {});
  place(); paintBar();
}
export function closeStand(focus) {
  if (!panel) return;
  if (pane && pane.cleanup) pane.cleanup();
  clearInterval(timer);
  panel.remove();
  panel = body = pane = part = null;
  place(); paintButtons(); paintBar();
  if (focus && from && from.isConnected) from.focus({ preventScroll: true });
  from = null;
}
export function toggleStand(id, opts) { if (standOpen(id)) closeStand(true); else openStand(id, opts); }
// a new page opens under the panel: at the side it stays, over the page it gets out of the way
function closeIfOver() { if (panel && !docked()) closeStand(false); }

/* ---------- the bar: what is playing or recording, out of sight of its own controls ---------- */
let npBar = null, npTimer = 0;
const showing = () => ({ click: standOpen('click') || (ui.runner && ui.runner.id === 'metronome'), drone: standOpen('drone') || (ui.runner && ui.runner.id === 'drone'), take: standOpen('record') || (ui.runner && ui.runner.id === 'recorder') });
function paintBar() {
  if (!npBar) return;
  const s = showing(), sound = (Click.on && !s.click) || (Drone.on && !s.drone), take = Take.on && !s.take;
  const over = panel && !docked(); // the panel lies where the bar would
  const on = (sound || take) && !over;
  document.body.classList.toggle('np-on', on);
  npBar.hidden = !on;
  clearInterval(npTimer);
  if (!on) return;
  const time = h('b', { class: 'mono', text: Take.on ? Take.time : '' });
  npBar.replaceChildren(
    h('button', { class: 'np-what', type: 'button', onclick: () => openStand(take ? 'record' : Click.on && !s.click ? 'click' : 'drone') },
      h('span', {}, sound ? keepLabel(s) : null, sound && take ? ' · ' : null, take ? ['Recording ', time] : null), h('span', { class: 'np-open', text: 'Open' })),
    h('button', { class: 'np-btn', type: 'button', onclick: () => { if (take) { Take.stop(); openStand('record'); } else { if (!s.click) Click.stop(); if (!s.drone) Drone.stop(); } } }, '■ Stop'));
  if (take) npTimer = setInterval(() => { time.textContent = Take.time; }, 500);
  place();
}
function paintButtons() {
  const fork = document.getElementById('tuner-btn'), st = document.getElementById('stand-btn');
  if (fork) fork.setAttribute('aria-pressed', String(standOpen('tuner') || !!(ui.runner && ui.runner.id === 'tuner')));
  if (st) st.setAttribute('aria-expanded', String(!!panel));
}

export function bootStand() {
  const fork = document.getElementById('tuner-btn'), btn = document.getElementById('stand-btn'), finder = document.getElementById('finder-btn');
  if (fork) fork.addEventListener('click', () => toggleStand('tuner'));
  if (btn) btn.addEventListener('click', () => { if (panel) closeStand(true); else openStand(); });
  // with a song open in Transcribe the magnifier names what the recording plays, on the stand
  if (finder) finder.addEventListener('click', ev => { if (!hasSong() && !standOpen('name')) return; ev.stopImmediatePropagation(); toggleStand('name', { fromSong: true }); }, true);
  npBar = h('div', { class: 'np-bar', role: 'status', hidden: true });
  document.body.append(npBar);
  onKeep(paintBar); Take.watch(paintBar);
  hooks.closeStand = closeIfOver;
  // a new screen: tools that listen to you or play things to recognise need the room quiet, and a session's end is quiet too
  hooks.onScreen.push((id, same) => {
    if (id === 'session-end' || (id && TOOLS[id] && TOOLS[id].quiet)) stopKeep();
    if (!same) closeIfOver();
    paintBar(); paintButtons();
  });
  window.addEventListener('resize', place);
  DOCK.addEventListener('change', () => { place(); paintBar(); });
  // Escape closes the panel over the page before the tool under it (at the side it stays)
  window.addEventListener('keydown', ev => {
    if (!panel || ev.key !== 'Escape' || document.querySelector('.sheet-back')) return;
    if (docked() && !document.activeElement.closest('.st-panel, .topbar')) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); closeStand(true);
  }, true);
}
