/* World Woodshed — a staff you write on, for the writing exercises of Composing (src/tools/compwrite.js): pick a length,
   then a letter; or tap a note and move it. The same with a keyboard, with the keys MuseScore uses (A to G, 3 to 7 for the
   lengths, arrows to move a note), or by playing the notes on the guitar. One line of notes, one after the other. */
import A from '../audio.js';
import Mic from '../listen.js';
import * as Samples from '../samples.js';
import { h, s, covered, isMini } from './core.js';
import { MicToggle } from './mic.js';
import { renderStaff, writeBars, spell, keyAlters, KEYS } from '../notation.js';
import { stepOf, midiOf, noteName } from '../score.js';
import './scorepad.css';

const LETTERS = 'CDEFGAB', mod = (a, n) => ((a % n) + n) % n;
export const LENGTHS = [[4, 'Whole', '7'], [2, 'Half', '6'], [1, 'Quarter', '5'], [0.5, 'Eighth', '4'], [0.25, 'Sixteenth', '3']];
export const sound = (midi, when = A.now(), vel = 0.75, dur = 0.7) => { if (!Samples.play('piano', midi, when, vel, dur, A.channel('guitar'))) A.note(midi, when, vel, dur); };
const at = (step, alter) => { const L = mod(step, 7), oct = Math.floor(step / 7); return { L, alter, oct, midi: midiOf(L, alter, oct) }; };
const icon = len => {
  const g = s('svg', { viewBox: '0 0 18 26', width: 18, height: 26, 'aria-hidden': 'true' }, s('ellipse', { cx: 7, cy: 21, rx: 4.6, ry: 3.2, transform: 'rotate(-20 7 21)', fill: len >= 2 ? 'none' : 'currentColor', stroke: 'currentColor', 'stroke-width': 1.6 }));
  if (len < 4) g.append(s('path', { d: 'M11.4 20V3', stroke: 'currentColor', 'stroke-width': 1.5, fill: 'none' }));
  for (let k = 0; k < (len === 0.5 ? 1 : len === 0.25 ? 2 : 0); k++) g.append(s('path', { d: 'M11.4 ' + (3 + k * 5) + 'q1 4 5 6', stroke: 'currentColor', 'stroke-width': 1.6, fill: 'none' }));
  return g;
};
/* the pad that gets the keys: the one written on last */
let active = null;
const use = pad => { if (active === pad) return; const was = active; active = pad; if (was) was.paint(); if (pad) pad.paint(); };

/* o: { key: 'Eb', time, barQ, bars, clef, lead: [notes already there, before yours], items (what was written before),
   slots: [lengths] (the rhythm is given: you only choose notes; { len, rest: true } for a rest), range: [lowest, highest step],
   draw(box, line, width) → the staff your notes are on (to draw something of its own), chords, label, onChange(notes), mic }
   → { el, mic (its toggle goes in the dock), notes(), items(), set(items), configure(o), mark(list of classes per note), redraw(), cleanup() }.
   An item is { len, step, alter } or { len, rest: true } or, waiting to be filled, { len }. */
