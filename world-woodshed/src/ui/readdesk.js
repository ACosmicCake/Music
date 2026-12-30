/* World Woodshed — Sight-reading's setups on the page: the one that is open (`Desk`), the row of pinned ones above the
   staff, saving, and the list of all of them. The switches are kept while you play with them (settings.reading), so
   leaving and coming back finds them as they were, saved or not; a dot after a name says they differ from the saved ones.
   How you read (tempo, click, cursor, keep going) isn't part of that difference: your own setup just remembers it. */
import E from '../engine.js';
import { h, toast } from './core.js';
import { clean, sameCfg, startWith, readyOf, words, suggestName, EXERCISES } from '../content/readsetup.js';
import { mixOf, progress } from '../readsaved.js';
import { addBtn } from './things.js';
import { thing } from '../things.js';
import './readboard.css';

const HOW = ['bpm', 'cursor', 'click', 'clickBars', 'on'];
const pickHow = c => Object.fromEntries(HOW.map(k => [k, c[k]]));
const music = c => Object.assign({}, c, { bpm: 60, cursor: 'note', click: 'accent', clickBars: 1, on: true });
export const sameMusic = (a, b) => sameCfg(music(a), music(b));

/* The setup that is open: { id, cfg }. params: what the tool was opened with (a setup, an exercise, a key). */
export function Desk(p, onChange) {
  const kept = E.state.settings.reading || {};
  let id = null, cfg = null, mix = null;
  const rec = () => (id ? E.getSetup(id) : null);
  const keep = () => E.setSetting('reading', { id, cfg });
  const lastTempo = () => (E.state.settings.readingBpm || {});
  function open(next, { how } = {}) {
    const r = E.getSetup(next); if (!r) return false;
    id = r.id; mix = r.mix ? mixOf(E.state.readSetups, r) : null;
    const base = mix ? (mix[0] || readyOf(startWith())).cfg : r.cfg;
    // a ready-made one comes at the tempo you left it at, with the click and cursor you use now
    cfg = clean(r.ready || mix ? Object.assign({}, base, how || (cfg ? pickHow(cfg) : {}), { bpm: lastTempo()['s:' + id] || base.bpm }) : base);
    keep(); return true;
  }
  const byEx = ex => { const all = E.listSetups().filter(x => x.cfg && x.cfg.ex === ex); return all.sort((a, b) => b.last - a.last)[0]; };
  function start() {
    if (p.setup && open(p.setup)) return;
    if (kept.cfg && (!kept.id || E.getSetup(kept.id))) { id = kept.id || null; cfg = clean(kept.cfg); const r = rec(); mix = r && r.mix ? mixOf(E.state.readSetups, r) : null; }
    else open(startWith((E.state.skills.reading || {}).top));
    // the exercise or the key a link asks for (a weak spot, an older routine block)
    const ex = { notes: 'notes', rhythm: 'rhythm', melody: 'melody', keys: 'notes' }[p.mode];
    if (ex && (mix || cfg.ex !== ex)) { const r = byEx(ex); if (r) open(r.id); }
    if (p.key) { const sigs = p.ex === 'sigs'; cfg = clean(Object.assign({}, cfg, { ex: sigs ? 'sigs' : cfg.ex, keys: sigs ? [...new Set(['C', 'G', 'F', 'D', 'Bb', p.key])] : [p.key], noSig: false, lean: true })); mix = null; }
  }
  const me = {
    saved: new Set(), // told when a new setup is saved (the list of them, when it is open)
    get id() { return id; }, get cfg() { return cfg; }, get mix() { return mix; },
    get name() { const r = rec(); return r ? r.name : 'Your own switches'; },
    get ready() { return !!(id && readyOf(id)); },
    rec,
    changed() { const r = rec(); return !r || (!r.mix && !sameMusic(r.cfg, cfg)); },
    // where a reading counts: this setup, or your own loose mix of switches
    get key() { return me.changed() ? 'mix' : id; },
    open(next) { const r = open(next); if (r) onChange(true); return r; },
    set(next, { music: heard = true } = {}) {
      const was = cfg; cfg = clean(next); if (mix && !sameMusic(was, cfg)) { mix = null; id = null; }
      const r = rec();
      if (r && !me.changed() && !sameCfg(cfg, was)) {
        if (r.ready || r.mix) E.setSetting('readingBpm', Object.assign({}, lastTempo(), { ['s:' + id]: cfg.bpm }));
        else if (!sameCfg(r.cfg, cfg)) E.saveSetup(Object.assign({}, r, { cfg }));
      }
      keep(); if (heard) onChange(true); else onChange(false);
    },
    revert() { const r = rec(); if (r && !r.mix) { cfg = clean(Object.assign({}, r.cfg, pickHow(cfg))); keep(); onChange(true); } },
    save() { const r = rec(); if (!r || r.ready) return; E.saveSetup(Object.assign({}, r, { cfg })); toast('Saved: ' + r.name); onChange(false); },
    saveAs(name) { const r = E.saveSetup({ name: name.trim() || suggestName(cfg, names()), cfg, pin: true }); id = r.id; mix = null; keep(); toast('Saved: ' + r.name + '. It is above the staff, and in All setups.'); onChange(false); me.saved.forEach(f => f()); },
    suggest: () => suggestName(cfg, names()),
    gone(x) { if (id === x) { id = null; mix = null; keep(); } onChange(false); }
  };
  const names = () => E.listSetups().map(x => x.name);
  start();
  return me;
}

