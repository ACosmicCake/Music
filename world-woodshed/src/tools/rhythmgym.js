import A from '../audio.js';
import E from '../engine.js';
import { h, s, tool, hooks, pickFor, openTool, TOOLS } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { TapPad, tapTime, scoreTaps, OffsetChart, describeOffset, feel16On } from './rhythm.js';
import { withStar } from '../ui/favs.js';
import { dalcrozeView } from './dalcroze.js';
import { GYM, CATS, SEGS, FEELS, FEEL_GROUPS, FEEL_PRESETS, feelOpts, feelAt, beatsClick, handsOf } from '../content/gym.js';
import { stage } from '../ui/layout.js';
import { Fold, Folds, openFold } from '../ui/folds.js';

/* ======================================================
   RHYTHM GYM: tuplets, polyrhythms, the 16th-note grid, displaced clicks and rhythmic echo.
   Every exercise sits on a felt 16th-note pulse. Guided bars (the app plays your part) alternate with
   silent bars (you play it alone), so support fades and the timing has to come from you.
   ====================================================== */
/* Timeline of one bar: 16th ticks, beats, the click, your part and your taps */
function Timeline(beats) {
  const W = 640, H = 92, pad = 12, x = p => pad + p / beats * (W - 2 * pad);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gym-tl', role: 'img', 'aria-label': 'One bar: 16th-note grid, click, your part and your notes' });
  const base = s('g'), marks = s('g'), head = s('line', { class: 'gym-head', x1: pad, x2: pad, y1: 4, y2: H - 4 });
  for (let i = 0; i <= beats * 4; i++) base.append(s('line', { class: i % 4 ? 'g16' : 'gbeat', x1: x(i / 4), x2: x(i / 4), y1: i % 4 ? 30 : 18, y2: i % 4 ? 62 : 74 }));
  for (let b = 0; b < beats; b++) ['', 'e', '&', 'a'].forEach((l, k) => base.append(s('text', { class: 'gcount', x: x(b + k / 4), y: H - 4 }, k ? l : String(b + 1))));
  svg.append(base, marks, head);
  return {
    el: svg,
    draw(bar) {
      marks.innerHTML = '';
      (bar.click || []).forEach(c => marks.append(s('path', { class: 'gclick' + (c.hi ? ' hi' : ''), d: `M${x(c.pos) - 6} 6 L${x(c.pos) + 6} 6 L${x(c.pos)} 15 Z` })));
      // with two hands, the right hand's part above and the left hand's beat below
      const two = !!bar.left, sil = bar.guided ? '' : ' silent';
      bar.pattern.forEach(p => marks.append(s('circle', { class: 'gnote' + sil, cx: x(p), cy: two ? 38 : 46, r: two ? 6 : 7 })));
      if (two) bar.left.forEach(p => marks.append(s('circle', { class: 'gnote l' + sil, cx: x(p), cy: 56, r: 6 })));
    },
    tap(pos, ok, hand) {
      const [y1, y2] = hand === 'r' ? [30, 46] : hand === 'l' ? [48, 62] : [32, 60];
      marks.append(s('line', { class: 'gtap' + (ok ? ' ok' : ''), x1: x(pos), x2: x(pos), y1, y2 }));
    },
    head(pos) { const xx = x(Math.max(0, Math.min(beats, pos))); head.setAttribute('x1', xx); head.setAttribute('x2', xx); }
  };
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

/* Two pads, one per hand: the left keeps the beat, the right plays the part (F or ←, J or →, as in Two Drums).
   Taps only: the mic can't tell the hands apart. */
function TwoPads(onTap, labels) {
  const pads = { l: h('button', { class: 'td-pad l', type: 'button' }, 'Left: ' + labels.l), r: h('button', { class: 'td-pad r', type: 'button' }, 'Right: ' + labels.r) };
  const fire = (side, ev) => { onTap(side, ev); pads[side].classList.add('flash'); setTimeout(() => pads[side].classList.remove('flash'), 80); };
  Object.entries(pads).forEach(([side, el]) => el.addEventListener('pointerdown', ev => { ev.preventDefault(); fire(side, ev); }));
  const key = ev => {
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || (ev.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName))) return;
    const side = ev.code === 'KeyF' || ev.code === 'ArrowLeft' ? 'l' : ev.code === 'KeyJ' || ev.code === 'ArrowRight' ? 'r' : null;
    if (side) { ev.preventDefault(); fire(side, ev); }
  };
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  document.addEventListener('keydown', key);
  return { pads, el: h('div', { class: 'stack' }, h('div', { class: 'td-pads' }, pads.l, pads.r), h('p', { class: 'small muted', text: 'Left thumb on the left pad, right thumb on the right. On a keyboard: F and J, or ← and →.' })),
    cleanup: () => document.removeEventListener('keydown', key) };
}

