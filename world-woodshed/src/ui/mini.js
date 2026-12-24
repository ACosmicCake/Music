/* World Woodshed — the mini layout: the app on a 3-inch phone (Pan's Unihertz Jelly Star, 240 px wide), html.mini,
   set by applyDisplay in core.js. One slim bar at the top (Back, the page's name, the search on a tab, •••) takes the
   place of the app's name, the page's own heading and its row of buttons; what you play from and its dock fill the
   rest. Everything else a page or a tool has is in ••• : its star, Add to a routine, its options and explanations
   (each opens as a page of its own over the tool, which plays on), the tuner, the search and Settings.
   The pages are the same ones as everywhere: the bar reads their heading and Back button, the menu their buttons and
   the cards beside what you play from (.st-side in layout.js), so a new page or tool gets this by itself. */
import { h, ui, view, hooks, TOOLS, isMini, back, go, TABS } from './core.js';
import { openStand } from './stand.js';
import { optionsCard } from './dock.js';
import { pageMenu } from './lines.js';
import './mini.css';

const ICONS = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>'
};
const icon = k => { const b = h('span', { class: 'mn-ic', 'aria-hidden': 'true' }); b.innerHTML = ICONS[k]; return b; };

const backBtn = h('button', { class: 'gear mn-back', type: 'button', 'aria-label': 'Back', onclick: () => goBack() }, icon('back'));
const title = h('div', { class: 'mn-title', 'aria-hidden': 'true' }); // the page keeps its heading for a screen reader
const moreBtn = h('button', { class: 'gear mn-more', type: 'button', 'aria-label': 'More', 'aria-expanded': 'false', onclick: () => openMenu() }, icon('more'));

const own = sel => view.querySelector(sel);
const onTab = () => !ui.runner && TABS.some(t => t[0] === ui.tab);
function goBack() { const b = own('.rh-back'); if (b) b.click(); else back(() => go(ui.tab || 'today')); }

/* ---------- the bar ---------- */
function paint() {
  if (!isMini()) return;
  const head = own('.rh-title') || own('h1') || own('h2');
  view.querySelectorAll('.mn-src').forEach(x => { if (x !== head) x.classList.remove('mn-src'); });
  if (head) head.classList.add('mn-src');
  const said = own('[data-bar]'); // a tool that changes what it is on (the scale and its frets) says it here
  const words = said ? said.dataset.bar : onTab() ? TABS.find(t => t[0] === ui.tab)[1] : head ? head.textContent : 'World Woodshed';
  if (title.textContent !== words) title.textContent = words;
  title.classList.toggle('long', words.length > 17);
  backBtn.hidden = onTab();
  document.body.classList.toggle('mn-tab', onTab());
  follow();
}

/* ---------- pages over the page: the menu, and any card of the tool ---------- */
const layers = [];
export function layer(name, body, { menu, done } = {}) {
  const from = document.activeElement;
  const me = { name, body };
  me.close = focus => {
    const i = layers.indexOf(me); if (i < 0) return;
    layers.splice(i, 1);
    if (done) done();
    me.el.remove();
    if (menu) moreBtn.setAttribute('aria-expanded', 'false');
    if (focus && from && from.isConnected) from.focus({ preventScroll: true });
  };
  me.el = h('section', { class: 'mn-layer' + (menu ? ' mn-menu' : ''), role: 'dialog', 'aria-label': name, tabindex: '-1' },
    h('div', { class: 'mn-top' }, h('button', { class: 'gear', type: 'button', 'aria-label': 'Close', 'data-back-close': '', onclick: () => me.close(true) }, icon('back')), h('div', { class: 'mn-title' + (name.length > 17 ? ' long' : ''), text: name })),
    h('div', { class: 'mn-body' }, body));
  document.body.append(me.el);
  layers.push(me);
  me.el.focus({ preventScroll: true });
  return me;
}
export const closeLayers = () => { while (layers.length) layers[layers.length - 1].close(false); };

/* A card of the tool, opened over it: it is the same element, moved here and put back, so what you set works at once */
export const nameOf = el => {
  if (el.dataset.name) return el.dataset.name;
  const t = el.matches('details') ? el.querySelector(':scope > summary') : el.querySelector('h2, h3, h4, .eyebrow');
  return t ? t.textContent.trim() : '';
};
export function openCard(el, name) {
  const home = document.createComment('mini');
  if (el.parentNode) el.replaceWith(home);
  const wasOpen = el.open; if (el.matches('details')) el.open = true;
  const me = layer(name, el, { done: () => { if (el.matches('details')) el.open = wasOpen; if (home.isConnected) home.replaceWith(el); else el.remove(); } });
  me.card = { el, home, loose: !home.parentNode };
  me.el.classList.add('mn-card');
  return me;
}
/* The tool drew itself again under an open card (a setting that changes the whole page): show the new card, where it was */
function follow() {
  const me = layers.find(l => l.card && !l.card.loose && !l.card.home.isConnected); if (!me) return;
  const at = me.el.querySelector('.mn-body').scrollTop, next = cards().find(c => c[0] === me.name);
  me.close(false);
  if (next) openCard(next[1], next[0]).el.querySelector('.mn-body').scrollTop = at;
}