const when = t => { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
/* how it goes, in a line: last read, accuracy and whether it is getting better, the best clean tempo */
export function progressLine(r) {
  const p = progress(r); if (!p) return '';
  const pc = x => Math.round(x * 100) + '%';
  return 'Read ' + when(p.last) + ' · ' + pc(p.now) + (p.before !== null && Math.abs(p.now - p.before) >= 0.03 ? (p.now > p.before ? ' (up from ' : ' (down from ') + pc(p.before) + ')' : '') + (p.best ? ' · clean at ' + p.best + ' bpm' : '');
}
const about = r => (r.about ? r.about : r.mix ? 'In turn: ' + mixOf(E.state.readSetups, r).map(x => x.name).join(', ') + '.' : words(r.cfg));

/* ---------- saving: shown once the switches differ from what is saved ---------- */
export function SaveBar(desk) {
  const el = h('div', { class: 'row sd-acts', hidden: true });
  let naming = false, was = '';
  const btn = (t, fn, cls = '') => h('button', { type: 'button', class: 'btn small ' + cls, onclick: fn }, t);
  function paint(force) {
    const cur = desk.rec(), changed = desk.changed(), mine = cur && !cur.ready, now = [changed, naming, desk.id, mine].join();
    if (now === was && !force) return; // a name being typed stays
    was = now; el.hidden = !changed;
    if (!changed) { naming = false; el.replaceChildren(); return; }
    if (naming) {
      const done = () => { naming = false; desk.saveAs(box.value); }, stop = () => { naming = false; paint(); };
      const box = h('input', { type: 'text', value: desk.suggest(), 'aria-label': 'Name of this setup', maxlength: 60, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); done(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } } });
      el.replaceChildren(box, btn('Save', done, 'brass'), btn('Cancel', stop, 'ghost'));
      box.focus({ preventScroll: true }); box.select();
      return;
    }
    el.replaceChildren(...[mine ? btn('Save changes', () => desk.save(), 'brass') : null, btn(mine ? 'Save as new' : 'Save this setup', () => { naming = true; paint(); }, mine ? '' : 'brass'),
      cur ? btn('Undo changes', () => desk.revert(), 'ghost') : null].filter(Boolean));
  }
  paint(true);
  return { el, paint };
}

/* ---------- the row above the staff ---------- */
export function SetupRow(desk) {
  const el = h('div', { class: 'sd-chips', role: 'group', 'aria-label': 'Your setups' });
  function paint() {
    const cur = desk.rec(), changed = desk.changed(), pins = E.listSetups().filter(x => x.pin && (!cur || x.id !== cur.id));
    const chip = (name, on, tap, dot) => h('button', { type: 'button', class: 'chip sd-chip', 'aria-pressed': on ? 'true' : 'false', 'aria-label': name + (dot ? ', changed since it was saved' : ''), onclick: tap }, name, dot ? h('span', { class: 'sd-dot', 'aria-hidden': 'true', text: '•' }) : null);
    el.replaceChildren(h('button', { type: 'button', class: 'chip sd-all', onclick: () => setupsSheet(desk) }, 'All setups ▾'),
      chip(desk.name, true, () => setupsSheet(desk), !!cur && changed), ...pins.map(r => chip('★ ' + r.name, false, () => desk.open(r.id))));
  }
  paint();
  return { el, paint };
}

