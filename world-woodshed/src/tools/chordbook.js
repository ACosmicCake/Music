/* World Woodshed — Chord lookup (Learn → Reference and Train → Guitar → Name it): every way to play a chord.
   Type any symbol (C7♯9, B♭m7♭5, F/A, G13♭9, D7alt) or pick a root and a chord, and see its tones with their
   degrees and spellings, then its shapes on your guitar family by family (src/chordshapes.js): full grips,
   triads, shells, drop 2, drop 3, rootless voicings, upper structures and, for a slash chord, shapes over the
   bass. Every diagram plays when tapped and shows on the neck. openChordSheet(sym) shows the same for one chord
   over any page (the chord chart reader opens it when a chord is tapped). */
import A from '../audio.js';
import E from '../engine.js';
import { h, tool, openTool, Fretboard, hooks, isMini } from '../ui/core.js';
import { parseSym, pretty, rootSpelling, CHORD_BOOK } from '../chordsym.js';
import { shapesFor, FAMILIES } from '../chordshapes.js';
import { spellTone } from '../chordid.js';
import { chordBox } from '../ui/chordbox.js';
import './chordbook.css';
import { finderNav } from './whatis.js';
import { turnsUpStrip } from '../ui/things.js';
import { stage } from '../ui/layout.js';
import { pick as pickLine } from '../ui/lines.js';
import { closeLayers } from '../ui/mini.js';

const tuning = () => E.STRINGS.map(x => x.midi);
const cache = new Map();
/* the shapes of a chord on your guitar, remembered per tuning and capo */
export function shapesOf(c) {
  const k = tuning().join('.') + '|' + c.sym;
  if (!cache.has(k)) { if (cache.size > 300) cache.clear(); cache.set(k, shapesFor(c, tuning())); }
  return cache.get(k);
}
const strName = si => String(6 - si);
const setName = list => (list.length ? 'strings ' + strName(list[0]) + '–' + strName(list[list.length - 1]) : '');

/* Each tone of a chord with its name spelled from the root (B♭7♯9: B♭ D F A♭ C♯) */
export function toneList(c) {
  const root = c.rootName.replace('b', '♭').replace('#', '♯');
  return c.iv.map((x, i) => ({ semi: x, deg: c.degs[i], name: spellTone(root, c.root, x, c.degs[i]) }));
}

export function strumShape(shape, ring = 2.2) {
  if (!shape) return;
  A.ensure(); A.fresh();
  A.strum(shape.midis.slice().sort((a, b) => a - b), A.now() + 0.03, 0.7, 0.022, ring);
}

/* What a shape is, in a few words, under its diagram */
function caption(c, x) {
  const st = setName(x.strings);
  switch (x.fam) {
    case 'drop2': case 'drop3': return [x.top + ' on top', st];
    case 'rootless': return [x.form + ' form · ' + x.order, st];
    case 'shell': return [x.order, st];
    case 'triad': return [x.inv, st];
    case 'upper': {
      const name = spellTone(c.rootName.replace('b', '♭').replace('#', '♯'), c.root, x.triad.r, ['R', '♭9', '9', '♯9', '3', '11', '♯11', '5', '♭13', '13', '♭7', '7'][x.triad.r]);
      return [name + (x.triad.minor ? 'm' : '') + ' triad over 3 & ' + (c.seventh === 11 ? '7' : '♭7'), x.order];
    }
    case 'slash': return [x.order.replace('bass', pretty(c.bassName || '')), st];
    default: return [x.order, !x.pos || (x.frets.includes(0) && x.pos <= 3) ? 'open position' : 'fret ' + x.pos];
  }
}

