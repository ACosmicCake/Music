/* World Woodshed — Sight-reading: a switchboard. The setup that is open (src/ui/readdesk.js) says what the writer
   (src/content/readgen.js) makes and how it is read; the switches are src/ui/readboard.js. The modes below read it:
   note cards, rhythms, and everything with pitches or chords (melodyMode), which also reads Your scores. */
import A from '../audio.js';
import E from '../engine.js';
import { tapLag } from '../phones.js';
import Mic from '../listen.js';
import { h, tool, toast, Fretboard, hooks, isCompact, isMini, TOOLS, openTool, covered } from '../ui/core.js';
import { pick as pickLine } from '../ui/lines.js';
import { stage } from '../ui/layout.js';
import { tempoText } from '../ui/dock.js';
import { fullScreen } from '../native.js';
import { MicToggle, noteLabel } from '../ui/mic.js';
import { TapPad } from './rhythm.js';
import { renderStaff, parseTime, keyName, durQ, KEYS, keyAlters } from '../notation.js';
import { HOW_TO, attacks, playLength, playOrder, eventStarts, barTime, barLength } from '../content/reading.js';
import { placeFrets } from '../notate.js';
import { parseChord } from '../theory.js';
import { guitarMidis } from '../voicings.js';
import Lib from '../readlib.js';
import { windowOf } from '../readear.js';
import { listenAlong } from '../ui/readmic.js';
import { signaturesMode } from './readingkeys.js';
import { Writer, cardPool, cardFor, problems, tidy } from '../content/readgen.js';
import { surprise, placeOf, words } from '../content/readsetup.js';
import { groupsOf } from '../content/readfigures.js';
import { ReadBoard, clickRows, strings } from '../ui/readboard.js';
import { Desk, SetupRow, SaveBar, setupsSheet } from '../ui/readdesk.js';

const SKILL = 'reading';
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const ACC = { '-1': '♭', 0: '♮', 1: '♯' };
const itemState = id => { const ss = E.skillState(SKILL); return ss && ss.items ? ss.items[id] : null; };
const soundName = m => noteLabel(m).split(' ')[0];
/* written → sounding: guitar music sounds an octave lower than written; a bass clef line (a bass part or a
   piano's left hand from Your scores) is written where it sounds */
const SOUND = piece => (piece && piece.clef === 'bass' ? 0 : -12);

/* scoring taps against expected onsets (same model as the rhythm atlas tap test) */
function scoreTaps(expected, taps, win) {
  const used = new Set(); const errs = [];
  expected.forEach(e => {
    let best = -1, bd = Infinity;
    taps.forEach((tp, j) => { if (used.has(j)) return; const d = tp - e.t; if (Math.abs(d) < Math.abs(bd) && Math.abs(d) <= win) { bd = d; best = j; } });
    if (best >= 0) { used.add(best); errs.push({ e, d: bd }); } else errs.push({ e, d: null });
  });
  const first = expected.length ? expected[0].t - win : 0, last = expected.length ? expected[expected.length - 1].t + win : 0;
  const extra = taps.filter((tp, j) => !used.has(j) && tp >= first && tp <= last).length;
  const hits = errs.filter(x => x.d !== null);
  const hitRate = expected.length ? hits.length / expected.length : 0;
  const meanAbs = hits.length ? hits.reduce((a, x) => a + Math.abs(x.d), 0) / hits.length : win;
  const mean = hits.length ? hits.reduce((a, x) => a + x.d, 0) / hits.length : 0;
  const precision = Math.max(0, 1 - meanAbs / (win * 0.9));
  const score = Math.max(0, Math.min(1, hitRate * 0.6 + precision * 0.4 - Math.min(0.3, extra * 0.04)));
  return { errs, hitRate, meanAbs, mean, extra, score };
}
const describeOffset = ms => Math.abs(ms) < 12 ? 'Right on the beat on average.' : ms > 0 ? 'You were ' + Math.round(ms) + ' ms late on average.' : 'You were ' + Math.round(-ms) + ' ms early on average.';
/* colour an attack and any notes tied on from it */
function markAttack(staff, piece, a, cls) {
  const flat = piece.bars.flat();
  staff.mark(a.i, cls);
  for (let j = a.i; flat[j] && flat[j].tie && flat[j + 1] && flat[j + 1].midi === flat[j].midi; j++) staff.mark(j + 1, cls);
}
function minGapQ(ats) { let g = Infinity; for (let i = 1; i < ats.length; i++) g = Math.min(g, ats[i].q - ats[i - 1].q); return isFinite(g) ? g : 1; }

/* the time signature to name: a score whose time changes from bar to bar names each one it uses */
const timeText = piece => (piece.times ? [...new Set(piece.times)].join(', ') + ' (it changes)' : piece.time);

/* counting syllables under each note: 1 e & a, or 1 2 3 4 5 6 in 6/8 */
function countLabels(piece) {
  const ts = parseTime(piece.time), out = [];
  piece.bars.forEach(bar => {
    let q = 0;
    bar.forEach(n => {
      let t;
      if (ts.den === 8) { const e = q / 0.5; t = Number.isInteger(Math.round(e * 1000) / 1000) ? String(Math.round(e) + 1) : '+'; }
      else { const b = Math.floor(q + 1e-6), f = Math.round((q - b) * 12) % 12; t = f === 0 ? String(b + 1) : { 3: 'e', 6: '&', 9: 'a', 4: 'trip', 8: 'let' }[f] || '·'; }
      out.push(n.midi == null ? '(' + t + ')' : t);
      q += durQ(n);
    });
  });
  return out;
}

/* Keep the line being read on screen: when the cursor moves to a line that is low on the screen (or above
   it), scroll it to the upper part of the screen, so the lines after it are in view too. */
function follow(staff, sys) {
  const box = staff && staff.systemBox(sys);
  if (!box || !staff.el.isConnected) return;
  const r = staff.el.getBoundingClientRect(), k = r.height / staff.height;
  const top = r.top + box.top * k, bottom = r.top + box.bottom * k, vh = window.innerHeight;
  if (top < 70 || bottom > vh * 0.62) window.scrollBy({ top: top - vh * 0.22, behavior: 'smooth' });
}

/* On one long line (full screen), keep the note being read in the left part of the view: once it passes the
   middle, slide the line along so it sits a fifth of the way in, with what comes next in view. */
function followAlong(staff, x) {
  const box = staff && staff.el.parentElement;
  if (!box || !staff.el.isConnected) return;
  const px = x * staff.el.getBoundingClientRect().width / staff.width, w = box.clientWidth;
  if (px - box.scrollLeft <= w * 0.45 && px >= box.scrollLeft + 10) return;
  // a long way (back to a repeat's start) in one jump: a phone can't draw all the music sliding past, and shows blank
  const left = Math.max(0, px - w * 0.2);
  box.scrollTo({ left, behavior: Math.abs(left - box.scrollLeft) > w * 1.5 ? 'auto' : 'smooth' });
}

/* Read to its end: back to the first bar, ready to read again. `result` (how it went) stands under the music;
   under a piece taller than most of the screen it would be out of sight then, so it goes above. */
function backToStart(staff, result) {
  if (!staff || !staff.el.isConnected) return;
  if (staff.home) { staff.home(); return; }
  const box = staff.el.parentElement;
  if (staff.line) { box.scrollTo({ left: 0, behavior: 'auto' }); return; }
  const vh = window.innerHeight, tall = staff.el.getBoundingClientRect().height > vh * 0.55 && result && result.childElementCount;
  if (tall) box.before(result);
  const top = (tall ? result : staff.el).getBoundingClientRect().top;
  const under = !isMini() ? 110 : window.innerWidth > vh ? 6 : 46; // clear of the bar at the top
  if (top < under - 10 || top > vh * (tall ? 0.3 : 0.62)) window.scrollBy({ top: top - under, behavior: 'auto' });
}

/* Plays one piece, or a run of them, on a grid of twelfths of a quarter (so sixteenths and triplets both land
   on it), moving the cursor along. Each piece starts with a count-in bar: the next piece of a run appears at
   the start of its count-in, so there is a bar to look it over while the beat goes on.
   o: { first: { piece }, staff (drawn for the first piece), bpm, countIn, click, notes (play the pitches),
        phase (element), next(): the next { piece } of the run or null to stop, show(item): draws an item's piece
        and returns its staff, onExpected(e, seg), onPieceEnd(seg): a piece was read to its end, onEnd(),
        tail: ms to wait after a piece before it is scored (the mic's last notes need longer than a tap),
        from: start the first piece at this bar of its play order (a tapped bar), after a count-in in that bar's time }
   A seg is { item, piece, k, expected: [{ i, q, len, midi, chord, t, dur, j }], ats, spq, staff }. */
// the cursor choices in full screen (settings.readingCursor): every note, the start of every bar or of every
// 2nd… 8th bar, or none; cursorBars gives the n of a 'bar' or 'barN' choice, null for the others
const CURSORS = [['note', 'Cursor: every note'], ['bar', 'Cursor: each bar'],
  ...[2, 3, 4, 5, 6, 7, 8].map(n => ['bar' + n, 'Cursor: every ' + n + ' bars']), ['off', 'Cursor: off']];
const cursorBars = mode => (mode === 'bar' ? 1 : /^bar\d+$/.test(mode) ? +mode.slice(3) : null);
const G = 1 / 12;
/* What clicks in a bar of a piece made here, in steps: every `step`, the ones in `strong` louder, counted on the page
   every `shown`. The tempo is the quarter's (the dotted quarter's in 6/8 and the like) in every time, so a run that
   changes time keeps its pulse: 7/8 clicks its eighths with its groups louder, 3/2 its quarters with the halves louder. */