/* ---------- ••• ---------- */
/* the tool's cards that aren't on its page here: [name, element] */
function cards() {
  const out = [], seen = new Set();
  const add = el => { const n = nameOf(el); if (n && !el.hidden && !seen.has(n)) { seen.add(n); out.push([n, el]); } };
  view.querySelectorAll('.stage > .st-side').forEach(side => [...side.children].forEach(add));
  view.querySelectorAll('.mn-aside').forEach(add);
  return out;
}
function openMenu() {
  if (layers.length) { closeLayers(); return; }
  const rows = [], me = { close() {} };
  const row = (label, fn, cls) => rows.push(h('button', { class: 'mn-row' + (cls ? ' ' + cls : ''), type: 'button', onclick: () => { me.close(false); fn(); } }, label));
  const tool = ui.runner && TOOLS[ui.runner.id];
  if (tool) {
    const star = own('.rh-titlerow .fav-star');
    if (star) row(star.getAttribute('aria-pressed') === 'true' ? '★ In your favourites' : '☆ Favourite', () => star.click());
    view.querySelectorAll('.rh-acts > button:not(.rh-info)').forEach(b => { if (!b.hidden && !b.disabled) row(b.classList.contains('add-btn') ? '＋ Add to a routine' : b.textContent.trim(), () => b.click()); });
    const o = optionsCard(), list = cards().filter(([, el]) => el.dataset.row === undefined);
    view.querySelectorAll('.mn-act').forEach(b => { if (!b.hidden && !b.disabled) row(b.textContent.trim(), () => b.click()); });
    if (o) row('Options', () => openCard(o, 'Options'));
    list.forEach(([n, el]) => row(n, () => openCard(el, n)));
    if (tool.desc && !own('.st-read')) row('About this tool', () => layer('About', h('p', { text: tool.desc })));
    const foot = own('.rh-foot');
    if (foot && foot.children.length) row('Goes well with', () => openCard(foot, 'Goes well with'));
  } else if (onTab()) pageMenu[ui.tab]().filter(Boolean).forEach(([label, fn]) => row(label, fn));
  else view.querySelectorAll('.mn-act, .add-btn').forEach(b => { if (!b.disabled) row(b.classList.contains('add-btn') ? '＋ Add to a routine' : b.textContent.trim(), () => b.click()); });
  if (!tool) view.querySelectorAll('.mn-aside[data-menu]').forEach(el => row(nameOf(el), () => openCard(el, nameOf(el))));
  if (rows.length) rows[rows.length - 1].classList.add('last');
  row('Tuner', () => openStand('tuner'));
  row('Click and drone', () => openStand('click'));
  row('What am I playing?', () => openStand('name'));
  if (!onTab()) row('Search', () => document.getElementById('search-btn').click());
  if (!ui.runner || ui.runner.id !== 'progress') row('Progress', () => hooks.openProgress());
  if (!ui.runner || ui.runner.id !== 'settings') row('Settings', () => hooks.openSettings());
  Object.assign(me, layer(tool ? title.textContent : 'More', h('div', { class: 'mn-rows' }, rows), { menu: true }));
  moreBtn.setAttribute('aria-expanded', 'true');
}
hooks.miniMenu = openMenu; hooks.openCard = openCard;

/* ---------- the Sing it line: a few seconds as a tool opens, then its space is the tool's ---------- */
let singT = 0;
function flashSing() {
  clearTimeout(singT);
  document.body.classList.add('mn-sing'); // it takes the title's place in the bar
  singT = setTimeout(() => document.body.classList.remove('mn-sing'), 2500);
}

export function bootMini() {
  const row = document.querySelector('.topbar-inner'), end = row.querySelector('.topbar-end');
  row.prepend(backBtn, title); end.append(moreBtn);
  let queued = false;
  const soon = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; paint(); }); };
  new MutationObserver(soon).observe(view, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-bar'] });
  hooks.onScreen.push((id, same) => { if (!same) { closeLayers(); if (id && TOOLS[id]) flashSing(); } soon(); });
  hooks.onMini = () => { closeLayers(); paint(); };
  window.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || !layers.length || document.querySelector('.sheet-back')) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); layers[layers.length - 1].close(true);
  }, true);
  paint();
}
