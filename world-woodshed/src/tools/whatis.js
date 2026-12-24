/* World Woodshed — What chord is this? and What scale is this? (found from the search, or from Name it on the stand)
   Name a chord strummed into the mic or tapped on the neck (src/chordid.js), and find the scales, ragas,
   maqamat and modes that a phrase fits (src/scalefind.js), with the styles each belongs to. */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { h, tool, openTool, Fretboard, positionsOfPc, ui, isMini } from '../ui/core.js';
import { MicToggle } from '../ui/mic.js';
import { Steady } from '../ui/steady.js';
import { keepAwake } from '../native.js';
import { spell, keyPrefersFlats, degreeLabel } from '../theory.js';
import { voicing } from '../voicings.js';
import { nameChord, nameArpeggio, ChordEar, CHORD_TYPES, pcOf } from '../chordid.js';
import { arpIdFor, tappedPosition } from '../arpeggios.js';
import { findScales, catalogue } from '../scalefind.js';
import { stylePage } from './learn.js';
import { openChordSheet } from './chordbook.js';
import './whatis.css';

const NOTE = p => D.NOTE_NAMES[pcOf(p)];

/* ---------------- the finder's switch: Chord · Arpeggio · Scale · By name ---------------- */
/* The finders are one place, opened from the search or from Name it on the stand: the switch at the
   top of each moves between them and keeps where Back goes. By name is the Chord lookup (src/tools/chordbook.js),
   a chord typed or picked by its name with every way to play it. */
let MODE = 'chord';   // the last of chord and arpeggio picked, so the top bar opens there again
export const finderMode = () => MODE;
export function finderNav(here, onPick) {
  const back = (ui.runner && ui.runner.opts && ui.runner.opts.returnTab) || 'train';
  const go = k => {
    if (k === here) return;
    if (k === 'scale') { openTool('whatscale', { returnTab: back }); return; }
    if (k === 'name') { openTool('chordbook', { returnTab: back }); return; }
    MODE = k;
    if (here === 'scale' || here === 'name') openTool('whatchord', { returnTab: back }); else onPick(k);
  };
  return h('div', { class: 'seg big wi-nav', role: 'group', 'aria-label': 'What to find' },
    [['chord', 'Chord'], ['arp', 'Arpeggio'], ['scale', 'Scale'], ['name', 'By name']].map(([k, t]) => h('button', { 'aria-pressed': String(k === here), onclick: () => go(k) }, t)));
}

/* One line on how a name fits the notes: complete, a tone to add, a tone left out, or a note outside it */
function fitText(c) {
  const parts = [];
  if (c.near) parts.push('add ' + c.need.map(d => { const t = c.tones.find(x => x.deg === d); return (t ? t.name : '') + ' (' + d + ')'; }).join(', ') + ' to complete it');
  if (c.missing.length) parts.push('no ' + c.missing.join(' or '));
  if (c.extra.length) parts.push('plus ' + c.extra.map(NOTE).join(', '));
  return parts.length ? parts.join(' · ') : 'every note in it';
}
/* The list of every chord (or arpeggio) the notes could be: tap one to see it above */
export function chordRows(names, pick, onPick, opts = {}) {
  if (names.length < 2) return null;
  return h('div', { class: 'stack wi-also' }, h('span', { class: 'eyebrow', text: (opts.title || 'Possible chords') + ' · ' + names.length }),
    h('div', { class: 'wi-list' }, names.map((x, i) => h('button', { class: 'wi-row' + (i === pick ? ' on' : ''), 'data-k': 'row:' + i, 'aria-pressed': String(i === pick), onclick: () => onPick(i) },
      h('b', { text: x.sym + (opts.suffix || '') }),
      h('span', { class: 'small muted', text: [opts.detail ? opts.detail(x) : x.name + (x.inversion ? ', ' + x.inversion : ''), fitText(x)].join(' · ') })))));
}

