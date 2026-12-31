import A from '../audio.js';
import E from '../engine.js';
import { tapLag } from '../phones.js';
import { h, s, hooks } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { TapPad, tapTime, OffsetChart, describeOffset, feel16On, tlWidth } from './rhythm.js';
import { scoreTaps, windowOf, withShape, steadyDelay, delayText } from '../tapscore.js';
import { landings, hardest } from '../polyswitch.js';
import { Beats, beatNotes, windowFor, switchesCaught, HANDS_EVERY } from '../dalcroze.js';
import { grow } from '../gymguide.js';
import { stage } from '../ui/layout.js';

/* ======================================================
   DALCROZE in the Rhythm gym: react at once to music that changes (src/dalcroze.js makes the bars).
   Runs beat by beat, not bar by bar, so a bar can change length (metre on a sign) and every beat can have
   its own length (the tempo glides of Follow me, a held last beat). Taps are judged as soon as they land.
   It also plays Polyrhythm switch (src/polyswitch.js), whose bars are rounds of a polyrhythm.
   ====================================================== */

/* One bar: the 16ths (or just the beats when the bar isn't four), the click, the app's line, yours and your taps */
function Timeline() {
  const W = tlWidth(), H = 96, pad = 12;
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
      // a polyrhythm's own small notes, numbered when they are few; else sixteenths, or eighths in a long bar
      const sub = bar.sub || (beats <= 4 ? 4 : 2);
      for (let i = 0; i <= beats * sub; i++) {
        const on = i % sub === 0;
        base.append(s('line', { class: on ? 'gbeat' : 'g16', x1: x(i / sub), x2: x(i / sub), y1: on ? 18 : 30, y2: on ? 78 : 66 }));
      }
      if (bar.sub) for (let i = 0; i < beats * sub; i++) { if (bar.count || i % sub === 0) base.append(s('text', { class: 'gcount' + (i % sub ? '' : ' on'), x: x(i / sub), y: H - 4 }, String(bar.count ? i + 1 : i / sub + 1))); }
      else for (let b = 0; b < beats; b++) (sub === 4 ? ['', 'e', '&', 'a'] : ['', '&']).forEach((l, k) => base.append(s('text', { class: 'gcount', x: x(b + k / sub), y: H - 4 }, k ? l : String(b + 1))));
      bar.click.forEach(c => marks.append(s('path', { class: 'gclick' + (c.hi ? ' hi' : ''), d: `M${x(c.pos) - 6} 6 L${x(c.pos) + 6} 6 L${x(c.pos)} 15 Z` })));
      if (bar.cue) marks.append(s('rect', { class: 'dz-cue', x: x(bar.cue.at) - 5, y: 2, width: 10, height: 10, rx: 2, transform: `rotate(45 ${x(bar.cue.at)} 7)` }));
      // the app's own line, on top, when it is not yours (a canon, a rhythm to hear before you play it)
      const near = (a, p) => a.some(q => Math.abs(q - p) < 1e-6);
      const own = (bar.app || bar.guide).filter(p => !near(bar.part, p) && !(two && bar.left && near(bar.left, p)));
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

/* The exercise page. o: { setStop(fn) so the gym can stop it, TwoPads, mix: { opts(), el, only(change) } for an exercise
   you build yourself (its choices, their card, and a button after a test for the change that went worst) } */
export function dalcrozeView(holder, ex, ctx, o) {
  holder.innerHTML = '';
  let bpm = (E.state.settings.gymBpm || {})[ex.id] || ex.bpm[0], running = null, run = Math.floor(Math.random() * 1000), stopFn = null;
  const stop = () => { if (stopFn) stopFn(); stopFn = null; ctx.setActive(false); };
  o.setStop(stop);
  const mix = o.mix || null;
  const card = h('div', { class: 'card gym-card' });
  const bpmLbl = h('b', { class: 'mono' }); tempoText(bpmLbl, bpm);
  const label = h('div', { class: 'prompt gym-label', 'aria-live': 'polite', text: 'Press Practise: a bar of count-in, then go.' });
  const status = h('div', { class: 'phase', role: 'status' });
  const tl = Timeline();
  const stats = h('div', { class: 'gym-stats small mono' }), note = h('div', { class: 'small gym-note', role: 'status' });
  const practiceBtn = h('button', { class: 'btn primary' }, '▶ Practise');
  const testBtn = h('button', { class: 'btn brass' }, 'Test');
  const padHolder = h('div', { class: 'pad-live' }), result = h('div', { class: 'stack' });
  let ctl = {};
  const mkOpts = () => { const o = E.state.settings.dzHands || {}; return Object.assign({ every: HANDS_EVERY.includes(o.every) ? o.every : 4, ctl }, mix ? mix.opts() : {}, { two: twoOn() }); };
  const asked = h('span', { class: 'small muted', 'aria-live': 'polite' });
  const ask = (key, text) => () => { if (running !== 'practice') return; ctl[key] = true; asked.textContent = text; };
  const ctlBtns = ex.rhythmCtl ? h('span', { class: 'row', hidden: true },
    h('button', { class: 'btn small', onclick: ask('again', 'Next bar: listen again') }, '↻ Hear it again'),
    h('button', { class: 'btn small', onclick: ask('fresh', 'Next bar: a new rhythm') }, '✦ New rhythm now'), asked) : '';
  const setBpm = v => { bpm = Math.max(30, Math.min(220, Math.round(v))); tempoText(bpmLbl, bpm); const m = Object.assign({}, E.state.settings.gymBpm || {}); m[ex.id] = bpm; E.setSetting('gymBpm', m); };
  const growOn = () => E.state.settings.gymGrow !== false;
  const twoOn = () => ex.hands === 'need' || (ex.hands === 'may' && !!E.state.settings.gymHands);
  const labels = ex.handLabels || { l: 'left hand', r: 'right hand' };
  const sign = mix ? 'The diamond is the bell before a change.' : 'The diamond is the sign (“hop!”).';
  const howTxt = () => (twoOn()
    ? 'Top row: your right hand (' + labels.r + '); bottom row: your left hand (' + labels.l + '). Filled: the app plays it with you. Hollow: on your own. Lines are your taps, green when on time. ' + sign
    : 'Filled circles: the app plays it with you. Hollow: on your own. ' + (mix ? 'Triangles: the click. ' : '') + 'Small dots on top: the app’s line, not yours. Lines are your notes, green when on time. ' + sign + ' Tap the pad or the space bar, or switch on the mic and play.');
  const how = h('p', { class: 'small muted', text: howTxt() });
  const say = h('div', { class: 'gym-say', hidden: true });
  const saying = bar => { say.hidden = !(bar && bar.say); say.replaceChildren(...(bar && bar.say ? bar.say.map(w => h(w.on ? 'b' : 'span', { text: w.t + ' ' })) : [])); };
  const handsBox = ex.hands === 'may' ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: twoOn() ? true : null, onchange: e => {
    E.setSetting('gymHands', e.target.checked); how.textContent = howTxt();
    if (running) go(running);
  } }), 'Two hands: left taps ' + labels.l + ', right ' + labels.r) : '';
  card.append(label, tl.el, mix ? say : '', status, stats, note,
    ctlBtns || '', padHolder, result, handsBox,
    ex.rhythmCtl ? rhythmRow() : '');
  holder.append(stage({ play: card, read: [h('p', { class: 'small', text: ex.desc }), how], side: [mix ? mix.el : null, h('div', { class: 'card stack' }, h('h3', { text: 'Tempo' }), h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: growOn() ? true : null, onchange: e => E.setSetting('gymGrow', e.target.checked) }), 'Raise the tempo as I get it'), h('p', { class: 'small muted', text: 'What you play on your own while practising counts, eight ' + (mix ? 'rounds' : 'bars') + ' at a time.' }))].filter(Boolean) }));
  ctx.dock({ play: practiceBtn, extra: [testBtn], tempo: { label: bpmLbl, unit: '', nudge: d => setBpm(bpm + d) }, focus: label });
  const preview = () => { const b = ex.make(run, mkOpts())(0); tl.draw(b, { two: twoOn(), hide: ex.hide }); if (mix) { label.textContent = b.label; saying(b); } };
  preview();
  // a choice changed: a run in progress starts over with it
  if (mix) mix.changed = () => { if (running) go(running); else preview(); };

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
    stop(); result.innerHTML = ''; note.textContent = ''; A.ensure(); run++;
    ctl = {};
    const T = mode === 'test' && ex.test ? ex.test(mkOpts()) : { bars: ex.testBars, opts: mkOpts() };
    if (mix) { ctl.miss = {}; ctl.back = {}; T.opts.ctl = mode === 'test' ? {} : ctl; }
    const two = twoOn(), barFn = ex.make(run, T.opts), B = Beats(barFn, () => bpm);
    // the window from a copy of the run, so looking ahead doesn't make bars before Hear it again can change them
    const w = windowFor(ex.make(run, Object.assign(mkOpts(), { ctl: {} })), bpm, two);
    const total = mode === 'test' ? B.count(T.bars) : 0;
    const lat = tapLag(E.state.settings), unit = mix ? 'round' : 'bar';
    let shift = 0; // the steady delay learned as you play
    const landed = [];
    const expected = [], taps = [], tapsBy = { l: [], r: [] };
    let cur = null, beatHeard = 0, rafId = 0;
    const onTap = (hand, ev) => {
      const t = tapTime(ev, lat);
      taps.push(t);
      if (hand) tapsBy[hand].push(t);
      if (!cur) return;
      const ok = expected.some(e => (!hand || e.hand === hand) && Math.abs(e.t + shift - t) <= (e.w || w));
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
        if (mix && x.k >= 0 && feel16On() && x.bar.help === 2) for (let q = 0; q < bar.sub; q++) A.hit('hat', t + q * d / bar.sub, q ? 0.09 : 0.14);
        const own = mix && x.k >= 0 ? { r: windowOf(bar.part, bar.beats, d), l: windowOf(bar.left, bar.beats, d) } : null;
        beatNotes(x, two).forEach(e => expected.push(Object.assign({ t: t + e.off, bar: x.k, beatSecs: d, w: own ? own[e.hand] : undefined }, e)));
      },
      onVisual: i => {
        const x = B.beat(i);
        cur = x; beatHeard = A.heard();
        if (x.j === 0) {
          tl.draw(x.bar, { two, hide: ex.hide });
          const hd = x.bar.hands || (x.k < 0 && barFn(0).hands);
          if (two && pad.pads && hd) { pad.pads.l.textContent = 'Left: ' + hd.l; pad.pads.r.textContent = 'Right: ' + hd.r; }
          if (mix && x.k > 0) review(x.k - 1);
          label.textContent = x.bar.label; label.classList.remove('cue');
          if (mix) saying(x.k < 0 ? barFn(0) : x.bar);
          if (ex.rhythmCtl && x.bar.app) asked.textContent = '';
          status.textContent = x.k < 0 ? 'Count-in' : (mode === 'test' ? 'Test · ' + unit + ' ' + (x.k + 1) + ' of ' + T.bars : unit[0].toUpperCase() + unit.slice(1) + ' ' + (x.k + 1) + (mix ? ' · ' + ['only beat 1', 'the beat only', 'with the guide'][x.bar.help] : '')) + (ex.id.startsWith('dz-follow') ? ' · ♩ = ' + Math.round(60 / x.dur) : '');
          status.className = 'phase' + (x.k >= 0 && !x.bar.guide.length ? ' ghost' : '');
          if (mode !== 'test') { liveStats(); if (x.k >= 9 && (x.k - 1) % 8 === 0) counts(x.k - 9, x.k - 2); }
        }
        if (x.bar.cue && Math.floor(x.bar.cue.at) === x.j) { label.textContent = x.bar.cue.text; label.classList.add('cue'); }
      },
      onEnd: () => finish()
    });
    // each hand's notes with the taps for them, the steady delay taken off
    const judged = list => (two ? ['r', 'l'] : ['r']).map(hd => {
      const exp = list.filter(e => e.hand === hd), tp = two ? tapsBy[hd] : taps, off = steadyDelay(exp, tp);
      return { hd, exp, off, taps: off ? tp.map(t => t - off) : tp };
    });
    // a round that came in on a change: did it land? A miss brings help back and, shuffled, that change more often
    function review(k) {
      const bar = barFn(k);
      if (!bar.change || landed.some(q => q.k === k)) return;
      const errs = [].concat(...(two ? ['r', 'l'] : ['r']).map(hd => scoreTaps(expected.filter(e => e.k === k && e.hand === hd), (two ? tapsBy[hd] : taps).map(t => t - shift), w).errs));
      const got = landings(errs, barFn)[0];
      if (!got) return;
      landed.push(got);
      if (!ctl.miss) return;
      ctl.miss[got.change] = Math.max(0, (ctl.miss[got.change] || 0) + (got.ok ? -1 : 1));
      ctl.back[bar.key] = Math.max(0, Math.min(2, (ctl.back[bar.key] || 0) + (got.ok ? -1 : 1)));
    }
    // practising counts: the notes you had to yourself in the last eight bars (the one before this is still coming in)
    function counts(from, to) {
      const list = expected.filter(e => e.ghost && e.k >= from && e.k <= to); if (list.length < 8) return;
      const J = judged(list), t0 = list[0].t - 0.2, t1 = list[list.length - 1].t + 0.2;
      if (taps.filter(t => t > t0 && t < t1).length < list.length * 0.3) return; // not playing just now
      const score = J.map(q => { const r = scoreTaps(q.exp, q.taps.filter(t => t > t0 && t < t1), w); return mix ? withShape(r, 60 / bpm).score : r.score; }).reduce((a, b) => a + b, 0) / J.length, was = bpm;
      E.record('tuplets', ex.id, score >= 0.7, { score });
      if (hooks.signal) hooks.signal('gym:' + ex.id, { score });
      ctx.tick(1);
      if (growOn()) { const v = grow(bpm, score, ex.bpm); if (v !== bpm) setBpm(v); }
      note.textContent = 'On your own: ' + Math.round(score * 100) + '%' + (bpm > was ? '. Up to ' + bpm + ' bpm.' : bpm < was ? '. Down to ' + bpm + ' bpm for now.' : '.');
    }
    function liveStats() {
      const now = A.heard(), recent = expected.filter(e => e.t > now - 6 * 4 * 60 / bpm && e.t < now - 0.1);
      if (!recent.length) { stats.textContent = ''; return; }
      const J = judged(recent);
      shift = J[0].off || (J[1] && J[1].off) || 0;
      const tail = landed.length ? ' · changes landed ' + landed.filter(q => q.ok).length + '/' + landed.length : '';
      if (two) {
        const pct = hd => Math.round((q => scoreTaps(q.exp, q.taps, w))(J.find(q => q.hd === hd)).hitRate * 100) + '%';
        stats.textContent = 'Last ' + unit + 's on time: left ' + pct('l') + ' · right ' + pct('r') + tail;
        return;
      }
      const r = scoreTaps(J[0].exp, J[0].taps, w), sw = mix ? { of: 0 } : switchesCaught(r.errs);
      stats.textContent = 'Last ' + unit + 's: ' + Math.round(r.hitRate * 100) + '% on time · ±' + Math.round(r.meanAbs * 1000) + ' ms' + (sw.of ? ' · changes caught ' + sw.caught + '/' + sw.of : tail);
    }
    const tick = () => { if (cur) tl.head(cur.j + (A.heard() - beatHeard) / cur.dur); rafId = requestAnimationFrame(tick); };
    loop.start(); rafId = requestAnimationFrame(tick); ctx.setActive(true);
    running = mode;
    practiceBtn.textContent = '■ Stop'; // in a test too: the dock keeps the screen on and Escape stops while its button says so
    testBtn.disabled = mode === 'test';
    if (ctlBtns) ctlBtns.hidden = mode !== 'practice';
    stopFn = () => { if (ctlBtns) { ctlBtns.hidden = true; asked.textContent = ''; } loop.stop(); cancelAnimationFrame(rafId); pad.cleanup(); padHolder.innerHTML = ''; running = null; practiceBtn.textContent = '▶ Practise'; testBtn.disabled = false; };

    function finish() {
      if (mode !== 'test') return;
      const J = judged(expected.filter(e => e.k >= 0)), sc = (list, tp) => (mix ? withShape(scoreTaps(list, tp, w), 60 / bpm) : scoreTaps(list, tp, w));
      const by = hd => { const q = J.find(z => z.hd === hd); return { off: q.off, res: sc(q.exp, q.taps), alone: scoreTaps(q.exp.filter(e => e.ghost), q.taps, w) }; };
      const R = by('r'), L = two ? by('l') : null;
      const all = R.res.errs.concat(L ? L.res.errs : []), play = L ? (L.res.score + R.res.score) / 2 : R.res.score;
      const lands = mix ? landings(all, barFn) : [], worst = hardest(lands), only = worst && mix.only(worst.change);
      const sw = mix ? { caught: lands.filter(q => q.ok).length, of: lands.length } : switchesCaught(all);
      // going back and forth is the point of a switch, so the changes are a third of its score
      const score = mix && sw.of ? (play * 2 + sw.caught / sw.of) / 3 : play, ok = score >= 0.7;
      E.record('tuplets', ex.id, ok, { score });
      if (hooks.signal) hooks.signal('gym:' + ex.id, { score });
      ctx.tick(1);
      stop();
      const line = (name, x) => h('span', { class: 'small', text: name + Math.round(x.res.hitRate * 100) + '% on time (' + Math.round(x.alone.hitRate * 100) + '% on your own) · ±' + Math.round(x.res.sd * 1000) + ' ms. ' + (x.res.hitRate ? describeOffset(x.res.mean * 1000) : '') + (x.res.extra ? ' ' + x.res.extra + ' extra notes.' : '') });
      result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
        h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(score * 100) + '%' }), h('span', { class: 'mono small', text: sw.of ? 'Changes ' + (mix ? 'landed ' : 'caught ') + sw.caught + ' of ' + sw.of : L ? 'Left ' + Math.round(L.res.score * 100) + '% · right ' + Math.round(R.res.score * 100) + '%' : '' })),
        L ? line('Right hand (' + labels.r + '): ', R) : line('', R), L ? line('Left hand (' + labels.l + '): ', L) : '',
        R.res.sixteenths || (L && L.res.sixteenths) ? h('span', { class: 'small', text: 'Some of it came out as sixteenths, not as the polyrhythm: slow down and count the small notes on the grid.' }) : '',
        delayText(R.off || (L ? L.off : 0)) ? h('span', { class: 'small muted', text: delayText(R.off || L.off) }) : '',
        sw.of ? h('span', { class: 'small muted', text: mix ? 'A change lands when its whole first round is on time (one slip is fine in a round of five notes or more). Changes are a third of the score.' : 'A change is caught when every note of its first beat is on time.' }) : '',
        worst ? h('span', { class: 'small', text: 'Hardest change: ' + worst.change + ', missed ' + worst.missed + ' of ' + worst.of + '.' }) : ''),
      only ? h('div', { class: 'row' }, h('button', { class: 'btn small brass', onclick: only }, 'Practise ' + worst.change)) : '',
      OffsetChart(all, Math.max(w, ...all.map(q => q.e.w || 0))),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => go('test') }, 'Try again'),
        ok && score >= 0.85 ? h('button', { class: 'btn small brass', onclick: () => { setBpm(bpm + 4); go('test'); } }, '+4 bpm and again') : ''));
    }
  }
  practiceBtn.onclick = () => (running ? stop() : go('practice'));
  testBtn.onclick = () => go('test');
}