function pulsesOf(piece) {
  const ts = parseTime(piece.time), bar = Math.round(ts.barQ / G);
  if (ts.den === 8 && !ts.compound) {
    const strong = new Set(); let at = 0;
    (piece.grp ? String(piece.grp).split('+').map(Number) : groupsOf(piece.time)).forEach(g => { strong.add(at); at += g * 6; });
    return { step: 6, shown: 6, strong };
  }
  const step = ts.compound ? 18 : 12, shown = ts.den === 2 ? 24 : step, strong = new Set();
  for (let k = 0; k < bar; k += shown) strong.add(k);
  return { step, shown, strong };
}
function playRun(o) {
  const actx = A.ensure();
  const segs = [];
  // the click at one fixed level into the percussion channel: how loud it is follows the device's own volume
  const clickBus = actx.createGain(); clickBus.gain.value = CLICK_LEVEL; clickBus.connect(A.channel('perc'));
  const click = (down, t, vel) => A.hit(down ? 'clickHi' : 'click', t, vel, clickBus);
  // how it clicks, read as it plays so a change takes effect at once: { click: 'accent' or 'plain', clickBars: 1, 2 or 4 }
  const how = () => Object.assign({ click: 'accent', clickBars: 1 }, o.how ? o.how() : null);
  const opts = { steps: 1e9, maxSteps: 0, ahead: 0.3 }; // the beat scheduled well ahead, so a slow phone or a long score can't make it stumble
  const make = (item, start, from) => {
    // piece.beatQ: the beat the click counts when the player chose another (6 quarters to a bar of 12/8)
    const piece = item.piece, ts0 = parseTime(piece.time), ts = piece.beatQ ? Object.assign({}, ts0, { beatQ: piece.beatQ }) : ts0;
    const pulses = o.quarters ? pulsesOf(piece) : null, spq = 60 / o.bpm / (pulses ? (ts0.compound ? 1.5 : 1) : ts.beatQ);
    const barSteps = Math.round(ts.barQ / G), beatSteps = Math.round(ts.beatQ / G), order = playOrder(piece);
    // from a tapped bar: the steps before it are skipped, and the count-in is a bar of that bar's own time
    const f = from > 0 && from < order.length ? from : 0;
    let skipQ = 0; for (let x = 0; x < f; x++) skipQ += barLength(piece, order[x]);
    const skip = Math.round(skipQ / G), t0 = barTime(piece, order[f] || 0);
    const preBar = Math.round(t0.barQ / G), preBeat = Math.round((piece.beatQ || t0.beatQ) / G);
    const pre = segs.length || o.countIn || f ? preBar : 0;
    const len = Math.round(playLength(piece) / G) - skip;
    // a time that changes from bar to bar: where each bar starts as played, and its beat
    const bars = piece.times ? [] : null;
    if (bars) {
      let at = 0;
      order.forEach(b => {
        const bt = barTime(piece, b);
        bars.push({ at, b, beat: Math.round((piece.beatQ || bt.beatQ) / G) });
        at += Math.round(barLength(piece, b) / G);
      });
    }
    const ats = attacks(piece).filter(a => a.q >= skipQ - 1e-6);
    const byStep = new Map(); ats.forEach((a, j) => byStep.set(Math.round(a.q / G), Object.assign({ j }, a)));
    const evAt = new Map(); eventStarts(piece).forEach(e => evAt.set(Math.round(e.q / G), e.i));
    // the first note of each note's bar, for a cursor that shows only where each bar starts
    // (barOf: each note's written bar, barStart: each bar's first note, for a cursor every n bars)
    const barFirst = [], barOf = [], barStart = [];
    piece.bars.forEach((bar, b) => { const f = barFirst.length; barStart.push(f); bar.forEach(() => { barFirst.push(f); barOf.push(b); }); });
    const seg = { item, piece, order, barFirst, barOf, barStart, bars, k: segs.length, start, pre, preBar, preBeat, skip, from: f, pulses, end: start + pre + len, ts, spq, barSteps, beatSteps, byStep, evAt, ats, expected: [], staff: segs.length ? null : o.staff };
    segs.push(seg);
    return seg;
  };
  const segAt = i => { for (let k = segs.length - 1; k >= 0; k--) if (segs[k].start <= i) return segs[k]; return segs[0]; };
  // the beat at step kk of a piece (after its count-in): { beat (a click here), down (a bar's first), weak (a click
  // between the beats), bar (as written), nth (which bar as played), n (which beat of it, null between beats) }
  const inBar = (seg, into, barSteps, beatSteps) => {
    const u = seg.pulses;
    if (!u) return { beat: into % beatSteps === 0, down: into === 0, weak: false, n: into / beatSteps + 1 };
    return { beat: into % u.step === 0, down: into === 0, weak: !u.strong.has(into), n: into % u.shown === 0 ? into / u.shown + 1 : null };
  };
  const beatAt = (seg, kk) => {
    if (!seg.bars) { const nth = Math.floor(kk / seg.barSteps); return Object.assign(inBar(seg, kk % seg.barSteps, seg.barSteps, seg.beatSteps), { bar: seg.order[nth] || 0, nth }); }
    let k = 0;
    while (k + 1 < seg.bars.length && seg.bars[k + 1].at <= kk) k++;
    const x = seg.bars[k];
    return Object.assign(inBar(seg, kk - x.at, 0, x.beat), { bar: x.b, nth: k });
  };
  const preAt = (seg, kk) => inBar(seg, kk % seg.preBar, seg.preBar, seg.preBeat);
  make(o.first, 0, o.from);
  let nowEl = null, nowSys = -1, nowSeg = null, nowI = null, ended = false, dropped = false;
  const setNow = (seg, i) => {
    nowSeg = seg; nowI = i;
    // o.cursor(): 'note' (default) follows every note, 'bar' shows only where each bar starts, 'bar2', 'bar3'…
    // only where every 2nd, 3rd… bar starts (counted from the piece's first bar), 'off' none; the page or line
    // still follows the music either way
    const mode = i === null ? 'note' : o.cursor ? o.cursor() : 'note';
    const every = cursorBars(mode);
    const shown = i === null || mode === 'off' ? null : every === 1 ? seg.barFirst[i]
      : every ? seg.barStart[Math.floor(seg.barOf[i] / every) * every] : i;
    if (nowEl) nowEl.classList.remove('now');
    nowEl = shown === null || !seg.staff ? null : seg.staff.noteEls[shown];
    if (nowEl) nowEl.classList.add('now');
    if (seg.staff && seg.staff.follow) seg.staff.follow(i);
    if (seg.staff) seg.staff.cursor(shown);
    const p = i === null || !seg.staff ? null : seg.staff.posOf(i);
    if (p && seg.staff.line) followAlong(seg.staff, p.x);
    else if (p && p.sys !== nowSys) { nowSys = p.sys; follow(seg.staff, p.sys); }
  };
  const finish = seg => { if (seg.done) return; seg.done = true; if (o.onPieceEnd) o.onPieceEnd(seg); };
  Object.assign(opts, {
    stepDur: i => segAt(i).spq * G,
    onStep: (i, t) => {
      const seg = segAt(i), k = i - seg.start, inPre = k < seg.pre, kk = inPre ? k : k - seg.pre + seg.skip;
      // only the beats: in 12/8 four dotted quarters, never the eighths between, which at a slow beat
      // sound like a fast 3/4 (loud, soft, soft)
      const bt = inPre ? preAt(seg, kk) : beatAt(seg, kk), c = how();
      // the click while reading as loud as the count-in: at 0.45 it was half as loud and took the woodblock's
      // soft recording, too quiet to play along to. The count-in always sounds, whatever bars the click is in.
      if (bt.beat && (inPre || (o.click && bt.nth % c.clickBars === 0))) click(bt.down && c.click !== 'plain', t, bt.weak && c.click !== 'plain' ? 0.4 : 0.95);
      if (!inPre && seg.byStep.has(kk)) {
        const a = seg.byStep.get(kk), e = Object.assign({}, a, { t, dur: a.len * seg.spq });
        seg.expected.push(e);
        if (o.onExpected) o.onExpected(e, seg);
        const ring = Math.max(0.12, Math.min(2, a.len * seg.spq - 0.03));
        if (o.notes && a.slash) { const c = a.sym && parseChord(a.sym); if (c) A.strum(guitarMidis(c.root, c.iv), t, 0.55, 0.014, ring); }
        else if (o.notes) (a.chord || [a.midi]).forEach((m, x) => A.note(m + SOUND(seg.piece), t + x * 0.014, a.chord ? 0.6 : 0.8, ring));
      }
      // the last step of a piece: line up the next one, or end here
      if (i === seg.end - 1 && seg.k === segs.length - 1) {
        const nx = o.next ? o.next(seg) : null;
        if (nx) make(nx, seg.end); else opts.maxSteps = seg.end;
      }
    },
    onVisual: i => {
      const seg = segAt(i), k = i - seg.start, inPre = k < seg.pre, kk = inPre ? k : k - seg.pre + seg.skip;
      if (i === seg.start && seg.k > 0) {
        const prev = segs[seg.k - 1];
        setNow(prev, null);
        setTimeout(() => finish(prev), Math.max(260, o.tail || 0)); // late taps and notes still count
        seg.staff = o.show(seg.item, seg); nowSys = -1;
        if (!seg.staff.line) follow(seg.staff, 0);
      }
      if (inPre) {
        // started from a tapped bar: the cursor waits on it through the count-in
        if (kk === 0 && seg.skip && seg.evAt.has(seg.skip)) setNow(seg, seg.evAt.get(seg.skip));
        const pt = preAt(seg, kk);
        if (o.phase && pt.beat && pt.n !== null) o.phase.textContent = (seg.k ? 'Next piece · count-in: ' : seg.skip ? 'From bar ' + (seg.order[seg.from] + 1) + ' · count-in: ' : 'Count-in: ') + pt.n + ' …';
        return;
      }
      const bt = beatAt(seg, kk);
      if (o.phase && bt.beat && bt.n !== null) o.phase.textContent = (segs.length > 1 || o.next ? 'Piece ' + (seg.k + 1) + ' · ' : '') + 'Bar ' + (bt.bar + 1) + ' of ' + seg.piece.bars.length + (seg.bars ? ' · ' + seg.piece.times[bt.bar] : '') + ' · beat ' + bt.n;
      if (seg.evAt.has(kk)) setNow(seg, seg.evAt.get(kk));
    },
    onEnd: () => {
      if (ended) return; ended = true;
      const last = segs[segs.length - 1];
      setNow(last, null); if (o.phase) o.phase.textContent = '';
      quiet();
      // stopped, or started again, while the last notes were still being listened for: whatever plays now is not this
      // run, so its end must not stop it
      // (stopped from outside, as the notification's Stop does, a piece not read to its end is not scored)
      const whole = !!opts.maxSteps;
      setTimeout(() => { if (whole) finish(last); if (!dropped && o.onEnd) o.onEnd(); }, o.tail || 120);
    }
  });
  const loop = A.Loop(opts);
  const quiet = () => setTimeout(() => clickBus.disconnect(), 3000); // once the last click has rung out
  const startAt = loop.start(A.now() + 0.15);
  return {
    segs, startAt,
    // the piece on screen drawn again while it plays (the screen turned, the printed page opened): draw() gives its staff
    redraw(draw) {
      const seg = segs.filter(sg => sg.staff).pop();
      if (!seg || ended) { draw(); return; }
      nowEl = null; nowSys = -1;
      seg.staff = draw();
      if (nowSeg === seg && nowI !== null) setNow(seg, nowI);
    },
    // stopping keeps the pieces already read to the end; the one under way is left unscored
    stop() { if (ended) { dropped = true; return; } ended = dropped = true; loop.stop(); quiet(); const cur = segs.find(sg => !sg.done && sg.staff); if (cur) setNow(cur, null); if (o.phase) o.phase.textContent = ''; }
  };
}

function staffWidth(holder) { return Math.max(260, (holder.clientWidth || 320) - 4); }

const paperOn = () => !!E.state.settings.readingPaper;
const runOn = () => E.state.settings.readingRunOn !== false; // Your scores: the next section follows by itself

/* ======================================================
   KEYBOARD: shortcuts on a computer keyboard. Each mode lists its keys ({ on, label, when, run }), which both
   answer the keys and make the list that ? shows, so the two never disagree.
   ====================================================== */
const KEY_NAME = { ' ': 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', PageUp: 'Page Up', PageDown: 'Page Down', Escape: 'Esc', Home: 'Home', End: 'End', Enter: 'Enter' };
const keyLabel = k => KEY_NAME[k] || (k.length === 1 ? k.toUpperCase() : k);
// typing in a field: no shortcuts (a checkbox, radio or button is not typing)
const typing = t => !!(t && (t.isContentEditable || (t.closest && t.closest('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=button])'))));
// Space or Enter on a focused button, link, checkbox or summary does what it does there
const pressable = t => !!(t && t.closest && t.closest('button, a, summary, input, [role=button]'));
/* the entry a key press matches: letters in either case; a shifted arrow or Home only where an entry asks for
   Shift (+ and ? need Shift on many keyboards, so a typed character is matched as it comes) */
function keyFor(list, e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if ((k === ' ' || k === 'Enter') && pressable(e.target)) return null;
  return list.find(x => x.on && x.on.includes(k) && (k.length === 1 || !!x.shift === e.shiftKey) && (!x.when || x.when())) || null;
}
function keysSheet(host, groups, onClose) {
  const close = () => { back.remove(); onClose(); };
  const row = x => [h('dt', {}, (x.keys || x.on.map(k => (x.shift ? 'Shift + ' : '') + keyLabel(k))).map((k, i) => [i ? ' ' : '', h('kbd', { text: k })])), h('dd', { text: x.label })];
  const closeBtn = h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: () => close() }, '✕');
  const back = h('div', { class: 'sheet-back sr-keys-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet sr-keys', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Keyboard shortcuts' },
      h('div', { class: 'spread' }, h('h3', { text: 'Keyboard shortcuts' }), closeBtn),
      groups.filter(g => g[1].length).map(([title, list]) => h('section', { class: 'stack' }, h('span', { class: 'eyebrow', text: title }),
        h('dl', { class: 'sr-keylist' }, list.map(row)))),
      h('p', { class: 'small muted', text: 'Not while typing in a box. Press ? or Esc to close this.' })));
  host.append(back);
  closeBtn.focus({ preventScroll: true });
  return { close };
}

/* ---------- switches that can't be met: found on a thread of their own (src/readcheck.worker.js) ---------- */
function Checker(onFound) {
  let worker = null, n = 0, timer = 0, cache = '';
  const here = (id, cfg, open) => { let found = []; try { found = problems(cfg, { open }); } catch (e) { console.error(e); } if (id === n) onFound(found); };
  return {
    look(cfg) {
      const open = strings(), key = JSON.stringify([Object.assign({}, cfg, { bpm: 0, cursor: 0, click: 0, clickBars: 0, on: 0 }), open]); if (key === cache) return;
      cache = key; const id = ++n; clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          if (!worker) {
            worker = new Worker(new URL('../readcheck.worker.js', import.meta.url), { type: 'module' });
            worker.onmessage = e => { if (e.data.id === n) onFound(e.data.found); };
            worker.onerror = () => { worker = { postMessage: m => here(m.id, m.cfg, m.open), terminate() {} }; here(n, cfg, open); };
          }
          worker.postMessage({ id, cfg, open });
        } catch (e) { here(id, cfg, open); }
      }, 160);
    },
    stop() { clearTimeout(timer); n = -1; if (worker) worker.terminate(); worker = null; }
  };
}
/* The notes you get wrong come back sooner: from the note cards' records, and from what the mic heard just now */
const slips = new Map();
const slip = (m, wrong) => slips.set(m, Math.max(0, Math.min(3, (slips.get(m) || 0) + (wrong ? 1 : -0.5))));
const weigh = m => { const it = itemState('n:' + m); return 1 + (it && it.n ? (1 - it.ema) * 2 : 0) + (slips.get(m) || 0); };

/* What a mode reads by: the open setup, asked as it goes, so the tempo, the click and the cursor take effect at once */
function levelOf(desk) {
  const parts = desk.mix ? desk.mix.map(x => ({ id: x.id, cfg: x.cfg })) : [{ id: desk.key, cfg: desk.cfg }];
  const writers = parts.map(x => new Writer(x.cfg, { open: strings(), weight: weigh }));
  let turn = 0;
  const kindOf = cfg => (cfg.ex === 'rhythm' && !desk.mix ? 'r' : 'm');
  return {
    id: desk.key, kind: kindOf(parts[0].cfg), mixed: !!desk.mix,
    get cfg() { return desk.cfg; },
    bpm: () => desk.cfg.bpm, saveBpm: v => desk.set(Object.assign({}, desk.cfg, { bpm: v }), { music: false }),
    set: v => desk.set(Object.assign({}, desk.cfg, v), { music: false }),
    how: () => ({ click: desk.cfg.click, clickBars: desk.cfg.clickBars }),
    /* the next piece: { piece, entry, review, setup, cfg }, or { error } when the switches can't make one */
    make() {
      const k = turn++ % parts.length, x = parts[k], W = writers[k];
      let last = W.next(); if (last.error) return last;
      let first = last;
      const got = Lib.next(x.id, kindOf(x.cfg), () => { if (first) { const p = first; first = null; return p; } const p = W.next(); if (!p.error) last = p; return last; });
      return Object.assign(got, { setup: x.id, cfg: x.cfg });
    },
    // one of the library's, opened again: read as the setup it came from has it
    open(id) { const c = Lib.open(id), from = c && parts.find(x => x.id === c.entry.lv); return c && Object.assign(c, { setup: from ? from.id : c.entry.lv, cfg: from ? from.cfg : desk.cfg }); },
    record(c, score, bpm) {
      const known = c.setup !== 'mix' && E.getSetup(c.setup);
      E.record(SKILL, 's:' + (known ? c.setup : 'mix'), score >= 0.75, { score });
      if (known) E.readWith(c.setup, score, bpm);
      Lib.record(c, known ? c.setup : 'mix', this.kind, score, bpm);
    }
  };
}

