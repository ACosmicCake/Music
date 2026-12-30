/* World Woodshed — one page per thing (src/things.js): opening a thing from its name wherever it shows, Add to a routine,
   and Where it turns up, the links at the foot of its page. */
import D from '../data.js';
import E from '../engine.js';
import { h, toast, TOOLS, openTool, hooks } from './core.js';
import { KINDS, thing, turnsUp, placeIn, extra } from '../things.js';
import { playable } from '../mytunes.js';
import { toAtlas } from '../myrhythms.js';
import { newBlock, blockDef, blockTitle, describe, syncWeights } from '../routines.js';

/* the player's own things, for src/things.js */
extra.tune = id => { const t = E.getTune(id); return t ? playable(t) : null; };
extra.rhythm = id => { const r = (E.state.myRhythms || {})[String(id).replace(/^mine:/, '')]; return r ? toAtlas(r) : null; };
extra.song = id => { const s = E.getSong(id); return s ? { name: s.title, sub: 'Recording', block: { type: 'transcribe', settings: { song: id } } } : null; };
extra.piece = id => { const e = E.getLibEntry(id); return e ? { name: e.title, sub: e.by || '', block: { type: 'piece', params: { entry: id }, title: e.title } } : null; };

extra.setup = id => { const r = E.getSetup(id); return r ? { name: r.name, sub: r.ready ? 'Ready-made' : 'Yours', block: { type: 'sightread', params: { setup: r.id }, title: r.name } } : null; };

/* ---------- open ---------- */
const TOOL_OF = { scale: ['scale', 'id'], rhythm: ['rhythms', 'rhythm'], tune: ['repertoire', 'tune'], drill: ['drill', 'drill'], gym: ['gym', 'ex'] };
export function openThing(kind, id, { tonic, returnTab } = {}) {
  if (kind === 'lesson') { hooks.openLesson(D.LESSONS.find(l => l.id === id)); return; }
  if (kind === 'style') { hooks.openStyle(id); return; }
  if (kind === 'chord') { hooks.openChord(id); return; }
  if (kind === 'piece') { hooks.openPiece(id); return; }
  if (kind === 'song') { openTool('transcribe', { params: { song: id }, returnTab: 'library' }); return; }
  if (kind === 'setup') { openTool('sightread', { params: { setup: id }, returnTab }); return; }
  if (kind === 'tool') { openTool(id, { returnTab }); return; }
  if (kind === 'tech') {
    if (D.EXERCISES.some(x => x.id === id)) openTool('technique', { params: { exercise: id }, returnTab });
    else hooks.openGuide(id);
    return;
  }
  const [tool, key] = TOOL_OF[kind];
  openTool(tool, { params: Object.assign({ [key]: id }, tonic === undefined ? {} : { tonic }), returnTab });
}
/* A thing's name as a button that opens its page */
export const thingChip = (kind, id, opts = {}) => {
  const t = thing(kind, id); if (!t) return '';
  return h('button', { class: 'chip', onclick: () => openThing(kind, id, opts) }, opts.label || t.name);
};

/* Practise it: what to do with a thing, one row each: [name, one line, open] */
export const practiseCard = rows => h('section', { class: 'card practise-it' }, h('h2', { text: 'Practise it' }),
  rows.filter(Boolean).map(([name, line, go]) => h('button', { class: 'prac-row', type: 'button', onclick: go }, h('b', { text: name }), h('span', { class: 'small muted', text: line }))));

/* ---------- where it turns up ---------- */
const SHOWN = 8;
export function turnsUpStrip(kind, id, onGo) {
  const list = turnsUp(kind, id); if (!list.length) return null;
  const row = h('div', { class: 'related-row' });
  const tile = t => h('button', { class: 'rel-tile', 'data-thing': t.kind + ':' + t.id, onclick: () => { if (onGo) onGo(); openThing(t.kind, t.id, t.params); } },
    h('span', { class: 'small muted', text: t.kind === 'lesson' ? 'Lesson' + (E.lessonDone(t.id) ? ' · done' : '') : KINDS[t.kind] }), h('b', { text: t.name }));
  // a few of every kind first, so a style's twenty drills don't hide its tunes
  const first = [];
  for (let n = 0; first.length < Math.min(SHOWN, list.length) && n < list.length; n++) {
    [...new Set(list.map(t => t.kind))].forEach(k => { const t = list.filter(x => x.kind === k)[n]; if (t && first.length < SHOWN) first.push(t); });
  }
  const show = l => row.replaceChildren(...list.filter(t => l.includes(t)).map(tile));
  show(first);
  const more = list.length > first.length ? h('button', { class: 'btn small ghost', onclick: () => { show(list); more.remove(); row.children[first.length] && row.children[first.length].focus({ preventScroll: true }); } }, 'Show all ' + list.length) : null;
  return h('section', { class: 'related turns-up', 'aria-label': 'Where it turns up' }, h('h2', { class: 'eyebrow', text: 'Where it turns up' }), row, more);
}

/* ---------- Add to a routine ---------- */
export const nextUp = () => (Array.isArray(E.state.settings.nextUp) ? E.state.settings.nextUp.filter(b => b && b.type) : []);
export const setNextUp = list => E.setSetting('nextUp', list);
/* What a session starts with: the blocks waiting for it, taken once */
export function takeNextUp() { const l = nextUp(); if (l.length) setNextUp([]); return l; }