/* The game for an exercise: polyrhythms on Two Drums, echo on Parrot, a displaced click on Tightrope; the rest have no game */
const GAME_FOR = { poly: 'twodrums', echo: 'parrot', displace: 'tightrope' };
function gameBtn(ex, ctx) {
  const id = GAME_FOR[ex.cat];
  if (!id || !TOOLS[id] || ctx.block) return '';
  return h('button', { class: 'btn ghost mn-act', onclick: () => openTool(id, { params: { ex: ex.id }, returnTab: 'skills' }) }, '🎮 Play as a game: ' + TOOLS[id].title);
}

tool('gym', {
  item: ['ex'], tab: 'rhythm', skill: 'tuplets', title: 'Rhythm gym', eyebrow: 'Rhythm · tuplets, polyrhythms, 16ths',
  desc: 'Tuplets from triplets to septuplets, polyrhythms, every spot in the 16th grid, displaced clicks, echo and Dalcroze exercises that change under you. Guided bars alternate with silent ones, all over a felt 16th pulse.',
  render(body, ctx) {
    const holder = h('div', { class: 'section' }); body.append(holder);
    let stopFn = null;
    const stop = () => { if (stopFn) stopFn(); stopFn = null; ctx.setActive(false); };
    function list() {
      ctx.dock(null); ctx.head(null);
      stop(); holder.innerHTML = '';
      const unlocked = E.unlockedTier('tuplets');
      const folds = [];
      Object.entries(CATS).forEach(([c, nm]) => {
        const xs = GYM.filter(x => x.cat === c), done = xs.filter(x => E.skillState('tuplets').items[x.id]).length;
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
      if (ex.dz) return dalcrozeView(holder, ex, ctx, { setStop: fn => { stopFn = fn; }, TwoPads });
      const bpms = E.state.settings.gymBpm || {};
      let bpm = bpms[ex.id] || ex.bpm[0], running = null, run = Math.floor(Math.random() * 1000);
      const card = h('div', { class: 'card' });
      const bpmLbl = h('b', { class: 'mono' }); tempoText(bpmLbl, bpm);
      const opts = feelOpts(E.state.settings.gymFeel);
      const label = h('div', { class: 'prompt gym-label', text: ex.label(0, run, opts) });
      const builder = ex.feels ? FeelBuilder(opts, () => {
        E.setSetting('gymFeel', { seq: opts.seq.slice(), random: opts.random, seg: opts.seg });
        if (!running) label.textContent = ex.label(0, run, opts);
      }) : '';
      const status = h('div', { class: 'phase', role: 'status' });
      const tl = Timeline(ex.beats);
      const stats = h('div', { class: 'gym-stats small mono' });
      const practiceBtn = h('button', { class: 'btn primary' }, '▶ Practise');
      const testBtn = h('button', { class: 'btn brass' }, 'Test');
      const padHolder = h('div', { class: 'pad-live' }), result = h('div', { class: 'stack' });
      const setBpm = v => { bpm = Math.max(30, Math.min(220, Math.round(v))); tempoText(bpmLbl, bpm); const o = Object.assign({}, E.state.settings.gymBpm || {}); o[ex.id] = bpm; E.setSetting('gymBpm', o); };
      const hands = handsOf(ex);
      const twoOn = () => !!hands && !!E.state.settings.gymHands;
      const howTxt = () => twoOn()
        ? 'Filled circles: the app plays the line. Hollow: you play it alone. Top row: your right hand (' + hands.r + '); bottom row: your left hand (' + hands.l + '). Lines are your taps, green when on time.'
        : 'Filled circles: the app plays your part. Hollow: you play it alone. Lines are your notes, green when on time. Tap the pad or space bar, or switch on the mic and play.';
      const how = h('p', { class: 'small muted', text: howTxt() });
      const handsBox = hands ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: twoOn() ? true : null, onchange: e => {
        E.setSetting('gymHands', e.target.checked); how.textContent = howTxt();
        if (running) go(running);
      } }), 'Two hands: left taps the beat, right your part') : '';
      const f16 = h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: feel16On() ? true : null, onchange: e => E.setSetting('feel16', e.target.checked) }), 'Feel the 16ths (soft pulse)');
      card.append(label, tl.el, status, stats, padHolder, result,
        h('div', { class: 'row' }, f16, handsBox), gameBtn(ex, ctx) ? h('div', { class: 'row' }, gameBtn(ex, ctx)) : '');
      holder.append(stage({ play: card, read: [h('p', { class: 'small', text: ex.desc }), how], side: builder ? h('div', { class: 'card' }, h('h3', { text: 'Your mix' }), builder) : null }));
      ctx.dock({ play: practiceBtn, extra: [testBtn], tempo: { label: bpmLbl, unit: '', nudge: d => setBpm(bpm + d) }, focus: label });

      // shared engine for practice (open-ended) and test (fixed bars)
      function go(mode) {
        stop(); result.innerHTML = ''; A.ensure(); run++;
        const beatDur = () => 60 / bpm;
        const testPlan = [true, true, false, false, true, false, false, false];
        const nBars = mode === 'test' ? testPlan.length + 1 : Infinity;
        const two = twoOn();
        const expected = [], taps = [], tapsBy = { l: [], r: [] };
        const lat = (E.state.settings.latencyMs || 0) / 1000;
        let barStart = 0, curBar = null, rafId = 0;
        const barPlan = b => {
          const k = b - 1; // bar 0 is a count-in
          const guided = k < 0 ? false : mode === 'test' ? testPlan[k] : ex.guided ? ex.guided(k, opts) : ex.plan[k % ex.plan.length];
          const click = ex.click ? ex.click(Math.max(0, k)) : ex.poly ? beatsClick(ex.poly[1]) : beatsClick(ex.beats);
          return { k, guided, click: k < 0 ? beatsClick(ex.beats) : click, pattern: k < 0 ? [] : ex.pattern(Math.max(0, k), run, opts), left: two && k >= 0 ? hands.left : null, cue: k >= 0 && !!ex.cue && ex.cue(k, run, opts),
          label: k < 0 ? (ex.feels ? 'Count-in… first: ' + feelAt(0, run, opts).name : 'Count-in…') : ex.label(k, run, opts) };
        };
        // the window: under half the closest two notes of a line, 35 to 90 ms; with two hands each hand's own line
        const win = (hand = 'r') => { const line = hand === 'l' ? hands.left : curBar && curBar.pattern; const p = (line && line.length) ? line.slice().sort((a, b) => a - b) : [0, 1]; let g = ex.beats; for (let i = 1; i < p.length; i++) g = Math.min(g, p[i] - p[i - 1]); return Math.max(0.035, Math.min(0.09, g * beatDur() * 0.42)); };
        const onTap = (hand, ev) => {
          const t = tapTime(ev, lat); taps.push(t);
          if (hand) tapsBy[hand].push(t);
          if (curBar) {
            const pos = (t - barStart) / beatDur();
            const ok = expected.some(e => (!hand || e.hand === hand) && Math.abs(e.t - t) <= win(hand || 'r'));
            if (pos >= -0.2 && pos <= ex.beats) tl.tap(Math.max(0, pos), ok, hand);
          }
        };
        const pad = two ? TwoPads(onTap, hands) : TapPad(ev => onTap(null, ev), 'Tap here (or space bar)', { mic: true });
        padHolder.innerHTML = ''; padHolder.append(pad.el);
        const loop = A.Loop({
          steps: ex.beats, stepDur: beatDur, maxSteps: isFinite(nBars) ? nBars * ex.beats : 0,
          onStep: (i, t, cycle) => {
            const bar = barPlan(cycle), bd = beatDur();
            bar.click.filter(c => c.pos >= i && c.pos < i + 1).forEach(c => A.hit(c.hi || (c.pos === 0 && cycle === 0) ? 'clickHi' : 'click', t + (c.pos - i) * bd, 0.9));
            if (bar.cue && i === ex.beats - 1) A.hit('bell', t, 0.8);
            if (feel16On()) for (let k = 0; k < 4; k++) A.hit('hat', t + k * bd / 4, k ? 0.09 : 0.14);
            bar.pattern.filter(p => p >= i && p < i + 1).forEach(p => {
              const at = t + (p - i) * bd;
              if (bar.guided) A.hit('clave', at, 0.75);
              if (bar.k >= 0) expected.push({ t: at, ghost: !bar.guided, hand: 'r' });
            });
            // the left hand's beat: the click already plays it, so nothing more sounds
            if (bar.left) bar.left.filter(p => p >= i && p < i + 1).forEach(p => expected.push({ t: t + (p - i) * bd, ghost: !bar.guided, hand: 'l' }));
          },
          onVisual: (i, cycle) => {
            if (i === 0) {
              const bar = barPlan(cycle);
              curBar = bar;
              barStart = A.heard();
              tl.draw(bar); label.textContent = bar.label; label.classList.toggle('cue', !!bar.cue);
              status.textContent = bar.k < 0 ? 'Count-in' : (bar.guided ? 'With the guide' : 'On your own') + (mode === 'test' ? ' · bar ' + (bar.k + 1) + ' of ' + testPlan.length : ' · bar ' + (bar.k + 1));
              status.className = 'phase' + (bar.guided || bar.k < 0 ? '' : ' ghost');
              // running accuracy over the last few bars
              if (mode !== 'test' && expected.length) {
                const recent = expected.filter(e => e.t > A.now() - 8 * ex.beats * beatDur() && e.t < A.now() - 0.1);
                if (two) {
                  const pct = hd => Math.round(scoreTaps(recent.filter(e => e.hand === hd), tapsBy[hd], win(hd)).hitRate * 100) + '%';
                  stats.textContent = recent.length ? 'Last bars on time: left ' + pct('l') + ' · right ' + pct('r') : '';
                } else {
                  const r = scoreTaps(recent, taps, win());
                  stats.textContent = recent.length ? 'Last bars: ' + Math.round(r.hitRate * 100) + '% on time · ±' + Math.round(r.meanAbs * 1000) + ' ms' : '';
                }
              }
            }
          },
          onEnd: () => finish()
        });
        const tick = () => { if (curBar) tl.head((A.heard() - barStart) / beatDur()); rafId = requestAnimationFrame(tick); };
        loop.start(); rafId = requestAnimationFrame(tick); ctx.setActive(true);
        running = mode;
        practiceBtn.textContent = mode === 'practice' ? '■ Stop' : '▶ Practise';
        testBtn.disabled = mode === 'test';
        stopFn = () => { loop.stop(); cancelAnimationFrame(rafId); pad.cleanup(); padHolder.innerHTML = ''; running = null; practiceBtn.textContent = '▶ Practise'; testBtn.disabled = false; };
        function finish() {
          if (mode !== 'test') return;
          if (two) return finishTwo();
          const w = win();
          const res = scoreTaps(expected, taps, w), alone = scoreTaps(expected.filter(e => e.ghost), taps, w);
          const ok = res.score >= 0.7;
          E.record('tuplets', ex.id, ok, { score: res.score });
          if (hooks.signal) hooks.signal('gym:' + ex.id, { score: res.score });
          ctx.tick(1);
          stop();
          result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
            h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(res.score * 100) + '%' }), h('span', { class: 'mono small', text: Math.round(res.hitRate * 100) + '% on time · ±' + Math.round(res.sd * 1000) + ' ms' })),
            h('span', { text: describeOffset(res.mean * 1000) }),
            h('span', { class: 'small', text: 'On your own: ' + Math.round(alone.hitRate * 100) + '% of notes on time.' + (res.extra ? ' ' + res.extra + ' extra notes.' : '') })),
            OffsetChart(res.errs, w),
            h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => go('test') }, 'Try again'),
              ok && res.score >= 0.85 ? h('button', { class: 'btn small brass', onclick: () => { setBpm(bpm + 4); go('test'); } }, '+4 bpm and again') : ''));
        }
        // two hands: each hand judged against its own line only; the score is the two averaged
        function finishTwo() {
          const by = hd => { const w = win(hd), exp = expected.filter(e => e.hand === hd); return { w, res: scoreTaps(exp, tapsBy[hd], w), alone: scoreTaps(exp.filter(e => e.ghost), tapsBy[hd], w) }; };
          const L = by('l'), Rr = by('r');
          const score = (L.res.score + Rr.res.score) / 2, ok = score >= 0.7;
          E.record('tuplets', ex.id, ok, { score, hands: 2 });
          if (hooks.signal) hooks.signal('gym:' + ex.id, { score });
          ctx.tick(1);
          stop();
          const line = (name, x) => h('span', { class: 'small', text: name + ': ' + Math.round(x.res.hitRate * 100) + '% on time (' + Math.round(x.alone.hitRate * 100) + '% on your own) · ±' + Math.round(x.res.sd * 1000) + ' ms' + (x.res.hitRate ? ' · ' + describeOffset(x.res.mean * 1000) : '') + (x.res.extra ? ' ' + x.res.extra + ' extra taps.' : '') });
          result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
            h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(score * 100) + '%' }), h('span', { class: 'mono small', text: 'Left ' + Math.round(L.res.score * 100) + '% · right ' + Math.round(Rr.res.score * 100) + '%' })),
            line('Left hand (' + hands.l + ')', L), line('Right hand (' + hands.r + ')', Rr)),
            OffsetChart(L.res.errs.concat(Rr.res.errs), Math.max(L.w, Rr.w)),
            h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => go('test') }, 'Try again'),
              ok && score >= 0.85 ? h('button', { class: 'btn small brass', onclick: () => { setBpm(bpm + 4); go('test'); } }, '+4 bpm and again') : ''));
        }
      }
      practiceBtn.onclick = () => (running === 'practice' ? stop() : go('practice'));
      testBtn.onclick = () => go('test');
    }
    const want = GYM.find(x => x.id === (ctx.params || {}).ex);
    if (want) open(want);
    else if (ctx.params && ctx.params.auto) { const it = pickFor('tuplets', ctx); open(GYM.find(x => x.id === (it && it.id)) || GYM[0]); }
    else list();
    return () => stop();
  }
});
