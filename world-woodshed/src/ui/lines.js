/* World Woodshed — what the pages written for the mini layout (src/ui/mini.js) are made of: lists with one line each,
   and what a tab puts behind its •••. On its own, so the tabs can use it before mini.js has loaded. */
import { h, hooks } from './core.js';

/* One line of a list, for the pages written for this layout: its name, a word about it at the right, and what a tap
   does. play: a second button at its end that starts it ([label, fn]) in place of the › */
export const line = (name, meta, open, play) => h('div', { class: 'mn-line' },
  h('button', { class: 'mn-go', type: 'button', onclick: open }, h('b', { text: name }), meta ? h('span', { class: 'small muted', text: meta }) : null, play ? null : h('span', { class: 'mn-chev', 'aria-hidden': 'true', text: '›' })),
  play ? h('button', { class: 'mn-play', type: 'button', 'aria-label': play[0], onclick: play[1] }, '▶') : null);
export const lines = (...xs) => h('div', { class: 'mn-lines' }, xs.flat().filter(Boolean));

/* What else a tab has, from its own page: pageMenu.today = () => [[label, fn]] */
export const pageMenu = { today: () => [], library: () => [], skills: () => [], world: () => [] };

/* A card of choices a tool has on its page, one button in the mini layout: what is picked, and a tap opens the card
   (class mn-aside, hidden there) as a page of its own. Nothing is drawn in the other layouts. */
export const pick = (label, card, name) => h('button', { class: 'mn-only mn-pick', type: 'button', onclick: () => hooks.openCard(card, name) }, h('b', { text: label }), h('span', { 'aria-hidden': 'true', text: '▾' }));

/* A page of long sections as a list of their names in the mini layout: each opens as a page of its own.
   list: [[name, element, a word about it]]; the elements stay on the page, out of sight, so what draws into them still does */
export const parts = list => {
  list.forEach(([name, el]) => { el.classList.add('mn-aside'); el.dataset.name = name; el.dataset.row = ''; }); // data-row: listed on the page, so ••• leaves it out
  return [lines(list.map(([name, el, meta]) => line(name, meta, () => hooks.openCard(el, name)))), ...list.map(x => x[1])];
};
/* The same for the folds a page has: they become one list where the first one stood */
/* The name on a fold's line: its title, without the word about it that stands beside it */
export const foldName = d => { const s = d.querySelector(':scope > summary'), b = s && s.querySelector('h2, h3, h4, b'); return s ? (b || s).textContent.trim() : ''; };
export function foldParts(root) {
  const all = [...root.children].filter(x => x.tagName === 'DETAILS'); if (!all.length) return;
  const at = document.createComment(''); all[0].before(at);
  at.replaceWith(...parts(all.map(d => [foldName(d), d])));
}
