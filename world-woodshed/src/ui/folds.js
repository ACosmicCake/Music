/* World Woodshed — long lists folded by group: one row per group with how many are in it, its items drawn when it is
   first opened. A group left open is open again when you come back to the list (until the app closes), so Back
   lands where you were. */
import { h } from './core.js';

const open = new Map();
/* Open a group from outside, before its list is drawn: the style of the drill you came from */
export const openFold = (key, on = true) => { open.set(key, on); };

/* key: the group's own name across the app ('drill:cuba'); title and sub: its row; draw: returns what goes inside
   (an element or a list); start: open the first time */
export function Fold(key, title, sub, draw, start = false) {
  const body = h('div', { class: 'stack lf-body' });
  let drawn = false;
  const fill = () => { if (!drawn) { drawn = true; body.append(...[draw()].flat().filter(Boolean)); } };
  const on = open.has(key) ? open.get(key) : start;
  if (on) fill();
  const d = h('details', { class: 'list-fold', open: on ? true : null, 'data-fold': key },
    h('summary', {}, h('b', { text: title }), h('span', { class: 'small muted', text: sub })), body);
  d.addEventListener('toggle', () => { open.set(key, d.open); if (d.open) fill(); });
  return d;
}
/* The folds of one list, close together */
export const Folds = list => h('div', { class: 'list-folds' }, list);