/* One chord: its name, tones and every family of shapes. o.fam: the family to open; o.onFam(fam) remembers it. */
export function ChordView(host, sym, o = {}) {
  let c = parseSym(sym), fam = o.fam || null, picked = null;
  const head = h('div', { class: 'cbk-head' });
  const famRow = h('div', { class: 'chips cbk-fams', role: 'group', 'aria-label': 'Ways to play it' });
  const about = h('p', { class: 'small muted cbk-about mn-aside', 'data-name': 'About these shapes' });
  const grid = h('div', { class: 'cbk-grid' });
  const fb = Fretboard({ label: 'The chord on the neck' });
  const neckNote = h('p', { class: 'small muted' }), songs = h('div');
  host.append(head, h('div', { class: 'stack' }, h('span', { class: 'eyebrow mn-gone', text: 'Ways to play it' }), famRow, about), grid,
    h('details', { class: 'cbk-neck', open: !o.compact && !isMini() },
      h('summary', { text: 'On the neck' }), neckNote, fb.el), songs);

  function draw() {
    songs.replaceChildren(...[c && turnsUpStrip('chord', c.sym, o.onLeave)].filter(Boolean));
    head.innerHTML = ''; famRow.innerHTML = ''; grid.innerHTML = ''; about.textContent = '';
    if (!c) { head.append(h('p', { class: 'muted', text: 'That isn’t a chord symbol the app can read. Try C7♯9, B♭m7♭5, F/A or G13♭9.' })); fb.clear(); return; }
    const all = shapesOf(c);
    const fams = FAMILIES.filter(f => all[f.id] && all[f.id].length);
    if (!fams.some(f => f.id === fam)) fam = fams.length ? fams[0].id : null;
    const tones = toneList(c);
    const first = fam && all[fam][0];
    head.append(...[
      h('div', { class: 'cbk-sym', text: pretty(c.sym) }),
      h('p', { class: 'cbk-name', text: c.name + (c.bassName ? ', over ' + pretty(c.bassName) + ' in the bass' : '') }),
      h('div', { class: 'wi-tones' }, tones.map(t => h('span', { class: 'wi-tone' + (t.semi === 0 ? ' root' : '') }, h('b', { text: t.name }), h('span', { text: t.deg })))),
      c.alt ? h('p', { class: 'small muted mn-aside', 'data-name': 'What alt means', text: 'Alt means any of the altered tensions: players pick two or three of ♭9, ♯9, ♯11 and ♭13 over the 3rd and ♭7. The shapes below use the ones that sit best.' }) : null,
      c.iv.length > 4 ? h('p', { class: 'small muted mn-aside', 'data-name': 'Which notes to leave out', text: 'Six-string guitars play four or five of these at once. The 5th goes first, then the root (the bass has it), then the natural 9th under an 11th or 13th.' }) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn', disabled: !first, onclick: () => strumShape(picked || first) }, '▶ Hear it'),
        o.compact ? h('button', { class: 'btn ghost', onclick: () => { if (o.onLeave) o.onLeave(); openTool('chordbook', { params: { sym: c.sym }, returnTab: 'skills' }); } }, 'Open in the chord lookup') : null)].filter(Boolean));
    fams.forEach(f => famRow.append(h('button', { class: 'chip', 'aria-pressed': String(f.id === fam), onclick: () => { fam = f.id; picked = null; if (o.onFam) o.onFam(fam); draw(); } },
      f.name, h('span', { class: 'cbk-n', text: ' ' + all[f.id].length }))));
    if (!fam) { grid.append(h('p', { class: 'muted', text: 'No shape fits this chord comfortably on your tuning.' })); return; }
    about.textContent = FAMILIES.find(f => f.id === fam).about;
    all[fam].forEach(x => {
      const [a, b] = caption(c, x);
      const btn = h('button', { class: 'cbk-card' + (picked === x ? ' on' : ''), 'aria-label': pretty(c.sym) + ', ' + a + ', ' + b + '. Play it',
        onclick: () => { picked = x; strumShape(x); grid.querySelectorAll('.cbk-card').forEach(el => el.classList.toggle('on', el === btn)); neck(); } },
      chordBox(x), h('b', { class: 'cbk-cap', text: a }), h('span', { class: 'cbk-cap2', text: b }));
      grid.append(btn);
    });
    neck();
  }
  function neck() {
    const all = c ? shapesOf(c) : {};
    const x = picked || (fam && all[fam] && all[fam][0]);
    if (!x) { fb.clear(); return; }
    neckNote.textContent = 'Tap a diagram to hear it and see it here. Frets past the 12th are shown on the diagram only.';
    fb.mark(x.notes.filter(n => n.f <= 12).map(n => ({ s: n.s, f: n.f, kind: n.root || n.deg === 'R' ? 'root' : 'tone', label: n.deg === 'bass' ? 'B' : n.deg })));
  }
  draw();
  return { set(next) { c = parseSym(next); picked = null; draw(); }, get chord() { return c; } };
}

/* The lookup for one chord over the page; Esc or ✕ closes it */
hooks.openChord = sym => openTool('chordbook', { params: { sym }, returnTab: 'skills' });
export function openChordSheet(sym, o = {}) {
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); if (o.onClose) o.onClose(); };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const closeBtn = h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: () => close() }, '✕');
  const body = h('div', { class: 'stack' });
  const back = h('div', { class: 'sheet-back cbk-sheet-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet cbk-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Ways to play ' + pretty(sym) },
      h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Chord lookup' }), closeBtn), body));
  closeBtn.setAttribute('data-back-close', '');
  document.body.append(back);
  const saved = E.state.settings.chordBook || {};
  ChordView(body, sym, { compact: true, fam: o.fam || saved.fam, onFam: f => E.setSetting('chordBook', Object.assign({}, E.state.settings.chordBook || {}, { fam: f })), onLeave: () => close() });
  document.addEventListener('keydown', onKey, true);
  closeBtn.focus({ preventScroll: true });
  return { close };
}

