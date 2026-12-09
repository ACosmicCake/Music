import A from '../audio.js';
import E from '../engine.js';
import { h, s, hooks } from '../ui/core.js';
import { TapPad, tapTime, scoreTaps, OffsetChart, describeOffset } from './rhythm.js';
import { favStar } from '../ui/favs.js';
import { Beats, beatNotes, windowFor, switchesCaught, HANDS_EVERY } from '../dalcroze.js';

/* ======================================================
   DALCROZE in the Rhythm gym: react at once to music that changes (src/dalcroze.js makes the bars).
   Runs beat by beat, not bar by bar, so a bar can change length (metre on a sign) and every beat can have
   its own length (the tempo glides of Follow me, a held last beat). Taps are judged as soon as they land.
   ====================================================== */

/* One bar: the 16ths (or just the beats when the bar isn't four), the click, the app's line, yours and your taps */
function Timeline() {
  const W = 640, H = 96, pad = 12;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gym-tl dz-tl', role: 'img', 'aria-label': 'One bar: beats, click, the app’s notes, your notes and your taps' });
  const base = s('g'), marks = s('g'), head = s('line', { class: 'gym-head', x1: pad, x2: pad, y1: 4, y2: H - 4 });
  svg.append(base, marks, head);
  let beats = 4, two = false;
  const x = p => pad + p / beats * (W - 2 * pad);
  return {
    el: svg,
    draw(bar, o) {
      beats = bar.beats; two = !!o.two;
      base.innerHTML = ''; marks.innerHTML = '';
      const sub = beats <= 4 ? 4 : 2;
      for (let i = 0; i <= beats * sub; i++) {
        const on = i % sub === 0;
        base.append(s('line', { class: on ? 'gbeat' : 'g16', x1: x(i / sub), x2: x(i / sub), y1: on ? 18 : 30, y2: on ? 78 : 66 }));
      }
      for (let b = 0; b < beats; b++) (sub === 4 ? ['', 'e', '&', 'a'] : ['', '&']).forEach((l, k) => base.append(s('text', { class: 'gcount', x: x(b + k / sub), y: H - 4 }, k ? l : String(b + 1))));
      bar.click.forEach(c => marks.append(s('path', { class: 'gclick' + (c.hi ? ' hi' : ''), d: `M${x(c.pos) - 6} 6 L${x(c.pos) + 6} 6 L${x(c.pos)} 15 Z` })));
      if (bar.cue) marks.append(s('rect', { class: 'dz-cue', x: x(bar.cue.at) - 5, y: 2, width: 10, height: 10, rx: 2, transform: `rotate(45 ${x(bar.cue.at)} 7)` }));
      // the app's own line, on top, when it is not yours (a canon, a rhythm to hear before you play it)
      const near = (a, p) => a.some(q => Math.abs(q - p) < 1e-6);
      const own = (bar.app || bar.guide).filter(p => !near(bar.part, p));
      if (own.length) own.forEach(p => marks.append(s('circle', { class: 'dz-app', cx: x(p), cy: 25, r: 4.5 })));
      if (!o.hide) bar.part.forEach(p => marks.append(s('circle', { class: 'gnote' + (near(bar.guide, p) ? '' : ' silent'), cx: x(p), cy: two ? 40 : 48, r: two ? 6 : 7 })));
      if (two && bar.left && !o.hide) bar.left.forEach(p => marks.append(s('circle', { class: 'gnote l' + (near(bar.guide, p) ? '' : ' silent'), cx: x(p), cy: 60, r: 6 })));
    },
    tap(pos, ok, hand) {
      const [y1, y2] = hand === 'r' ? [32, 48] : hand === 'l' ? [52, 66] : [34, 62];
      marks.append(s('line', { class: 'gtap' + (ok ? ' ok' : ''), x1: x(pos), x2: x(pos), y1, y2 }));
    },
    head(pos) { const xx = x(Math.max(0, Math.min(beats, pos))); head.setAttribute('x1', xx); head.setAttribute('x2', xx); }
  };
}

