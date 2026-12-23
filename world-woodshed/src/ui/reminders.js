/* World Woodshed — the reminders in the top bar (rules in src/reminders.js), at Pan's request: a line under the
   top bar saying to sing what you play, and every few minutes (2 to 60, Pan's choice) a nudge to sit up straight,
   on Practice and inside tools (the nudge, a big card over the page, on every page). The switches and the rate are
   in Settings → Reminders. Time counts only while the app is on screen. */
import { h } from './core.js';
import E from '../engine.js';
import { remindersOf, tick, EVERY, SING, SING_SHORT, POSTURE } from '../reminders.js';
import './reminders.css';

const get = () => remindersOf(E.state.settings.reminders);
const set = patch => E.setSetting('reminders', Object.assign(get(), patch));

let line = null, count = { sec: 0, left: 0 }, showing = null;

function paint(show) {
  showing = show;
  if (!line) return;
  line.hidden = !show;
  // the smallest screens say it in fewer words, on one line
  line.replaceChildren(...(show === 'posture' ? [POSTURE] : [h('span', { class: 'rl-long', text: SING }), h('span', { class: 'rl-short', text: SING_SHORT })]));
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

/* the switches and the rate: a card in Settings (src/pages.js) */
export function remindersCard() {
  const body = h('div', { class: 'card rem-body' });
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
  return body;
}

// the line as the settings are now, without counting a second
function refresh() {
  const r = get();
  paint(r.posture && count.left > 0 ? 'posture' : r.sing ? 'sing' : null);
}

export function bootReminders() {
  const bar = document.querySelector('.topbar');
  if (!bar || line) return;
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
  document.addEventListener('keydown', ev => {
    if (bigEl && ev.key === 'Escape') { ev.stopPropagation(); count = { sec: 0, left: 0 }; paint(get().sing ? 'sing' : null); }
  }, true);
}
