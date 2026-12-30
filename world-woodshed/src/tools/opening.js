/* World Woodshed — Opening Night: sight-reading as a live show, built on the first rule of reading: never stop.
   The music scrolls at tempo and never waits for you, a new four-bar line coming in under the one you read so
   you can look ahead. Wrong notes cost almost nothing; stopping costs a lot (rules in src/games.js). It climbs
   one step of its own ladder every 8 bars (src/content/openingsteps.js: switches for Sight-reading's writer), from
   the step you pick, at one steady tempo: the show never changes speed under you. With the mic it hears pitch (any octave); without it, taps
   score the rhythm. Each line counts in Sight-reading, as show:<step>. */
import A from '../audio.js';
import E from '../engine.js';
import { tapLag } from '../phones.js';
import Lib from '../readlib.js';
import { h, tool } from '../ui/core.js';
import { listenAlong } from '../ui/readmic.js';
import { MicToggle } from '../ui/mic.js';
import { TapPad, tapTime } from './rhythm.js';
import { renderStaff, parseTime } from '../notation.js';
import { attacks, eventStarts, barLength } from '../content/reading.js';
import { SHOW_STEPS, startStep } from '../content/openingsteps.js';
import { groupsOf } from '../content/readfigures.js';
import { Writer } from '../content/readgen.js';
import { strings } from '../ui/readboard.js';
import { SHOW_STEP_BARS, delayTracker, barSilent, barKept, crowdAfter, curtain, showNotePoints } from '../games.js';
import { Leaderboard, endCard, HowTo, startInDock } from '../ui/games.js';
import './games.css';

const nextStep = n => Math.min(SHOW_STEPS.length - 1, n + 1);
const saved = () => startStep(E.state.settings.showStep, (E.state.skills.reading || {}).top);
/* a bar's clicks, in quarters from its start: the quarter (the dotted quarter in 6/8), each group's first in 7/8 */
function clicksOf(piece) {
  const ts = parseTime(piece.time), out = [];
  if (ts.den === 8 && !ts.compound) { let q = 0; (piece.grp ? piece.grp.split('+').map(Number) : groupsOf(piece.time)).forEach(g => { out.push(q); q += g / 2; }); return out; }
  for (let q = 0; q < ts.barQ - 1e-6; q += ts.compound ? 1.5 : 1) out.push(q);
  return out;
}

