import A from '../audio.js';
import E from '../engine.js';
import { tapLag } from '../phones.js';
import { h, s, tool, hooks, pickFor, openTool, TOOLS, covered, onTouch } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { SOUND_FOR, TapPad, tapTime, OffsetChart, describeOffset, feel16On, tlWidth } from './rhythm.js';
import { scoreTaps, windowOf, withShape, steadyDelay, delayText } from '../tapscore.js';
import { withStar } from '../ui/favs.js';
import { dalcrozeView } from './dalcroze.js';
import { switchMix } from './polyswitch.js';
import { GYM, gymById, CATS, SEGS, FEELS, FEEL_GROUPS, FEEL_PRESETS, feelOpts, feelAt, beatsClick, handsOf, testOf, pulseOf } from '../content/gym.js';
import { tabNotes, grooveBar } from '../content/gymreal.js';
import { GUIDES, guideOf, GuideRun, Stretches, grow } from '../gymguide.js';
import { kitFor, prepare } from '../drumkit.js';
import D from '../data.js';
import Coach from '../rhythmcoach.js';
import Mic from '../listen.js';
import { stage } from '../ui/layout.js';
import { Fold, Folds, openFold } from '../ui/folds.js';

/* ======================================================
   RHYTHM GYM: tuplets, polyrhythms, the 16th-note grid, displaced clicks and rhythmic echo.
   Every exercise sits on a felt 16th-note pulse. Guided bars (the app plays your part) alternate with
   silent bars (you play it alone), so support fades and the timing has to come from you.
   ====================================================== */
/* Timeline of one bar: the small notes that fit its line (six under 3 against 2, sixteenths under most), the beats, the
   click, your part and your taps. In a polyrhythm of up to twelve small notes they are numbered, to count along. */
function Timeline(ex) {
  const beats = ex.beats, W = tlWidth(), H = 92, pad = 12, x = p => pad + p / beats * (W - 2 * pad);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gym-tl', role: 'img', 'aria-label': 'One bar: the beats and the small notes between them, the click, your part and your notes' });
  const base = s('g'), marks = s('g'), head = s('line', { class: 'gym-head', x1: pad, x2: pad, y1: 4, y2: H - 4 });
  let drawn = 0;
  function grid(sub) {
    if (sub === drawn) return;
    drawn = sub; base.innerHTML = '';
    const count = ex.poly && beats * sub <= 12;
    for (let i = 0; i <= beats * sub; i++) {
      const on = i % sub === 0;
      base.append(s('line', { class: on ? 'gbeat' : 'g16', x1: x(i / sub), x2: x(i / sub), y1: on ? 18 : 30, y2: on ? 74 : 62 }));
      if (i === beats * sub) break;
      const t = count ? String(i + 1) : on ? String(i / sub + 1) : sub === 4 ? ['', 'e', '&', 'a'][i % 4] : '';
      if (t) base.append(s('text', { class: 'gcount' + (on ? ' on' : ''), x: x(i / sub), y: H - 4 }, t));
    }
  }
  svg.append(base, marks, head);
  return {
    el: svg,
    draw(bar) {
      grid(bar.sub || 4);
      marks.innerHTML = '';
      (bar.click || []).forEach(c => marks.append(s('path', { class: 'gclick' + (c.hi ? ' hi' : ''), d: `M${x(c.pos) - 6} 6 L${x(c.pos) + 6} 6 L${x(c.pos)} 15 Z` })));
      // with two hands, the right hand's part above and the left hand's beat below
      // the groove's own marked strokes, on top
      (bar.app || []).forEach(p => marks.append(s('circle', { class: 'dz-app', cx: x(p), cy: 25, r: 4 })));
      const low = bar.left || (bar.rows && bar.rows.left), two = !!low, sil = bar.guided ? '' : ' silent';
      (bar.rows ? bar.rows.right : bar.pattern).forEach(p => marks.append(s('circle', { class: 'gnote' + sil, cx: x(p), cy: two ? 38 : 46, r: two ? 6 : 7 })));
      if (two) low.forEach(p => marks.append(s('circle', { class: 'gnote l' + sil, cx: x(p), cy: 56, r: 6 })));
    },
    tap(pos, ok, hand) {
      const [y1, y2] = hand === 'r' ? [30, 46] : hand === 'l' ? [48, 62] : [32, 60];
      marks.append(s('line', { class: 'gtap' + (ok ? ' ok' : ''), x1: x(pos), x2: x(pos), y1, y2 }));
    },
    head(pos) { const xx = x(Math.max(0, Math.min(beats, pos))); head.setAttribute('x1', xx); head.setAttribute('x2', xx); }
  };
}

