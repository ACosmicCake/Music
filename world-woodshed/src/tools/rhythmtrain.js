/* World Woodshed — Smart rhythm: say how long you have, and the app picks what to work on (src/rhythmcoach.js).
   The card is at the top of Skills → Rhythm and on a page of its own, which also has What to train: More, Normal or
   Never for every group, style and exercise (src/rhythmmarks.js). Start plays the list as a session (src/ui/session.js). */
import '../ui/rhythmtrain.css';
import D from '../data.js';
import E from '../engine.js';
import Cur from '../curriculum.js';
import Coach, { LENGTHS } from '../rhythmcoach.js';
import { GROUPS, COACH_TOOLS } from '../rhythmmarks.js';
import { GYM } from '../content/gym.js';
import { h, tool, openTool, isMini, regionName, hooks } from '../ui/core.js';
import { blockDef } from '../routines.js';
import { startSession } from '../ui/session.js';
import { stage } from '../ui/layout.js';
import { pick } from '../ui/lines.js';
import { setMark } from '../ui/rhythmmarks.js';

/* The list stays while the page is redrawn or left for a moment; another length, mark or session asks for a new one */
let kept = null;
const sigOf = () => JSON.stringify([Coach.minutesNow(), Coach.marks(), !!E.state.settings.rhythmOnly, !!E.state.settings.rhythmNoGuitar, Cur.context().sessionNo]);
function planNow(fresh) {
  const sig = sigOf();
  if (fresh || !kept || kept.sig !== sig || Date.now() - kept.t > 15 * 60e3) kept = { sig, t: Date.now(), plan: Coach.plan(Coach.minutesNow()) };
  return kept.plan;
}

/* dock: on its own page, Start is in the dock (a function that gets the button); what: the What to train card, there */
export function trainCard({ dock, what } = {}) {
  const card = h('section', { class: 'card stack rt-card', 'aria-label': 'Train rhythm' });
  const start = h('button', { class: 'btn brass' + (dock ? '' : ' big'), type: 'button', onclick: () => {
    const min = Coach.minutesNow(), p = planNow(); if (!p.blocks.length) return;
    kept = null; startSession({ name: 'Rhythm', rhythm: true, endless: !min, blocks: p.blocks });
  } });
  function draw(fresh) {
    const min = Coach.minutesNow(), p = planNow(fresh), left = () => { kept.sig = sigOf(); }; // a mark made on the list changes that line only
    const put = (b, nb) => { const i = p.blocks.indexOf(b); if (nb) p.blocks[i] = nb; else p.blocks.splice(i, 1); p.minutes = p.blocks.reduce((a, x) => a + x.minutes, 0); p.short = p.minutes < (min || p.minutes); left(); draw(); };
    const other = b => put(b, Coach.another(p.blocks, b) || b);
    const never = b => setMark(b.key, -1, b.title, v => { if (v < 0) put(b, Coach.another(p.blocks, b)); else draw(); });
    const more = b => { Coach.setMark(b.key, Coach.mark(b.key) > 0 ? 0 : 1); left(); draw(); };
    const sheet = b => {
      const close = () => back.remove(), act = (text, fn) => h('button', { class: 'btn', type: 'button', onclick: () => { close(); fn(b); } }, text);
      const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } }, h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': b.title },
        h('div', { class: 'spread' }, h('h2', { text: b.title }), h('button', { class: 'btn small ghost', type: 'button', 'data-back-close': '', onclick: close }, 'Close')),
        h('p', { class: 'small', text: b.reason }), h('div', { class: 'stack' }, act('⇄ Another one', other), act(Coach.mark(b.key) > 0 ? '＋ More: take it off' : '＋ More of this', more), act('✕ Never this', never))));
      document.body.append(back);
    };
    const row = b => h('li', { class: 'brow cat-' + blockDef(b.type).cat }, h('div', { class: 'bmain' },
      h(isMini() ? 'button' : 'div', isMini() ? { class: 'btext', type: 'button', onclick: () => sheet(b) } : { class: 'btext' }, h('b', {}, b.title, b.isNew ? h('span', { class: 'badge brass', text: 'new' }) : null), h('span', { class: 'small muted', text: b.reason })),
      h('span', { class: 'mono small', text: b.minutes + 'm' }),
      isMini() ? null : h('div', { class: 'rt-acts' },
        h('button', { class: 'mbtn', type: 'button', title: 'Another one', 'aria-label': 'Another one instead of ' + b.title, onclick: () => other(b) }, '⇄'),
        h('button', { class: 'mbtn', type: 'button', title: 'More of this', 'aria-label': 'More of ' + b.title, 'aria-pressed': String(Coach.mark(b.key) > 0), onclick: () => more(b) }, '＋'),
        h('button', { class: 'mbtn', type: 'button', title: 'Never this', 'aria-label': 'Never ' + b.title, onclick: () => never(b) }, '✕'))));
    start.textContent = '▶ Start' + (min && p.minutes ? ' · ' + p.minutes + ' min' : ''); start.disabled = !p.blocks.length;
    const toWhat = what ? null : h('button', { class: 'btn ghost', type: 'button', onclick: () => openTool('rhythmtrain', { params: { what: 1 }, returnTab: 'skills' }) }, 'What to train');
    card.replaceChildren(...[
      h('h2', { text: 'Train rhythm' }),
      h('div', { class: 'chips rt-times', role: 'group', 'aria-label': 'How long' }, LENGTHS.map(m => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(m === min), 'aria-label': m ? m + ' minutes' : 'Until I stop', onclick: () => { E.setSetting('rhythmMinutes', m); draw(); } }, m ? m + (isMini() ? '' : ' min') : isMini() ? '∞' : 'Until I stop'))),
      p.blocks.length ? h('ol', { class: 'blocks static smartlist rt-list' }, p.blocks.map(row))
        : h('p', { text: E.state.settings.rhythmOnly ? 'Nothing is marked More yet, or it needs the guitar. Mark something in What to train, or switch off Only what I marked More.' : 'Everything is marked Never. Put something back in What to train.' }),
      p.blocks.length && !isMini() ? h('p', { class: 'small muted', text: 'Tap ＋ for more of an exercise: it turns orange and comes up about three times as often. ✕ means never.' }) : null,
      p.blocks.length && !min ? h('p', { class: 'small muted', text: 'Then it goes on, one at a time, until you finish.' }) : null,
      p.blocks.length && min && p.short ? h('p', { class: 'small', text: 'What you left on fills ' + p.minutes + ' of ' + min + ' minutes.' }) : null,
      what ? pick('What to train', what, 'What to train') : null,
      h('div', { class: 'row rt-foot' }, dock ? null : start, p.blocks.length ? h('button', { class: 'btn ghost', type: 'button', onclick: () => draw(true) }, 'Shuffle') : null, toWhat)
    ].filter(Boolean));
  }
  draw();
  if (dock) dock(start);
  card.redraw = draw;
  return card;
}