tool('opening', {
  tab: 'play', skill: 'reading', game: 'opening', title: 'Opening Night', eyebrow: 'Game · Sight-reading',
  desc: 'Sight-read a live show: the music never waits. Wrong notes cost almost nothing; stopping costs a lot. Keep going and the crowd stays with you.',
  render(body, ctx) {
    const holder = h('div', { class: 'stack' }); body.append(holder);
    let stopRun = null;
    const detail = e => (e.step ? 'Step ' + e.step : 'Level ' + e.level) +  ' · ' + e.bars + ' bars · best run ' + e.streak + (e.mic ? '' : ' · tapped');

    function menu(mark) {
      if (stopRun) stopRun();
      holder.innerHTML = '';
      const pick = h('select', { 'aria-label': 'Start at', onchange: () => E.setSetting('showStep', +pick.value) }, SHOW_STEPS.map((s, i) => h('option', { value: i, selected: i === saved() ? true : null, text: (i + 1) + '. ' + s.name })));
      holder.append(h('div', { class: 'card' },
        HowTo({ game: 'opening',
          goal: 'Sight-read a live show. The music never waits for you, so whatever happens, keep playing.',
          steps: ['After a bar of count-in the click keeps time. Read the line on top and play it; the next line is already showing underneath, so read ahead.',
            'Play on the guitar with the mic on (Score my pitch, on the next screen) to be scored on the notes, or tap the rhythm on the pad or the space bar.',
            'A wrong note costs almost nothing. Stopping costs a lot: the crowd meter drops a third for every bar you leave silent.',
            'Slipped? Come straight back in on the next bar\'s first note and that bar scores double.',
            'You start on the step you pick, at a tempo that stays steady all night, and the lines move up a step every ' + SHOW_STEP_BARS + ' bars, ' + SHOW_STEPS.length + ' steps in all.'],
          scoring: ['10 points for each note played in time, 10 more when the mic hears the right pitch (5 more when tapped).', 'The crowd meter fills a little for each note played and empties a little for each note missed.', 'Your run counts the bars in a row where you played most of the notes.'],
          ends: 'when the crowd meter is empty or two bars in a row go silent: the curtain comes down.' }),
        h('label', { class: 'stack small' }, 'Start at', pick), startInDock(ctx, '▶ Curtain up', () => play())),
      Leaderboard('opening', { mark, detail }));
    }

    function play() {
      ctx.dock({ live: true });
      if (stopRun) stopRun();
      holder.innerHTML = ''; A.ensure(); A.fresh();
      let L = saved();
      const bpm = SHOW_STEPS[L].bpm, qd = 60 / bpm, writers = new Map();
      const lat = tapLag(E.state.settings);
      let crowd = 100, silentRun = 0, score = 0, streak = 0, bestStreak = 0, barsDone = 0, over = false, ended = false, slipped = false, usedMic = false;
      const lines = []; // { piece, L, q0 (start, quarters from t0), len, ats, bars: [{ q0, len, notes: [exp] }] }
      const exp = [];   // every expected note: { t, a, line, bar, hit, pitch }
      const delay = delayTracker(0.15); // your screen's or mic's own steady delay, taken off before judging (src/games.js)
      let t0 = 0, sched = null, raf = 0, clickQ = 0, staffNow = null, shown = -1;

      const hud = h('div', { class: 'tw-hud mono' });
      const crowdBar = h('div', { class: 'on-crowd', 'aria-hidden': 'true' }, h('span'));
      const status = h('div', { class: 'prompt on-status', role: 'status' }, 'Count-in…');
      const nowBox = h('div', { class: 'on-staff now' }), nextBox = h('div', { class: 'on-staff next' });
      const stopBtn = h('button', { class: 'btn small' }, '■ Stop');
      const padHolder = h('div');
      let ear = null; // the mic following the lines (src/ui/readmic.js)
      const mic = MicToggle({ label: 'Score my pitch (mic)', onLabel: 'Listening: play what you read', hint: 'Headphones keep the click out of the mic. Any octave counts.',
        onOn: () => { usedMic = true; ear = listenAlong(played); }, onOff: () => { if (ear) ear.stop(); ear = null; } });
      holder.append(h('div', { class: 'card ud-card' }, h('div', { class: 'spread' }, h('b', { class: 'on-level' }), stopBtn), hud, crowdBar, status, nowBox, nextBox, mic.el, padHolder));
      const pad = TapPad(ev => heard(tapTime(ev, lat)), 'Tap the rhythm (or space bar)', {});
      padHolder.append(pad.el);
      const drawHud = () => {
        hud.textContent = score.toLocaleString() + ' pts · ' + barsDone + ' bars · run ' + streak + ' · ' + bpm + ' bpm';
        crowdBar.firstChild.style.width = crowd + '%'; crowdBar.classList.toggle('low', crowd < 40);
        const now = shown >= 0 && lines[shown] ? lines[shown].L : L;
        holder.querySelector('.on-level').textContent = 'Step ' + (now + 1) + ': ' + SHOW_STEPS[now].name;
      };

      // the next four-bar line, on the current step, straight after the last
      function addLine() {
        if (!writers.has(L)) writers.set(L, new Writer(SHOW_STEPS[L].cfg, { open: strings() }));
        const W = writers.get(L);
        const piece = Lib.fresh('m', () => W.next()); // never a line already seen
        const prev = lines[lines.length - 1], q0 = prev ? prev.q0 + prev.len : 0;
        const bars = piece.bars.map((b, k) => ({ len: barLength(piece, k), notes: [] }));
        let acc = 0; bars.forEach(b => { b.q0 = q0 + acc; acc += b.len; });
        const line = { piece, L, q0, len: acc, ats: attacks(piece), bars, idx: lines.length };
        const barOf = new Map(eventStarts(piece).map(e => [e.i, e.bar]));
        line.ats.forEach(a => { const e = { t: t0 + (q0 + a.q) * qd, a, line, bar: bars[barOf.get(a.i)], hit: false, pitch: undefined }; e.bar.notes.push(e); exp.push(e); });
        lines.push(line);
        return line;
      }
      const draw = (box, line) => { box.innerHTML = ''; if (!line) return null; const st = renderStaff({ bars: line.piece.bars, key: line.piece.key, time: line.piece.time, grp: line.piece.grp, width: Math.max(220, (box.clientWidth || 320) - 4), barsPerLine: 4, label: 'Four bars to read' }); box.append(st.el); return st; };
      function show(i) {
        if (i === shown) return; shown = i;
        while (lines.length < i + 2) addLine();
        staffNow = draw(nowBox, lines[i]); draw(nextBox, lines[i + 1]);
        if (i > 0 && lines[i].L !== lines[i - 1].L) status.textContent = 'Step up: ' + SHOW_STEPS[lines[i].L].name + '!';
        else if (lines[i + 1].L !== lines[i].L) status.textContent = 'Next line: step ' + (lines[i + 1].L + 1) + ', ' + SHOW_STEPS[lines[i + 1].L].name + '.';
        drawHud();
      }

      // what the mic made of a written note: right, another note in its place, or nothing
      function played(v) {
        const e = exp[v.id];
        if (over || !e || (e.hit && e.pitch !== false) || (!v.right && v.d === null) || (e.hit && !v.right)) return;
        e.hit = true; e.pitch = v.right;
        if (staffNow && e.line.idx === shown) staffNow.mark(e.a.i, v.right ? 'good' : 'bad');
      }
      function heard(raw) {
        if (over) return;
        const t = raw - delay.get();
        let best = null, bd = Infinity;
        for (let x = exp.length - 1; x >= 0; x--) { const e = exp[x]; if (e.hit) continue; const d = Math.abs(t - e.t); if (d < bd) { bd = d; best = e; } if (e.t < t - 1) break; }
        if (!best) return;
        const gap = Math.min(...best.line.ats.map(a => Math.abs(a.q - best.a.q)).filter(x => x > 1e-6), 2) * qd;
        if (bd > Math.max(0.08, Math.min(0.16, gap * 0.5))) return;
        best.hit = true; delay.add(raw - best.t);
        best.pitch = null; // tapped: the rhythm alone
        if (staffNow && best.line.idx === shown) staffNow.mark(best.a.i, 'good');
      }
      // a bar is judged once its time and the window after it have passed
      function judgeBar(line, b) {
        const st = { notes: b.notes.length, played: b.notes.filter(e => e.hit).length, right: b.notes.filter(e => e.hit && e.pitch !== false).length };
        let pts = b.notes.reduce((s, e) => s + showNotePoints(e.hit, e.pitch), 0);
        const back = slipped && b.notes.length && b.notes[0].hit;
        if (back) pts *= 2;
        score += pts; barsDone++;
        crowd = crowdAfter(crowd, st);
        silentRun = barSilent(st) ? silentRun + 1 : 0;
        if (barKept(st)) { streak++; bestStreak = Math.max(bestStreak, streak); } else streak = 0;
        slipped = st.notes > 0 && st.played < st.notes;
        b.notes.forEach(e => { if (!e.hit && staffNow && line.idx === shown) staffNow.mark(e.a.i, 'bad'); });
        status.textContent = barSilent(st) ? (silentRun >= 2 ? 'Silence…' : 'Don\'t stop! Come back in on the next note.') : back ? 'Back in! Double points.' : st.right === st.notes && st.notes ? 'Beautiful.' : st.played === st.notes ? 'Kept going. That\'s the way.' : 'Keep going!';
        if (curtain(crowd, silentRun)) { over = true; status.textContent = 'The curtain comes down.'; setTimeout(end, 1500); }
        drawHud();
      }
      function lineDone(line) {
        const n = line.ats.length; if (!n) return;
        const sc = line.bars.reduce((s, b) => s + b.notes.reduce((x, e) => x + (e.hit ? (usedMic ? (e.pitch ? 1 : 0.4) : 1) : 0), 0), 0) / n;
        E.record('reading', 'show:' + (line.L + 1), sc >= 0.75, { score: sc });
        ctx.tick(1);
      }

      function begin() {
        const first = addLine(); // made before t0 is known: fix its times below
        const ts = parseTime(first.piece.time);
        t0 = A.now() + 0.4 + ts.barQ * qd; // one bar of count-in
        exp.forEach(e => { e.t = t0 + (e.line.q0 + e.a.q) * qd; });
        // the count-in: the first line's beats
        clicksOf(first.piece).forEach((c, b) => A.hit(b === 0 ? 'clickHi' : 'click', t0 - (ts.barQ - c) * qd, 0.9));
        show(0);
        let judgedTo = { line: 0, bar: 0 }, asked = 0;
        sched = setInterval(() => {
          if (over) return;
          const now = A.now();
          // the notes coming up, for the mic to listen for
          for (; asked < exp.length && exp[asked].t < now + 0.3; asked++) if (ear) { const e = exp[asked]; ear.expect({ id: asked, t: e.t, want: [e.a.midi - 12] }); }
          // the click, bar by bar along the lines, a little ahead
          while (true) {
            const line = lines.find(l => clickQ >= l.q0 - 1e-6 && clickQ < l.q0 + l.len - 1e-6) || (addLine(), null);
            if (!line) continue;
            const t = t0 + clickQ * qd;
            if (t > now + 0.25) break;
            const b = line.bars.find(x => clickQ >= x.q0 - 1e-6 && clickQ < x.q0 + x.len - 1e-6), at = clickQ - b.q0;
            if (t > now - 0.1) A.hit(Math.abs(clickQ - b.q0) < 1e-6 ? 'clickHi' : 'click', t, 0.75);
            const later = clicksOf(line.piece).find(c => c > at + 1e-6);
            clickQ = b.q0 + (later === undefined ? b.len : later);
            if (lines.length < line.idx + 3) addLine();
          }
          // bars whose time is up
          const heardNow = A.heard();
          while (true) {
            const line = lines[judgedTo.line]; if (!line) break;
            const b = line.bars[judgedTo.bar];
            if (heardNow < t0 + (b.q0 + b.len) * qd + (ear ? 0.6 : 0.16)) break; // the mic needs the sound after a note to be sure of it
            judgeBar(line, b);
            judgedTo.bar++;
            if (judgedTo.bar >= line.bars.length) {
              lineDone(line); judgedTo = { line: judgedTo.line + 1, bar: 0 };
              // a new step every SHOW_STEP_BARS bars: the lines not yet made come on the next one
              if (barsDone % SHOW_STEP_BARS === 0) L = nextStep(L);
            }
            if (over) return;
          }
        }, 40);
        const frame = () => {
          if (over) return;
          const q = (A.heard() - t0) / qd;
          const i = lines.findIndex(l => q < l.q0 + l.len);
          if (i >= 0 && q >= 0) {
            show(i);
            const line = lines[i];
            const a = line.ats.filter(x => line.q0 + x.q <= q + 0.02).pop();
            if (staffNow) staffNow.cursor(a ? a.i : null);
          }
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      }
      function cleanup() { over = true; clearInterval(sched); cancelAnimationFrame(raf); pad.cleanup(); mic.cleanup(); A.fresh(); ctx.setActive(false); stopRun = null; }
      function end() {
        if (ended || !holder.isConnected) return;
        ended = true; cleanup();
        const t = Date.now(), rank = score > 0 ? E.addGameScore('opening', { s: score, t, step: L + 1, bars: barsDone, streak: bestStreak, mic: usedMic }) : 0;
        holder.innerHTML = '';
        holder.append(endCard({ title: 'Opening Night', score, rank, again: () => play(),
          lines: [barsDone + ' bars read, up to step ' + (L + 1) + ' of ' + SHOW_STEPS.length + '. Your longest run without stopping: ' + bestStreak + ' bars.', usedMic ? 'Every line counted in your Sight-reading progress.' : 'Tapped, so rhythm only. Switch on the mic next time to be scored on the notes too.'],
          extra: h('button', { class: 'btn', onclick: () => menu(t) }, 'High scores') }),
        Leaderboard('opening', { mark: t, detail }));
      }
      stopBtn.onclick = () => end();
      stopRun = () => { if (!ended) { ended = true; cleanup(); } }; // also in the moment between the curtain and the end card
      drawHud(); ctx.setActive(true);
      begin();
    }
    menu();
    return () => { if (stopRun) stopRun(); };
  }
});