tool('chordbook', {
  item: ['sym'], tab: 'skills', skill: null, noTime: true, title: 'Chord lookup', eyebrow: 'Scales & chords · ways to play a chord',
  desc: 'Any chord, from triads to altered dominants: its tones and every way to play it on your guitar, from full grips to shells, drop 2 and drop 3, rootless voicings and upper structures. Tap a shape to hear it.',
  render(body, ctx) {
    const saved = E.state.settings.chordBook || {};
    const p = ctx.params || {};
    let sym = (p.sym && parseSym(p.sym) && p.sym) || saved.sym || 'C7#9';
    let c = parseSym(sym);
    const persist = patch => E.setSetting('chordBook', Object.assign({}, E.state.settings.chordBook || {}, patch));
    const input = h('input', { type: 'text', class: 'cbk-input', value: pretty(sym), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Chord symbol', placeholder: 'C7♯9, B♭m7♭5, F/A…' });
    const err = h('p', { class: 'small bad-text', hidden: true });
    const rootRow = h('div', { class: 'chips keys cbk-roots', role: 'group', 'aria-label': 'Root' });
    const groupRow = h('div', { class: 'chips cbk-groups', role: 'group', 'aria-label': 'Kind of chord' });
    const qualRow = h('div', { class: 'chips cbk-quals', role: 'group', 'aria-label': 'Chord' });
    let group = Math.max(0, CHORD_BOOK.findIndex(([, l]) => l.some(([q]) => c && q === c.q)));
    const view = h('div', { class: 'card stack' });
    const pick = h('div', { class: 'card stack cbk-pick' },
      h('form', { class: 'row cbk-form', onsubmit: e => { e.preventDefault(); go(input.value); if (err.hidden) closeLayers(); } },
        input, h('button', { class: 'btn', type: 'submit' }, 'Show')), err,
      h('span', { class: 'eyebrow', text: 'Or pick one' }), rootRow, groupRow, qualRow);
    const nameLine = h('div', { class: 'mn-only' });
    if (isMini()) { // the chord and its shapes; the picker behind its name
      pick.classList.add('mn-aside'); pick.dataset.name = 'Pick a chord';
      body.append(finderNav('name'), nameLine, pick, view);
    } else body.append(finderNav('name'), stage({ play: pick, side: view, even: true }));
    const showName = () => nameLine.replaceChildren(pickLine(pretty(sym), pick, 'Pick a chord'));
    const cv = ChordView(view, sym, { fam: saved.fam, onFam: f => persist({ fam: f }) });

    function go(text) {
      const x = parseSym(text);
      if (!x) { err.hidden = false; err.textContent = '“' + text + '” isn’t a chord symbol the app can read. Start with a note from A to G, then the chord: m7, maj9, 7♯9, 13♭9, 7alt, m7♭5, 6/9, sus4, or a slash and a bass note.'; return; }
      err.hidden = true; c = x; sym = x.sym; input.value = pretty(sym);
      const gi = CHORD_BOOK.findIndex(([, l]) => l.some(([q]) => q === x.q)); if (gi >= 0) group = gi;
      persist({ sym }); ctx.showItem({ sym }, true); cv.set(sym); pickers(); showName();
    }
    function pickers() {
      rootRow.innerHTML = ''; groupRow.innerHTML = ''; qualRow.innerHTML = '';
      for (let pc = 0; pc < 12; pc++) {
        const name = rootSpelling(pc);
        rootRow.append(h('button', { class: 'chip', 'aria-pressed': String(!!c && c.root === pc), onclick: () => go(name + (c ? c.q : '')) }, pretty(name)));
      }
      CHORD_BOOK.forEach(([name], i) => groupRow.append(h('button', { class: 'chip', 'aria-pressed': String(i === group), onclick: () => { group = i; pickers(); } }, name)));
      CHORD_BOOK[group][1].forEach(([q, name]) => qualRow.append(h('button', { class: 'chip', 'aria-pressed': String(!!c && c.q === q && c.bass === null), title: name,
        onclick: () => { closeLayers(); go(rootSpelling(c ? c.root : 0) + q); } }, pretty('C' + q).slice(1) || 'maj', pretty('C' + q).slice(1) !== name ? h('span', { class: 'cbk-qn', text: name }) : null)));
    }
    pickers(); showName();
  }
});