tool('sightread', {
  tab: 'skills', skill: SKILL, title: 'Sight-reading', eyebrow: 'Reading',
  desc: 'New music to read, made the way you set it: switch on the note values, rests, keys, chords and times you want, save the setups you like, or read your own scores.',
  render(body, ctx) {
    const p = ctx.params || {};
    let view = p.mode === 'scores' ? 'scores' : p.setup || p.mode || p.key || ctx.block ? 'new' : E.state.settings.readingMode === 'scores' ? 'scores' : 'new';
    let modeApi = null, found = [], board = null, desk = null, setups = null, save = null, stuck = null;
    const wrap = h('div', { class: 'stack sr-wrap' + (paperOn() ? ' sr-paper' : '') });
    const seg = h('div', { class: 'seg big sr-modes', role: 'group', 'aria-label': 'What to read' });
    const paper = h('label', { class: 'check small sr-papertoggle' }, h('input', { type: 'checkbox', checked: paperOn() ? true : null, onchange: e => { E.setSetting('readingPaper', e.target.checked); wrap.classList.toggle('sr-paper', e.target.checked); } }), 'White paper: black notes on a white page');
    const modeBody = h('div', { class: 'section' });
    const how = h('details', { class: 'card sr-how' },
      h('summary', {}, h('b', { text: 'How to sight-read' })),
      h('ul', { class: 'sr-howlist' }, HOW_TO.map(([t, d]) => h('li', {}, h('b', { text: t + '. ' }), d))));
    // shown only where there is a keyboard and a mouse (styles.css hides it on a touch screen)
    const keyHelp = h('button', { class: 'btn small ghost' }, '⌨ Keyboard shortcuts');
    const keyHint = h('p', { class: 'row small muted sr-keyhint' }, keyHelp, h('span', { text: 'or press ?' }));
    const top = h('div', { class: 'stack sr-top' }), holder = h('div', { class: 'section' });
    // the smallest screens leave the switch above out of New music, for the staff, and have it behind ••• (mini.css)
    const toScores = h('button', { class: 'btn small ghost mn-act mn-only', onclick: () => show('scores') }, 'Your scores');
    wrap.append(seg, toScores, top, holder); body.append(wrap);
    if (!ctx.block && p.mode !== 'scores') body.append(h('div', { class: 'row' },
      TOOLS.opening ? h('button', { class: 'btn small ghost mn-act', onclick: () => openTool('opening', { returnTab: 'skills' }) }, '🎮 Play as a game: Opening Night') : null,
      TOOLS.chartread ? h('button', { class: 'btn small ghost', onclick: () => openTool('chartread', { returnTab: 'skills' }) }, 'Chord charts →') : null));

    const checker = Checker(list => { found = list; if (board) board.paint(); if (stuck) stuck(); });
    const keepGroups = () => (Array.isArray(E.state.settings.readingKeep) ? E.state.settings.readingKeep : []);
    const surpriseMe = () => { const open = strings(); desk.set(tidy(surprise(desk.cfg, keepGroups()), { open })); toast('A new mix. Lock a group to keep it as it is.'); };

    function paintSeg() {
      seg.replaceChildren(...[['new', 'New music'], ['scores', 'Your scores']].map(([k, t]) => h('button', { 'aria-pressed': view === k ? 'true' : 'false', onclick: () => show(k) }, t)));
      wrap.classList.toggle('sr-new', view === 'new'); toScores.hidden = view !== 'new';
    }
    function show(k) { if (view === k) return; view = k; E.setSetting('readingMode', k); paintSeg(); layout(); }
    // what the open setup gives, in words
    const says = () => (desk.mix ? 'A mix, a piece from each in turn: ' + desk.mix.map(x => x.name).join(', ') + '.' : words(desk.cfg));
    /* the page for what is read: new music with its setups and switches, or a score of yours */
    function layout() {
      endMode(); top.replaceChildren(); holder.replaceChildren(); board = null; setups = null;
      if (view === 'scores') {
        ctx.dock(null); // the last piece's Start goes; a score brings its own
        ctx.toggles = h('div', { class: 'stack sr-toggles' }, paper);
        holder.append(stage({ play: modeBody, side: [keyHint, how] }));
        renderMode(); return;
      }
      desk = desk || Desk(p, heard => { if (board) board.paint(); if (setups) { setups.paint(); save.paint(); } paintMini(); checker.look(desk.cfg); if (heard) renderMode(); });
      setups = SetupRow(desk); save = SaveBar(desk);
      const counts = h('label', { class: 'check sb-check' }, h('input', { type: 'checkbox', checked: E.state.settings.readingCounts ? true : null, onchange: e => { E.setSetting('readingCounts', e.target.checked); if (modeApi && modeApi.redraw) modeApi.redraw(); } }), 'Show the counts under a rhythm');
      paper.className = 'check sb-check sr-papertoggle';
      board = ReadBoard({
        say: says, note: () => (desk.mix ? 'The switches are those of ' + (desk.mix[0] ? desk.mix[0].name : 'the first') + '. Turning one makes a setup of its own.' : ''),
        get: () => desk.cfg, set: (c, o) => desk.set(c, o), problems: () => found, bad: () => new Set(found.map(x => x.feature).filter(Boolean)),
        keep: keepGroups, setKeep: l => E.setSetting('readingKeep', l), extra: { how: [counts, paper] },
        surprise: h('button', { type: 'button', class: 'btn small', onclick: surpriseMe }, 'Surprise me'), save: save.el
      });
      top.append(setups.el, mini, said);
      holder.append(stage({ play: modeBody, side: [board.el, keyHint, how] }));
      checker.look(desk.cfg); paintMini(); renderMode();
    }
    // what you will get in words, and the way down to the switches where they stand under the staff
    const said = h('button', { type: 'button', class: 'sr-said', onclick: () => board.el.scrollIntoView({ block: 'start', behavior: 'smooth' }) });
    // the smallest screens: the setup and the switches side by side, instead of the row and the board (mini.css)
    const mini = h('div', { class: 'mn-only sr-pick2' });
    function paintMini() {
      if (!board) return;
      said.replaceChildren(h('span', { text: says() }), h('b', { text: 'Switches ↓' }));
      if (isMini()) mini.replaceChildren(h('button', { type: 'button', class: 'mn-pick', onclick: () => setupsSheet(desk) }, h('b', { text: desk.name + (desk.rec() && desk.changed() ? ' •' : '') }), h('span', { 'aria-hidden': 'true', text: '▾' })), pickLine('Switches', board.el, 'Switches'));
      else mini.replaceChildren();
    }

    function endMode() { if (modeApi) { try { modeApi.cleanup(); } catch (e) { console.error(e); } } modeApi = null; stuck = null; modeBody.replaceChildren(); ctx.setActive(false); }
    function renderMode() {
      // the page keeps its height while the next music is drawn, so nothing under it moves
      modeBody.style.minHeight = modeBody.offsetHeight + 'px';
      endMode();
      if (view === 'scores') modeApi = scoresMode(modeBody, null, ctx, p);
      else {
        const ex = desk.mix ? 'melody' : desk.cfg.ex, lv = levelOf(desk);
        if (ex === 'sigs') modeApi = signaturesMode(modeBody, ctx, { keys: desk.cfg.keys });
        else {
          const pool = ex === 'notes' ? cardPool(desk.cfg, strings()) : null, first = pool ? (pool.length ? {} : { error: 'notes' }) : lv.make();
          if (first.error) modeApi = cantMode();
          else modeApi = pool ? notesMode(modeBody, desk, pool, ctx) : ex === 'rhythm' ? rhythmMode(modeBody, lv, ctx, first) : melodyMode(modeBody, lv, ctx, null, first);
        }
      }
      modeBody.style.minHeight = '';
    }
    /* nothing can be written with these switches: why, and the one change that mends it, where the staff would be */
    function cantMode() {
      const card = h('div', { class: 'card stack sr-cant', role: 'status' }); modeBody.append(card); ctx.dock(null);
      stuck = () => {
        const x = found.find(y => y.hard);
        card.replaceChildren(h('b', { text: x ? x.text : 'These switches leave nothing to read.' }), ...(x && x.fix ? [h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn brass', onclick: () => desk.set(x.fix.cfg) }, x.fix.label))] : [h('p', { class: 'small muted', text: 'Turn something back on in the switches, or open a setup.' })]));
      };
      stuck();
      return { cleanup() { stuck = null; } };
    }
    let rsz = null, lastW = window.innerWidth;
    const onResize = () => { clearTimeout(rsz); rsz = setTimeout(() => { if (Math.abs(window.innerWidth - lastW) < 40) return; lastW = window.innerWidth; if (modeApi && modeApi.redraw) modeApi.redraw(); }, 250); };
    window.addEventListener('resize', onResize);
    // keys for the whole tool: ? lists every key. The mode's own keys first.
    const busy = () => !!(modeApi && modeApi.busy && modeApi.busy());
    const toolKeys = [
      { on: ['?'], label: 'Show these keys' },
      { on: ['r'], label: 'Surprise me: a new mix of switches', when: () => view === 'new' && !busy(), run: surpriseMe },
      { on: ['s'], label: 'All setups', when: () => view === 'new' && !busy(), run: () => setupsSheet(desk) }
    ];
    let sheet = null;
    const showKeys = () => {
      if (sheet) return;
      const mk = modeApi && modeApi.keys ? modeApi.keys() : [];
      const name = view === 'scores' ? 'Your scores' : 'Reading';
      sheet = keysSheet((modeApi && modeApi.host && modeApi.host()) || document.body, [[name, mk.filter(x => !x.when || x.when() || x.list)], ['Sight-reading', toolKeys.filter(x => !x.when || x.when())]], () => { sheet = null; });
    };
    const onKey = e => {
      if (sheet) { // the list is open: ? or Esc closes it, and nothing else happens underneath
        if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); sheet.close(); }
        if (e.key !== 'Tab') e.stopImmediatePropagation();
        return;
      }
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (!wrap.isConnected) return;
      // another window over the tool (the score viewer, Fix notes): its keys, not these
      if ([...document.querySelectorAll('[role="dialog"]')].some(d => !d.classList.contains('sr-fs'))) return;
      if (e.key === '?') { e.preventDefault(); showKeys(); return; }
      const k = keyFor((modeApi && modeApi.keys ? modeApi.keys() : []).concat(toolKeys), e);
      if (!k || !k.run || k.run(e) === false) return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    document.addEventListener('keydown', onKey, true);
    keyHelp.onclick = showKeys;
    paintSeg(); layout();
    return () => { window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey, true); if (sheet) sheet.close(); clearTimeout(rsz); checker.stop(); endMode(); };
  }
});

/* ======================================================
   NOTES: flash cards
   ====================================================== */
function notesMode(root, desk, notes, ctx) {
  const cfg = desk.cfg, usesAcc = !!(cfg.acc || cfg.noSig || cfg.keys.some(k => KEYS[k].fifths));
  const pool = notes.map(m => ({ id: 'n:' + m })), place = placeOf(cfg.place); // a note switched to “more” is in it several times
  let before = null;
  // the ones you miss sooner, or every note as likely as the next
  const choose = () => { const free = pool.filter(x => x.id !== before), from = free.length ? free : pool, x = (cfg.missed && E.pick(SKILL, from)) || from[Math.floor(Math.random() * from.length)]; before = x.id; return x; };
  const card = h('div', { class: 'card' }); root.append(card);
  const staffBox = h('div', { class: 'sr-staff sr-card' });
  const keyLbl = h('span', { class: 'small muted' });
  const tally = h('span', { class: 'mono small' });
  let accSel = 0;
  const accSeg = h('div', { class: 'seg sr-acc', role: 'group', 'aria-label': 'Accidental' });
  const paintAcc = () => accSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.a === accSel ? 'true' : 'false'));
  [-1, 0, 1].forEach(a => accSeg.append(h('button', { 'data-a': a, 'aria-label': a === -1 ? 'flat' : a === 1 ? 'sharp' : 'natural', onclick: () => { accSel = a; paintAcc(); } }, ACC[a])));
  const letters = h('div', { class: 'sr-letters' }, LETTERS.map(l => h('button', { class: 'choice', 'data-l': l, onclick: () => answer(l, accSel) }, h('b', { text: l }))));
  const fb = h('div', { class: 'feedback', hidden: true });
  const fbBoard = Fretboard({ label: 'Where the note is on the guitar' });
  const boardBox = h('div', { class: 'stack', hidden: true }, h('span', { class: 'eyebrow', text: 'Where to play it' }), fbBoard.el);
  let micOff = null;
  const mic = MicToggle({ label: 'Answer by playing it', onLabel: 'Listening: play the note', hint: 'Play it where it sounds: guitar music sounds an octave lower than written.',
    onOn: () => { micOff = Mic.on('note', onHeard); }, onOff: () => { if (micOff) micOff(); micOff = null; } });
  const nextBtn = h('button', { class: 'btn primary', disabled: true, onclick: () => next() }, 'Next →');
  ctx.dock({ play: nextBtn, mic });
  card.append(h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Name the note' }), tally), staffBox, keyLbl,
    usesAcc ? h('div', { class: 'row' }, accSeg, h('span', { class: 'small muted mn-gone', text: 'Pick ♯ or ♭ first if the note needs one, including from the key signature.' })) : '',
    letters, mic.el, fb, boardBox);
  paintAcc();

  let q = null, t0 = 0, answered = false, auto = null, right = 0, total = 0, rtSum = 0;
  function draw() {
    staffBox.innerHTML = '';
    const w = Math.min(staffWidth(staffBox), 360);
    const st = renderStaff({ bars: [[q.card.note]], key: q.card.key, time: '4/4', showTime: false, endBar: 'none', width: w, scale: 1.55, label: 'One note on the staff' });
    staffBox.append(st.el);
    if (answered) st.mark(0, q.ok ? 'good' : 'bad');
  }
  function next() {
    clearTimeout(auto);
    const midi = +choose().id.slice(2);
    q = { midi, card: cardFor(cfg, midi) };
    answered = false; accSel = 0; paintAcc(); nextBtn.disabled = true;
    keyLbl.textContent = q.card.key !== 'C' ? 'Key: ' + keyName(q.card.key) : '';
    letters.querySelectorAll('button').forEach(b => { b.disabled = false; b.classList.remove('correct', 'wrong'); });
    fb.hidden = true; boardBox.hidden = true;
    draw();
    t0 = performance.now();
  }
  function finish(ok, msg) {
    answered = true; q.ok = ok; nextBtn.disabled = false;
    const rt = performance.now() - t0;
    E.record(SKILL, 'n:' + q.midi, ok, { rt });
    ctx.tick(1);
    total++; if (ok) { right++; rtSum += rt; }
    tally.textContent = right + ' / ' + total + (right ? ' · ' + (rtSum / right / 1000).toFixed(1) + ' s avg' : '');
    letters.querySelectorAll('button').forEach(b => { b.disabled = true; if (b.dataset.l === q.card.letter) b.classList.add('correct'); });
    draw();
    const sounding = q.midi - 12;
    const places = [];
    E.STRINGS.forEach((s, si) => { const f = sounding - s.midi; if (f >= 0 && f <= 17) places.push({ s: si, f }); });
    // the place in the part of the neck you read in, else the lowest; the drawing ends at the 12th fret
    const inPlace = pl => cfg.place !== 'all' && pl.f >= place.lo && pl.f <= place.hi;
    const best = places.slice().sort((a, b) => inPlace(b) - inPlace(a) || a.f - b.f)[0], onNeck = places.filter(pl => pl.f <= 12);
    fbBoard.mark(onNeck.map(pl => ({ s: pl.s, f: pl.f, kind: pl === best ? 'root' : 'tone', label: q.card.letter + (q.card.alter ? ACC[q.card.alter] : '') })));
    boardBox.hidden = !onNeck.length;
    fb.hidden = false; fb.className = 'feedback ' + (ok ? 'ok' : 'no'); fb.innerHTML = '';
    fb.append(h('b', { text: (ok ? 'Correct: ' : 'It’s ') + q.card.name + '.' }));
    if (msg) fb.append(h('span', { text: msg }));
    fb.append(h('span', { class: 'small', text: 'Sounds as ' + soundName(sounding) + '. ' + (best ? 'Play it on the ' + E.STRINGS[best.s].name + ' string, ' + (best.f ? 'fret ' + best.f : 'open') + '.' : '') }));
    fb.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { A.ensure(); A.fresh(); if (mic.on) Mic.muteUntil(A.now() + 1.8); A.note(sounding, A.now() + 0.02, 0.8, 1.4); } }, '▶ Hear it')));
    if (!mic.on) { A.ensure(); A.fresh(); A.note(sounding, A.now() + 0.02, 0.7, 1.2); }
    if (ok) auto = setTimeout(next, mic.on ? 1500 : 1300);
  }
  function answer(letter, alter) {
    if (answered || !q) return;
    const ok = letter === q.card.letter && alter === q.card.alter;
    letters.querySelectorAll('button').forEach(b => { if (b.dataset.l === letter && !ok) b.classList.add('wrong'); });
    let msg = '';
    if (!ok && letter === q.card.letter) {
      const fromKey = keyAlters(KEYS[q.card.key].fifths)['CDEFGAB'.indexOf(q.card.letter)] === q.card.alter;
      msg = q.card.alter === 0 ? 'Right letter, but this one is natural.' : 'Right letter: it needs the ' + (q.card.alter > 0 ? 'sharp' : 'flat') + (fromKey ? ' from the key signature.' : '.');
    } else if (!ok) msg = 'You chose ' + letter + (alter ? ACC[alter] : '') + '.';
    finish(ok, msg);
  }
  function onHeard(ev) {
    if (answered || !q || performance.now() - t0 < 350) return;
    const got = Math.round(ev.midi), want = q.midi - 12;
    if (got === want) finish(true, 'Heard ' + soundName(got) + '.');
    else if ((got - want) % 12 === 0) finish(false, 'Heard ' + soundName(got) + ': right note, wrong octave. Written notes sound an octave lower than they look.');
    else finish(false, 'Heard ' + soundName(got) + '.');
  }
  function onKey(e) {
    // with Ctrl, Cmd or Alt held the key is the browser's (Ctrl+F finds, Ctrl+D bookmarks), not an answer
    if (covered() || e.ctrlKey || e.metaKey || e.altKey || (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName))) return;
    const k = e.key;
    if (!answered && /^[a-gA-G]$/.test(k)) { e.preventDefault(); answer(k.toUpperCase(), accSel); }
    else if (!answered && (k === '#' || k === '+')) { accSel = 1; paintAcc(); }
    else if (!answered && k === '-') { accSel = -1; paintAcc(); }
    else if (!answered && k === '=') { accSel = 0; paintAcc(); }
    else if (answered && (k === 'Enter' || k === ' ') && e.target.tagName !== 'BUTTON') { e.preventDefault(); next(); }
  }
  document.addEventListener('keydown', onKey);
  next();
  return {
    redraw: () => q && draw(),
    // answered by onKey above; listed for ?
    keys: () => [
      { keys: ['A … G'], label: 'Name the note' },
      { keys: ['#', '+'], label: 'Sharp, before the letter' },
      { keys: ['-'], label: 'Flat, before the letter' },
      { keys: ['='], label: 'Natural, before the letter' },
      { keys: ['Space', 'Enter'], label: 'Next note, once answered' }
    ],
    cleanup() { clearTimeout(auto); document.removeEventListener('keydown', onKey); if (micOff) micOff(); mic.cleanup(); }
  };
}

