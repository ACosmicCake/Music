/* World Woodshed — two columns on a laptop, one after the other on a phone (skills.css, .cols, .stage) */
import E from '../engine.js';
import { view, h, hooks } from './core.js';
/* The laptop's left menu (skills.css): the search, and today's minutes under the sections. On a phone they are hidden. */
export function bootSide() {
  const day = document.querySelector('#side-day');
  document.querySelector('#side-search').onclick = () => document.querySelector('#search-btn').click();
  day.onclick = () => hooks.openProgress();
  const paint = () => {
    const sk = E.streaks(), min = Math.floor(sk.todayMin);
    day.replaceChildren(h('span', { class: 'small', text: min + ' of ' + sk.goal + ' min today' }), h('span', { class: 'gl-bar' }, h('i', { style: { width: Math.min(100, 100 * sk.todayMin / (sk.goal || 1)) + '%' } })));
  };
  E.onChange(paint); hooks.onScreen.push(paint);
  paint();
}
export function cols(left, right, into = view) {
  const l = left.flat().filter(Boolean), r = right.flat().filter(Boolean);
  const box = h('div', { class: 'cols' }, l.length ? h('div', { class: 'col' }, l) : null, r.length ? h('div', { class: 'col' }, r) : null);
  into.append(box);
  return box;
}

/* A tool's page, with what you play from first (Pan's request): the notes, the neck or the chart, and what you do with
   them (play); then the words about it (read), folded under label on a phone and open beside it on a laptop; then its
   cards of options and whatever else belongs with it (side). read and side make the right column from 1100 px wide;
   even: the right column is the wider one (you pick at the left and see it at the right). */
const TWO = window.matchMedia ? window.matchMedia('(min-width: 1100px) and (min-height: 480px)') : { matches: false, addEventListener() {}, removeEventListener() {} };
export function stage({ play, read, side, even, label = 'How to play it' }) {
  const list = x => [x].flat(2).filter(Boolean), r = list(read);
  const more = r.length ? h('details', { class: 'card st-read', open: TWO.matches ? true : null }, h('summary', { text: label }), h('div', { class: 'stack' }, r)) : null;
  if (more) {
    const wide = () => { if (!box.isConnected) TWO.removeEventListener('change', wide); else more.open = TWO.matches; };
    TWO.addEventListener('change', wide);
  }
  const tabs = more && list(play).map(x => (x.querySelector ? x.querySelector('.panes') : null)).find(Boolean);
  if (tabs) tabs.about(more, label);
  const right = [more, ...list(side)].filter(Boolean);
  const box = h('div', { class: 'stage' + (even ? ' even' : '') }, h('div', { class: 'st-play' }, list(play)), right.length ? h('div', { class: 'st-side' }, right) : null);
  return box;
}

/* What you play from in parts, for the mini layout (mini.js): there one part shows at a time, with a strip of their names
   under it, so nothing is below the fold. Everywhere else they stand one under the other as they always did.
   list: [[name, element]]; a part that is empty or hidden has no name in the strip. The one picked is kept by key while the app runs. */
const picked = {};
export function panes(list, key) {
  const parts = list.filter(p => p && p[1]).map(([name, el]) => [name, h('div', { class: 'pn stack' }, el)]);
  const strip = h('div', { class: 'pn-strip', role: 'group', 'aria-label': 'What to show' });
  const box = h('div', { class: 'panes stack' }, parts.map(p => p[1]), strip);
  let more = null;
  const full = p => p[1].innerHTML && [...p[1].children].some(x => !x.hidden && (x.children.length || x.textContent || x.tagName === 'svg'));
  const draw = () => {
    const xs = parts.filter(full), on = xs.find(p => p[0] === picked[key]) || xs[0];
    parts.forEach(p => p[1].classList.toggle('on', p === on));
    const names = xs.length > 1 ? xs.map(p => h('button', { type: 'button', 'aria-pressed': String(p === on), onclick: () => { picked[key] = p[0]; draw(); } }, p[0])) : [];
    if (more) names.push(h('button', { type: 'button', onclick: () => hooks.openCard(more[0], more[1]) }, 'About'));
    strip.replaceChildren(...names);
  };
  box.redraw = draw;
  box.show = name => { picked[key] = name; draw(); };
  box.about = (el, label) => { more = [el, label]; draw(); };
  draw();
  return box;
}