/* Thumb and fingers: the bar as tab, on the timeline's own scale; the thumb's notes in its colour */
function TabView(ex) {
  const beats = ex.beats, W = tlWidth(), pad = 12, x = p => pad + 6 + p / beats * (W - 2 * pad), y = si => 12 + (5 - si) * 11;
  const marks = s('g'), svg = s('svg', { viewBox: `0 0 ${W} 80`, class: 'gym-tl gym-tab', role: 'img', 'aria-label': 'The bar as guitar tab' }, [0, 1, 2, 3, 4, 5].map(i => s('line', { class: 'g16', x1: pad - 6, x2: W - 6, y1: y(i), y2: y(i) })), marks);
  let was = '';
  return { el: svg, draw(t) {
    const key = JSON.stringify(t); if (key === was) return; was = key; marks.replaceChildren();
    ['thumb', 'fingers'].forEach(k => t[k].forEach(n => n.notes.forEach(([si, f]) => marks.append(s('rect', { class: 'gt-bg', x: x(n.pos) - 6, y: y(si) - 7, width: 12, height: 14 }), s('text', { class: 'gt-n' + (k === 'thumb' ? ' l' : ''), x: x(n.pos), y: y(si) + 4.5 }, String(f))))));
  } };
}

/* Feel changes: pick the feels (tap to add, tap one in the list to take it out), their order and bars per feel.
   Mutates opts in place, so a change made while it plays takes effect at the next bar. */
function FeelBuilder(opts, changed) {
  const el = h('div', { class: 'stack gym-build' });
  const chip = (text, on, onclick, extra = {}) => h('button', Object.assign({ class: 'chip', 'aria-pressed': on ? 'true' : 'false', onclick }, extra), text);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  function draw() {
    el.innerHTML = '';
    const set = fn => () => { fn(); changed(); draw(); };
    el.append(
      h('div', { class: 'chips gym-row' }, h('span', { class: 'small muted', text: 'Start from' }), FEEL_PRESETS.map(p => chip(p.name, same(p.seq, opts.seq) && !!p.random === opts.random,
        set(() => { opts.seq = p.seq.slice(); opts.random = !!p.random; })))),
      h('div', { class: 'chips gym-row' }, h('span', { class: 'small muted', text: 'Your feels' }), opts.seq.map((k, i) => chip((opts.random ? '' : (i + 1) + '. ') + FEELS[k].short + (opts.seq.length > 1 ? ' ✕' : ''), true,
        set(() => { if (opts.seq.length > 1) opts.seq.splice(i, 1); }), { 'aria-label': 'Take out ' + FEELS[k].name }))),
      ...Object.entries(FEEL_GROUPS).map(([g, gname]) => h('div', { class: 'chips gym-row' }, h('span', { class: 'small muted', text: 'Add · ' + gname.toLowerCase() }),
        Object.keys(FEELS).filter(k => FEELS[k].group === g).map(k => chip('+ ' + FEELS[k].short, false,
          set(() => { if (opts.seq.length < 16) opts.seq.push(k); }), { 'aria-label': 'Add ' + FEELS[k].name, title: FEELS[k].name + ': ' + FEELS[k].say })))),
      h('div', { class: 'chips gym-row' }, h('span', { class: 'small muted', text: 'Order' }), chip('In order', !opts.random, set(() => { opts.random = false; })), chip('Shuffle', opts.random, set(() => { opts.random = true; }))),
      h('div', { class: 'chips gym-row' }, h('span', { class: 'small muted', text: 'Bars per feel' }), SEGS.map(n => chip(String(n), n === opts.seg, set(() => { opts.seg = n; })))));
  }
  draw();
  return el;
}

/* Two pads, one per hand: the left keeps the beat, the right plays the part (F or ←, J or →, as in Two Drums), or the
   other way round (swap): onTap gets 'l' for the beat's line and 'r' for the part's, whichever hand has it.
   Taps only: the mic can't tell the hands apart. */