/* ======================================================
   YOUR SCORES: a score from the Library (MusicXML, MIDI, a Write by playing draft) read a section at a time
   ====================================================== */
const PERS = [2, 4, 8]; // bars a section, when the score is read in sections
const barsLabel = x => (x.to > x.from ? 'Bars ' + x.from + '–' + x.to : 'Bar ' + x.from) + (x.again ? ', 2nd time' : x.piece && x.piece.repeats ? ', with the repeats' : x.piece && x.piece.repeat ? ', with the repeat' : '');
function scoresMode(root, lv, ctx, p) {
  const card = h('div', { class: 'card stack' }); root.append(card);
  const body = h('div', { class: 'section' }); root.append(body);
  let api = null, gone = false, token = 0;
  // the whole score as one continuous piece unless sections are chosen (whole: false); per, the bars a section
  const saved = () => Object.assign({ per: 4, whole: true }, E.state.settings.readingOwn || {});
  const perOf = () => (saved().whole !== false ? 0 : PERS.includes(saved().per) ? saved().per : 4);
  const keep = v => E.setSetting('readingOwn', Object.assign(saved(), v));
  const done = () => { if (api) { try { api.cleanup(); } catch (e) { console.error(e); } } api = null; body.innerHTML = ''; ctx.setActive(false); };
  card.append(h('span', { class: 'eyebrow', text: 'Read your own scores' }),
    h('p', { class: 'small muted', text: 'A score from your songs, with the count-in, the cursor and the mic check of the melodies here. One line of a MusicXML or MIDI file is read (the top one unless you pick another part), or a score you wrote by playing. A bass part is read in the bass clef.' }));
  const status = h('p', { class: 'small', text: 'Looking through your songs…' });
  card.append(status);
  (async () => {
    const [L, S] = await Promise.all([import('../library.js'), import('../scorepieces.js')]);
    const have = await L.localIds();
    if (gone) return;
    const files = [];
    L.sortEntries(L.listEntries(), 'recent').forEach(e => (e.files || []).forEach(f => { if (have.has(f.id) && L.READABLE_MELODY.test(f.name)) files.push({ e, f }); }));
    if (!files.length) {
      status.textContent = 'No score on this device to read yet. Add a MusicXML or MIDI file to Songs, have it read a PDF or a photo of a page, or write one by playing, and it shows up here.';
      return;
    }
    status.remove();
    const want = Object.assign(saved(), p && p.entry ? { entry: p.entry, file: p.file } : {});
    let pick = files.find(x => x.f.id === want.file) || files.find(x => x.e.id === want.entry) || files[0];
    const select = h('select', { 'aria-label': 'Score', onchange: () => { pick = files[+select.value]; keep({ entry: pick.e.id, file: pick.f.id, from: 0 }); load(0); } },
      files.map((x, i) => h('option', { value: i, selected: x === pick ? true : null, text: x.e.title + (x.e.files.filter(f => L.READABLE_MELODY.test(f.name)).length > 1 ? ' · ' + x.f.name : '') })));
    const perSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Bars at a time' });
    const paintPer = () => { perSeg.hidden = perOf() === 0; perSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === perOf() ? 'true' : 'false')); };
    PERS.forEach(n => perSeg.append(h('button', { 'data-n': n, onclick: () => { if (perOf() === n) return; keep({ per: n, from: 0 }); paintPer(); load(0); } }, n + ' bars')));
    const wholeBox = h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: perOf() === 0 ? true : null,
      onchange: e => { keep({ whole: e.target.checked, from: 0 }); paintPer(); load(0); } }), 'One continuous piece: the whole score, scrolling as you read (off: a few bars at a time)');
    paintPer();
    const fromSel = h('select', { 'aria-label': 'Start at' });
    const runKeep = h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: runOn() ? true : null, onchange: e => E.setSetting('readingRunOn', e.target.checked) }), 'Keep going: the next section follows after a count-in bar');
    // a score the app read from a page may have a note wrong: fix it in the score viewer, then read on here
    let LU = null;
    const fixBtn = h('button', { class: 'btn small', onclick: async () => {
      LU = LU || await import('../ui/library.js');
      const from = +fromSel.value || 0;
      LU.fixNotes(pick.e.id, pick.f.id, id => {
        const e = L.getEntry(pick.e.id), f = e && e.files.find(x => x.id === id);
        if (!f || gone) return;
        const i = files.indexOf(pick);
        pick = { e, f };
        if (i >= 0) files[i] = pick;
        keep({ entry: e.id, file: id, from });
        load(from);
      });
    } }, 'Fix the notes');
    const fixLine = h('p', { class: 'small muted' }, 'Read by the app from a page, so a note may be wrong. ', fixBtn);
    const paintFix = () => { fixLine.hidden = !pick.f.name.endsWith(' (notes read).musicxml') || pick.f.kind !== 'musicxml'; };
    paintFix();
    select.addEventListener('change', paintFix);
    // which line of the score: a part, or a staff of a piano part (MusicXML), a track (MIDI); kept per file
    const lineOf = () => ((saved().lines || {})[pick.f.id]) || null;
    const lineSel = h('select', { 'aria-label': 'Part', onchange: () => { keep({ lines: Object.assign({}, saved().lines || {}, { [pick.f.id]: lineSel.value }), from: 0 }); load(0); } });
    const lineBox = h('label', { class: 'stack small', hidden: true }, 'Part', lineSel);
    card.append(h('label', { class: 'stack small' }, 'Score', select), lineBox, fixLine);
    const msg = h('p', { class: 'small', role: 'status' });
    const pageHint = h('p', { class: 'small muted', hidden: true });
    card.append(pageHint, msg);
    // a small phone: the score's name on one line, the choices and the explanation behind it (mini.css)
    const named = pickLine(pick.e.title, card, 'Your scores');
    if (isMini()) { card.classList.add('mn-aside'); body.before(named, msg); }
    // a score the app read from a PDF or photos is read from those pages in full screen, as printed
    async function pagesOf(got, mel) {
      pageHint.hidden = true;
      // not on a small phone (html.compact): a printed page is too small to read there, so One line only and no switch
      if (isCompact() || !/ \(notes read\)\.musicxml$/.test(pick.f.name)) return null;
      const PL = await import('../pagelayout.js');
      const layout = PL.layoutFromXML(await got.blob.text());
      const e = L.getEntry(pick.e.id) || pick.e, here = await L.localIds();
      const pdfs = e.files.filter(f => f.kind === 'pdf' && here.has(f.id));
      const pdf = pdfs.find(f => PL.readName(f.name) === pick.f.name) || (pdfs.length === 1 ? pdfs[0] : null);
      const photos = pdf ? [] : e.files.filter(f => f.kind === 'image' && here.has(f.id));
      if (!pdf && !photos.length) return null;
      const kind = pdf ? 'PDF' : photos.length > 1 ? 'photos' : 'photo';
      pageHint.hidden = false;
      if (!layout) { pageHint.textContent = 'Read the notes again in Songs (Read the notes again) to read from the ' + kind + ' itself in full screen: this reading is older than that.'; return null; }
      pageHint.textContent = 'In full screen you read from the ' + kind + ' itself, page by page as printed, with the cursor over its notes; zoom in with + or a pinch and the page scrolls along as you read (📄 The page there switches it).';
      return {
        layout, kind, row: PL.rowOf(layout, { part: mel.part, staff: mel.staff }),
        on: () => saved().pages !== false,
        set: v => keep({ pages: !!v }),
        source: async () => {
          if (pdf) { const g = await L.getFile(pdf.id); if (!g) throw new Error('the PDF is not on this device'); return { pdf: g.blob }; }
          const blobs = [];
          for (const f of photos) { const g = await L.getFile(f.id); if (g) blobs.push(g.blob); }
          return { photos: blobs };
        }
      };
    }
    async function load(at) {
      const my = ++token;
      done(); msg.textContent = 'Reading the notes…'; named.firstChild.textContent = pick.e.title;
      let mel = null, got = null;
      try {
        got = await L.getFile(pick.f.id);
        if (!got) throw new Error('the file is not on this device');
        mel = await S.readScoreMelody(got.name, got.blob, lineOf());
      } catch (e) { if (my === token) msg.textContent = 'Could not read this score: ' + (e && e.message ? e.message : 'unknown error'); return; }
      if (my !== token || gone) return;
      const lines = mel.lines || [];
      lineBox.hidden = lines.length < 2;
      lineSel.innerHTML = '';
      lines.forEach(l => lineSel.append(h('option', { value: l.id, selected: l.id === mel.line ? true : null, text: l.name + (l.clef === 'bass' ? ' · bass clef' : '') })));
      const per = perOf(), secs = S.sections(mel, per);
      if (!secs.length) { msg.textContent = 'There are no notes to read in this score.'; return; }
      msg.textContent = '';
      let idx = Math.max(0, Math.min(secs.length - 1, at || 0));
      fromSel.innerHTML = '';
      secs.forEach((x, i) => fromSel.append(h('option', { value: i, selected: i === idx ? true : null, text: barsLabel(x) })));
      fromSel.onchange = () => { keep({ from: +fromSel.value }); load(+fromSel.value); };
      const title = pick.e.title;
      // the file's tempo is in quarters a minute; the click counts the beat: in 6/8, 9/8 or 12/8 the dotted
      // quarter unless the player picks the quarter or the eighth, otherwise the score's own beat
      const ts = parseTime(secs[0].piece.time || mel.time || '4/4');
      const beatQ = ts.compound ? (CLICKS.find(c => c.id === saved().click) || CLICKS[0]).q : ts.beatQ;
      const bpm = mel.bpm > 0 ? Math.round(mel.bpm / beatQ) : 0;
      const unit = beatQ === 1.5 ? ' · beat = dotted quarter' : beatQ === 0.5 ? ' · beat = eighth' : beatQ === 2 ? ' · beat = half' : ts.compound ? ' · beat = quarter' : '';
      const clickSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Click on' });
      CLICKS.forEach(c => clickSeg.append(h('button', { 'aria-pressed': c.q === beatQ ? 'true' : 'false', onclick: () => { if (c.q === beatQ) return; keep({ click: c.id }); load(idx); } },
        c.label + ' · ' + Math.round(ts.barQ / c.q) + ' a bar')));
      // the click as the setups have it: beat 1 louder or every beat the same, and in which bars it sounds
      const howRows = h('div', { class: 'stack' });
      const paintHow = () => howRows.replaceChildren(...clickRows({ click: saved().clickHow, clickBars: saved().clickBars }, v => { keep('click' in v ? { clickHow: v.click } : v); paintHow(); }));
      paintHow();
      const own = {
        title, how: () => ({ click: saved().clickHow || 'accent', clickBars: saved().clickBars || 1 }),
        // the whole score is one piece that scrolls as you read: nothing to start at, nothing to follow on
        single: secs.length === 1,
        opts: h('div', { class: 'stack sr-opts' }, ts.compound ? h('div', { class: 'row small' }, 'Click on', clickSeg) : '', howRows, wholeBox, h('div', { class: 'row' }, perSeg, secs.length > 1 ? h('label', { class: 'row small' }, 'Start at', fromSel) : ''), secs.length > 1 ? runKeep : ''),
        make() {
          const i = idx, x = secs[i], label = barsLabel(x);
          idx = (i + 1) % secs.length;
          return { piece: beatQ === ts.beatQ ? x.piece : Object.assign({}, x.piece, { beatQ }), label, of: title, no: i + 1, total: secs.length };
        },
        // the section at index i (wrapping round), for Previous and Next section
        go(i) { idx = ((i % secs.length) + secs.length) % secs.length; return own.make(); },
        record(score) {
          // practising a Library piece counts for it in the daily plan, as its own page does
          if (hooks.signal) hooks.signal('piece:' + pick.e.id, { score });
        }
      };
      own.page = await pagesOf(got, mel);
      if (my !== token || gone) return;
      // the tempo you last read this score at, kept per Library entry in quarters a minute (so it holds when the
      // click changes between dotted quarters, quarters and eighths, and when Fix the notes makes a new file);
      // a score never read here starts at the tempo you last read any score at
      const ownBpm = E.state.settings.readingOwnBpm || {};
      own.bpm = () => (ownBpm[pick.e.id] > 0 ? Math.max(30, Math.min(220, Math.round(ownBpm[pick.e.id] / beatQ))) : null);
      own.saveBpm = v => E.setSetting('readingOwnBpm', Object.assign({}, E.state.settings.readingOwnBpm || {}, { [pick.e.id]: v * beatQ }));
      const olv = { id: 'own', range: (bpm ? 'written at ' + bpm + ' bpm' : 'your tempo') + unit };
      api = melodyMode(body, olv, ctx, own);
    }
    load(pick.f.id === want.file ? want.from || 0 : 0);
  })().catch(e => { console.error(e); status.textContent = 'Could not open your songs here.'; });
  return { redraw: () => { if (api && api.redraw) api.redraw(); }, keys: () => (api && api.keys ? api.keys() : []), busy: () => !!(api && api.busy && api.busy()), host: () => (api && api.host ? api.host() : null), cleanup: () => { gone = true; done(); } };
}