const blockFrom = spec => {
  const { type, ...rest } = JSON.parse(JSON.stringify(spec));
  return newBlock(type, Object.assign({ minutes: blockDef(type).minutes }, rest));
};
/* The sheet: the next session, each of your routines, or a new one. t: a thing with a block, or { name, block } */
export function addSheet(t) {
  const opener = document.activeElement;
  const close = () => { back.remove(); document.removeEventListener('keydown', esc, true); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  const min = t.block.minutes || blockDef(t.block.type).minutes;
  // a row says what a tap will do, then what it did, and a second tap takes it back
  const row = (name, what, add) => {
    let undo = null;
    const sub = h('span', { class: 'small muted', text: what });
    const b = h('button', { class: 'add-row', type: 'button', onclick: () => {
      if (undo) { undo(); undo = null; sub.textContent = what; b.classList.remove('on'); return; }
      const r = add(); if (!r) return;
      undo = r.undo; sub.textContent = r.said + ' Tap to undo.'; b.classList.add('on');
    } }, h('span', { class: 'add-mark', 'aria-hidden': 'true' }), h('span', {}, h('b', { text: name }), sub));
    return b;
  };
  const ses = E.session(), running = ses && !ses.parked;
  const now = running
    ? row('This session', 'Comes after the block you are on, ' + min + ' min', () => { const b = Object.assign(blockFrom(t.block), { extra: true, elapsed: 0, done: false, skipped: false }); ses.blocks.splice(ses.idx + 1, 0, b); E.sessionChanged(); return { said: 'Added.', undo: () => { ses.blocks = ses.blocks.filter(x => x !== b && x.id !== b.id); E.sessionChanged(); } }; })
    : row('Next session only', 'Goes in first, ' + min + ' min', () => { const b = blockFrom(t.block); setNextUp(nextUp().concat([b])); return { said: 'Your next session starts with it.', undo: () => setNextUp(nextUp().filter(x => x.id !== b.id)) }; });
  const mine = E.routines().map(r => {
    const fill = placeIn(r, t.block).fill;
    return row(r.name, fill >= 0 ? 'Fills the ' + blockTitle(r.blocks[fill]) + ' block' : 'New block, ' + min + ' min', () => {
      const cur = E.getRoutine(r.id); if (!cur) return null;
      const before = JSON.parse(JSON.stringify(cur)), after = JSON.parse(JSON.stringify(cur)), i = placeIn(after, t.block).fill;
      if (i >= 0) after.blocks[i].settings = Object.assign({}, after.blocks[i].settings, t.block.settings);
      else after.blocks.push(blockFrom(t.block));
      syncWeights(after);
      E.saveRoutine(after);
      return { said: 'Added.', undo: () => E.saveRoutine(before) };
    });
  });
  const fresh = h('button', { class: 'add-row', type: 'button', onclick: () => {
    const r = { id: E.uid('r'), name: t.name, breaks: false, blocks: [blockFrom(t.block)] };
    syncWeights(r); E.saveRoutine(r); close(); toast('New routine: ' + t.name);
    if (hooks.editRoutine) hooks.editRoutine(r.id);
  } }, h('span', { class: 'add-mark plus', 'aria-hidden': 'true' }), h('span', {}, h('b', { text: 'A new routine' }), h('span', { class: 'small muted', text: 'Starts with this' })));
  const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet add-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add to a routine' },
      h('div', { class: 'spread' }, h('h2', { text: 'Add to' }), h('button', { class: 'btn small ghost', type: 'button', 'data-back-close': '', onclick: close }, 'Done')),
      h('p', { class: 'small muted', text: t.name }), now, mine, fresh));
  document.addEventListener('keydown', esc, true);
  document.body.append(back);
  back.querySelector('.add-row').focus({ preventScroll: true });
}
export const addBtn = (t, cls = 'btn small') => (t && t.block ? h('button', { class: cls + ' add-btn', type: 'button', 'aria-label': 'Add to a routine', onclick: () => addSheet(t) }, '＋ ', h('span', { class: 'add-long', text: 'Add to a routine' }), h('span', { class: 'add-short', text: 'Routine' })) : '');
/* A whole tool as a block, where a block type opens it */
export function toolThing(id) {
  const type = blockDef(id).tool === id ? id : null;
  return type && TOOLS[id] ? { kind: 'tool', id, name: TOOLS[id].title, block: { type } } : null;
}
/* The blocks waiting for the next session, on Practice: what they are, and a way to drop them */
export function nextUpLine() {
  const l = nextUp(); if (!l.length) return '';
  return h('div', { class: 'next-up' }, h('span', { class: 'small muted', text: 'Your next session starts with' }),
    l.map(b => h('span', { class: 'chip next-chip' }, (b.title || (Object.keys(b.settings || {}).length ? describe(b).split(' · ')[0] : blockTitle(b))),
      h('button', { class: 'next-x', type: 'button', 'aria-label': 'Take it out', onclick: () => setNextUp(nextUp().filter(x => x.id !== b.id)) }, '✕'))));
}