/* ---------------- What chord is this? (and what arpeggio) ---------------- */
tool('whatchord', {
  tab: 'skills', skill: null, title: 'What chord is this?', eyebrow: 'Name it',
  desc: 'Strum a chord into the mic, or tap where your fingers are on the neck, and see its name: the root, the bass, an inversion or slash chord, what each note is (R, ♭3, ♭7, 9…) and the other chords the same notes could be. Arpeggio names the arpeggio in notes tapped one at a time.',
  render(body, ctx) {
    if (ctx.params && (ctx.params.mode === 'arp' || ctx.params.mode === 'chord')) MODE = ctx.params.mode;
    const st = { frets: [null, null, null, null, null, null], heard: null, pick: 0, from: 'neck', taps: [], apick: 0 };
    const nav = h('div');
    // the name above the neck, every other name it could be under it: the neck stays put as they change
    // (src/ui/steady.js), the name's card keeping its tallest height so far until Clear
    const result = h('div', { class: 'card wi-result', 'aria-live': 'polite' });
    const neckCard = h('div', { class: 'card wi-neck' });
    const rowsCard = h('div', { class: 'wi-rows' });
    const steady = Steady(body);
    steady.hold(result);
    body.append(nav, result, neckCard, rowsCard, steady.pad);

    // the mic: every block of samples to the chord ear; the analyzer's onsets mark strums
    let ear = null, offBlock = null, offOnset = null;
    const mic = MicToggle({ label: 'Listen to my strum', onLabel: 'Listening: strum a chord', hint: '',
      onOn: () => {
        keepAwake(true, 'whatchord');
        ear = ChordEar(Mic.sampleRate || A.ensure().sampleRate, { onChord: c => { st.heard = c; st.pick = 0; st.from = 'mic'; draw(); } });
        offBlock = Mic.on('block', (buf, t0) => ear && ear.push(buf, t0));
        offOnset = Mic.on('onset', ev => ear && ear.strum(ev.t));
        draw();
      },
      onOff: () => { keepAwake(false, 'whatchord'); if (offBlock) offBlock(); if (offOnset) offOnset(); offBlock = offOnset = null; ear = null; draw(); } });

    const tapped = () => st.frets.map((f, si) => (f === null ? null : E.STRINGS[si].midi + f)).filter(m => m !== null);
    const current = () => (st.from === 'mic' && st.heard ? st.heard.notes : tapped());

    const fb = Fretboard({ label: 'Guitar neck: tap where your fingers are', onTap: (si, f) => {
      const m = E.STRINGS[si].midi + f;
      A.ensure(); A.fresh(); A.note(m, A.now() + 0.01, 0.75, 1.4);
      if (MODE === 'arp') {
        const i = st.taps.findIndex(t => t.s === si && t.f === f);
        if (i >= 0) st.taps.splice(i, 1); else st.taps.push({ s: si, f, midi: m });
        st.apick = 0;
      } else { st.frets[si] = st.frets[si] === f ? null : f; st.from = 'neck'; st.pick = 0; }
      draw();
    } });
    function strum(ms) { if (!ms.length) return; A.ensure(); A.fresh(); A.strum(ms.slice().sort((a, b) => a - b), A.now() + 0.03, 0.65, 0.022, 2); }
    function inOrder(ms) { if (!ms.length) return; A.ensure(); A.fresh(); const t0 = A.now() + 0.05; ms.forEach((m, i) => A.note(m, t0 + i * 0.28, 0.72, 0.9)); }
    function showShape(c) {
      const t = CHORD_TYPES.find(x => x.q === c.q); if (!t) return;
      const v = voicing(c.root, t.iv);
      if (!v) return;
      st.frets = v.frets.slice(); st.from = 'neck'; st.pick = 0; draw();
    }
    const tonesRow = c => h('div', { class: 'wi-tones' }, c.tones.map(t => h('span', { class: 'wi-tone' + (t.heard ? '' : ' off'), title: t.heard ? null : 'not played' }, h('b', { text: t.name }), h('span', { text: t.deg }))));
    const needText = c => c.near ? h('p', { class: 'small muted', text: 'Not played yet: ' + c.need.map(d => (c.tones.find(x => x.deg === d) || {}).name + ' (' + d + ')').join(', ') + '. Add it to make the whole ' + (MODE === 'arp' ? 'arpeggio' : 'chord') + '.' }) : null;

    function drawChord() {
      const notes = current();
      const names = notes.length ? nameChord(notes, null, { near: true }) : [];
      const c = names[st.pick] || names[0];
      if (!isMini()) result.append(h('div', { class: 'spread' }, mic.el));
      if (!notes.length) {
        result.append(h('div', { class: 'wi-big muted', text: '—' }),
          h('p', { class: 'muted', text: mic.on ? 'Strum a chord and let it ring.' : isMini() ? 'Strum into the mic or tap the frets.' : 'Turn on the mic and strum a chord, or tap the frets below.' }));
      } else if (!c) {
        const pcs = [...new Set(notes.map(pcOf))];
        result.append(h('div', { class: 'wi-big', text: pcs.map(NOTE).join(' ') }),
          h('p', { class: 'muted', text: pcs.length < 2 ? 'One note isn’t a chord yet: add another string.' : 'These notes don’t make a chord the app knows. Try leaving one out.' }));
      } else {
        const sub = c.name + (c.inversion ? ', ' + c.inversion : '') + (c.slash && !c.inversion ? ', over ' + NOTE(c.bass) + ' in the bass' : '');
        result.append(...[h('div', { class: 'wi-big', text: c.sym }), h('p', { class: 'wi-sub', text: sub }), tonesRow(c), needText(c),
          c.missing.length ? h('p', { class: 'small muted', text: 'No ' + c.missing.join(' or ') + ': guitarists often leave ' + (c.missing.length > 1 ? 'them' : 'it') + ' out, and the chord keeps its name.' }) : null,
          c.extra.length ? h('p', { class: 'small muted', text: 'Plus ' + c.extra.map(NOTE).join(', ') + ', which isn’t in this chord.' }) : null,
          st.from === 'mic' ? h('p', { class: 'small muted', text: 'Heard: ' + notes.map(m => NOTE(m) + (Math.floor(m / 12) - 1)).join(' ') + '. Not right? Tap the frets below instead.' }) : null].filter(Boolean));
        result.append(h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => strum(notes) }, '▶ Hear it'),
          h('button', { class: 'btn ghost', onclick: () => openChordSheet(c.sym) }, 'Other ways to play it'),
          st.from === 'mic' ? h('button', { class: 'btn ghost', onclick: () => showShape(c) }, 'Show a shape for ' + c.sym.split('/')[0]) : null));
        const rows = chordRows(names, names[st.pick] ? st.pick : 0, i => { st.pick = i; draw('row:' + i); });
        if (rows) rowsCard.append(h('div', { class: 'card' }, rows));
      }
      // the neck: the frets tapped
      fb.mark(st.frets.map((f, si) => (f === null ? null : { s: si, f, kind: c && pcOf(E.STRINGS[si].midi + f) === c.root ? 'root' : 'tone', label: NOTE(E.STRINGS[si].midi + f) })).filter(Boolean));
    }

    function drawArp() {
      const seq = st.taps.map(t => t.midi);
      const names = nameArpeggio(seq);
      const c = names[st.apick] || names[0];
      const pos = tappedPosition(st.taps);
      if (!st.taps.length) {
        result.append(h('div', { class: 'wi-big muted', text: '—' }),
          h('p', { class: 'muted', text: isMini() ? 'Tap an arpeggio’s notes in order.' : 'Tap the notes of an arpeggio on the neck below, one at a time, in the order you play them. Two on a string is fine.' }));
      } else if (!c) {
        const pcs = [...new Set(seq.map(pcOf))];
        result.append(h('div', { class: 'wi-big', text: pcs.map(NOTE).join(' ') }),
          h('p', { class: 'muted', text: pcs.length < 2 ? 'Add another note: two different notes or more make an arpeggio.' : 'These notes don’t make an arpeggio the app knows. Try taking one away.' }));
      } else {
        const T = CHORD_TYPES.find(x => x.q === c.q), id = T ? arpIdFor(T.iv) : null;
        const degOf = m => { const t = c.tones.find(x => x.pc === pcOf(m)); return t ? t.deg : '·'; };
        result.append(...[h('div', { class: 'wi-big', text: c.sym + ' arpeggio' }),
          h('p', { class: 'wi-sub', text: c.name + ' arpeggio, ' + c.startText }), tonesRow(c), needText(c),
          c.missing.length ? h('p', { class: 'small muted', text: 'No ' + c.missing.join(' or ') + ': it often goes, and the arpeggio keeps its name.' }) : null,
          c.extra.length ? h('p', { class: 'small muted', text: 'Plus ' + c.extra.map(NOTE).join(', ') + ', which isn’t in this arpeggio: a passing note, or another arpeggio below.' }) : null,
          h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Your notes in order' }),
            h('div', { class: 'wi-seq' }, seq.map(m => h('span', { class: 'wi-tone' }, h('b', { text: NOTE(m) }), h('span', { text: degOf(m) }))))),
          pos ? h('p', { class: 'small muted', text: (pos.lo === pos.hi ? 'Fret ' + pos.lo : 'Frets ' + pos.lo + ' to ' + pos.hi) + (pos.oneHand ? ': one hand position, no shifting.' : ': more than one position, so the hand shifts.') }) : null].filter(Boolean));
        result.append(h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => inOrder(seq) }, '▶ Hear it'),
          h('button', { class: 'btn ghost', onclick: () => strum(seq) }, 'As a chord'),
          id ? h('button', { class: 'btn ghost', onclick: () => openTool('arpwarm', { params: { chord: id, root: c.root, start: pos ? pos.start : undefined }, returnTab: (ui.runner && ui.runner.opts && ui.runner.opts.returnTab) || 'train' }) }, 'Practise it in the Arpeggio warm-up') : null));
        const rows = chordRows(names, names[st.apick] ? st.apick : 0, i => { st.apick = i; draw('row:' + i); }, { title: 'Possible arpeggios', detail: x => x.name + ', ' + x.startText });
        if (rows) rowsCard.append(h('div', { class: 'card' }, rows));
      }
      // the neck: your notes, numbered in order and named by degree; the arpeggio's other notes near them faint
      const out = [];
      if (c && pos) {
        const pcs = c.tones.map(t => t.pc), lo = Math.max(0, Math.min(pos.lo, pos.start)), hi = Math.min(12, Math.max(pos.hi, pos.start + 4));
        E.STRINGS.forEach((str, si) => { for (let f = lo; f <= hi; f++) { const p = pcOf(str.midi + f); if (pcs.includes(p) && !st.taps.some(t => t.s === si && t.f === f)) out.push({ s: si, f, kind: 'tone faint', label: c.tones.find(x => x.pc === p).deg }); } });
      }
      st.taps.forEach(t => { const tone = c && c.tones.find(x => x.pc === pcOf(t.midi)); out.push({ s: t.s, f: t.f, kind: tone ? (tone.pc === c.root ? 'root' : 'g3') : 'tone', label: tone ? tone.deg : NOTE(t.midi) }); });
      fb.mark(out);
    }

    /* anchor: what must stay where it is on screen, the neck unless a name in the list under it was tapped */
    function draw(anchor) {
      steady.run(anchor === undefined ? fb.el : anchor, () => {
        nav.replaceChildren(finderNav(MODE, k => { if (k === 'arp' && mic.on) mic.cleanup(); st.pick = st.apick = 0; steady.release(); draw(); }));
        result.innerHTML = ''; rowsCard.innerHTML = '';
        if (MODE === 'arp') drawArp(); else drawChord();
        neckHead();
      });
    }
    const neckTitle = h('h3'), neckHint = h('p', { class: 'small muted' });
    const strumBtn = h('button', { class: 'btn', onclick: () => { if (MODE === 'arp') inOrder(st.taps.map(t => t.midi)); else { st.from = 'neck'; strum(tapped()); } } });
    const undoBtn = h('button', { class: 'btn ghost', onclick: () => { st.taps.pop(); st.apick = 0; draw(); } }, 'Undo last');
    function neckHead() {
      const arp = MODE === 'arp';
      neckTitle.textContent = arp ? 'Tap the arpeggio on the neck' : 'Or tap it on the neck';
      neckHint.textContent = arp ? 'Tap the notes in the order you play them, as many on a string as you like; the first one is where the arpeggio starts. Tap a note again to take it away. Faint dots are the arpeggio’s other notes nearby.'
        : 'Tap each string where it is fretted (0 for open). Tap the same spot again to take the finger off: a string with no dot isn’t played.';
      strumBtn.textContent = arp ? '▶ Play them' : '▶ Strum it';
      undoBtn.hidden = !arp || !st.taps.length;
    }
    neckTitle.classList.add('mn-gone'); neckHint.classList.add('mn-aside'); neckHint.dataset.name = 'How to tap it in';
    const clearBtn = h('button', { class: 'btn ghost', onclick: () => { if (MODE === 'arp') { st.taps = []; st.apick = 0; } else { st.frets = [null, null, null, null, null, null]; st.from = 'neck'; st.pick = 0; } steady.release(); draw(); } }, 'Clear');
    neckCard.append(neckTitle, neckHint, fb.el, isMini() ? '' : h('div', { class: 'row' }, strumBtn, undoBtn, clearBtn));
    if (isMini()) ctx.dock({ play: strumBtn, extra: [undoBtn, clearBtn], mic });
    draw();
    return () => { keepAwake(false, 'whatchord'); mic.cleanup(); };
  }
});