/* ---------- What to train ---------- */
const WORDS = [[1, 'More'], [0, 'Normal'], [-1, 'Never']];
function whatToTrain(changed) {
  const card = h('section', { class: 'card stack rt-what', id: 'rt-what', 'data-name': 'What to train' }), open = new Set();
  const save = fn => { fn(); draw(); changed(); };
  const tri = (key, name) => { const m = Coach.mark(key); return h('select', { class: 'rt-tri', 'data-mark': String(m), 'aria-label': name, onchange: e => save(() => Coach.setMark(key, +e.target.value)) }, WORDS.map(([v, t]) => h('option', { value: String(v), selected: v === m ? true : null, text: t }))); };
  const leaf = (key, name) => h('div', { class: 'rt-row' }, h('span', { text: name }), tri(key, name));
  const own = keys => { const n = keys.filter(k => Coach.marks()[k] !== undefined).length; return n ? ', ' + n + ' set by you' : ''; };
  const group = (key, name, keys, kids) => {
    const on = open.has(key);
    return h('div', { class: 'rt-group' }, h('div', { class: 'rt-row' },
      h('button', { class: 'rt-open', type: 'button', 'aria-expanded': String(on), 'data-k': key, onclick: () => { if (on) open.delete(key); else open.add(key); draw(); const b = card.querySelector('[data-k="' + key + '"]'); if (b) b.focus({ preventScroll: true }); } },
        h('span', { 'aria-hidden': 'true', text: on ? '▾' : '▸' }), h('b', { text: name }), h('span', { class: 'small muted', text: keys.filter(k => !k.startsWith('s:')).length + own(keys) })), tri(key, name)),
    on ? h('div', { class: 'rt-kids' }, kids()) : null);
  };
  const leaves = {
    ...Object.fromEntries(Object.keys(GROUPS).map(g => [g, GYM.filter(x => x.cat === g).map(x => ['gym:' + x.id, x.name])]))
  };
  Object.entries(COACH_TOOLS).forEach(([id, [g, , name]]) => leaves[g].push(['tool:' + id, name]));
  const styles = D.REGIONS.map(r => [r.id, D.RHYTHMS.filter(x => x.region === r.id).map(x => ['rhythm:' + x.id, x.name])]).filter(x => x[1].length);
  const flip = (key, text) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: E.state.settings[key] ? true : null, onchange: e => save(() => E.setSetting(key, e.target.checked)) }), text);
  function draw() {
    card.replaceChildren(...[
      h('h2', { text: 'What to train' }),
      h('p', { class: 'small muted', text: 'More (orange) comes up about three times as often, Never not at all, here and in the sessions on Practice. One exercise counts before its group, so you can keep one from a group that is off.' }),
      flip('rhythmOnly', 'Only what I marked More'), flip('rhythmNoGuitar', 'No guitar with me'),
      h('div', { class: 'rt-groups' }, Object.entries(GROUPS).map(([g, name]) => {
        if (g !== 'world') return leaves[g].length > 1 ? group('g:' + g, name, leaves[g].map(x => x[0]), () => leaves[g].map(x => leaf(...x))) : leaf('g:' + g, name);
        return group('g:world', name, styles.flatMap(([r, xs]) => ['s:' + r, ...xs.map(x => x[0])]), () => styles.map(([r, xs]) => group('s:' + r, regionName(r), xs.map(x => x[0]), () => xs.map(x => leaf(...x)))));
      })),
      Object.keys(Coach.marks()).length ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => save(() => E.setSetting('rhythmMarks', {})) }, 'Everything back to Normal') : null
    ].filter(Boolean));
  }
  draw();
  card.redraw = draw;
  return card;
}

tool('rhythmtrain', {
  noTime: true, item: ['what'], tab: 'skills', title: 'Smart rhythm', eyebrow: 'Rhythm · picked for you',
  desc: 'Say how long you have. The app picks what is due, what you are weakest at and a little that is new, from every rhythm and exercise it has. Mark anything More or Never.',
  render(body, ctx) {
    let card = null;
    const what = whatToTrain(() => { if (card) card.redraw(); });
    card = trainCard({ what, dock: start => ctx.dock({ play: start }) });
    body.append(stage({ play: card, side: what }));
    if (ctx.params.what) setTimeout(() => { if (!what.isConnected) return; if (isMini()) hooks.openCard(what, 'What to train'); else what.scrollIntoView({ block: 'nearest' }); }, 0);
    return () => {};
  }
});