/* ---------- all setups ---------- */
export function setupsSheet(desk) {
  const opener = document.activeElement;
  let mixing = null, open = null, renaming = null; // mixing: the ids ticked so far
  const close = () => { desk.saved.delete(paint); back.remove(); document.removeEventListener('keydown', esc, true); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (renaming) { renaming = null; paint(); } else close(); } };
  const list = h('div', { class: 'sd-list' });
  const btn = (t, fn, cls = '') => h('button', { type: 'button', class: 'btn small ' + cls, onclick: fn }, t);
  const row = r => {
    if (mixing) {
      const ok = r.cfg && !['notes', 'sigs'].includes(r.cfg.ex); if (!ok) return '';
      return h('label', { class: 'check sd-row' }, h('input', { type: 'checkbox', checked: mixing.includes(r.id) ? true : null, onchange: e => { mixing = e.target.checked ? mixing.concat(r.id) : mixing.filter(x => x !== r.id); paintMix(); } }), h('span', {}, h('b', { text: r.name }), h('span', { class: 'small muted', text: about(r) })));
    }
    const line = progressLine(r), more = open === r.id;
    const name = h('button', { type: 'button', class: 'sd-open', onclick: () => { close(); desk.open(r.id); } }, h('b', { text: r.name }), desk.id === r.id ? h('span', { class: 'badge brass', text: 'open' }) : null, h('span', { class: 'small muted', text: about(r) }), line ? h('span', { class: 'small sd-how', text: line }) : null);
    const star = h('button', { type: 'button', class: 'mbtn', 'aria-pressed': r.pin ? 'true' : 'false', 'aria-label': (r.pin ? 'Unpin ' : 'Pin ') + r.name, title: r.pin ? 'Above the staff and in your practice sessions' : 'Pin: keep it above the staff and in your practice sessions', onclick: () => { E.pinSetup(r.id, !r.pin); paint(); desk.gone(null); } }, r.pin ? '★' : '☆');
    const dots = h('button', { type: 'button', class: 'mbtn', 'aria-label': 'More for ' + r.name, 'aria-expanded': more ? 'true' : 'false', onclick: () => { open = more ? null : r.id; renaming = null; paint(); } }, '⋯');
    const box = h('div', { class: 'sd-item' }, h('div', { class: 'sd-row' }, star, name, dots));
    if (more) {
      if (renaming === r.id) {
        const input = h('input', { type: 'text', value: r.name, 'aria-label': 'New name', maxlength: 60, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } } });
        const ok = () => { E.saveSetup(Object.assign({}, r, { name: input.value.trim() || r.name })); renaming = null; open = null; paint(); desk.gone(null); };
        box.append(h('div', { class: 'row sd-more' }, input, btn('Rename', ok, 'brass')));
        requestAnimationFrame(() => { input.focus({ preventScroll: true }); input.select(); });
      } else {
        box.append(h('div', { class: 'row sd-more' }, addBtn(thing('setup', r.id)),
          r.ready ? '' : btn('Rename', () => { renaming = r.id; paint(); }),
          r.cfg ? btn('Duplicate', () => { const all = E.listSetups().map(x => x.name); let n = r.name + ' copy', k = 2; while (all.includes(n)) n = r.name + ' copy ' + k++; const c = E.saveSetup({ name: n, cfg: r.cfg }); open = null; paint(); toast('Copied: ' + c.name); }) : '',
          r.ready ? '' : btn('Delete', () => { const was = E.state.readSetups[r.id]; E.deleteSetup(r.id); open = null; paint(); desk.gone(r.id); toast('Deleted: ' + r.name, ['Undo', () => { E.saveSetup(Object.assign({}, was)); paint(); desk.gone(null); }]); }, 'danger')));
      }
    }
    return box;
  };
  const foot = h('div', { class: 'row sd-foot' }), save = SaveBar(desk);
  function paintMix() {
    foot.replaceChildren(...(mixing ? [h('span', { class: 'small', text: mixing.length < 2 ? 'Tick two or more: each piece comes from one of them in turn.' : mixing.length + ' in turn' }),
      btn('Read them', () => { const all = E.listSetups().filter(x => mixing.includes(x.id)); const r = E.saveSetup({ name: 'Mix: ' + all.map(x => x.name).join(' + ').slice(0, 54), mix: all.map(x => x.id) }); close(); desk.open(r.id); }, 'brass' + (mixing.length < 2 ? ' off' : '')), btn('Cancel', () => { mixing = null; paint(); }, 'ghost')]
      : [btn('Mix several', () => { mixing = []; open = null; paint(); })]));
    const go = foot.querySelector('.off'); if (go) go.disabled = true;
  }
  function paint() {
    const all = E.listSetups(), mine = all.filter(x => !x.ready), ready = all.filter(x => x.ready);
    const top = list.parentElement ? list.parentElement.scrollTop : 0;
    list.replaceChildren(...[mine.length ? h('h3', { class: 'eyebrow', text: 'Yours' }) : h('p', { class: 'small muted', text: 'Turn the switches the way you like and tap Save this setup: it is kept here, on every device you sync.' }), ...mine.map(row),
      h('h3', { class: 'eyebrow', text: 'Ready-made' }), ...EXERCISES.flatMap(e => ready.filter(r => r.cfg.ex === e.id)).map(row)].filter(Boolean));
    save.paint(); paintMix(); if (list.parentElement) list.parentElement.scrollTop = top;
  }
  const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet sd-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'All setups' },
      h('div', { class: 'spread' }, h('h2', { text: 'All setups' }), h('button', { class: 'btn small ghost', type: 'button', 'data-back-close': '', onclick: () => close() }, 'Close')), save.el, foot, list));
  document.addEventListener('keydown', esc, true);
  desk.saved.add(paint);
  paint(); document.body.append(back);
  back.querySelector('[data-back-close]').focus({ preventScroll: true });
}