export function ScorePad(o) {
  const staff = h('div', { class: 'sp-staff', tabindex: 0, role: 'group', 'aria-label': o.label || 'The staff you write on' }), tools = h('div', { class: 'sp-tools' }), el = h('div', { class: 'sp' }, staff, tools);
  let items = [], sel = 0, len = 1, dot = false, st = null, marks = [], past = [];
  const barQ = () => o.barQ || 4, start = () => (o.lead && o.lead.length ? Math.round(o.lead[o.lead.length - 1].e / barQ() - 1e-6) * barQ() || barQ() : 0), room = () => o.bars * barQ() - start();
  const alters = () => keyAlters((KEYS[o.key] || KEYS.C).fifths), range = () => o.range || (o.clef === 'bass' ? [15, 29] : [26, 41]);
  const total = () => items.reduce((a, x) => a + x.len, 0), blank = x => x.step === undefined;
  const times = () => { let t = start(); return items.map(x => { const v = [t, t + x.len]; t += x.len; return v; }); };
  const line = () => { const ts = times(); return items.map((x, i) => (blank(x) ? null : Object.assign(at(x.step, x.alter), { s: ts[i][0], e: ts[i][1], i }))).filter(Boolean); };
  const slots = () => !!o.slots;

  /* on a phone only the line you are on is drawn, so the letters stay under it: 4 bars, or 2 on a small one */
  let page = [0, 0];
  function pageOf(width) {
    const span = o.draw || width >= 480 || o.bars <= 2 ? o.bars : isMini() ? 2 : 4; if (span >= o.bars) return [0, o.bars];
    const ts = times(), t = sel < items.length ? ts[sel][0] : Math.min(start() + total(), o.bars * barQ() - 0.1), from = Math.floor(t / barQ() / span + 1e-6) * span; return [from, Math.min(o.bars, from + span)];
  }
  function draw() {
    const notes = line(), waiting = slots() && !o.draw ? times().map(([s0, e0], i) => (blank(items[i]) && !items[i].rest ? Object.assign(at(Math.round((range()[0] + range()[1]) / 2), 0), { s: s0, e: e0, empty: true }) : null)).filter(Boolean) : [], all = (o.lead || []).concat(notes, waiting).sort((a, b) => a.s - b.s), width = Math.max(200, Math.min(staff.clientWidth || el.clientWidth || 320, 900));
    page = o.draw ? [0, o.bars] : pageOf(width); const [p0, p1] = page;
    if (o.draw) st = o.draw(staff, notes, width);
    else {
      const n = p1 - p0, per = n <= 2 ? n : width < 480 ? 2 : 4;
      st = renderStaff({ bars: writeBars(all, o.bars, barQ()).slice(p0, p1), showTime: !p0, key: o.key, time: o.time || '4/4', clef: o.clef, endBar: 'single', width: o.bars === 1 ? Math.min(width, 420) : width, barsPerLine: per, scale: width < 300 ? 0.72 : width < 480 ? 0.95 : 1.15, chords: o.chords ? o.chords.slice(p0, p1) : null, label: 'Your notes' });
      staff.replaceChildren(st.el);
    }
    const ts = times(), here = sel < items.length ? ts[sel][0] : start() + total();
    st.items.forEach((it, i) => { if ((it.n.of || []).some(q => q.empty)) st.noteEls[i].classList.add('sp-empty'); }); // a rhythm given, its notes still to choose
    // marks go on the notes themselves; the band shows where you are
    if (marks.length) st.items.forEach(it => { const n = (it.n.of || []).find(q => q.i !== undefined && notes.includes(q)); if (n && marks[n.i]) st.mark(it.i, marks[n.i]); });
    const full = sel >= items.length && total() >= room() - 1e-6, k = full ? -1 : st.items.findIndex(it => here >= (p0 + it.bar) * barQ() + it.onset - 1e-6 && here < (p0 + it.bar) * barQ() + it.onset + it.q - 1e-6);
    st.cursor(k < 0 ? null : k);
    where.hidden = p1 - p0 >= o.bars; where.firstChild.textContent = 'Bars ' + (p0 + 1) + ' to ' + p1 + ' of ' + o.bars;
    paint();
  }
  const changed = () => { marks = []; draw(); if (o.onChange) o.onChange(api.notes()); };
  const keep = () => { past.push(JSON.stringify(items)); if (past.length > 60) past.shift(); };
  const near = L => { // the closest note with that letter to the one before
    const prev = items.slice(0, sel).reverse().find(x => !blank(x)) || items.find(x => !blank(x)), lead = o.lead && o.lead.length ? stepOf(o.lead[o.lead.length - 1]) : null, [lo, hi] = range(), mid = prev ? prev.step : lead !== null ? lead : Math.round((lo + hi) / 2);
    const c = [-14, -7, 0, 7, 14].map(k => Math.floor(mid / 7) * 7 + L + k).filter(x => x >= lo && x <= hi);
    return c.reduce((a, x) => (Math.abs(x - mid) < Math.abs(a - mid) ? x : a), c[0]);
  };
  function put(step, alter) {
    keep(); use(api);
    if (sel < items.length) { items[sel] = Object.assign({ len: items[sel].len }, { step, alter }); step1(); } else {
      const left = room() - total(); if (left < 0.24) { past.pop(); return; }
      items.push({ len: Math.min(left, len * (dot ? 1.5 : 1)), step, alter }); sel = items.length;
    }
    sound(at(step, alter).midi); changed();
  }
  const step1 = () => { if (slots()) { let k = sel + 1; while (k < items.length && items[k].rest) k++; sel = Math.min(k, items.length - 1); } else sel++; };
  const letter = L => { const step = near(L); if (step !== undefined) put(step, alters()[L]); };
  function rest() { if (slots()) return; keep(); if (sel < items.length) { items[sel] = { len: items[sel].len, rest: true }; sel++; } else { const left = room() - total(); if (left < 0.24) return; items.push({ len: Math.min(left, len * (dot ? 1.5 : 1)), rest: true }); sel = items.length; } changed(); }
  // what the arrows and signs act on: the note you are on, or the one just written
  const target = () => { const i = sel < items.length && !blank(items[sel]) ? sel : sel - 1; return items[i] && !blank(items[i]) ? items[i] : null; };
  function move(d) { const x = target(); if (!x) return; const [lo, hi] = range(), step = x.step + d; if (step < lo || step > hi) return; keep(); x.step = step; x.alter = Math.abs(d) === 7 ? x.alter : alters()[mod(step, 7)]; sound(at(x.step, x.alter).midi); changed(); }
  function sign(d) { const x = target(); if (!x) return; const a = x.alter + d; if (Math.abs(a) > 1) return; keep(); x.alter = a; sound(at(x.step, x.alter).midi); changed(); }
  function setLen(v, d = dot) {
    len = v; dot = d && v >= 0.5 && v < 4;
    if (!slots() && sel < items.length) { const want = len * (dot ? 1.5 : 1), other = total() - items[sel].len; if (other + want <= room() + 1e-6) { keep(); items[sel].len = want; changed(); return; } }
    paint();
  }
  function del() {
    if (slots()) { const i = items[sel] && !blank(items[sel]) ? sel : (() => { let k = sel - 1; while (k >= 0 && blank(items[k])) k--; return k; })(); if (i < 0) return; keep(); items[i] = { len: items[i].len }; sel = i; changed(); return; }
    if (!items.length) return; keep(); const i = sel < items.length ? sel : items.length - 1; items.splice(i, 1); sel = Math.min(i, items.length); changed();
  }
  const go = d => { let k = sel + d; while (items[k] && items[k].rest && slots()) k += d; const top = slots() ? items.length - 1 : items.length; if (k >= 0 && k <= top) { sel = k; use(api); draw(); } };
  const undo = () => { if (!past.length) return; items = JSON.parse(past.pop()); sel = Math.min(sel, slots() ? items.length - 1 : items.length); changed(); };

  /* ---------- the buttons ---------- */
  const btn = (text, label, fn, cls = '') => h('button', { type: 'button', class: 'sp-b ' + cls, 'aria-label': label, title: label, onclick: () => { use(api); A.ensure(); fn(); } }, text);
  const lens = LENGTHS.map(([v, name, k]) => { const b = btn(icon(v), name + ' (' + k + ')', () => setLen(v)); b.dataset.v = v; return b; }), dotB = btn('·', 'Dotted (.)', () => setLen(len, !dot), 'sp-dot');
  const turn = d => { const ts = times(), t = d > 0 ? page[1] * barQ() : (page[0] - 1) * barQ(), k = ts.findIndex(v => v[1] > t + 1e-6); if (d < 0 && page[0] === 0) return; sel = k < 0 ? (slots() ? items.length - 1 : items.length) : k; use(api); draw(); };
  const where = h('div', { class: 'sp-where', hidden: true }, h('span', { class: 'small muted' }), btn('‹', 'The bars before', () => turn(-1)), btn('›', 'The next bars', () => turn(1)));
  const lenRow = h('div', { class: 'sp-row' }, lens, dotB, btn('𝄽', 'Rest (R)', rest, 'sp-rest')), letters = h('div', { class: 'sp-row sp-letters' }, [...LETTERS].map((l, L) => btn(l, 'Note ' + l, () => letter(L), 'sp-l')));
  const edit = h('div', { class: 'sp-row' }, btn('↑', 'Up a step (arrow up; with Shift an octave)', () => move(1)), btn('↓', 'Down a step (arrow down)', () => move(-1)), btn('♯', 'Raise it (+)', () => sign(1)), btn('♭', 'Lower it (−)', () => sign(-1)), btn('←', 'Note before', () => go(-1)), btn('→', 'Next note', () => go(1)), btn('⌫', 'Take it out (Backspace)', del), btn('↶', 'Undo (Ctrl+Z)', undo));
  let offMic = null;
  const mic = o.mic === false ? null : MicToggle({ label: 'Play the notes in', onLabel: 'Listening: play a note', auto: false, onOn: () => { offMic = Mic.on('note', ev => (active || api).hear(ev)); }, onOff: () => { if (offMic) offMic(); offMic = null; } });
  function heard(ev) { // a played note goes in at the closest octave the staff has, spelled for the key
    if (!el.isConnected || covered() || !isFinite(ev.midi)) return;
    const m = Math.round(ev.midi), sp = spell(m, o.key), [lo, hi] = range(), L = LETTERS.indexOf(sp.letter); let step = sp.octave * 7 + L;
    while (step < lo) step += 7; while (step > hi) step -= 7;
    Mic.muteUntil(A.now() + 0.5); put(step, sp.alter);
  }
  el.insertBefore(where, tools); tools.append(lenRow, letters, edit, mic ? h('div', { class: 'sp-mic' }, mic.el) : '');
  function paint() {
    lenRow.hidden = slots(); const x = sel < items.length ? items[sel].len : len * (dot ? 1.5 : 1);
    lens.forEach(b => { const v = +b.dataset.v; b.setAttribute('aria-pressed', String(x === v || x === v * 1.5)); }); dotB.setAttribute('aria-pressed', String([3, 1.5, 0.75].includes(x)));
    const t = target(); edit.querySelectorAll('button').forEach((b, i) => { if (i < 4) b.disabled = !t; });
    el.classList.toggle('on', active === api);
  }
  /* a tap on the staff picks the note nearest to it */
  staff.addEventListener('click', e => {
    if (!st) return; use(api);
    let best = null, bd = 1e9; const mine = times();
    st.items.forEach((it, i) => { const t = (page[0] + it.bar) * barQ() + it.onset, k = mine.findIndex(v => t >= v[0] - 1e-6 && t < v[1] - 1e-6), n = st.noteEls[i]; if (k < 0 || !n) return; const r = n.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2)) + Math.max(0, Math.abs(e.clientY - (r.top + r.height / 2)) - 40) * 3; if (d < bd) { bd = d; best = k; } });
    if (best !== null && bd < 60 && !(slots() && items[best].rest)) { sel = best; if (!blank(items[best])) sound(at(items[best].step, items[best].alter).midi); } else if (!slots()) sel = items.length;
    draw();
  });
  const onKey = e => {
    if (active !== api || !el.isConnected || covered() || e.altKey || (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName))) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey) return;
    const l = LENGTHS.find(x => x[2] === k), acts = { ArrowUp: () => move(e.shiftKey ? 7 : 1), ArrowDown: () => move(e.shiftKey ? -7 : -1), ArrowLeft: () => go(-1), ArrowRight: () => go(1), Backspace: del, Delete: del, r: rest, R: rest, 0: rest, '.': () => setLen(len, !dot), '+': () => sign(1), '#': () => sign(1), '=': () => sign(1), '-': () => sign(-1) };
    if (/^[a-g]$/i.test(k)) { e.preventDefault(); A.ensure(); letter(LETTERS.indexOf(k.toUpperCase())); } else if (l) { e.preventDefault(); setLen(l[0]); } else if (acts[k]) { e.preventDefault(); e.stopPropagation(); acts[k](); }
  };
  document.addEventListener('keydown', onKey, true);
  const load = list => {
    if (slots()) { items = o.slots.map((x, i) => { const b = typeof x === 'number' ? { len: x } : Object.assign({}, x), v = list && list[i]; return b.rest || !v || v.step === undefined ? b : { len: b.len, step: v.step, alter: v.alter }; }); const k = items.findIndex(x => blank(x) && !x.rest); sel = k < 0 ? items.length - 1 : k; } else { items = []; (list || []).forEach(x => { if (total() + x.len <= room() + 1e-6) items.push(Object.assign({}, x)); }); sel = items.length; }
    marks = []; past = [];
  };
  let w0 = 0; const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { const w = staff.clientWidth; if (w && Math.abs(w - w0) > 12) { w0 = w; draw(); } });
  const api = {
    el, notes: () => line().map(n => { const x = Object.assign({}, n); delete x.i; return x; }), items: () => items.map(x => Object.assign({}, x)), full: () => (slots() ? items.every(x => x.rest || !blank(x)) : total() >= room() - 1e-6), room: () => room() - total(),
    set(list) { load(list); draw(); if (o.onChange) o.onChange(api.notes()); }, configure(more, list) { o = Object.assign({}, o, more); load(list || []); draw(); },
    mark(list) { marks = []; const idx = items.map((x, i) => (blank(x) ? -1 : i)).filter(i => i >= 0); list.forEach((m, k) => { if (idx[k] !== undefined) marks[idx[k]] = m === true ? 'good' : m === false ? 'bad' : m; }); draw(); },
    paint, hear: heard, mic, focus() { use(api); }, redraw: draw, staff: () => st, name: n => noteName(n),
    cleanup() { document.removeEventListener('keydown', onKey, true); if (ro) ro.disconnect(); if (mic) mic.cleanup(); if (offMic) offMic(); if (active === api) active = null; }
  };
  load(o.items); if (ro) ro.observe(staff); if (!active) active = api;
  requestAnimationFrame(() => { if (el.isConnected) draw(); });
  return api;
}