function TwoPads(onTap, labels, swap) {
  const pads = { l: h('button', { class: 'td-pad l', type: 'button' }, 'Left: ' + (swap ? labels.r : labels.l)), r: h('button', { class: 'td-pad r', type: 'button' }, 'Right: ' + (swap ? labels.l : labels.r)) };
  const fire = (side, ev) => { onTap(swap ? (side === 'l' ? 'r' : 'l') : side, ev); pads[side].classList.add('flash'); setTimeout(() => pads[side].classList.remove('flash'), 80); };
  Object.entries(pads).forEach(([side, el]) => el.addEventListener('pointerdown', ev => { ev.preventDefault(); fire(side, ev); }));
  const key = ev => {
    if (ev.repeat || covered() || ev.ctrlKey || ev.metaKey || ev.altKey || (ev.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName))) return;
    const side = ev.code === 'KeyF' || ev.code === 'ArrowLeft' ? 'l' : ev.code === 'KeyJ' || ev.code === 'ArrowRight' ? 'r' : null;
    if (side) { ev.preventDefault(); fire(side, ev); }
  };
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  document.addEventListener('keydown', key);
  return { pads, el: h('div', { class: 'stack' }, h('div', { class: 'td-pads' }, pads.l, pads.r), onTouch() ? '' : h('p', { class: 'small muted', text: 'On a keyboard: F and J, or ← and →.' })),
    cleanup: () => document.removeEventListener('keydown', key) };
}

/* Said when a line came out as its nearest sixteenths (tapscore.js) */
const shapeText = ex => 'Close, but you played it as sixteenths, so this is not a pass yet. ' + (ex.poly ? 'Count the ' + (ex.poly[0] * ex.beats > 12 ? 'small notes' : ex.poly[0] * ex.beats + ' small notes') + ' on the grid slowly and place each note on its own.' : 'Slow down and make every note the same length.');

/* The game for an exercise: polyrhythms on Two Drums, echo on Parrot, a displaced click on Tightrope; the rest have no game */
const GAME_FOR = { poly: 'twodrums', echo: 'parrot', displace: 'tightrope' };
function gameBtn(ex, ctx) {
  const id = GAME_FOR[ex.cat];
  if (!id || !TOOLS[id] || ctx.block) return '';
  return h('button', { class: 'btn ghost mn-act', onclick: () => openTool(id, { params: { ex: ex.id }, returnTab: 'skills' }) }, '🎮 Play as a game: ' + TOOLS[id].title);
}

