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
