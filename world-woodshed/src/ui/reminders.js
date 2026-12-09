/* World Woodshed — the reminders in the top bar (rules in src/reminders.js), at Pan's request: a line under the
   top bar saying to sing what you play, and every few minutes (2 to 60, Pan's choice) a nudge to sit up straight,
   on every page; the nudge is a big card over the page. The button beside the tuner opens the switches and the rate. Time counts only while the app is
   on screen. */
import { h, s } from './core.js';
import E from '../engine.js';
import { remindersOf, tick, EVERY, SING, POSTURE } from '../reminders.js';
import './reminders.css';

const get = () => remindersOf(E.state.settings.reminders);
const set = patch => E.setSetting('reminders', Object.assign(get(), patch));

let line = null, pop = null, btn = null, count = { sec: 0, left: 0 }, showing = null;

function paint(show) {
  showing = show;
  if (!line) return;
  line.hidden = !show;
  line.textContent = show === 'posture' ? POSTURE : SING;
  line.classList.toggle('posture', show === 'posture');
  document.body.classList.toggle('remind-on', !!show);
  big(show === 'posture');
}

/* the posture nudge, big and hard to miss (Pan asked for it "big and semi intrusive"): a card over the page that
   leaves the page working under it and the sound playing, gone at a tap or after SHOW_SECS */
let bigEl = null;
function big(on) {
  if (!on) { if (bigEl) { bigEl.remove(); bigEl = null; } return; }
  if (bigEl) return;
  const done = () => { count = { sec: 0, left: 0 }; paint(get().sing ? 'sing' : null); };
  const sing = get().sing;
  bigEl = h('div', { class: 'remind-big', role: 'status', 'aria-live': 'assertive' },
    h('div', { class: 'card remind-card' },
      h('div', { class: 'remind-emoji', 'aria-hidden': 'true', text: '🧍' }),
      h('h2', { text: 'Straight back' }),
      h('p', { class: 'remind-sub', text: 'Sit tall, shoulders down, feet flat, breathe out.' }),
      ...(sing ? [h('p', { class: 'remind-sing', text: '🎤 And sing what you hear before you play it.' })] : []),
      h('button', { class: 'btn primary remind-ok', onclick: done }, '✓ I’m sitting straight')));
  document.body.append(bigEl);
}

function closePop() {
  if (!pop) return;
  pop.remove(); pop = null;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
function openPop() {
  if (pop) { closePop(); return; }
  const body = h('div', { class: 'rem-body' });
  const draw = () => {
    const r = get();
    const sw = (key, label, note) => h('label', { class: 'rem-sw' },
      h('input', { type: 'checkbox', checked: r[key], onchange: e => { set({ [key]: e.target.checked }); if (key === 'posture') count = { sec: 0, left: 0 }; refresh(); draw(); } }),
      h('span', {}, h('b', { text: label }), h('span', { class: 'small muted', text: note })));
    body.replaceChildren(
      sw('sing', 'Sing it', 'A line under the top bar: sing what you play or hear before you find it on the guitar.'),
      sw('posture', 'Straight back', 'A nudge to sit up straight every few minutes while the app is on screen.'),
      h('div', { class: 'rem-every' + (r.posture ? '' : ' off') },
        h('span', { class: 'eyebrow', text: 'Every' }),
        h('div', { class: 'chips' }, EVERY.map(m => h('button', { class: 'chip', 'aria-pressed': String(r.every === m), disabled: !r.posture, onclick: () => { set({ every: m }); count = { sec: 0, left: 0 }; refresh(); draw(); } }, m + ' min')))));
  };
  draw();
  pop = h('div', { class: 'card rem-pop', role: 'dialog', 'aria-label': 'Reminders' },
    h('div', { class: 'spread' }, h('h3', { text: 'Reminders' }), h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: closePop }, '✕')), body);
  const r = btn.getBoundingClientRect();
  pop.style.top = Math.round(r.bottom + 6) + 'px';
  document.body.append(pop);
  // under the button, but never past the screen's left edge
  const w = pop.getBoundingClientRect().width;
  pop.style.right = Math.max(8, Math.min(Math.round(window.innerWidth - r.right - 4), Math.round(window.innerWidth - w - 8))) + 'px';
  btn.setAttribute('aria-expanded', 'true');
}

// the line as the settings are now, without counting a second
function refresh() {
  const r = get();
  paint(r.posture && count.left > 0 ? 'posture' : r.sing ? 'sing' : null);
  if (btn) btn.classList.toggle('off', !r.sing && !r.posture);
}

export function bootReminders() {
  const end = document.querySelector('.topbar-end'), bar = document.querySelector('.topbar');
  if (!end || !bar || document.getElementById('remind-btn')) return;
  btn = h('button', { class: 'gear remind-btn', id: 'remind-btn', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': 'Reminders: sing it, straight back', title: 'Reminders: sing it, straight back' });
  // someone sitting up straight
  btn.append(s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 4.5, r: 2.2 }), s('path', { d: 'M12 8v8M7.5 11h9M9 21l3-5 3 5' })));
  btn.addEventListener('click', ev => { ev.stopPropagation(); openPop(); });
  end.insertBefore(btn, document.getElementById('tuner-btn') || end.firstChild);
  line = h('div', { class: 'remind-line', role: 'status', 'aria-live': 'polite', hidden: true });
  bar.append(line);
  // Transcribe's full screen covers the top bar: the line moves out of it (its stacking) to sit above the deck
  const place = () => { const fs = document.body.classList.contains('tr-fs-on'); if (fs !== (line.parentNode === document.body)) (fs ? document.body : bar).append(line); };
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  refresh();
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const t = tick(count, get());
    count = t.c;
    if (t.show !== showing) paint(t.show);
  }, 1000);
  E.onChange(refresh);
  document.addEventListener('click', ev => { if (pop && !pop.contains(ev.target) && ev.target !== btn && document.body.contains(ev.target)) closePop(); });
  document.addEventListener('keydown', ev => {
    if (pop && ev.key === 'Escape') { ev.stopPropagation(); closePop(); btn.focus(); }
    else if (bigEl && ev.key === 'Escape') { ev.stopPropagation(); count = { sec: 0, left: 0 }; paint(get().sing ? 'sing' : null); }
  }, true);
}