tool('gym', {
  item: ['ex'], tab: 'rhythm', skill: 'tuplets', title: 'Rhythm gym', eyebrow: 'Rhythm · tuplets, polyrhythms, 16ths',
  desc: 'Tuplets from triplets to septuplets, polyrhythms, every spot in the 16th grid, on the pads, on the guitar and in real music, displaced clicks, echo and Dalcroze exercises that change under you. The app plays along until you have it, then leaves you to it.',
  render(body, ctx) {
    const holder = h('div', { class: 'section' }); body.append(holder);
    let stopFn = null;
    const stop = () => { if (stopFn) stopFn(); stopFn = null; ctx.setActive(false); };
    function list() {
      ctx.dock(null); ctx.head(null);
      stop(); holder.innerHTML = '';
      const folds = [];
      Object.entries(CATS).forEach(([c, nm]) => {
        const xs = GYM.filter(x => x.cat === c), unlocked = Coach.gymLevel(c), done = xs.filter(x => E.skillState('tuplets').items[x.id]).length;
        folds.push(Fold('gym:' + c, nm, xs.length + (xs.length === 1 ? ' exercise' : ' exercises') + (done ? ', ' + done + ' played' : ''), () =>
          h('div', { class: 'tools' }, xs.map(x => {
            const it = E.skillState('tuplets').items[x.id];
            return withStar(h('button', { class: 'tile' + (x.tier > unlocked + 1 ? ' dim' : ''), onclick: () => open(x) }, h('span', { class: 't-title', text: x.name }), h('span', { class: 't-desc', text: 'Level ' + x.tier + ' · ' + x.desc }), h('span', { class: 't-meter', text: it ? Math.round(it.ema * 100) + '%' : '' })), 'gym', x.id, x.name);
          }))));
      });
      holder.append(Folds(folds));
    }
    function open(ex) {
      ctx.showItem({ ex: ex.id }); openFold('gym:' + ex.cat);
      stop(); holder.innerHTML = '';
      ctx.thing('gym', ex.id, { all: ['All exercises', () => ctx.toList(list)] });
      if (ex.dz) return dalcrozeView(holder, ex, ctx, { setStop: fn => { stopFn = fn; }, TwoPads, mix: ex.switch ? switchMix() : null });
      const bpms = E.state.settings.gymBpm || {};
      let bpm = bpms[ex.id] || ex.bpm[0], running = null, run = Math.floor(Math.random() * 1000);
      const card = h('div', { class: 'card gym-card' });
      const bpmLbl = h('b', { class: 'mono' }); tempoText(bpmLbl, bpm);
      const opts = feelOpts(E.state.settings.gymFeel);
      const label = h('div', { class: 'prompt gym-label', text: ex.label(0, run, opts) });
      const builder = ex.feels ? FeelBuilder(opts, () => {
        E.setSetting('gymFeel', { seq: opts.seq.slice(), random: opts.random, seg: opts.seg });
        if (!running) { label.textContent = ex.label(0, run, opts); show(); }
      }) : '';
      const status = h('div', { class: 'phase', role: 'status' });
      const tl = Timeline(ex), tab = ex.tab ? TabView(ex) : null;
      const groove = ex.groove ? D.RHYTHMS.find(r => r.id === ex.groove) : null, strokes = groove ? grooveBar(groove, ex.per) : [], kit = groove ? { kit: kitFor(groove.region), region: groove.region } : null;
      if (groove) prepare(Object.keys(groove.tracks).map(n => SOUND_FOR[n] || 'mid'), kit.kit, kit.region);
      if (tab) tab.draw(ex.tab(0));
      const stats = h('div', { class: 'gym-stats small mono' }), note = h('div', { class: 'small gym-note', role: 'status' }), cap = t => t[0].toUpperCase() + t.slice(1);
      const practiceBtn = h('button', { class: 'btn primary' }, '▶ Practise');
      const testBtn = h('button', { class: 'btn brass' }, 'Test');
      const padHolder = h('div', { class: 'pad-live' }), result = h('div', { class: 'stack' });
      const setBpm = v => { bpm = Math.max(30, Math.min(220, Math.round(v))); tempoText(bpmLbl, bpm); const o = Object.assign({}, E.state.settings.gymBpm || {}); o[ex.id] = bpm; E.setSetting('gymBpm', o); };
      const hands = handsOf(ex);
      const twoOn = () => !!hands && !!E.state.settings.gymHands;
      const swapOn = () => !!hands && !ex.tab && !!E.state.settings.gymSwap, handName = hd => ((hd === 'l') !== swapOn() ? 'left' : 'right') + ' hand';
      const howTxt = () => ex.tab && !twoOn() ? 'Play the tab on your guitar with the mic on, or tap every note of both lines. Top row: the fingers; bottom row: the thumb. The mic hears when you play, not on which string.'
        : twoOn()
        ? 'Filled circles: the app plays the line. Hollow: you play it alone. Top row: your ' + handName('r') + ' (' + hands.r + '); bottom row: your ' + handName('l') + ' (' + hands.l + '). Lines are your taps, green when on time.'
        : (ex.hear ? 'Listen to the bar with filled circles, then play it back in the bar with hollow ones: only that bar counts. ' : 'Filled circles: the app plays your part. Hollow: you play it alone. ') + 'Lines are your notes, green when on time. Tap the pad or space bar, or switch on the mic and play.';
      const how = h('p', { class: 'small muted', text: howTxt() });
      const handsBox = hands ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: twoOn() ? true : null, onchange: e => {
        E.setSetting('gymHands', e.target.checked); how.textContent = howTxt();
        if (running) go(running); else show();
      } }), ex.tab ? 'Tap it with two hands: left the thumb’s line, right the fingers’' : 'Two hands: one taps the beat, the other your part') : '';
      const swapBox = hands && !ex.tab ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: swapOn() ? true : null, onchange: e => {
        E.setSetting('gymSwap', e.target.checked); how.textContent = howTxt();
        if (running) go(running);
      } }), 'Swap hands: the left plays your part') : '';
      // how long the app plays along, and a tempo that goes up as you get it (src/gymguide.js)
      const fades = !ex.guided && !ex.hear && ex.plan.length > 2;
      const guideBox = fades ? h('div', { class: 'chips gym-row' }) : '', paintGuide = () => guideBox.replaceChildren(h('span', { class: 'small muted', text: 'The app plays with you' }), ...Object.keys(GUIDES).sort((a, b) => (a === 'need' ? -1 : b === 'need' ? 1 : a - b)).map(k => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k === guideOf(E.state.settings.gymGuide)), onclick: () => { E.setSetting('gymGuide', k); paintGuide(); if (running === 'practice') go('practice'); } }, GUIDES[k])));
      if (guideBox) paintGuide();
      const growOn = () => E.state.settings.gymGrow !== false;
      const growBox = h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: growOn() ? true : null, onchange: e => E.setSetting('gymGrow', e.target.checked) }), 'Raise the tempo as I get it');
      const hearTab = ex.tab ? h('button', { class: 'btn small', type: 'button', onclick: () => {
        if (running) stop(); A.ensure(); A.fresh(); const open = E.STRINGS.map(q => q.midi), bd = 60 / bpm, t0 = A.now() + 0.1;
        for (let b = 0; b < Math.max(2, Math.ceil(8 / ex.beats)); b++) tabNotes(ex.tab(b), open).forEach(n => A.note(n.midi, t0 + (b * ex.beats + n.pos) * bd, n.thumb ? 0.8 : 0.6, 1.2));
      } }, '♪ Hear it on the guitar') : '';
      const help = h('div', { class: 'card stack' }, h('h3', { text: 'Help and tempo' }), guideBox, growBox, h('p', { class: 'small muted', text: 'What you play on your own while practising counts, sixteen beats at a time.' }));
      // no pulse under a displaced click: it would give the beat away
      const f16 = ex.cat === 'displace' ? '' : h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: feel16On() ? true : null, onchange: e => E.setSetting('feel16', e.target.checked) }), 'Hear the small notes (soft pulse)');
      card.append(label, tab ? tab.el : '', tl.el, status, stats, note, padHolder, result,
        f16 || handsBox || hearTab ? h('div', { class: 'row' }, hearTab, f16, handsBox, swapBox) : '', gameBtn(ex, ctx) ? h('div', { class: 'row' }, gameBtn(ex, ctx)) : '');
      holder.append(stage({ play: card, read: [h('p', { class: 'small', text: ex.desc }), how], side: [builder ? h('div', { class: 'card' }, h('h3', { text: 'Your mix' }), builder) : null, help].filter(Boolean) }));
      ctx.dock({ play: practiceBtn, extra: [testBtn], tempo: { label: bpmLbl, unit: '', nudge: d => setBpm(bpm + d) }, focus: label });

      // the line to play, before anything starts
      const show = () => { const k = ex.cat === 'real' ? 2 : 0, r = ex.pattern(k, run, opts); if (!running) tl.draw({ sub: pulseOf(ex, r) || 4, click: ex.click ? ex.click(k) : beatsClick(ex.beats), pattern: twoOn() && hands.right ? hands.right : ex.hear ? [] : r, left: twoOn() ? hands.left : null, rows: ex.tab ? hands : null, guided: true }); };
      show();

      // shared engine for practice (open-ended) and test (fixed bars)
      function go(mode) {
        stop(); result.innerHTML = ''; note.textContent = ''; A.ensure(); run++;
        const beatDur = () => 60 / bpm;
        const test = mode === 'test' ? testOf(ex, opts) : null, o = test ? test.opts : opts;
        const nBars = test ? test.bars + 1 : Infinity;
        const two = twoOn();
        const expected = [], taps = [], tapsBy = { l: [], r: [] };
        const lat = tapLag(E.state.settings);
        let barStart = 0, curBar = null, rafId = 0, shift = 0; // shift: the steady delay learned as you play
        const less = (tp, d) => (d ? tp.map(t => t - d) : tp);
        const guide = mode === 'practice' && fades ? GuideRun(ex.beats, guideOf(E.state.settings.gymGuide)) : null, alone = Stretches();
        const barPlan = b => {
          const k = b - 1; // bar 0 is a count-in
          const g = guide && k >= 0 ? guide.bar(k) : null, guided = k < 0 ? false : g ? g.guided : test ? test.guided(k) : ex.guided ? ex.guided(k, o) : ex.plan[k % ex.plan.length];
          const click = ex.click ? ex.click(Math.max(0, k)) : ex.poly ? beatsClick(ex.poly[1]) : beatsClick(ex.beats);
          // the count-in shows the first bar's grid, so nothing jumps on 1
          const line = two && hands.right ? hands.right : ex.pattern(Math.max(0, k), run, o), sub = pulseOf(ex, line);
          return { k, guided, g, tab: ex.tab ? ex.tab(Math.max(0, k)) : null, app: groove && k >= 0 ? strokes.filter(q => groove.target === 'all' || q.name === groove.target).map(q => q.pos).filter((p, i, a) => a.indexOf(p) === i) : null, sub: sub || 4, pulse: sub, click: k < 0 ? beatsClick(ex.beats) : click, pattern: k < 0 ? [] : line, left: two && k >= 0 ? hands.left : null, rows: ex.tab && k >= 0 ? hands : null, cue: k >= 0 && !!ex.cue && ex.cue(k, run, o),
            label: k < 0 ? (ex.feels ? 'Count-in… first: ' + feelAt(0, run, o).name : 'Count-in…') : ex.label(k, run, o) };
        };
        // each note is judged by its own bar's window (src/tapscore.js); this one is for the bar on now
        const win = (hand = 'r') => windowOf(hand === 'l' ? hands.left : curBar && curBar.pattern, ex.beats, beatDur());
        const onTap = (hand, ev) => {
          const t = tapTime(ev, lat); taps.push(t);
          if (hand) tapsBy[hand].push(t);
          if (curBar) {
            const pos = (t - barStart) / beatDur();
            const ok = expected.some(e => (!hand || e.hand === hand) && Math.abs(e.t + shift - t) <= e.w);
            if (pos >= -0.2 && pos <= ex.beats) tl.tap(Math.max(0, pos), ok, hand);
          }
        };
        const pad = two ? TwoPads(onTap, hands, swapOn()) : TapPad(ev => onTap(null, ev), 'Tap here (or space bar)', { mic: true });
        padHolder.innerHTML = ''; padHolder.append(pad.el);
        const loop = A.Loop({
          steps: ex.beats, stepDur: beatDur, maxSteps: isFinite(nBars) ? nBars * ex.beats : 0,
          onStep: (i, t, cycle) => {
            const bar = barPlan(cycle), bd = beatDur();
            bar.click.filter(c => c.pos >= i && c.pos < i + 1).forEach(c => A.hit(c.hi || (c.pos === 0 && cycle === 0) ? 'clickHi' : 'click', t + (c.pos - i) * bd, 0.9));
            if (bar.cue && i === ex.beats - 1) A.hit('bell', t, 0.8);
            if (feel16On()) for (let k = 0; k < bar.pulse; k++) A.hit('hat', t + k * bd / bar.pulse, k ? 0.09 : 0.14);
            if (groove && bar.k >= 0) strokes.filter(q => q.pos >= i && q.pos < i + 1).forEach(q => A.hit(SOUND_FOR[q.name] || 'mid', t + (q.pos - i) * bd, q.ch === 'X' ? 0.75 : 0.5, undefined, kit));
            // the guitar's own notes, unless the mic is on: it would hear them as yours
            const onGuitar = bar.guided && bar.tab && Mic.state !== 'on';
            if (onGuitar) tabNotes(bar.tab, E.STRINGS.map(q => q.midi)).filter(n => n.pos >= i && n.pos < i + 1).forEach(n => A.note(n.midi, t + (n.pos - i) * bd, n.thumb ? 0.8 : 0.6, 1));
            bar.pattern.filter(p => p >= i && p < i + 1).forEach(p => {
              const at = t + (p - i) * bd;
              if (bar.guided && !onGuitar) A.hit('clave', at, 0.75);
              // an echo's listening bar is the app's, not yours
              if (bar.k >= 0 && !(ex.hear && bar.guided)) expected.push({ t: at, pos: p, bar: bar.k, w: windowOf(bar.pattern, ex.beats, bd), ghost: !bar.guided, hand: 'r' });
            });
            // the left hand's beat: the click already plays it, so nothing more sounds
            if (bar.left) bar.left.filter(p => p >= i && p < i + 1).forEach(p => expected.push({ t: t + (p - i) * bd, pos: p, bar: bar.k, w: windowOf(bar.left, ex.beats, bd), ghost: !bar.guided, hand: 'l' }));
          },
          onVisual: (i, cycle) => {
            if (i === 0) {
              const bar = barPlan(cycle);
              curBar = bar;
              barStart = A.heard();
              tl.draw(bar); if (tab) tab.draw(bar.tab); if (mode === 'practice') review(bar.k); label.textContent = bar.label; label.classList.toggle('cue', !!bar.cue);
              status.textContent = bar.k < 0 ? 'Count-in' : (ex.hear ? (bar.guided ? 'Listen' : 'Your turn') : bar.guided ? (groove && !bar.pattern.length ? 'Listen' : 'With the guide') : 'On your own') + (bar.g ? ' · ' + (bar.g.n + 1) + ' of ' + bar.g.len : test ? ' · bar ' + (bar.k + 1) + ' of ' + test.bars : ' · bar ' + (bar.k + 1));
              status.className = 'phase' + (bar.guided || bar.k < 0 ? '' : ' ghost');
              // running accuracy over the last few bars
              if (mode !== 'test' && expected.length) {
                const recent = expected.filter(e => e.t > A.heard() - 8 * ex.beats * beatDur() && e.t < A.heard() - 0.1);
                const mine = recent.filter(e => e.hand === 'r');
                shift = steadyDelay(mine, two ? tapsBy.r : taps);
                if (two) {
                  const pct = hd => Math.round(scoreTaps(recent.filter(e => e.hand === hd), less(tapsBy[hd], shift), win(hd)).hitRate * 100) + '%';
                  stats.textContent = recent.length ? 'Last bars on time: ' + hands.l + ' ' + pct('l') + ' · ' + hands.r + ' ' + pct('r') : '';
                } else {
                  const r = withShape(scoreTaps(recent, less(taps, shift), win()), beatDur());
                  stats.textContent = recent.length ? 'Last bars: ' + Math.round(r.hitRate * 100) + '% on time · ±' + Math.round(r.meanAbs * 1000) + ' ms' + (r.sixteenths ? ' · sounds like sixteenths' : '') : '';
                }
              }
            }
          },
          onEnd: () => finish()
        });
        // practice counts: how the bar before last went (its last notes are all in by now), and each stretch on your own
        function review(k) {
          const b = k - 2; if (b < 0) return;
          const p = barPlan(b + 1), exp = expected.filter(e => e.bar === b);
          const rate = () => (two ? ['r', 'l'] : [null]).map(hd => scoreTaps(hd ? exp.filter(e => e.hand === hd) : exp, less(hd ? tapsBy[hd] : taps, shift), win()).hitRate).reduce((x, y) => x + y, 0) / (two ? 2 : 1);
          if (guide) guide.heard(b, taps.length ? rate() : null);
          const bars = alone.add(b, ex.beats, !p.guided && !!exp.length); if (!bars) return;
          const list = expected.filter(e => bars.includes(e.bar)), t0 = list[0].t - 0.2, t1 = list[list.length - 1].t + 0.2, near = tp => less(tp, shift).filter(t => t > t0 && t < t1);
          if (near(taps).length < list.length * 0.3) return; // not playing just now
          const sc = hd => withShape(scoreTaps(hd ? list.filter(e => e.hand === hd) : list, near(hd ? tapsBy[hd] : taps), win()), beatDur()).score;
          const score = two ? (sc('l') + sc('r')) / 2 : sc(null), was = bpm;
          E.record('tuplets', ex.id, score >= 0.7, two ? { score, hands: 2 } : { score });
          if (hooks.signal) hooks.signal('gym:' + ex.id, { score });
          ctx.tick(1);
          if (growOn()) { const to = grow(bpm, score, ex.bpm); if (to !== bpm) setBpm(to); }
          note.textContent = 'On your own: ' + Math.round(score * 100) + '%' + (bpm > was ? '. Up to ' + bpm + ' bpm.' : bpm < was ? '. Down to ' + bpm + ' bpm for now.' : '.');
          if (expected.length > 1500) { expected.splice(0, 700); taps.splice(0, Math.max(0, taps.length - 900)); }
        }
        const tick = () => { if (curBar) tl.head((A.heard() - barStart) / beatDur()); rafId = requestAnimationFrame(tick); };
        loop.start(); rafId = requestAnimationFrame(tick); ctx.setActive(true);
        running = mode;
        practiceBtn.textContent = '■ Stop'; // in a test too: the dock keeps the screen on and Escape stops while its button says so
        testBtn.disabled = mode === 'test';
        stopFn = () => { loop.stop(); cancelAnimationFrame(rafId); pad.cleanup(); padHolder.innerHTML = ''; running = null; practiceBtn.textContent = '▶ Practise'; testBtn.disabled = false; };
        function finish() {
          if (mode !== 'test') return;
          if (two) return finishTwo();
          const w = Math.max(...expected.map(e => e.w));
          const off = steadyDelay(expected, taps), tp = less(taps, off);
          const res = withShape(scoreTaps(expected, tp, w), beatDur()), alone = scoreTaps(expected.filter(e => e.ghost), tp, w);
          const ok = res.score >= 0.7;
          E.record('tuplets', ex.id, ok, { score: res.score });
          if (hooks.signal) hooks.signal('gym:' + ex.id, { score: res.score });
          ctx.tick(1);
          stop();
          result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
            h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(res.score * 100) + '%' }), h('span', { class: 'mono small', text: Math.round(res.hitRate * 100) + '% on time · ±' + Math.round(res.sd * 1000) + ' ms' })),
            res.sixteenths ? h('span', { text: shapeText(ex) }) : '',
            h('span', { text: delayText(off) || describeOffset(res.mean * 1000) }),
            h('span', { class: 'small', text: 'On your own: ' + Math.round(alone.hitRate * 100) + '% of notes on time.' + (res.extra ? ' ' + res.extra + ' extra notes.' : '') })),
            OffsetChart(res.errs, w),
            h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => go('test') }, 'Try again'),
              ok && res.score >= 0.85 ? h('button', { class: 'btn small brass', onclick: () => { setBpm(bpm + 4); go('test'); } }, '+4 bpm and again') : ''));
        }
        // two hands: each hand judged against its own line only; the score is the two averaged
        function finishTwo() {
          const by = hd => { const exp = expected.filter(e => e.hand === hd), w = Math.max(...exp.map(e => e.w)); const off = steadyDelay(exp, tapsBy[hd]), tp = less(tapsBy[hd], off); return { w, off, res: withShape(scoreTaps(exp, tp, w), beatDur()), alone: scoreTaps(exp.filter(e => e.ghost), tp, w) }; };
          const L = by('l'), Rr = by('r');
          const score = (L.res.score + Rr.res.score) / 2, ok = score >= 0.7;
          E.record('tuplets', ex.id, ok, { score, hands: 2 });
          if (hooks.signal) hooks.signal('gym:' + ex.id, { score });
          ctx.tick(1);
          stop();
          const line = (name, x) => h('span', { class: 'small', text: name + ': ' + Math.round(x.res.hitRate * 100) + '% on time (' + Math.round(x.alone.hitRate * 100) + '% on your own) · ±' + Math.round(x.res.sd * 1000) + ' ms' + (x.res.hitRate ? ' · ' + describeOffset(x.res.mean * 1000) : '') + (x.res.extra ? ' ' + x.res.extra + ' extra taps.' : '') });
          result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
            h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(score * 100) + '%' }), h('span', { class: 'mono small', text: cap(hands.l) + ' ' + Math.round(L.res.score * 100) + '% · ' + hands.r + ' ' + Math.round(Rr.res.score * 100) + '%' })),
            Rr.res.sixteenths ? h('span', { text: shapeText(ex) }) : '',
            delayText(Rr.off || L.off) ? h('span', { class: 'small', text: delayText(Rr.off || L.off) }) : '',
            line(cap(handName('l')) + ' (' + hands.l + ')', L), line(cap(handName('r')) + ' (' + hands.r + ')', Rr)),
            OffsetChart(L.res.errs.concat(Rr.res.errs), Math.max(L.w, Rr.w)),
            h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => go('test') }, 'Try again'),
              ok && score >= 0.85 ? h('button', { class: 'btn small brass', onclick: () => { setBpm(bpm + 4); go('test'); } }, '+4 bpm and again') : ''));
        }
      }
      practiceBtn.onclick = () => (running ? stop() : go('practice'));
      testBtn.onclick = () => go('test');
    }
    const want = gymById((ctx.params || {}).ex);
    if (want) open(want);
    else if (ctx.params && ctx.params.auto) { const it = pickFor('tuplets', ctx); open(GYM.find(x => x.id === (it && it.id)) || GYM[0]); }
    else list();
    return () => stop();
  }
});