/* ---------------- What scale is this? ---------------- */
let SCALE_LIST = null;
const scaleList = () => SCALE_LIST || (SCALE_LIST = catalogue(D));
/* a scale step's note name from the tonic, quarter tones as ¼♭ on the note above */
function stepName(tonic, x, flats) { return Number.isInteger(x) ? spell(tonic + x, flats) : spell(tonic + Math.ceil(x), flats) + '¼♭'; }
const minorish = steps => steps.includes(3) && !steps.includes(4);

tool('whatscale', {
  tab: 'skills', skill: null, title: 'What scale is this?', eyebrow: 'Name it',
  desc: 'Play a phrase or a run into the mic, or tap notes on the neck, and see which scales fit: modes, ragas, maqamat, Persian dastgahs, Japanese, Chinese and Ethiopian scales, with the styles each one belongs to.',
  render(body, ctx) {
    const st = { notes: [], tonic: null, open: 0, all: false };   // notes: [{ midi, w }] in the order played
    const inCard = h('div', { class: 'card' });
    const outCard = h('div', { class: 'card wi-result', 'aria-live': 'polite' });
    const neckCard = h('div', { class: 'card wi-neck' });
    // the notes, then the neck, then the scales that fit: what changes as you tap is under the neck, and the
    // notes' card above it keeps its tallest height so far (src/ui/steady.js), so the neck stays put
    const steady = Steady(body);
    steady.hold(inCard);
    body.append(finderNav('scale'), inCard, neckCard, outCard, steady.pad);
    let offNote = null, lastT = -1;
    const mic = MicToggle({ label: 'Listen to my playing', onLabel: 'Listening: play a phrase', hint: '',
      onOn: () => { keepAwake(true, 'whatscale'); offNote = Mic.on('note', ev => { if (ev.t - lastT < 0.05) return; lastT = ev.t; add(ev.midi); }); },
      onOff: () => { keepAwake(false, 'whatscale'); if (offNote) offNote(); offNote = null; } });
    function add(midi) { st.notes.push({ midi, w: 1 }); if (st.notes.length > 400) st.notes.shift(); st.open = 0; draw(); }
    function draw(anchor) { steady.run(anchor === undefined ? fb.el : anchor, paint); }
    const fb = Fretboard({ label: 'Guitar neck: tap notes to add them', onTap: (si, f) => {
      const m = E.STRINGS[si].midi + f;
      A.ensure(); A.fresh(); A.note(m, A.now() + 0.01, 0.75, 1.2);
      add(m);
    } });

    function paint() {
      // what was played: each pitch class and how often
      inCard.innerHTML = '';
      if (!isMini()) inCard.append(h('div', { class: 'spread' }, mic.el));
      const counts = new Map();
      st.notes.forEach(n => { const p = pcOf(n.midi); counts.set(p, (counts.get(p) || 0) + 1); });
      const max = Math.max(1, ...counts.values());
      inCard.append(h('h3', { class: st.notes.length ? 'mn-gone' : null, text: st.notes.length ? 'Notes so far · ' + counts.size + ' different, ' + st.notes.length + ' played' : 'Play or tap some notes' }),
        st.notes.length ? h('div', { class: 'wi-pcs' }, [...Array(12).keys()].filter(p => counts.has(p)).map(p => h('span', { class: 'wi-pc', style: { '--w': (counts.get(p) / max).toFixed(2) } }, h('b', { text: D.NOTE_NAMES[p] }), h('span', { class: 'mono small', text: '×' + counts.get(p) }))))
          : h('p', { class: 'muted mn-gone', text: 'Play a phrase in one key, or run up and down a scale. Five or more different notes tell the scales apart; the note you come home to tells the tonic.' }),
        h('div', { class: 'stack mn-aside', 'data-name': 'Home note' }, h('span', { class: 'eyebrow', text: 'Home note (tonic)' }),
          h('div', { class: 'chips keys' }, h('button', { class: 'chip', 'data-k': 'home:auto', 'aria-pressed': String(st.tonic === null), onclick: () => { st.tonic = null; st.open = 0; draw('home:auto'); } }, 'Auto'),
            D.NOTE_NAMES.map((n, i) => h('button', { class: 'chip', 'data-k': 'home:' + i, 'aria-pressed': String(st.tonic === i), onclick: () => { st.tonic = i; st.open = 0; draw('home:' + i); } }, n)))),
        h('div', { class: 'row mn-gone' },
          h('button', { class: 'btn ghost small', disabled: st.notes.length ? null : '', onclick: () => { st.notes.pop(); st.open = 0; draw(); } }, 'Undo last'),
          h('button', { class: 'btn ghost small', disabled: st.notes.length ? null : '', onclick: () => { st.notes = []; st.open = 0; steady.release(); draw(); } }, 'Start again')));

      outCard.innerHTML = '';
      fb.clear();
      if (counts.size < 3) {
        outCard.append(h('p', { class: 'muted', text: counts.size ? 'A few more notes, please: three or more different ones.' : 'The scales that fit will show here.' }));
        return;
      }
      const all = findScales(st.notes, { list: scaleList(), tonic: st.tonic });
      // every scale (and tonic) that holds all the notes, or the ten closest when none does
      const fits = all.filter(x => !x.outside.length);
      const top = fits.length ? fits : all.slice(0, 10);
      const r = top[st.open] || top[0];
      const sc = r.scale, flats = keyPrefersFlats(r.tonic, minorish(sc.steps));
      const names = sc.steps.map(x => stepName(r.tonic, x, flats));
      outCard.append(...[h('span', { class: 'eyebrow', text: st.open ? 'Also fits' : 'Best fit' }),
        h('div', { class: 'wi-big', text: spell(r.tonic, flats) + ' ' + sc.name }),
        h('p', { class: 'wi-sub', text: [sc.aka, ...(sc.more || [])].filter(Boolean).join(' · ') }),
        h('div', { class: 'wi-tones' }, names.map((n, i) => h('span', { class: 'wi-tone' + (r.missing.includes(sc.steps[i]) ? ' off' : '') }, h('b', { text: n }), h('span', { text: i === 0 ? 'home' : Number.isInteger(sc.steps[i]) ? degreeLabel(sc.steps[i]) : degreeLabel(Math.ceil(sc.steps[i])) + '¼♭' })))),
        h('p', { class: 'small', text: sc.region + '. ' + sc.note }),
        r.missing.length ? h('p', { class: 'small muted', text: 'Not played yet: ' + r.missing.map(x => stepName(r.tonic, x, flats)).join(', ') + '. Play ' + (r.missing.length > 1 ? 'them' : 'it') + ' to make sure.' }) : null,
        r.outside.length ? h('p', { class: 'small muted', text: 'Outside this scale: ' + r.outside.map(p => (Number.isInteger(p) ? spell(p, flats) : spell(Math.ceil(p), flats) + '¼♭')).join(', ') + ' (a passing note, or another scale).' }) : null,
        r.same.length ? h('p', { class: 'small muted', text: 'The same notes from another home: ' + r.same.map(x => spell(x.tonic, keyPrefersFlats(x.tonic, minorish(x.scale.steps))) + ' ' + x.scale.name).join(' · ') + '.' }) : null].filter(Boolean));
      const regs = (sc.styles || []).map(id => D.REGIONS.find(g => g.id === id)).filter(Boolean);
      if (regs.length) outCard.append(h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Heard in' }), h('div', { class: 'chips' }, regs.map(g => h('button', { class: 'chip', onclick: () => stylePage(g) }, g.name)))));
      outCard.append(h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => {
          A.ensure(); A.fresh();
          const base = 52 + ((r.tonic - 52) % 12 + 12) % 12, t0 = A.now() + 0.05;
          [...sc.steps, 12].forEach((x, i) => A.note(base + x, t0 + i * 0.32, 0.7, 0.6, { detune: Number.isInteger(x) ? 0 : (x - Math.round(x)) * 100 }));
        } }, '▶ Hear the scale'),
        sc.app ? h('button', { class: 'btn ghost', onclick: () => openTool('explorer', { params: { mode: 'scale', scale: sc.id, root: r.tonic }, returnTab: 'skills' }) }, 'See it on the whole neck') : null));
      const SHOW = 30;
      if (top.length > 1) outCard.append(h('div', { class: 'stack wi-also' }, h('span', { class: 'eyebrow', text: fits.length ? 'Every scale that fits (' + fits.length + ')' : 'Nothing fits every note: the closest' }),
        top.length > SHOW ? h('button', { class: 'btn small ghost', 'data-k': 'all', onclick: () => { st.all = !st.all; draw('all'); } }, st.all ? 'Show fewer' : 'Show all ' + top.length) : null,
        h('div', { class: 'wi-list' }, (st.all ? top : top.slice(0, SHOW)).map((x, i) => h('button', { class: 'wi-row' + (i === st.open ? ' on' : ''), 'data-k': 'sc:' + i, 'aria-pressed': String(i === st.open), onclick: () => { st.open = i; draw('sc:' + i); } },
          h('b', { text: spell(x.tonic, keyPrefersFlats(x.tonic, minorish(x.scale.steps))) + ' ' + x.scale.name }),
          h('span', { class: 'small muted', text: x.scale.region + (x.missing.length ? ' · ' + x.missing.length + ' not played' : '') + (x.outside.length ? ' · ' + x.outside.length + ' outside' : '') }))))));
      // the scale on the neck, home notes filled
      const pcs = sc.steps.filter(Number.isInteger).map(x => pcOf(r.tonic + x));
      fb.mark(positionsOfPc(pcs, 12, p => (p === r.tonic ? 'root' : 'tone')));
    }
    neckCard.append(h('h3', { class: 'mn-gone', text: 'Or tap notes on the neck' }), h('p', { class: 'small muted mn-aside', 'data-name': 'How to tap it in', text: 'Each tap adds a note. The neck shows the best scale’s notes, with the home note filled.' }), fb.el);
    if (isMini()) ctx.dock({ mic, play: h('button', { class: 'btn', onclick: () => { st.notes.pop(); st.open = 0; draw(); } }, 'Undo'), extra: [h('button', { class: 'btn', onclick: () => { st.notes = []; st.open = 0; steady.release(); draw(); } }, 'Start again')] });
    draw();
    return () => { keepAwake(false, 'whatscale'); mic.cleanup(); };
  }
});