/* ======================================================
   THE LIBRARY: every piece you read is kept. New ones never run out; missed rhythms come back for a re-read,
   melodies never come back by themselves and are never shown twice (src/readlib.js).
   ====================================================== */
/* the click in 6/8, 9/8 and 12/8 for Your scores: dotted quarters (the usual count, the default), quarters or eighths */
const CLICKS = [{ id: 'dq', q: 1.5, label: '♩.' }, { id: 'q', q: 1, label: '♩' }, { id: 'e', q: 0.5, label: '♪' }];
const KIND_NAME = { r: 'Rhythm', m: 'Melody' }, KIND_PLURAL = { r: 'rhythms', m: 'melodies' };
function sourceLine(el, cur, kind) {
  el.innerHTML = ''; el.classList.toggle('fresh', !cur.entry); // (not said on the smallest screens)
  if (cur.entry) {
    const d = Lib.describe(cur.entry);
    el.append(h('span', { class: 'badge ' + (cur.review ? 'brass' : ''), text: cur.review ? 'Re-read' : 'From your library' }),
      ' ' + KIND_NAME[kind] + ' ' + cur.entry.no + ' · first read ' + d.when + (d.last != null ? ' · last time ' + d.last + '%' : ''));
  } else el.append(h('span', { class: 'badge', text: 'New' }), ' Made just now');
}
/* where a kept piece came from: a setup, your own switches, or a level from before the switchboard */
const fromWhere = lv => { if (typeof lv === 'number') return 'old level ' + lv; const r = lv !== 'mix' && E.getSetup(lv); return r ? r.name : 'your own switches'; };
/* The list of kept pieces, this setup's first, with filters; onOpen(entryId) loads one */
function libraryPanel(kind, lv, onOpen) {
  const box = h('div', { class: 'sr-lib', hidden: true });
  let filter = 'this';
  function draw() {
    box.innerHTML = '';
    const all = Lib.list(null, kind).sort((a, b) => b.last - a.last), mine = all.filter(p => p.lv === lv.id);
    const due = all.filter(p => Lib.isDue(p));
    const pick = { this: mine, all, due, missed: all.filter(p => p.best < 0.9), star: all.filter(p => p.star) }[filter];
    box.append(h('div', { class: 'spread' }, h('b', { text: 'Your ' + KIND_PLURAL[kind] }), h('span', { class: 'small muted', text: all.length + ' kept' + (kind === 'm' ? '' : ' · ' + due.length + ' due') })),
      h('p', { class: 'small muted', text: 'Every piece you read is kept here.' + (kind === 'm' ? ' The new ones are always new: a melody never comes back by itself.' : ' A clean first read is done; anything less comes back after a day, then at longer gaps, until you read it cleanly. A retry straight away doesn’t count: by then you are partly playing from memory.') }),
      h('div', { class: 'chips' }, [['this', 'This setup (' + mine.length + ')'], ['all', 'All'], ...(kind === 'm' ? [] : [['due', 'Due (' + due.length + ')']]), ['missed', 'Not clean yet'], ['star', '★ Starred']].map(([k, t]) => h('button', { class: 'chip', 'aria-pressed': k === filter ? 'true' : 'false', onclick: () => { filter = k; draw(); } }, t))));
    if (!pick.length) { box.append(h('p', { class: 'small', text: all.length ? 'Nothing here.' : 'Nothing kept yet: read a piece to the end and it lands here.' })); return; }
    box.append(h('ul', { class: 'sr-liblist' }, pick.slice(0, 40).map(p => {
      const d = Lib.describe(p), pc = Lib.decode(p.code);
      return h('li', {},
        h('button', { class: 'sr-libopen', onclick: () => onOpen(p.id) },
          h('b', { text: KIND_NAME[kind] + ' ' + p.no }),
          h('span', { class: 'small muted', text: (kind === 'm' ? keyName(pc.key) + ' · ' : '') + pc.time + ' · ' + d.reads + ' read' + (d.reads === 1 ? '' : 's') + ' · best ' + d.best + '% · ' + d.when + (filter === 'this' ? '' : ' · from ' + fromWhere(p.lv)) }),
          Lib.isDue(p) ? h('span', { class: 'badge brass', text: 'due' }) : p.due && kind !== 'm' ? h('span', { class: 'small muted', text: 'back in ' + Math.max(1, Math.ceil((p.due - Date.now()) / 864e5)) + ' d' }) : ''),
        h('button', { class: 'mbtn', 'aria-label': p.star ? 'Unstar' : 'Star', title: p.star ? 'Starred: kept for good' : 'Star to keep it for good', onclick: () => { Lib.star(p.id, !p.star); draw(); } }, p.star ? '★' : '☆'),
        h('button', { class: 'mbtn', 'aria-label': 'Delete', title: 'Delete', onclick: e => {
          const b = e.currentTarget;
          if (b.dataset.sure) { Lib.remove(p.id); draw(); return; }
          b.dataset.sure = '1'; b.textContent = 'Delete?'; b.setAttribute('aria-label', 'Tap again to delete'); b.classList.add('sure');
          setTimeout(() => { delete b.dataset.sure; b.textContent = '✕'; b.setAttribute('aria-label', 'Delete'); b.classList.remove('sure'); }, 3000);
        } }, '✕'));
    })));
  }
  return { el: box, toggle() { box.hidden = !box.hidden; if (!box.hidden) draw(); }, draw };
}
function libButton(kind, lv, panel) {
  const b = h('button', { class: 'btn ghost small', onclick: () => panel.toggle() });
  const paint = () => { const n = Lib.list(lv.id, kind).length, d = Lib.dueCount(lv.id, kind); b.textContent = 'Library (' + n + (d ? ' · ' + d + ' due' : '') + ')'; };
  paint();
  return { el: b, paint };
}
function starButton(cur) {
  if (!cur.entry) return '';
  const b = h('button', { class: 'btn small ghost', onclick: () => { Lib.star(cur.entry.id, !cur.entry.star); paint(); } });
  const paint = () => { b.textContent = cur.entry.star ? '★ Starred' : '☆ Keep this one'; };
  paint();
  return b;
}

/* ======================================================
   RHYTHM: read and tap a two-bar rhythm
   ====================================================== */
/* Your scores: the tempo of any score never read before (settings.readingBpm.mown); a setup keeps its own */
const ownTempo = () => { const v = (E.state.settings.readingBpm || {}).mown; return typeof v === 'number' ? v : 60; };
const saveOwnTempo = v => E.setSetting('readingBpm', Object.assign({}, E.state.settings.readingBpm || {}, { mown: v }));
/* how loud the click is while reading: the woodblock at full velocity through this gain, as loud as the old
   default (Loud). There is no setting: the device's own volume sets how loud it is */
const CLICK_LEVEL = 1.8;
/* ms to wait after a piece's end before scoring it with the mic: its last note is judged once its window, the
   mic's own delay and the sound after it have passed */
const MIC_TAIL = 700;
/* a mode's options with the tool's own switches: one card (ctx.dock's options) */
const optionsCard = (ctx, ...kids) => h('div', { class: 'card stack' }, h('h3', { text: 'Options' }), kids, ctx.toggles);
/* Start in the dock: ■ Stop while something runs. paint(on) after every start and stop */
function goButton(start, stop) {
  let on = false;
  const b = h('button', { class: 'btn primary', onclick: () => (on ? stop() : start()) }, '▶ Start');
  return { el: b, paint(v) { on = v; b.textContent = v ? '■ Stop' : '▶ Start'; } };
}
function tempoControl(get, set, range) {
  const lbl = h('b', { class: 'mono sr-bpm' });
  const paint = () => { tempoText(lbl, get()); };
  const bump = d => { set(Math.max(30, Math.min(220, get() + d))); paint(); };
  paint();
  // the tempo itself is in the dock (label, bump); its range is a line among the options
  return { label: lbl, range: range ? h('p', { class: 'small muted', text: 'Tempo: ' + range }) : '', paint, bump };
}

