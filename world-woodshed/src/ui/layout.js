/* World Woodshed — two columns on a laptop, one after the other on a phone (skills.css, .cols) */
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