/* The exercise page. o: { back() to the list, setStop(fn) so the gym can stop it, TwoPads } */
export function dalcrozeView(holder, ex, ctx, o) {
  holder.innerHTML = '';
  let bpm = (E.state.settings.gymBpm || {})[ex.id] || ex.bpm[0], running = null, run = Math.floor(Math.random() * 1000), stopFn = null;
  const stop = () => { if (stopFn) stopFn(); stopFn = null; ctx.setActive(false); };
  o.setStop(stop);
  const card = h('div', { class: 'card' }); holder.append(card);
  const bpmLbl = h('b', { class: 'mono', text: bpm + ' bpm' });
  const label = h('div', { class: 'prompt gym-label', 'aria-live': 'polite', text: 'Press Practise: a bar of count-in, then go.' });
  const status = h('div', { class: 'phase', role: 'status' });
  const tl = Timeline();
  const stats = h('div', { class: 'gym-stats small mono' });
  const practiceBtn = h('button', { class: 'btn primary' }, '▶ Practise');
  const testBtn = h('button', { class: 'btn brass' }, 'Take the test');
  const padHolder = h('div'), result = h('div', { class: 'stack' });
  let ctl = {};
  const mkOpts = () => { const o = E.state.settings.dzHands || {}; return { every: HANDS_EVERY.includes(o.every) ? o.every : 4, ctl }; };
  const asked = h('span', { class: 'small muted', 'aria-live': 'polite' });
  const ask = (key, text) => () => { if (running !== 'practice') return; ctl[key] = true; asked.textContent = text; };
  const ctlBtns = ex.rhythmCtl ? h('span', { class: 'row', hidden: true },
    h('button', { class: 'btn small', onclick: ask('again', 'Next bar: listen again') }, '↻ Hear it again'),
    h('button', { class: 'btn small', onclick: ask('fresh', 'Next bar: a new rhythm') }, '✦ New rhythm now'), asked) : '';
  const setBpm = v => { bpm = Math.max(30, Math.min(220, Math.round(v))); bpmLbl.textContent = bpm + ' bpm'; const m = Object.assign({}, E.state.settings.gymBpm || {}); m[ex.id] = bpm; E.setSetting('gymBpm', m); };
  const twoOn = () => ex.hands === 'need' || (ex.hands === 'may' && !!E.state.settings.gymHands);
  const labels = ex.handLabels || { l: 'left hand', r: 'right hand' };
  const howTxt = () => (twoOn()
    ? 'Top row: your right hand (' + labels.r + '); bottom row: your left hand (' + labels.l + '). Filled: the app plays it with you. Hollow: on your own. Lines are your taps, green when on time. The diamond is the sign (“hop!”).'
    : 'Filled circles: the app plays it with you. Hollow: on your own. Small dots on top: the app’s line, not yours. Lines are your notes, green when on time. The diamond is the sign (“hop!”). Tap the pad or the space bar, or switch on the mic and play.');
  const how = h('p', { class: 'small muted', text: howTxt() });
  const handsBox = ex.hands === 'may' ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: twoOn() ? true : null, onchange: e => {
    E.setSetting('gymHands', e.target.checked); how.textContent = howTxt();
    if (running) go(running);
  } }), 'Two hands: left taps ' + labels.l + ', right ' + labels.r) : '';
  card.append(h('div', { class: 'spread' }, h('button', { class: 'btn ghost small', onclick: o.back }, '← All exercises'), h('span', { class: 'eyebrow', text: 'Dalcroze · level ' + ex.tier })),
    h('div', { class: 'spread' }, h('h2', { text: ex.name }), favStar('gym', ex.id, ex.name)), h('p', { class: 'small', text: ex.desc }),
    label, tl.el, status, stats,
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => setBpm(bpm - 4) }, '−4'), bpmLbl, h('button', { class: 'btn small', onclick: () => setBpm(bpm + 4) }, '+4'), handsBox),
    ex.rhythmCtl ? rhythmRow() : '',
    h('div', { class: 'row' }, practiceBtn, testBtn, ctlBtns), padHolder, result, how);
  tl.draw(ex.make(run, mkOpts())(0), { two: twoOn(), hide: ex.hide });

  /* Walk and clap: how often a new rhythm comes (settings.dzHands.every, in bars; 0 keeps one), and while practising
     Hear it again and New rhythm now, which turn the next bar into a listening bar (ctl, read as the bar is made) */
  function rhythmRow() {
    const row = h('div', { class: 'chips gym-row' });
    const draw = () => {
      row.innerHTML = '';
      const cur = mkOpts().every;
      row.append(h('span', { class: 'small muted', text: 'New rhythm every' }), ...HANDS_EVERY.map(n => h('button', { class: 'chip', 'aria-pressed': n === cur ? 'true' : 'false', onclick: () => {
        E.setSetting('dzHands', Object.assign({}, E.state.settings.dzHands || {}, { every: n })); draw();
        if (running) go(running);
      } }, n ? n + ' bars' : 'Never')));
    };
    draw();
    return row;
  }

  function go(mode) {
    stop(); result.innerHTML = ''; A.ensure(); run++;
    ctl = {};
    const two = twoOn(), barFn = ex.make(run, mkOpts()), B = Beats(barFn, () => bpm);
    // the window from a copy of the run, so looking ahead doesn't make bars before Hear it again can change them
    const w = windowFor(ex.make(run, Object.assign(mkOpts(), { ctl: {} })), bpm, two);
    const total = mode === 'test' ? B.count(ex.testBars) : 0;
    const lat = (E.state.settings.latencyMs || 0) / 1000;
    const expected = [], taps = [], tapsBy = { l: [], r: [] };
    let cur = null, beatHeard = 0, rafId = 0;
    const onTap = (hand, ev) => {
      const t = tapTime(ev, lat);
      taps.push(t);
      if (hand) tapsBy[hand].push(t);
      if (!cur) return;
      const ok = expected.some(e => (!hand || e.hand === hand) && Math.abs(e.t - t) <= w);
      const pos = cur.j + (t - beatHeard) / cur.dur;
      if (pos >= -0.2 && pos <= cur.bar.beats) tl.tap(Math.max(0, pos), ok, hand);
    };
    const pad = two ? o.TwoPads(onTap, (barFn(0).hands) || labels) : TapPad(ev => onTap(null, ev), 'Tap here (or space bar)', { mic: true });
    padHolder.innerHTML = ''; padHolder.append(pad.el);
    const inBeat = (x, p) => p >= x.j && p < x.j + 1;
    const loop = A.Loop({
      steps: 1e9, stepDur: i => B.beat(i).dur, maxSteps: total, ahead: 0.15,
      onStep: (i, t) => {
        const x = B.beat(i), bar = x.bar, d = x.dur;
        bar.click.filter(c => inBeat(x, c.pos)).forEach(c => A.hit(c.hi ? 'clickHi' : 'click', t + (c.pos - x.j) * d, 0.9));
        if (bar.cue && bar.cue.sound && Math.floor(bar.cue.at) === x.j) A.hit(bar.cue.sound, t, bar.cue.sound === 'low' ? 1 : 0.85);
        bar.guide.filter(p => inBeat(x, p)).forEach(p => A.hit('clave', t + (p - x.j) * d, 0.75));
        (bar.extra || []).filter(e => inBeat(x, e.pos)).forEach(e => A.hit(e.voice, t + (e.pos - x.j) * d, e.vel));
        beatNotes(x, two).forEach(e => expected.push(Object.assign({ t: t + e.off }, e)));
      },
      onVisual: i => {
        const x = B.beat(i);
        cur = x; beatHeard = A.heard();
        if (x.j === 0) {
          tl.draw(x.bar, { two, hide: ex.hide });
          const hd = x.bar.hands || (x.k < 0 && barFn(0).hands);
          if (two && pad.pads && hd) { pad.pads.l.textContent = 'Left: ' + hd.l; pad.pads.r.textContent = 'Right: ' + hd.r; }
          label.textContent = x.bar.label; label.classList.remove('cue');
          if (ex.rhythmCtl && x.bar.app) asked.textContent = '';
          status.textContent = x.k < 0 ? 'Count-in' : (mode === 'test' ? 'Test · bar ' + (x.k + 1) + ' of ' + ex.testBars : 'Bar ' + (x.k + 1)) + (ex.id.startsWith('dz-follow') ? ' · ♩ = ' + Math.round(60 / x.dur) : '');
          status.className = 'phase' + (x.k >= 0 && !x.bar.guide.length ? ' ghost' : '');
          if (mode !== 'test') liveStats();
        }
        if (x.bar.cue && Math.floor(x.bar.cue.at) === x.j) { label.textContent = x.bar.cue.text; label.classList.add('cue'); }
      },
      onEnd: () => finish()
    });
    function liveStats() {
      const now = A.now(), recent = expected.filter(e => e.t > now - 6 * 4 * 60 / bpm && e.t < now - 0.1);
      if (!recent.length) { stats.textContent = ''; return; }
      if (two) {
        const pct = hd => Math.round(scoreTaps(recent.filter(e => e.hand === hd), tapsBy[hd], w).hitRate * 100) + '%';
        stats.textContent = 'Last bars on time: left ' + pct('l') + ' · right ' + pct('r');
        return;
      }
      const r = scoreTaps(recent, taps, w), sw = switchesCaught(r.errs);
      stats.textContent = 'Last bars: ' + Math.round(r.hitRate * 100) + '% on time · ±' + Math.round(r.meanAbs * 1000) + ' ms' + (sw.of ? ' · changes caught ' + sw.caught + '/' + sw.of : '');
    }
    const tick = () => { if (cur) tl.head(cur.j + (A.heard() - beatHeard) / cur.dur); rafId = requestAnimationFrame(tick); };
    loop.start(); rafId = requestAnimationFrame(tick); ctx.setActive(true);
    running = mode;
    practiceBtn.textContent = mode === 'practice' ? '■ Stop' : '▶ Practise';
    testBtn.disabled = mode === 'test';
    if (ctlBtns) ctlBtns.hidden = mode !== 'practice';
    stopFn = () => { if (ctlBtns) { ctlBtns.hidden = true; asked.textContent = ''; } loop.stop(); cancelAnimationFrame(rafId); pad.cleanup(); padHolder.innerHTML = ''; running = null; practiceBtn.textContent = '▶ Practise'; testBtn.disabled = false; };

    function finish() {
      if (mode !== 'test') return;
      const by = hd => { const exp = expected.filter(e => e.hand === hd); return { res: scoreTaps(exp, two ? tapsBy[hd] : taps, w), alone: scoreTaps(exp.filter(e => e.ghost), two ? tapsBy[hd] : taps, w) }; };
      const R = by('r'), L = two ? by('l') : null;
      const score = L ? (L.res.score + R.res.score) / 2 : R.res.score, ok = score >= 0.7;
      const sw = switchesCaught(R.res.errs.concat(L ? L.res.errs : []));
      E.record('tuplets', ex.id, ok, { score });
      if (hooks.signal) hooks.signal('gym:' + ex.id, { score });
      ctx.tick(1);
      stop();
      const line = (name, x) => h('span', { class: 'small', text: name + Math.round(x.res.hitRate * 100) + '% on time (' + Math.round(x.alone.hitRate * 100) + '% on your own) · ±' + Math.round(x.res.sd * 1000) + ' ms. ' + (x.res.hitRate ? describeOffset(x.res.mean * 1000) : '') + (x.res.extra ? ' ' + x.res.extra + ' extra notes.' : '') });
      result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
        h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(score * 100) + '%' }), h('span', { class: 'mono small', text: sw.of ? 'Changes caught ' + sw.caught + ' of ' + sw.of : L ? 'Left ' + Math.round(L.res.score * 100) + '% · right ' + Math.round(R.res.score * 100) + '%' : '' })),
        L ? line('Right hand (' + labels.r + '): ', R) : line('', R), L ? line('Left hand (' + labels.l + '): ', L) : '',
        sw.of ? h('span', { class: 'small muted', text: 'A change is caught when every note of its first beat is on time.' }) : ''),
      OffsetChart(R.res.errs.concat(L ? L.res.errs : []), w),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => go('test') }, 'Try again'),
        ok && score >= 0.85 ? h('button', { class: 'btn small brass', onclick: () => { setBpm(bpm + 4); go('test'); } }, '+4 bpm and again') : ''));
    }
  }
  practiceBtn.onclick = () => (running === 'practice' ? stop() : go('practice'));
  testBtn.onclick = () => go('test');
}
