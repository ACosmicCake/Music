/* World Woodshed — the toolbox in the top bar: the things you reach for from any page that aren't the tuner or
   the finder (those keep their own buttons). One button and a short menu instead of a row of icons, so the
   app's name fits on a phone. The menu: metronome, drone, record a take, the last 20 minutes (laptops), the
   reminders and Settings. */
import { h, ui, openTool, TOOLS } from './core.js';
import { settingsPage } from '../pages.js';
import { openReminders } from './reminders.js';
import { openRolling, canRoll } from './recorder.js';
import './toolbox.css';

let menu = null, btn = null;
function close(focus) {
  if (!menu) return;
  menu.remove(); menu = null;
  btn.setAttribute('aria-expanded', 'false');
  if (focus) btn.focus();
}
const toolHere = id => { if (TOOLS[id] && !(ui.runner && ui.runner.id === id)) openTool(id, { returnTab: ui.tab }); };

function items() {
  return [
    ['metronome', 'Metronome', 'Click, gap bars, tap calibration', () => toolHere('metronome')],
    ['drone', 'Drone', 'A tanpura under any raga, maqam or mode', () => toolHere('drone')],
    ['recorder', 'Record a take', 'Record yourself, listen back, keep it', () => toolHere('recorder')],
    canRoll() ? ['rolling', 'The last 20 minutes', 'Keep a rolling recording to save later', () => openRolling(btn)] : null,
    ['reminders', 'Reminders', 'Sing it first, straight back', () => openReminders(btn)],
    ['settings', 'Settings', 'Your guitar, display, sounds, mic, sync', () => settingsPage()]
  ].filter(Boolean);
}

function open() {
  if (menu) { close(); return; }
  const list = items().map(([id, label, note, run]) => h('button', { class: 'tb-item', role: 'menuitem', 'data-k': id, onclick: ev => { ev.stopPropagation(); close(); run(); } },
    h('b', { text: label }), h('span', { class: 'small muted', text: note })));
  menu = h('div', { class: 'card tb-menu', role: 'menu', 'aria-label': 'Toolbox' }, list);
  const r = btn.getBoundingClientRect();
  menu.style.top = Math.round(r.bottom + 6) + 'px';
  menu.style.right = Math.max(8, Math.round(window.innerWidth - r.right - 4)) + 'px';
  document.body.append(menu);
  btn.setAttribute('aria-expanded', 'true');
  list[0].focus({ preventScroll: true });
}

export function bootToolbox() {
  btn = document.getElementById('tools-btn');
  if (!btn) return;
  btn.addEventListener('click', ev => { ev.stopPropagation(); open(); });
  document.addEventListener('click', ev => { if (menu && !menu.contains(ev.target)) close(); });
  document.addEventListener('keydown', ev => {
    if (!menu) return;
    const all = [...menu.querySelectorAll('.tb-item')], i = all.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); close(true); }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); all[(i + (ev.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus(); }
    else if (ev.key === 'Tab') close();
  }, true);
  window.addEventListener('resize', () => close());
}
