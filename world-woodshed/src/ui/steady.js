/* World Woodshed — keeping a view still while it redraws (the finders: What chord is this?, What scale is
   this?, the identifier and Name it). They rebuild their results on every tap or note heard, and the page
   jumped up and down under the player's finger. Steady(root):
   - run(anchor, redraw): redraws, then scrolls the page (or the scrolling panel round root) by however far
     the anchor moved, so it stays where it was on screen. The anchor is an element kept across the redraw
     (the neck) or the key of one rebuilt by it (`data-k` on the button tapped); none keeps the scroll as it was.
   - a spacer (`pad`, put it at the end of root) is grown when the results get shorter, so the page can't be
     cut short under the player and snap up; it is worked out afresh on every run, so it never outgrows
     what the view being read needs.
   - lists that scroll on their own (`data-keep="<name>"`) keep their scroll across the redraw.
   - hold(el): a block above the anchor never shrinks while notes are being entered (its tallest height so
     far), so the neck under it doesn't bounce; release() lets it go (Clear, another mode). */
import { h } from './core.js';

export function scrollerOf(el) {
  for (let p = el && el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return document.scrollingElement || document.documentElement;
}

const byKey = (root, k) => {
  if (k == null) return null;
  for (const e of root.querySelectorAll('[data-k]')) if (e.dataset.k === k) return e;
  return null;
};

export function Steady(root) {
  const pad = h('div', { class: 'steady-pad', 'aria-hidden': 'true' });
  const held = new Set();
  let busy = false, first = true; // the first drawing of a page has nowhere to stay: it starts at the top
  function run(anchor, redraw) {
    if (busy || !root.isConnected) { redraw(); return; }
    busy = true;
    try {
      const sc = scrollerOf(root);
      const top0 = sc.scrollTop;
      const find = () => (typeof anchor === 'string' ? byKey(root, anchor) : anchor && anchor.isConnected ? anchor : null);
      const a0 = first ? null : find(), y0 = a0 ? a0.getBoundingClientRect().top : null;
      const inner = new Map([...root.querySelectorAll('[data-keep]')].map(e => [e.dataset.keep, e.scrollTop]));
      pad.style.height = '';
      first = false;
      redraw();
      root.querySelectorAll('[data-keep]').forEach(e => { const t = inner.get(e.dataset.keep); if (t) e.scrollTop = t; });
      held.forEach(el => { if (el.isConnected) el.style.minHeight = Math.max(parseFloat(el.style.minHeight) || 0, el.getBoundingClientRect().height) + 'px'; });
      const a1 = find(), y1 = a1 && y0 !== null ? a1.getBoundingClientRect().top : null;
      // from where the scroll is now: the browser's own scroll anchoring may already have moved it
      const want = Math.max(0, y1 !== null ? sc.scrollTop + y1 - y0 : top0);
      const room = sc.scrollHeight - sc.clientHeight;
      if (want > room && pad.isConnected) pad.style.height = Math.ceil(want - room) + 'px';
      if (Math.abs(sc.scrollTop - want) > 0.5) sc.scrollTop = want;
    } finally { busy = false; }
  }
  return {
    pad, run,
    hold(el) { held.add(el); },
    release() { held.forEach(el => { el.style.minHeight = ''; }); pad.style.height = ''; }
  };
}