/* a short line per piece read in a run: "Rhythm 12 · 85%" */
function runLine(list, kind, cur, pct, ok) {
  list.hidden = false;
  list.append(h('li', { class: ok ? 'ok' : 'no' }, h('b', { text: cur.label ? cur.label : KIND_NAME[kind] + ' ' + (cur.entry ? cur.entry.no : '') }), ' ', pct == null ? '' : h('span', { class: 'mono', text: pct + '%' })));
}

function rhythmMode(root, lv, ctx, first) {
  const card = h('div', { class: 'card' }); root.append(card);
  const make = () => lv.make();
  let cur = first, piece = cur.piece, staff = null, run = null, pad = null, showCounts = () => !!E.state.settings.readingCounts;
  const src = h('p', { class: 'small sr-src' });
  const lib = libraryPanel('r', lv, id => { stop(); cur = lv.open(id); piece = cur.piece; result.innerHTML = ''; draw(); lib.toggle(); card.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  const libBtn = libButton('r', lv, lib);
  let bpm = lv.bpm();
  const staffBox = h('div', { class: 'sr-staff' });
  const info = h('span', { class: 'small muted' });
  const phase = h('div', { class: 'phase', role: 'status' });
  const padBox = h('div', { class: 'sr-padbox' });
  const runList = h('ul', { class: 'sr-run', hidden: true, 'aria-label': 'Pieces read in this run' });
  const result = h('div', { class: 'stack sr-result' });
  const tempo = tempoControl(() => bpm, v => { bpm = v; lv.saveBpm(v); });
  const startBtn = h('button', { class: 'btn brass' }, 'Start: count-in, then tap');
  const hearBtn = h('button', { class: 'btn' }, '▶ Hear it');
  const newBtn = h('button', { class: 'btn', 'aria-label': 'Next rhythm' }, 'Next');
  const goBtn = goButton(() => startBtn.onclick(), () => stop(true));
  const runBar = h('div', { class: 'sr-runbar', hidden: true }, phase); // stays at the bottom of the screen while it runs
  padBox.append(runBar);
  card.append(h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Read this rhythm' }), info), src, staffBox, padBox,
    h('div', { class: 'row sr-under' }, hearBtn, libBtn.el), runList, result, lib.el);
  ctx.dock({ play: goBtn.el, focus: staffBox, extra: [newBtn], tempo: { label: tempo.label, unit: '', nudge: d => tempo.bump(d) } });
  let marks = {}; // how the piece shown was tapped, for drawing it again: { piece, list: [[attack, class]] }
  function draw() {
    staffBox.innerHTML = '';
    staff = renderStaff({ bars: piece.bars, key: 'C', time: piece.time, width: staffWidth(staffBox), repeat: piece.repeat, repeats: piece.repeats, barsPerLine: piece.bars.length <= 2 ? 2 : undefined, grp: piece.grp, lyrics: showCounts() ? countLabels(piece) : null, label: 'A rhythm of ' + piece.bars.length + ' bars' });
    staffBox.append(staff.el);
    if (marks.piece === piece) marks.list.forEach(([e, cls]) => markAttack(staff, piece, e, cls));
    sourceLine(src, cur, 'r'); libBtn.paint();
    info.textContent = piece.time + ' · ' + (parseTime(piece.time).compound ? '♩.' : '♩') + ' = ' + bpm;
    return staff;
  }
  let summary = null, stops = 0; // stops: goes up with every stop, so a score still to come is dropped once you go on
  let ear = null; // the mic following the rhythm (listenAlong)
  function stop(byHand) {
    const late = Mic.state === 'on' ? MIC_TAIL : 260;
    if (run) run.stop(); run = null;
    if (ear) { const e = ear; ear = null; setTimeout(() => e.stop(), byHand ? late + 100 : 0); }
    if (pad) { pad.cleanup(); pad.el.remove(); pad = null; } padBox.classList.remove('live'); runBar.hidden = true; goBtn.paint(false);
    ctx.setActive(false); startBtn.disabled = false; hearBtn.disabled = false; newBtn.disabled = false;
    const f = summary, mine = ++stops; summary = null;
    if (byHand && f) setTimeout(() => { if (mine === stops) f(); }, late + 60); // after the piece that just ended is scored
  }
  hearBtn.onclick = () => {
    stop(); marks = {}; draw(); ctx.setActive(true); hearBtn.disabled = true; runBar.hidden = false; padBox.classList.add('live'); goBtn.paint(true);
    run = playRun({ first: { piece }, staff, bpm, countIn: true, click: true, notes: true, phase, onEnd: () => { run = null; stop(); backToStart(staff); } });
  };
  newBtn.onclick = () => { const c = make(); if (c.error) return; stop(); cur = c; piece = cur.piece; result.innerHTML = ''; runList.innerHTML = ''; runList.hidden = true; draw(); };
  startBtn.onclick = () => {
    stop(); marks = {}; draw(); runList.after(result); result.innerHTML = ''; runList.innerHTML = ''; runList.hidden = true;
    A.ensure(); ctx.setActive(true);
    startBtn.disabled = hearBtn.disabled = newBtn.disabled = true; runBar.hidden = false; goBtn.paint(true);
    const taps = [], scores = [], exp = [];
    let lastRes = null, usedMic = false;
    // played on the guitar: each written note is looked for in the sound around its time, so the click from the
    // speakers is not taken for a note, and the mic's own delay is found as you play
    const myEar = ear = listenAlong(v => { if (v.right && usedMic) taps.push(exp[v.id].t + v.d); });
    const lat = tapLag(E.state.settings);
    pad = TapPad(ev => { if (ev.micTime !== undefined) usedMic = true; else taps.push(A.eventToAudioTime(ev) - lat); }, 'Tap the rhythm here (or space bar)', { mic: true });
    padBox.append(pad.el); padBox.classList.add('live');
    const chained = lv.cfg.on; // the setup's own switch
    const score = seg => {
      myEar.settle();
      const c = seg.item.cur, p = seg.piece, spq = seg.spq;
      const win = Math.max(0.05, Math.min(0.15, minGapQ(seg.expected) * spq * 0.45));
      const res = scoreTaps(seg.expected, taps, win);
      const list = res.errs.map(x => [x.e, x.d !== null && Math.abs(x.d) <= Math.max(0.035, win * 0.55) ? 'good' : 'bad']);
      if (seg.staff) list.forEach(([e, cls]) => markAttack(seg.staff, p, e, cls));
      marks = { piece: p, list };
      const ok = res.score >= 0.7;
      lv.record(c, res.score, bpm); libBtn.paint(); if (!lib.el.hidden) lib.draw();
      if (c === cur) sourceLine(src, cur, 'r');
      ctx.tick(1);
      scores.push(res.score); lastRes = { res, ok, c };
      if (chained) runLine(runList, 'r', c, Math.round(res.score * 100), ok);
    };
    summary = () => {
      summary = null;
      result.innerHTML = '';
      if (!lastRes) return;
      const { res, ok } = lastRes, avg = scores.reduce((a, x) => a + x, 0) / scores.length;
      result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
        h('div', { class: 'spread' }, h('b', { text: scores.length > 1 ? scores.length + ' rhythms · average ' + Math.round(avg * 100) + '%' : 'Score ' + Math.round(res.score * 100) + '%' }), h('span', { class: 'mono small', text: (scores.length > 1 ? 'last one: ' : '') + Math.round(res.hitRate * 100) + '% of notes hit' + (res.extra ? ' · ' + res.extra + ' extra' : '') })),
        h('span', { text: describeOffset(res.mean * 1000) }),
        h('span', { class: 'small sr-legend', text: 'Green notes landed on time; red ones were early, late or missed.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => startBtn.onclick() }, scores.length > 1 ? 'Read this one again' : 'Try again'),
          ok && avg >= 0.85 ? h('button', { class: 'btn small', onclick: () => { tempo.bump(4); toast('Up to ' + bpm + ' bpm'); newBtn.onclick(); } }, '+4 bpm, next rhythm') : '',
          starButton(lastRes.c),
          h('button', { class: 'btn primary small', onclick: () => newBtn.onclick() }, 'Next rhythm →'))));
    };
    run = playRun({
      first: { piece, cur }, staff, bpm, countIn: true, click: true, notes: false, quarters: true, how: lv.how, phase,
      next: chained ? () => { const c = make(); return c.error ? null : { piece: c.piece, cur: c }; } : null,
      show: item => { cur = item.cur; piece = item.piece; return draw(); },
      tail: Mic.state === 'on' || Mic.wanted ? MIC_TAIL : 0,
      onExpected: e => { exp.push(e); myEar.expect({ id: exp.length - 1, t: e.t, any: true }); },
      onPieceEnd: score,
      onEnd: () => { const f = summary; run = null; stop(); if (f) f(); backToStart(staff, result); }
    });
  };
  draw();
  // while you tap, Space is the tap (TapPad); otherwise it starts, and stops Hear it
  const keys = () => [
    { on: [' '], label: 'Start: count-in, then tap (Space is then the tap)', when: () => !pad, run: () => { if (run) stop(true); else startBtn.onclick(); } },
    { on: ['Escape'], label: 'Stop', when: () => !!run, run: () => stop(true) },
    { on: ['h'], label: 'Hear it, or stop it', run: () => { if (run) stop(true); else hearBtn.onclick(); } },
    { on: ['n', 'ArrowRight'], label: 'Next rhythm', when: () => !run, run: () => newBtn.onclick() },
    { on: ['ArrowUp'], label: '4 bpm faster', run: () => tempo.bump(4) },
    { on: ['ArrowDown'], label: '4 bpm slower', run: () => tempo.bump(-4) },
    { on: ['ArrowUp'], shift: true, label: '1 bpm faster', run: () => tempo.bump(1) },
    { on: ['ArrowDown'], shift: true, label: '1 bpm slower', run: () => tempo.bump(-1) },
    { on: ['c'], label: 'Show the counts, or hide them', when: () => !run, run: () => { E.setSetting('readingCounts', !showCounts()); draw(); } }
  ];
  return { redraw: () => { if (run) run.redraw(draw); else draw(); }, keys, busy: () => !!run, cleanup: () => stop() };
}

/* ======================================================
   MELODY: read a melody at sight with a moving cursor
   ====================================================== */
/* a chart's chord symbols as the staff shows them (♯ and ♭) */
const prettyChord = t => t.replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭');
const chartChords = piece => (Array.isArray(piece.chords) ? piece.chords.map(cs => (cs || []).map(c => ({ text: prettyChord(c.text), at: c.at }))) : null);
/* tab under the staff on your tuning and capo: a fret for each note that is struck (not a tied continuation) */
function tabFor(piece) {
  const flat = piece.bars.flat(), struck = [];
  flat.forEach((n, i) => { const p = flat[i - 1]; if (n.midi != null && !(p && p.tie && p.midi === n.midi)) struck.push(i); });
  const frets = placeFrets(struck.map(i => flat[i].midi + SOUND(piece)), E.STRINGS.map(st => st.midi));
  const out = flat.map(() => null);
  struck.forEach((i, k) => { out[i] = frets[k]; });
  return out;
}
/* own: a score of yours instead of the level's melodies ({ make, title }, from scoresMode below): nothing goes
   into the reading library or the level's record, and the sections follow one another */
function melodyMode(root, lv, ctx, own, first) {
  const card = h('div', { class: 'card' }); root.append(card);
  const make = own ? own.make : () => lv.make();
  const NEXT = own ? 'Next section' : 'New music';
  let cur = own ? make() : first, piece = cur.piece, staff = null, run = null, bpm = own ? own.bpm() || ownTempo() : lv.bpm(), marks = {};
  // a tapped bar: the next run starts there (its place in the play order), and whether it was Hear it playing
  let from = 0, hearing = false;
  const takeFrom = () => { const f = from; from = 0; return f; };
  const src = h('p', { class: 'small sr-src' });
  const lib = own ? { el: '', toggle() {}, draw() {} } : libraryPanel('m', lv, id => { cur = lv.open(id); piece = cur.piece; fresh(); lib.toggle(); card.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  const libBtn = own ? { el: '', paint() {} } : libButton('m', lv, lib);
  const staffBox = h('div', { class: 'sr-staff' });
  const info = h('span', { class: 'small muted' });
  const phase = h('div', { class: 'phase', role: 'status' });
  const runList = h('ul', { class: 'sr-run', hidden: true, 'aria-label': 'Pieces read in this run' });
  const result = h('div', { class: 'stack sr-result' });
  const live = h('span', { class: 'mono small' });
  const tempo = tempoControl(() => bpm, v => { bpm = v; if (own) { saveOwnTempo(v); own.saveBpm(v); } else lv.saveBpm(v); }, own && lv.range);
  const startBtn = h('button', { class: 'btn brass' }, '▶ Start reading');
  const hearBtn = h('button', { class: 'btn' }, 'Hear it');
  const newBtn = h('button', { class: 'btn', 'aria-label': NEXT }, own ? 'Next' : 'New');
  // Your scores in sections: back a section as well as on, and which section of how many this is
  const sectioned = !!(own && !own.single && own.go);
  const prevBtn = sectioned ? h('button', { class: 'btn ghost', onclick: () => { cur = own.go(cur.no - 2); piece = cur.piece; fresh(); } }, '← Previous section') : '';
  const secCount = h('span', { class: 'mono small sr-seccount', hidden: !sectioned });
  // the page has Stop in the dock; full screen covers it, so the run line keeps one of its own there
  const goBtn = goButton(() => startBtn.onclick(), () => stop(true));
  const stopBtn = h('button', { class: 'btn small sr-fsstop', onclick: () => stop(true) }, '■ Stop');
  const runBar = h('div', { class: 'sr-runbar live', hidden: true }, h('div', { class: 'stack' }, phase, live), stopBtn);
  let ear = null; // the mic following the written line (listenAlong)
  // full screen: the piece on one long line that slides along as you read, with only the controls you need
  let full = null;
  const fullBtn = h('button', { class: 'btn ghost', onclick: () => setFull(true) }, '⛶ Full screen');
  const fsBpm = h('b', { class: 'mono' });
  const fsStart = h('button', { class: 'btn brass small', onclick: () => startBtn.onclick() }, '▶ Start');
  const fsPrevSec = h('button', { class: 'btn small', hidden: !sectioned, 'aria-label': 'Previous section', onclick: () => prevBtn.onclick() }, 'Prev');
  const fsNext = h('button', { class: 'btn small', onclick: () => newBtn.onclick() }, own ? 'Next' : 'New');
  const fsSecCount = h('span', { class: 'mono small sr-seccount', hidden: !sectioned });
  const fsExit = h('button', { class: 'btn small ghost', 'aria-label': 'Leave full screen', 'data-back-close': '', onclick: () => setFull(false) }, '✕');
  // a score read from a PDF or photos: its own pages in full screen, as printed (own.page, src/ui/pageview.js)
  const paged = own && own.page;
  let pv = null, pvLoading = null, gone = false;
  const usePages = () => !!(full && paged && paged.on() && pv);
  const fsPages = h('button', { class: 'btn small', hidden: !paged, onclick: () => { paged.set(!paged.on()); if (paged.on()) loadPages(); paintFs(); redraw(); } });
  // the cursor in full screen: on every note, only at the start of each bar or of every 2nd, 3rd… bar, or none
  // (settings.readingCursor, CURSORS)
  // for new music it is one of the setup's switches, on the page as well
  const cursorMode = () => (own ? (full ? (CURSORS.find(c => c[0] === E.state.settings.readingCursor) || CURSORS[0])[0] : 'note') : lv.cfg.cursor);
  const setCursor = v => { if (own) E.setSetting('readingCursor', v); else lv.set({ cursor: v }); paintFs(); };
  const fsCursor = h('select', { class: 'sr-fscursor', 'aria-label': 'Cursor', title: 'Show the cursor on every note, only where each bar (or every few bars) starts, or not at all',
    onchange: () => setCursor(fsCursor.value) },
    CURSORS.map(c => h('option', { value: c[0] }, c[1])));
  const nextCursor = () => {
    const k = CURSORS.findIndex(c => c[0] === cursorMode());
    setCursor(CURSORS[(k + 1) % CURSORS.length][0]);
  };
  const fsPrev = h('button', { class: 'btn small', 'aria-label': 'Previous page', onclick: () => { if (pv) pv.turn(-1); } }, '‹');
  const fsPage = h('span', { class: 'mono small sr-fspage' });
  const fsNextPage = h('button', { class: 'btn small', 'aria-label': 'Next page', onclick: () => { if (pv) pv.turn(1); } }, '›');
  // zoom, as a word processor has it (src/ui/pageview.js): − and +, the size (a tap shows the whole page again)
  // and fit to width; a pinch or Ctrl + the wheel too. Kept per device, settings.readingZoom
  const fsZoomPct = h('button', { class: 'btn small sr-zpct', title: 'Show the whole page', onclick: () => { if (pv) pv.setZoom('page'); } });
  const fsFitW = h('button', { class: 'btn small', title: 'Make the page as wide as the screen', onclick: () => { if (pv) pv.setZoom(pv.zoom() === 'width' ? 'page' : 'width'); } });
  const fsZoom = h('span', { class: 'sr-fszoom', role: 'group', 'aria-label': 'Zoom' },
    h('button', { class: 'btn small', 'aria-label': 'Zoom out', title: 'Zoom out', onclick: () => { if (pv) pv.zoomOut(); } }, '−'), fsZoomPct,
    h('button', { class: 'btn small', 'aria-label': 'Zoom in', title: 'Zoom in', onclick: () => { if (pv) pv.zoomIn(); } }, '+'), fsFitW);
  // the keyboard shortcuts (the tool's own list, opened as the ? key opens it); not on a touch screen
  const fsKeys = h('button', { class: 'btn small ghost sr-keybtn', 'aria-label': 'Keyboard shortcuts', title: 'Keyboard shortcuts (?)', onclick: () => document.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })) }, '⌨');
  const fsBar = h('div', { class: 'sr-fsbar' }, fsExit, fsKeys, fsStart, fsPrevSec, fsSecCount, fsNext,
    h('button', { class: 'btn small', 'aria-label': 'Slower', onclick: () => { tempo.bump(-4); paintFs(); } }, '−'), fsBpm,
    h('button', { class: 'btn small', 'aria-label': 'Faster', onclick: () => { tempo.bump(4); paintFs(); } }, '+'),
    fsCursor, fsPages, fsPrev, fsPage, fsNextPage, fsZoom);
  function paintFs() {
    fsBpm.textContent = bpm + ' bpm';
    fsStart.hidden = !!run; fsNext.hidden = !!run || !!(own && own.single); fsPrevSec.hidden = !!run || !sectioned;
    if (sectioned && cur.total) fsSecCount.textContent = cur.no + '/' + cur.total;
    fsCursor.value = cursorMode();
    if (!paged) { fsPrev.hidden = fsNextPage.hidden = fsPage.hidden = fsZoom.hidden = true; return; }
    fsPages.textContent = paged.on() ? '♫ One line' : '📄 The page';
    fsPages.setAttribute('aria-label', paged.on() ? 'Read it on one line instead' : 'Read it from the ' + paged.kind + ' itself');
    const on = usePages();
    fsPrev.hidden = fsNextPage.hidden = !on;
    fsPage.hidden = !(on || (paged.on() && full));
    fsPage.textContent = on ? pv.label() : 'Opening the ' + paged.kind + '…';
    if (on) { fsPrev.disabled = !pv.canTurn(-1); fsNextPage.disabled = !pv.canTurn(1); }
    fsZoom.hidden = !on;
    if (on) {
      const z = pv.zoom();
      fsZoomPct.textContent = pv.zoomText();
      fsZoomPct.setAttribute('aria-label', 'Zoom ' + pv.zoomText() + (z === 'page' ? ', the whole page' : '; tap to show the whole page'));
      fsFitW.textContent = z === 'width' ? '▯ Page' : '↔ Width';
      fsFitW.setAttribute('aria-pressed', z === 'width' ? 'true' : 'false');
    }
  }
  function loadPages() {
    if (pv || pvLoading || !paged) return pvLoading;
    pvLoading = Promise.all([import('../ui/pageview.js'), paged.source()]).then(async ([PV, src]) => {
      const source = await PV.openSource(src);
      if (gone) { source.close(); return; }
      pv = PV.PageView(source, paged.layout, { zoom: E.state.settings.readingZoom, onZoom: z => { E.setSetting('readingZoom', z); paintFs(); } });
      pv.onTurn = () => paintFs();
      if (full) redraw();
      paintFs();
    }).catch(e => { console.error(e); toast('Could not open the ' + paged.kind + ': ' + (e && e.message ? e.message : 'unknown error')); paged.set(false); paintFs(); })
      .finally(() => { pvLoading = null; });
    return pvLoading;
  }
  // drawn again, also while it plays
  const redraw = () => { if (run) run.redraw(draw); else draw(); };
  /* full screen: the music fitted to the room it has, whenever that changes (the phone turned, the bars of the
     browser gone, how it went shown under it), also while it plays */
  let fitted = '';
  const roomNow = () => staffBox.offsetWidth + 'x' + staffBox.offsetHeight;
  function fitLine() {
    // larger than on the page, as the height allows, but not so large that too little of what comes next shows
    const room = staffBox.clientHeight - 8, most = staffBox.clientWidth < 600 ? 1.4 : 2;
    const sc = room > 40 ? Math.max(0.45, Math.min(most, room / staff.height)) : 1.2, was = staff.el.getBoundingClientRect().width;
    const w = Math.round(staff.width * sc), at = was ? staffBox.scrollLeft / was : 0;
    staff.el.setAttribute('width', w);
    staffBox.scrollLeft = at * w;
  }
  function refit() {
    if (!full || !staff || roomNow() === fitted) return;
    fitted = roomNow();
    if (staff.line) fitLine(); else if (pv && staff.home) pv.fit(staffBox.clientWidth, staffBox.clientHeight);
  }
  const room = typeof ResizeObserver === 'function' ? new ResizeObserver(refit) : null;
  const onFsChange = () => { if (full && !document.fullscreenElement && full.wasFull) setFull(false); else if (full && document.fullscreenElement) full.wasFull = true; };
  function setFull(on) {
    if (on === !!full) return;
    if (run) stop(true);
    if (on) {
      const box = h('div', { class: 'sr-fs' + (paperOn() ? ' sr-paper' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sight-reading, full screen' }, fsBar);
      const moved = [staffBox, runBar, result].map(el => { const ph = document.createComment('sr'); el.replaceWith(ph); return [el, ph]; });
      fsBar.append(runBar); box.append(staffBox, result);
      result.classList.add('sr-fsresult');
      document.body.append(box);
      full = { box, moved, wasFull: false };
      document.addEventListener('fullscreenchange', onFsChange);
      if (room) room.observe(staffBox); else window.addEventListener('resize', refit);
      if (paged && paged.on()) loadPages();
      fullScreen(true, box).then(refit);
    } else {
      const f = full; full = null;
      document.removeEventListener('fullscreenchange', onFsChange);
      if (room) room.disconnect(); else window.removeEventListener('resize', refit);
      f.moved.forEach(([el, ph]) => ph.replaceWith(el));
      result.classList.remove('sr-fsresult');
      f.box.remove();
      fullScreen(false);
      fullBtn.focus({ preventScroll: true });
    }
    paintFs();
    draw();
  }
  const mic = MicToggle({ label: 'Check my playing', onLabel: 'Listening: notes and timing are checked', hint: 'Headphones help, so the mic hears your guitar and not the click.',
    onOff: () => { if (ear) stop(true); } }); // switched off while reading: what was read is scored, and nothing listens on
  const what = cfg => ({ chords: 'Play these chords at sight', chart: 'Strum this chart at sight', rhythm: 'Play this rhythm on one note' }[cfg.ex] || 'Play this at sight');
  const eyebrow = h('span', { class: 'eyebrow', text: own ? own.title : '' });
  card.append(h('div', { class: 'spread' }, eyebrow, info), src, staffBox, runBar,
    h('div', { class: 'row sr-under' }, hearBtn, prevBtn, secCount, libBtn.el, fullBtn),
    h('p', { class: 'small muted sr-taphint', text: 'Tap a bar to play from there, after a bar of count-in.' }), mic.el, runList, result, lib.el);
  const setUp = own ? optionsCard(ctx, own.opts, tempo.range) : null; if (setUp) root.append(setUp);
  ctx.dock({ play: goBtn.el, focus: staffBox, extra: own && own.single ? [] : [newBtn], tempo: { label: tempo.label, unit: '', nudge: d => tempo.bump(d) }, mic, options: setUp || undefined });
  // tap a bar (on the staff, the one long line or the printed page): play from there, after a count-in bar in
  // that bar's time. Hear it carries on as Hear it; otherwise it is read from there. A repeated bar starts at
  // its first time through.
  staffBox.addEventListener('click', e => {
    if (!staff || !staff.barAt || (e.target.closest && e.target.closest('button, a, input'))) return;
    const b = staff.barAt(e.clientX, e.clientY);
    const at = b == null ? -1 : playOrder(piece).indexOf(b);
    if (at < 0) return;
    const hear = !!run && hearing;
    from = at;
    (hear ? hearBtn : startBtn).onclick();
  });
  function draw() {
    staffBox.innerHTML = '';
    fitted = roomNow();
    staffBox.classList.toggle('sr-pagebox', usePages());
    if (full) full.box.classList.toggle('sr-paper', paperOn() || usePages());
    if (usePages()) {
      // the printed page itself, as large as the screen allows, the cursor over its notes
      staffBox.append(pv.el);
      pv.fit(staffBox.clientWidth, staffBox.clientHeight);
      staff = pv.forPiece(piece, paged.row, own.title + ', ' + cur.label);
      attacks(piece).forEach(a => { if (marks[a.i]) markAttack(staff, piece, a, marks[a.i]); });
      info.textContent = keyName(piece.key) + ' · ' + timeText(piece);
      src.innerHTML = ''; src.append(h('span', { class: 'badge', text: 'Your score' }), ' ' + cur.label + ' of ' + cur.of);
      paintFs();
      return staff;
    }
    staff = renderStaff({ bars: piece.bars, key: piece.key, time: piece.time, times: piece.times, clef: piece.clef, width: staffWidth(staffBox), chords: chartChords(piece), repeat: piece.repeat, repeats: piece.repeats, grp: piece.grp, tab: !own && cur.cfg.marks.tab && cur.cfg.ex === 'melody' ? tabFor(piece) : null, oneLine: !!full, label: (own ? own.title + ', ' + cur.label : piece.bars.length + ' bars') + ' in ' + keyName(piece.key) });
    staffBox.append(staff.el);
    if (full) {
      fitLine();
      staffBox.scrollLeft = 0;
    }
    attacks(piece).forEach(a => { if (marks[a.i]) markAttack(staff, piece, a, marks[a.i]); });
    if (own) info.textContent = keyName(piece.key) + ' · ' + timeText(piece);
    else {
      const at = placeOf(cur.cfg.place), ex = cur.cfg.ex; eyebrow.textContent = what(cur.cfg);
      info.textContent = [ex === 'rhythm' ? '' : cur.cfg.noSig ? 'no key' : keyName(piece.key), timeText(piece), ex === 'rhythm' || ex === 'chart' || at.id === 'open' || at.id === 'all' ? '' : at.name].filter(Boolean).join(' · ');
    }
    if (own) { src.innerHTML = ''; src.append(h('span', { class: 'badge', text: 'Your score' }), ' ' + cur.label + ' of ' + cur.of); } else sourceLine(src, cur, 'm');
    if (sectioned && cur.total) { secCount.textContent = 'Section ' + cur.no + ' of ' + cur.total; fsSecCount.textContent = cur.no + '/' + cur.total; }
    libBtn.paint();
    return staff;
  }
  let onStop = null, stops = 0; // stops: goes up with every stop, so a score still to come is dropped once you go on
  function stop(byHand) {
    const wasMic = !!ear;
    if (run) run.stop(); run = null;
    if (hearing) Mic.unmute(); // it was deaf to the app's own playing, until its end
    hearing = false;
    if (ear) { const e = ear; ear = null; setTimeout(() => e.stop(), byHand ? MIC_TAIL + 100 : 0); }
    ctx.setActive(false); startBtn.disabled = hearBtn.disabled = newBtn.disabled = false; if (prevBtn) prevBtn.disabled = false; runBar.hidden = true; goBtn.paint(false);
    paintFs();
    const f = onStop, mine = ++stops; onStop = null;
    if (byHand && f) setTimeout(() => { if (mine === stops) f(); }, wasMic ? MIC_TAIL + 60 : 320); // after the piece that just ended is scored
  }
  function fresh() { stop(); marks = {}; result.innerHTML = ''; runList.innerHTML = ''; runList.hidden = true; if (!full) runList.after(result); live.textContent = ''; draw(); }
  hearBtn.onclick = () => {
    const f = takeFrom();
    fresh(); ctx.setActive(true); hearBtn.disabled = true; runBar.hidden = false; goBtn.paint(true);
    run = playRun({ first: { piece }, from: f, staff, bpm, cursor: cursorMode, countIn: true, click: true, notes: true, quarters: !own, how: (own || lv).how, phase, onEnd: () => { run = null; stop(); backToStart(staff); } });
    hearing = true;
    const sg = run.segs[0];
    if (mic.on) Mic.muteUntil(A.now() + 0.2 + sg.end * G * sg.spq + 1.5);
  };
  newBtn.onclick = () => { const c = sectioned ? own.go(cur.no) : make(); if (c.error) return; cur = c; piece = cur.piece; fresh(); };
  startBtn.onclick = () => {
    const f = takeFrom();
    fresh(); A.ensure(); ctx.setActive(true);
    startBtn.disabled = hearBtn.disabled = newBtn.disabled = true; if (prevBtn) prevBtn.disabled = true; runBar.hidden = false; goBtn.paint(true);
    const listening = mic.on, chained = own ? runOn() && !own.single : lv.cfg.on;
    const read = []; // pieces read to the end: { seg, score }
    const exp = [];  // every expected attack so far, across the run
    const winOf = (seg, j) => { const ats = seg.ats; return windowOf(j > 0 ? (ats[j].q - ats[j - 1].q) * seg.spq : 9, j + 1 < ats.length ? (ats[j + 1].q - ats[j].q) * seg.spq : 9); };
    let heardN = 0, goodN = 0;
    // each written note is looked for in the sound around its time (src/readear.js): right as soon as it is heard,
    // wrong or missed once its time has passed, and right after all if the mic's delay turns out to be another
    const verdict = v => {
      const e = exp[v.id], seg = e.seg, a = seg.ats[e.j];
      seg.judged = seg.judged || new Map();
      const before = seg.judged.get(e.j), heard = v.right || v.d !== null;
      if (heard) seg.judged.set(e.j, { pitch: v.right ? 1 : 0, d: v.d || 0, got: v.got });
      if (seg.staff === staff) { marks[a.i] = v.right ? 'good' : 'bad'; markAttack(staff, piece, a, marks[a.i]); }
      if (ear !== myEar) return; // stopped: only the piece just read to its end is still scored
      if (!before && !e.counted) { e.counted = true; heardN++; }
      if (v.right) goodN++;
      const want = soundName(a.midi + SOUND(seg.piece));
      live.textContent = (v.right ? (a.slash ? 'Heard a strum' : a.chord ? 'Heard the chord' : 'Heard ' + want) + ' ✓' : v.got != null ? 'Heard ' + soundName(v.got) + ' ✗ (wanted ' + (a.chord ? 'the chord' : want) + ')' : 'Didn’t hear ' + (a.slash ? 'a strum' : a.chord ? 'the chord' : want)) + ' · ' + goodN + ' of ' + heardN + ' right';
    };
    const myEar = ear = listening ? listenAlong(verdict) : null;
    const scoreMic = seg => {
      if (myEar) myEar.settle();
      let sum = 0, right = 0, absD = 0, nD = 0;
      const judged = seg.judged || new Map();
      const back = !own && seg.item.cur.cfg.missed && seg.item.cur.cfg.ex === 'melody'; // the notes missed come back sooner
      seg.ats.forEach((a, j) => {
        const r = judged.get(j);
        if (back && !a.chord) slip(a.midi, !(r && r.pitch === 1));
        if (!r) { if (seg.staff) markAttack(seg.staff, seg.piece, a, 'bad'); if (seg.staff === staff) marks[a.i] = 'bad'; return; }
        const timing = Math.max(0, 1 - Math.abs(r.d) / winOf(seg, j));
        sum += r.pitch * (0.6 + 0.4 * timing);
        if (r.pitch === 1) right++;
        absD += Math.abs(r.d); nD++;
      });
      const score = seg.ats.length ? sum / seg.ats.length : 0, missed = seg.ats.length - judged.size;
      return { score, detail: right + ' of ' + seg.ats.length + ' right notes' + (missed ? ', ' + missed + ' not heard' : '') + (nD ? ' · timing ±' + Math.round(absD / nD * 1000) + ' ms' : '') + '.' };
    };
    const record = (seg, score) => {
      const c = seg.item.cur;
      if (own) { own.record(score); ctx.tick(1); return; }
      lv.record(c, score, bpm); libBtn.paint(); if (!lib.el.hidden) lib.draw();
      if (c === cur) sourceLine(src, cur, 'm');
      ctx.tick(1);
    };
    const pieceEnd = seg => {
      if (!listening) { read.push({ seg }); if (chained) runLine(runList, 'm', seg.item.cur, null, true); return; }
      const r = scoreMic(seg);
      record(seg, r.score);
      read.push({ seg, score: r.score, detail: r.detail });
      if (chained) runLine(runList, 'm', seg.item.cur, Math.round(r.score * 100), r.score >= 0.75);
    };
    const finishAll = () => {
      if (!read.length || gone) return;
      if (listening) {
        const avg = read.reduce((a, x) => a + x.score, 0) / read.length, last = read[read.length - 1];
        feedback(avg, read.length > 1 ? read.length + (own ? ' sections' : ' pieces') + ' · average ' + Math.round(avg * 100) + '%' : 'Score ' + Math.round(avg * 100) + '%', last.detail, last.score >= 0.9, last.seg.item.cur);
      } else askSelf();
    };
    function askSelf() {
      result.innerHTML = '';
      const n = read.length;
      const choose = (score, clean) => { read.forEach(x => record(x.seg, score)); feedback(score, null, null, clean, read[n - 1].seg.item.cur); };
      result.append(h('div', { class: 'stack sr-ask' }, h('b', { text: n > 1 ? 'How did those ' + n + (own ? ' sections' : ' pieces') + ' go?' : 'How did that go?' }),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', onclick: () => choose(1, true) }, 'Got it all'),
          h('button', { class: 'btn small', onclick: () => choose(0.7, false) }, 'Most of it'),
          h('button', { class: 'btn small', onclick: () => choose(0.35, false) }, 'Struggled')),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost small', onclick: () => hearBtn.onclick() }, '▶ Hear ' + (n > 1 ? 'the last one' : 'it')), h('span', { class: 'small muted', text: 'Listen back and check yourself against it.' }))));
    }
    function feedback(score, title, detail, clean, c) {
      const ok = score >= 0.75;
      result.innerHTML = '';
      result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
        h('b', { text: title || (ok ? 'Nice read.' : score >= 0.5 ? 'Good: read a new one at this tempo.' : 'Try it 8 bpm slower, and keep going through mistakes.') }),
        detail ? h('span', { class: 'small', text: detail }) : null,
        h('div', { class: 'row' },
          h('button', { class: 'btn small', onclick: () => startBtn.onclick() }, 'Again'),
          !listening ? null : h('button', { class: 'btn small', onclick: () => hearBtn.onclick() }, '▶ Hear it'),
          clean ? h('button', { class: 'btn brass small', onclick: () => { tempo.bump(4); toast('Up to ' + bpm + ' bpm'); newBtn.onclick(); } }, '+4 bpm') : '',
          !ok && score < 0.5 ? h('button', { class: 'btn small', onclick: () => { tempo.bump(-8); toast('Down to ' + bpm + ' bpm'); } }, '−8 bpm') : null,
          starButton(c),
          h('button', { class: 'btn primary small', onclick: () => newBtn.onclick() }, NEXT + ' →'))));
    }
    onStop = finishAll;
    run = playRun({
      first: { piece, cur }, from: f, staff, bpm, cursor: cursorMode, countIn: true, click: true, notes: false, quarters: !own, how: (own || lv).how, phase,
      next: chained ? () => { const c = make(); return c.error ? null : { piece: c.piece, cur: c }; } : null,
      show: item => { cur = item.cur; piece = item.piece; marks = {}; return draw(); },
      onExpected: (e, seg) => {
        exp.push(Object.assign({ seg }, e));
        if (myEar) myEar.expect({ id: exp.length - 1, t: e.t, want: (e.chord || [e.midi]).map(m => m + SOUND(seg.piece)), any: !!e.slash || (!own && seg.item.cur.cfg.ex === 'rhythm') });
      },
      onPieceEnd: pieceEnd,
      tail: listening ? MIC_TAIL : 0,
      onEnd: () => { run = null; stop(); finishAll(); backToStart(staff, full ? null : result); }
    });
    paintFs();
  };
  draw();
  /* the keys (the tool answers them, ? lists them). In the page view the arrow keys and a page-turner pedal
     (which sends Page Up and Page Down) turn the pages, and + − 0 W zoom as a word processor does. */
  const idle = () => !run;
  const nextOk = () => idle() && !(own && own.single);
  const goSec = i => { cur = own.go(i); piece = cur.piece; fresh(); };
  const keys = () => [
    { on: [' '], label: run && hearing ? 'Stop' : run ? 'Stop reading' : 'Start reading, or stop', run: () => { if (run) stop(true); else startBtn.onclick(); } },
    { on: ['h'], label: 'Hear it, or stop it', run: () => { if (run) stop(true); else hearBtn.onclick(); } },
    { on: ['Escape'], label: full ? 'Stop, or leave full screen' : 'Stop', when: () => !!(run || full), run: () => { if (run) stop(true); else setFull(false); } },
    { on: ['ArrowRight', 'PageDown'], label: 'Next page', when: usePages, run: () => pv.turn(1) },
    { on: ['ArrowLeft', 'PageUp'], label: 'Previous page', when: usePages, run: () => pv.turn(-1) },
    { on: ['n', 'ArrowRight'], label: NEXT, when: nextOk, run: () => newBtn.onclick() },
    { on: ['p', 'ArrowLeft'], label: 'Previous section', when: () => sectioned && idle(), run: () => prevBtn.onclick() },
    { on: ['Home'], label: 'First section', when: () => sectioned && idle(), run: () => goSec(0) },
    { on: ['End'], label: 'Last section', when: () => sectioned && idle(), run: () => goSec(cur.total - 1) },
    { on: ['ArrowUp'], label: '4 bpm faster', run: () => { tempo.bump(4); paintFs(); } },
    { on: ['ArrowDown'], label: '4 bpm slower', run: () => { tempo.bump(-4); paintFs(); } },
    { on: ['ArrowUp'], shift: true, label: '1 bpm faster', run: () => { tempo.bump(1); paintFs(); } },
    { on: ['ArrowDown'], shift: true, label: '1 bpm slower', run: () => { tempo.bump(-1); paintFs(); } },
    { on: ['l'], label: 'Check my playing (the mic), on or off', when: idle, run: () => { const b = mic.el.querySelector('.micbtn'); if (b) b.click(); } },
    { on: ['f'], label: full ? 'Leave full screen' : 'Full screen', run: () => setFull(!full) },
    { on: ['c'], label: 'Cursor: every note, each bar, every 2… 8 bars, off', when: () => !!full, run: nextCursor },
    { on: ['v'], label: 'The printed page, or one line', when: () => !!(full && paged), run: () => fsPages.click() },
    { on: ['+', '='], label: 'Zoom in', when: usePages, run: () => pv.zoomIn() },
    { on: ['-'], label: 'Zoom out', when: usePages, run: () => pv.zoomOut() },
    { on: ['0'], label: 'The whole page', when: usePages, run: () => pv.setZoom('page') },
    { on: ['w'], label: 'As wide as the screen', when: usePages, run: () => fsFitW.click() }
  ];
  return { redraw: () => { if (!full) redraw(); }, keys, busy: () => !!(run || full), host: () => (full ? full.box : null), cleanup: () => { stop(); if (full) setFull(false); mic.cleanup(); gone = true; if (pv) pv.destroy(); pv = null; } };
}
