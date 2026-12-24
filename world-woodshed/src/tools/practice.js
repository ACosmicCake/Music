import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { pick } from '../ui/lines.js';
import { closeLayers } from '../ui/mini.js';
import { h, s, toast, tool, openTool, Fretboard, positionsOfPc, hooks, isMini } from '../ui/core.js';
import { degreeLabel, diatonicChords, spell, keyPrefersFlats, prettySym, flatName, QUAL } from '../theory.js';
import { PATTERNS, DRILLS, warmScales } from '../routines.js';
import { guitarMidis, progressionMidis } from '../voicings.js';
import Mic from '../listen.js';
import { MicToggle, TimingMeter, noteLabel } from '../ui/mic.js';
import { keepAwake } from '../native.js';
import { PRESETS, systemOf, stepCents, stepName, nearestStep, openOf, defaultOpen, stdText, tuningsFor } from '../xen.js';
import { a4Of, A4_MIN, A4_MAX, IN_TUNE, HOLD_MS, freqToMidi, at440, nearestNote, pickString, advice, centsText, needleAngle, Steady } from '../tuner.js';
import St from '../stats.js';
import { fmtMin } from '../routines.js';
import { statsPage } from '../ui/stats.js';
import { resolveScale, listOwn } from '../scalelib.js';
import { loadScaleLib, drawWhenLoaded } from '../content/lazy.js';
import { ARP_ORDER, arpOf, toneLabel, windowNotes, arpPositions, PROGRESSIONS, progOf, progChords, bestPosition } from '../arpeggios.js';
import { stage } from '../ui/layout.js';

/* ======================================================
   PRACTICE TOOLS: scale warm-up, explorer, circle of fifths, tuner, free practice, break
   ====================================================== */

// a scale from D.SCALES, your own (Learn → Scales → My scales) or the scale library once it is loaded
const scaleOf = id => resolveScale(id, D, E.state.myScales) || D.SCALES[0];
const knownScale = id => !!resolveScale(id, D, E.state.myScales);
/* The scale picker's list: the app's scales by level, then your own, then the library scale that is up now */
function withOwn(groups, cur, fretted) {
  const own = listOwn(E.state.myScales).filter(o => !fretted || o.steps.every(Number.isInteger));
  const out = groups.slice();
  if (own.length) out.push({ group: 'My scales', items: own.map(o => ({ value: o.id, text: o.name })) });
  const sc = resolveScale(cur, D, E.state.myScales);
  if (sc && !out.some(g => g.items.some(it => it.value === cur))) out.push({ group: 'From the scale library', items: [{ value: sc.id, text: sc.name }] });
  return out;
}
export function selectEl(id, label, options, value, onchange) {
  const sel = h('select', { id, 'aria-label': label });
  options.forEach(o => {
    if (o.group) { const g = h('optgroup', { label: o.group }); o.items.forEach(it => g.append(h('option', { value: it.value, selected: it.value === value ? true : null, text: it.text }))); sel.append(g); }
    else sel.append(h('option', { value: o.value, selected: o.value === value ? true : null, text: o.text }));
  });
  sel.onchange = () => onchange(sel.value);
  return h('label', { class: 'stack field', for: id }, h('span', { class: 'eyebrow', text: label }), sel);
}
export function keyChips(value, onpick) {
  const wrap = h('div', { class: 'chips keys' });
  D.NOTE_NAMES.forEach((n, i) => wrap.append(h('button', { class: 'chip', 'aria-pressed': i === value ? 'true' : 'false', onclick: () => onpick(i) }, n)));
  return wrap;
}
/* Time on a scale (E.addScaleTime): counted from the wall clock while it runs and put down to the scale and
   key that were up when it was measured, so call flush() right after the scale or key changes. A gap of more
   than two minutes between ticks means the phone slept, and only two minutes of it count. The screen stays on
   while it runs. */
function scaleClock(kind, which, onTick) {
  let since = 0, cur = null, timer = null;
  const who = 'scale-' + kind;
  function flush() {
    if (!since) return;
    const now = Date.now(), sec = Math.min(now - since, 120000) / 1000;
    since = now;
    if (cur) E.addScaleTime(kind, cur.scale, cur.tonic, sec);
    cur = which();
    if (onTick) onTick();
  }
  return {
    start() { if (since) { flush(); return; } since = Date.now(); cur = which(); timer = setInterval(flush, 5000); keepAwake(true, who); },
    stop() { if (!since) return; flush(); since = 0; cur = null; clearInterval(timer); timer = null; keepAwake(false, who); },
    flush
  };
}
const fmtDur = sec => (sec < 60 ? Math.round(sec) + ' s' : fmtMin(sec / 60));
/* "In your head: 12 min in G, 1 h in every key · Played: 30 min in G" for one scale; this tool's kind first,
   the other only once there is some */
function scaleTimeText(kind, scale, tonic, keyName) {
  const k = St.scaleTimeOf(E.state.scaleTime, scale, tonic), all = St.scaleTimeOf(E.state.scaleTime, scale);
  const part = (label, a, b) => label + ': ' + fmtDur(a) + ' in ' + keyName + (b > a ? ', ' + fmtDur(b) + ' in every key' : '');
  const head = part('In your head', k.v, all.v), played = part('Played', k.p, all.p);
  return kind === 'v' ? head + (all.p ? ' · ' + played : '') : played + (all.v ? ' · ' + head : '');
}
function scaleOptions(list) {
  return [1, 2, 3, 4, 5].map(t => ({ group: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'][t - 1], items: list.filter(x => x.tier === t).map(x => ({ value: x.id, text: x.name })) })).filter(g => g.items.length);
}

/* Notes of a scale in one 5-fret position, low to high, no repeated pitches,
   trimmed so they run from the lowest root to the highest root in the position */
export function positionNotes(steps, tonicPc, start) {
  const pcs = steps.map(st => (tonicPc + st) % 12);
  const out = [];
  E.STRINGS.forEach((st, si) => {
    for (let f = start; f <= start + 4 && f <= 12; f++) { // the fretboard shows frets 0–12
      const m = st.midi + f, p = m % 12;
      if (!pcs.includes(p)) continue;
      if (out.length && m <= out[out.length - 1].m) continue;
      out.push({ s: si, f, m, p, deg: steps[pcs.indexOf(p)] });
    }
  });
  const first = out.findIndex(n => n.deg === 0), last = out.map(n => n.deg).lastIndexOf(0);
  return first >= 0 && last > first ? out.slice(first, last + 1) : out;
}
/* Positions up the neck for a key: the root under the first finger on the 6th, 5th or 4th string,
   or under the little finger on the 6th or 5th string (roughly the five CAGED shapes), frets 0–12 */
export function rootPositions(tonicPc) {
  const out = [];
  const [s6, s5, s4] = E.STRINGS.map(x => x.midi);
  [[s6, 1], [s5, 1], [s4, 1], [s6, 4], [s5, 4]].forEach(([open, back]) => {
    const f = ((tonicPc - open) % 12 + 12) % 12;
    [f, f + 12].forEach(ff => { const st = ff - back; if (st >= 0 && st <= 8) out.push(st); });
  });
  if (!out.length) out.push(0);
  return [...new Set(out)].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] >= 2);
}
export function patternSeq(L, pattern) {
  const n = L.length, seq = [];
  if (n < 2) return L.slice();
  switch (pattern) {
    case 'thirds':
      for (let i = 0; i + 2 < n; i++) seq.push(L[i], L[i + 2]);
      for (let i = n - 1; i - 2 >= 0; i--) seq.push(L[i], L[i - 2]);
      break;
    case 'fours':
      for (let i = 0; i + 3 < n; i++) seq.push(L[i], L[i + 1], L[i + 2], L[i + 3]);
      for (let i = n - 1; i - 3 >= 0; i--) seq.push(L[i], L[i - 1], L[i - 2], L[i - 3]);
      break;
    case 'threes':
      for (let i = 0; i + 2 < n; i++) seq.push(L[i], L[i + 1], L[i + 2]);
      for (let i = n - 1; i - 2 >= 0; i--) seq.push(L[i], L[i - 1], L[i - 2]);
      break;
    case 'sixths':
      for (let i = 0; i + 5 < n; i++) seq.push(L[i], L[i + 5]);
      for (let i = n - 1; i - 5 >= 0; i--) seq.push(L[i], L[i - 5]);
      break;
    default:
      for (let i = 0; i < n; i++) seq.push(L[i]);
      for (let i = n - 2; i >= 0; i--) seq.push(L[i]);
  }
  // every pattern starts on the root and lands back on it
  if (seq.length && seq[seq.length - 1] !== L[0] && L[0].deg === 0) seq.push(L[0]);
  return seq.length ? seq : L.slice();
}

tool('scalewarm', {
  tab: 'play', skill: 'technique', title: 'Scale warm-up', eyebrow: 'Warm-up · scales with the click',
  desc: 'One scale, one position, the metronome and a pattern. The fretboard follows along; the tempo climbs as you stay clean.',
  render(body, ctx) {
    // a scale from the scale library (Learn → Scales) needs the library loaded first
    const want = (ctx.params || {}).scale || (E.state.settings.warm || {}).scale;
    if (want && !knownScale(want) && !loadScaleLib.done()) return drawWhenLoaded(loadScaleLib, body, () => warmUp(body, ctx));
    return warmUp(body, ctx);
  }
});
function warmUp(body, ctx) {
  {
    const p = ctx.params || {};
    const saved = E.state.settings.warm || {};
    const st = {
      scale: p.scale || saved.scale || 'major', tonic: p.tonic ?? saved.tonic ?? 7, pattern: p.pattern || saved.pattern || 'updown',
      sub: saved.sub || 2, guide: saved.guide !== false, climb: saved.climb !== false, start: null,
      autoPos: p.autoPos ?? saved.autoPos ?? false, posEvery: saved.posEvery || 2,
      // on a timer: up rampStep bpm every rampMin minutes, with a countdown (replaces the climb by rounds)
      ramp: !!saved.ramp, rampStep: saved.rampStep || 4, rampMin: saved.rampMin || 1
    };
    if (st.ramp) st.climb = false;
    const bpmKey = () => st.scale + ':' + st.pattern;
    const bpms = E.state.settings.warmBpm || {};
    // the smart plan sets the tempo and position itself
    let bpm = p.smart ? p.bpm : p.bpm && !bpms[bpmKey()] ? p.bpm : (bpms[bpmKey()] || p.bpm || 72);
    if (p.smart && Number.isInteger(p.start)) st.start = Math.min(8, Math.max(0, p.start));
    const sig = { clean: 0, notClean: 0 };
    const report = extra => { Object.assign(sig, extra || {}, { bpm }); if (hooks.signal) hooks.signal('warm:' + (scaleOf(st.scale).same || st.scale), sig); };
    let loop = null, seq = [], notes = [], rounds = 0;
    const card = h('div', { class: 'card' }), ctl = h('div', { class: 'card' });
    body.append(stage({ play: card, side: ctl }));
    const now = h('div', { class: 'big-number mono warm-note', text: '—' });
    // the mini layout (ui/mini.js) keeps the note, the one after it and the pattern beside the neck; the rest is behind •••
    const next = h('span', { class: 'mn-only mn-next small muted' }), brief = h('p', { class: 'mn-only mn-brief small muted' });
    const bpmLbl = h('div', { class: 'big-number mono', text: bpm });
    const info = h('p', { class: 'small muted mn-aside', 'data-name': 'About this scale' });
    const timeLbl = h('p', { class: 'small muted scaletime-line mn-aside', 'data-name': 'Time on this scale' });
    const keyName = () => spell(st.tonic, keyPrefersFlats(st.tonic, scaleOf(st.scale).steps[2] === 3));
    const paintTime = () => { timeLbl.textContent = scaleTimeText('p', st.scale, st.tonic, keyName()); };
    // played time on this scale and key, while the click runs
    const clock = scaleClock('p', () => ({ scale: st.scale, tonic: st.tonic }), paintTime);
    const fb = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.2) });
    const playBtn = h('button', { class: 'btn primary' }, '▶ Start');
    const roundLbl = h('span', { class: 'small muted mono' });
    const rampLbl = h('p', { class: 'small mono warm-ramp', hidden: true });
    card.append(
      h('div', { class: 'spread' }, h('div', { class: 'stack', style: { gap: '0' } }, h('span', { class: 'eyebrow', text: 'Now' }), now), next, roundLbl),
      rampLbl, fb.el, brief, info, timeLbl,
      h('div', { class: 'row clean-row' },
        h('button', { class: 'btn brass', onclick: () => { saveBest(); setBpm(bpm + 4); sig.clean++; report(); toast('Clean. Up to ' + bpm + ' bpm'); } }, 'Clean ✓ +4'),
        h('button', { class: 'btn', onclick: () => { setBpm(bpm - 6); sig.notClean++; report(); toast('Back to ' + bpm + ' bpm. Rebuild it clean.'); } }, 'Not clean')));

    // Listening: each note you play is checked against the note due at that moment, and its timing
    const steps = [];            // recent scheduled steps: { t, i }
    let lastStep = null, hits = 0, tries = 0, micNoteOff = null;
    const heardLbl = h('span', { class: 'mono small' });
    const meter = TimingMeter(() => (loop && lastStep ? { start: lastStep.t, step: 60 / bpm / st.sub } : null), { idle: 'Press Start and play along.' });
    const listenBox = h('div', { class: 'stack', hidden: true }, h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Right notes' }), heardLbl), meter.el);
    const paintHeard = last => { heardLbl.textContent = (tries ? hits + ' of ' + tries + ' (' + Math.round(100 * hits / tries) + '%)' : '—') + (last ? ' · last: ' + last : ''); };
    const mic = MicToggle({ label: 'Check my notes and timing', onLabel: 'Listening to you play', hint: 'Headphones help: the mic should hear your guitar, not the click.',
      onOn: () => {
        listenBox.hidden = false; hits = tries = 0; paintHeard(); meter.reset(); meter.start('note');
        micNoteOff = Mic.on('note', ev => {
          if (!loop || !steps.length) return;
          const t = ev.t - Mic.latencyMs() / 1000;
          let near = steps[0];
          steps.forEach(x => { if (Math.abs(x.t - t) < Math.abs(near.t - t)) near = x; });
          if (Math.abs(near.t - t) > 60 / bpm / st.sub * 0.6 || near.m === null) return;
          const want = { m: near.m }, got = Math.round(ev.midi), ok = got === want.m;
          tries++; if (ok) hits++;
          report({ micAcc: hits / tries, micN: tries });
          paintHeard(noteLabel(ev.midi) + (ok ? ' ✓' : ' ✗ (wanted ' + noteLabel(want.m).split(' ')[0] + ')'));
        });
      },
      onOff: () => { listenBox.hidden = true; meter.stop(); if (micNoteOff) micNoteOff(); micNoteOff = null; } });
    card.append(mic.el, listenBox);
    ctx.dock({ play: playBtn, tempo: { label: bpmLbl, nudge: d => setBpm(bpm + d) }, mic, options: ctl, focus: fb.el });

    function persist() { E.setSetting('warm', { scale: st.scale, tonic: st.tonic, pattern: st.pattern, sub: st.sub, guide: st.guide, climb: st.climb, autoPos: st.autoPos, posEvery: st.posEvery, ramp: st.ramp, rampStep: st.rampStep, rampMin: st.rampMin }); follow(); }
    // in a planned session block, the block (its title, rating and what is graded) follows the scale you pick
    function follow() { if (p.smart && hooks.follow) hooks.follow('scalewarm', st.scale, { scale: st.scale, tonic: st.tonic, pattern: st.pattern, start: st.start, bpm }); }
    function setBpm(v) {
      bpm = Math.max(30, Math.min(260, Math.round(v)));
      bpmLbl.textContent = bpm; rampFrom = null;
      const all = Object.assign({}, E.state.settings.warmBpm || {}); all[bpmKey()] = bpm; E.setSetting('warmBpm', all);
      if (loop) { stop(); start(); }
    }
    function saveBest() {
      const best = Object.assign({}, E.state.settings.warmBest || {});
      best[bpmKey()] = Math.max(best[bpmKey()] || 0, bpm); E.setSetting('warmBest', best);
    }
    // the root under the first finger on the 6th string, as it is tuned now (drop D, a capo)
    function defaultStart() { const f = ((st.tonic - E.STRINGS[0].midi) % 12 + 12) % 12; return Math.max(0, f === 0 ? 0 : f - 1); }
    function build() {
      clock.flush();
      const sc = scaleOf(st.scale);
      if (st.start === null) st.start = defaultStart();
      notes = positionNotes(sc.steps, st.tonic, st.start);
      seq = patternSeq(notes, st.pattern);
      const flats = keyPrefersFlats(st.tonic, sc.steps[2] === 3);
      fb.mark(notes.map(n => ({ s: n.s, f: n.f, kind: n.deg === 0 ? 'root' : 'tone', label: degreeLabel(n.deg) })));
      const ps = rootPositions(st.tonic), pi = ps.indexOf(st.start);
      info.textContent = spell(st.tonic, flats) + ' ' + sc.name + ', frets ' + st.start + '–' + (st.start + 4) + (pi >= 0 ? ' (position ' + (pi + 1) + ' of ' + ps.length + ')' : '') + ' · ' + PATTERNS[st.pattern].toLowerCase() + ' · ' + seq.length + ' notes per round, root to root. ' +
        'Gold = root. Play one note per ' + ['', 'beat', 'half beat', 'triplet', 'sixteenth'][st.sub] + '.' + (st.autoPos ? ' The position moves every ' + st.posEvery + ' round' + (st.posEvery > 1 ? 's' : '') + '.' : '') +
        (st.ramp ? ' The tempo goes up ' + st.rampStep + ' bpm every ' + (st.rampMin === 1 ? 'minute' : st.rampMin + ' minutes') + ', on a beat; Stop goes back to where you started.' : '');
      card.dataset.bar = spell(st.tonic, flats) + ' ' + sc.name.toLowerCase() + ', frets ' + st.start + '–' + (st.start + 4);
      brief.textContent = PATTERNS[st.pattern] + ', ' + ['', 'quarters', 'eighths', 'triplets', 'sixteenths'][st.sub];
      const best = (E.state.settings.warmBest || {})[bpmKey()];
      roundLbl.textContent = best ? 'Best clean: ' + best + ' bpm' : '';
      paintTime();
      renderCtl();
    }
    function highlight(i, rs = seq, rn = notes) {
      const n = rs[i]; if (!n) return;
      fb.mark(rn.map(x => ({ s: x.s, f: x.f, kind: x === n ? 'good' : x.deg === 0 ? 'root' : 'tone', label: degreeLabel(x.deg) })));
      const flats = keyPrefersFlats(st.tonic, scaleOf(st.scale).steps[2] === 3), after = rs[(i + 1) % rs.length];
      now.textContent = spell(n.p, flats); next.textContent = 'next ' + spell(after.p, flats);
    }
    let countTimers = [], loops = [], posDir = 1;
    // The timed speed-up: rampAt is the audio time of the next step up, taken on the first beat at or after
    // it; rampFrom is the tempo Start began at, which the Stop button goes back to.
    let rampAt = 0, rampFrom = null, rampTimer = null;
    const rampSecs = () => st.rampMin * 60;
    function paintRamp() {
      if (!st.ramp || !loop) { rampLbl.hidden = true; return; }
      const left = Math.max(0, Math.ceil(rampAt - A.heard()));
      rampLbl.hidden = false;
      if (bpm >= 260) { rampLbl.textContent = 'Top speed: 260 bpm'; rampLbl.classList.remove('soon'); return; }
      const soon = left <= 5;
      rampLbl.classList.toggle('soon', soon);
      rampLbl.textContent = soon ? 'Faster in ' + Math.max(1, left) + '… ' + Math.min(260, bpm + st.rampStep) + ' bpm'
        : '↑ ' + Math.min(260, bpm + st.rampStep) + ' bpm in ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    }
    function startRamp(at) {
      clearInterval(rampTimer); rampTimer = null;
      if (!st.ramp) { rampLbl.hidden = true; return; }
      if (rampFrom === null) rampFrom = bpm;
      rampAt = at + rampSecs();
      rampTimer = setInterval(paintRamp, 250);
      paintRamp();
    }
    function start() {
      A.ensure(); rounds = 0; steps.length = 0; lastStep = null; posDir = 1;
      const beat = 60 / bpm;
      // one bar of count-in, then rounds of the pattern
      const t0 = A.now() + 0.1;
      startRamp(t0 + 4 * beat);
      for (let k = 0; k < 4; k++) {
        A.hit(k === 0 ? 'clickHi' : 'click', t0 + k * beat, 1);
        countTimers.push(setTimeout(() => { now.textContent = (k + 1) + '…'; }, Math.max(0, (t0 + k * beat - A.now() + A.latency()) * 1000)));
      }
      playRound(t0 + 4 * beat);
      clock.start();
      playBtn.textContent = '■ Stop'; ctx.setActive(true);
    }
    // One round of the pattern. Its last step schedules the next round exactly on time, so the tempo
    // and the position can change between rounds without a gap.
    function playRound(at) {
      const rs = seq, rn = notes, len = rs.length, n = Math.ceil(len / st.sub) * st.sub;
      let sd = 60 / bpm / st.sub;
      const round = rounds, label = st.autoPos ? 'frets ' + st.start + '–' + (st.start + 4) : '';
      const bumps = {}; // steps where the timed speed-up came in: the tempo to show when they are heard
      const lp = A.Loop({
        steps: n, maxSteps: n, stepDur: () => sd,
        onStep: (i, t) => {
          // the timer's step up lands on a beat, even in the middle of a round
          if (st.ramp && i % st.sub === 0 && rampAt && t >= rampAt - 0.01) {
            rampAt += rampSecs();
            if (bpm < 260) { bpm = Math.min(260, bpm + st.rampStep); sd = 60 / bpm / st.sub; bumps[i] = bpm; }
          }
          if (i % st.sub === 0) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.8);
          // guide notes would confuse the mic, so they stay off while it listens
          if (i < len && st.guide && !mic.on) A.note(rs[i].m, t, 0.32, 0.25);
          lastStep = { t, i, m: i < len ? rs[i].m : null }; steps.push(lastStep); if (steps.length > 16) steps.shift();
          if (i === n - 1 && loop === lp) nextRound(t + sd);
        },
        onVisual: i => {
          if (i < len) highlight(i, rs, rn);
          if (bumps[i]) { bpmLbl.textContent = bumps[i]; toast('Faster: ' + bumps[i] + ' bpm'); }
          else if (i === 0) bpmLbl.textContent = Math.round(60 / sd / st.sub);
          if (i === 0) { roundLbl.textContent = 'Round ' + (round + 1) + (label ? ' · ' + label : ''); }
        }
      });
      loop = lp; loops.push(lp); if (loops.length > 3) loops.shift();
      lp.start(at);
    }
    function nextRound(at) {
      rounds++;
      if (st.climb && rounds % 2 === 0) bpm = Math.min(260, bpm + 2);
      if (st.autoPos && rounds % st.posEvery === 0) {
        // climb the neck one position at a time, then come back down
        const ps = rootPositions(st.tonic), i = ps.indexOf(st.start);
        if (i < 0) st.start = ps[0];
        else { if (i + posDir < 0 || i + posDir >= ps.length) posDir = -posDir; st.start = ps[Math.max(0, Math.min(ps.length - 1, i + posDir))]; }
        const sc = scaleOf(st.scale);
        notes = positionNotes(sc.steps, st.tonic, st.start);
        seq = patternSeq(notes, st.pattern);
      }
      playRound(at);
    }
    function stop() { clearInterval(rampTimer); rampTimer = null; rampLbl.hidden = true; clock.stop(); countTimers.forEach(clearTimeout); countTimers = []; loops.forEach(l => l.stop()); loops = []; loop = null; playBtn.textContent = '▶ Start'; ctx.setActive(false); now.textContent = '—'; build(); }
    // Stop goes back to the tempo the timed speed-up started from (a tempo you set while it ran starts it over)
    function halt() { stop(); if (rampFrom !== null) { bpm = rampFrom; bpmLbl.textContent = bpm; } rampFrom = null; }
    playBtn.onclick = () => (loop ? halt() : start());

    function renderCtl() {
      ctl.innerHTML = '';
      const restart = () => { st.start = null; persist(); const was = !!loop; if (loop) { loop.stop(); loop = null; } build(); if (was) start(); };
      ctl.append(h('h3', { text: 'Set up' }),
        h('div', { class: 'formgrid' },
          selectEl('warm-scale', 'Scale', withOwn(scaleOptions(warmScales()), st.scale, true), st.scale, v => { st.scale = v; bpm = (E.state.settings.warmBpm || {})[bpmKey()] || bpm; bpmLbl.textContent = bpm; restart(); }),
          selectEl('warm-pattern', 'Pattern', Object.entries(PATTERNS).map(([k, v]) => ({ value: k, text: v })), st.pattern, v => { st.pattern = v; bpm = (E.state.settings.warmBpm || {})[bpmKey()] || bpm; bpmLbl.textContent = bpm; persist(); const was = !!loop; if (loop) { loop.stop(); loop = null; } build(); if (was) start(); }),
          selectEl('warm-sub', 'Notes per beat', [1, 2, 3, 4].map(v => ({ value: String(v), text: ['1 (quarters)', '2 (eighths)', '3 (triplets)', '4 (sixteenths)'][v - 1] })), String(st.sub), v => { st.sub = +v; persist(); if (loop) { stop(); start(); } else build(); }),
          selectEl('warm-pos', 'Position', Array.from({ length: 9 }, (_, i) => ({ value: String(i), text: 'Frets ' + i + '–' + (i + 4) })), String(st.start), v => { st.start = +v; follow(); const was = !!loop; if (loop) { loop.stop(); loop = null; } build(); if (was) start(); })),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Key' }), keyChips(st.tonic, i => { st.tonic = i; restart(); })),
        h('div', { class: 'row' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.guide ? true : null, onchange: e => { st.guide = e.target.checked; persist(); } }), 'Play the notes with me'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.climb ? true : null, onchange: e => { st.climb = e.target.checked; if (st.climb) st.ramp = false; persist(); renderCtl(); if (loop) startRamp(A.now()); } }), 'Speed up 2 bpm every 2 rounds')),
        h('div', { class: 'row' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.ramp ? true : null, onchange: e => { st.ramp = e.target.checked; if (st.ramp) st.climb = false; persist(); build(); if (loop) startRamp(A.now()); } }), 'Speed up on a timer:'),
          (() => { const sel = h('select', { 'aria-label': 'bpm per step' }); [1, 2, 4, 5, 8, 10].forEach(v => sel.append(h('option', { value: String(v), selected: v === st.rampStep ? true : null, text: '+' + v + ' bpm' }))); sel.onchange = () => { st.rampStep = +sel.value; persist(); build(); paintRamp(); }; return sel; })(),
          h('span', { text: 'every' }),
          (() => { const sel = h('select', { 'aria-label': 'Minutes per step' }); [1, 2, 3, 5].forEach(v => sel.append(h('option', { value: String(v), selected: v === st.rampMin ? true : null, text: v + ' min' }))); sel.onchange = () => { st.rampMin = +sel.value; persist(); build(); if (loop) startRamp(A.now()); }; return sel; })()),
        h('div', { class: 'row' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.autoPos ? true : null, onchange: e => { st.autoPos = e.target.checked; persist(); build(); } }), 'Move up the neck to a new position every'),
          (() => { const sel = h('select', { 'aria-label': 'Rounds per position' }); [1, 2, 4].forEach(v => sel.append(h('option', { value: String(v), selected: v === st.posEvery ? true : null, text: v + (v === 1 ? ' round' : ' rounds') }))); sel.onchange = () => { st.posEvery = +sel.value; persist(); build(); }; return sel; })()),
        h('p', { class: 'small muted', text: 'Positions follow the root on the 6th, 5th and 4th strings, so you cover the neck in a few rounds. Each round starts and ends on the root.' }));
    }
    build();
    return () => { clearInterval(rampTimer); clock.stop(); countTimers.forEach(clearTimeout); loops.forEach(l => l.stop()); loop = null; meter.stop(); mic.cleanup(); };
  }
}

/* ---------- Chord & scale explorer ---------- */
tool('explorer', {
  tab: 'skills', skill: 'fretboard', title: 'Chord & scale explorer', eyebrow: 'Scales & chords · the whole neck',
  desc: 'Any scale or chord in any key, mapped across the neck with interval labels. Scales show the chords that live inside them.',
  render(body, ctx) {
    const p = ctx.params || {};
    const st = { mode: p.mode || 'scale', scale: p.scale || 'major', chord: p.chord || 'maj7', root: p.root ?? 0, labels: 'deg', focus: null, sev: false };
    const card = h('div', { class: 'card' }), chordsCard = h('div', { class: 'card' });
    body.append(card, chordsCard);
    const fb = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.2) });
    function intervals() { return st.mode === 'scale' ? scaleOf(st.scale).steps : D.CHORDS.find(c => c.id === st.chord).iv; }
    function draw() {
      card.innerHTML = '';
      const seg = h('div', { class: 'seg' }, ['scale', 'chord'].map(m => h('button', { 'aria-pressed': st.mode === m ? 'true' : 'false', onclick: () => { st.mode = m; st.focus = null; draw(); } }, m === 'scale' ? 'Scales' : 'Chords')));
      const labSeg = h('div', { class: 'seg' }, [['deg', 'Intervals'], ['name', 'Note names']].map(([k, t]) => h('button', { 'aria-pressed': st.labels === k ? 'true' : 'false', onclick: () => { st.labels = k; draw(); } }, t)));
      const picker = st.mode === 'scale'
        ? selectEl('ex-scale', 'Scale', withOwn(scaleOptions(D.SCALES), st.scale), st.scale, v => { st.scale = v; st.focus = null; draw(); })
        : selectEl('ex-chord', 'Chord', D.CHORDS.map(c => ({ value: c.id, text: c.name })), st.chord, v => { st.chord = v; draw(); });
      const iv = intervals();
      const flats = keyPrefersFlats(st.root, iv[2] === 3 || iv[1] === 3);
      const names = iv.map(x => Number.isInteger(x) ? spell(st.root + x, flats) : spell(st.root + Math.ceil(x), flats) + '¼♭');
      const title = spell(st.root, flats) + ' ' + (st.mode === 'scale' ? scaleOf(st.scale).name : D.CHORDS.find(c => c.id === st.chord).name);
      const EXT = { 13: '♭9', 14: '9', 15: '♯9', 17: '11', 18: '♯11', 20: '♭13', 21: '13' };
      const formula = iv.map(x => x >= 12 ? EXT[x] || degreeLabel(x) : degreeLabel(x)).join(' ');
      const steps = st.mode === 'scale' ? iv.map((x, i) => (i + 1 < iv.length ? iv[i + 1] : 12) - x).map(d => d === 1 ? 'H' : d === 2 ? 'W' : d === 3 ? 'W+H' : d === 0.5 ? '¼' : String(d)).join(' ') : '';
      const set = h('div', { class: 'stack mn-aside', 'data-name': 'Pick a scale or chord' }, h('div', { class: 'spread' }, seg, labSeg), h('div', { class: 'formgrid' }, picker),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Root' }), keyChips(st.root, i => { st.root = i; st.focus = null; draw(); })));
      const playBtn = h('button', { class: 'btn primary', onclick: () => playIt(iv) }, '▶ Play');
      card.append(set, pick(title, set, 'Pick a scale or chord'),
        h('h2', { class: 'mn-gone', text: title }),
        h('div', { class: 'kv' }, h('span', { class: 'muted', text: 'Notes' }), h('b', { class: 'mono', text: names.join('  ') }),
          h('span', { class: 'muted', text: 'Formula' }), h('span', { class: 'mono', text: formula }),
          steps ? h('span', { class: 'muted mn-gone', text: 'Steps' }) : null, steps ? h('span', { class: 'mono mn-gone', text: steps }) : null),
        st.mode === 'scale' ? h('p', { class: 'small muted mn-aside', 'data-name': 'About this scale', text: scaleOf(st.scale).aka + '. ' + scaleOf(st.scale).note }) : '',
        h('div', { class: 'row mn-gone' },
          isMini() ? null : playBtn,
          st.mode === 'scale' && scaleOf(st.scale).steps.every(Number.isInteger) ? h('button', { class: 'btn mn-act', onclick: () => ctxOpen('scalewarm', { scale: st.scale, tonic: st.root }) }, 'Warm up with it') : null,
          st.mode === 'scale' && D.SCALES.some(x => x.id === st.scale) ? h('button', { class: 'btn ghost mn-act', onclick: () => ctxOpen('drone', { scale: st.scale, tonic: st.root }) }, 'Improvise over a drone') : null),
        fb.el);
      if (isMini()) ctx.dock({ play: playBtn });
      mark(iv, flats);
      drawChords(flats);
    }
    function mark(iv, flats) {
      const focus = st.focus;
      const pcs = iv.map(x => (st.root + Math.round(Number.isInteger(x) ? x : Math.ceil(x))) % 12);
      const marks = [];
      iv.forEach((x, i) => {
        const pcx = pcs[i];
        positionsOfPc([pcx]).forEach(m => {
          let kind = x === 0 ? 'root' : Number.isInteger(x) ? 'tone' : 'quarter';
          if (focus) kind = focus.pcs.includes(pcx) ? (pcx === focus.root ? 'root' : 'g3') : 'tone faint';
          marks.push(Object.assign(m, { kind, label: st.labels === 'deg' ? (focus ? degreeLabel(((pcx - focus.root) % 12 + 12) % 12) : degreeLabel(x)) : spell(pcx, flats) }));
        });
      });
      fb.mark(marks);
    }
    function playIt(iv) {
      A.ensure(); A.fresh(); const t = A.now() + 0.05;
      if (st.mode === 'scale') {
        const up = iv.concat([12]), seq = up.concat(up.slice(0, -1).reverse());
        seq.forEach((x, i) => A.note(48 + st.root + x, t + i * 0.28, 0.7, 0.5));
      } else {
        const ms = guitarMidis(st.root, iv); // the shape you'd play on your guitar, string by string
        ms.forEach((m, i) => A.note(m, t + i * 0.22, 0.6, 1.2));
        A.strum(ms, t + ms.length * 0.22 + 0.2, 0.7, 0.03, 2);
      }
    }
    function drawChords(flats) {
      chordsCard.innerHTML = '';
      if (st.mode !== 'scale') { chordsCard.hidden = true; return; }
      const dc = diatonicChords(scaleOf(st.scale).steps, st.root);
      if (!dc.length) { chordsCard.hidden = true; return; }
      chordsCard.hidden = false;
      const seg = h('div', { class: 'seg' }, [[false, 'Triads'], [true, '7th chords']].map(([v, t]) => h('button', { 'aria-pressed': st.sev === v ? 'true' : 'false', onclick: () => { st.sev = v; drawChords(flats); } }, t)));
      chordsCard.append(h('div', { class: 'spread' }, h('h3', { text: 'Chords in this scale' }), seg),
        h('p', { class: 'small muted', text: 'Tap a chord to hear it and see its notes inside the scale. Tap it again to show the whole scale.' }),
        h('div', { class: 'dchords' }, dc.map(c => {
          const ivs = st.sev ? c.iv7 : c.iv;
          const on = st.focus && st.focus.root === c.root && st.focus.n === ivs.length;
          return h('button', { class: 'dchord' + (on ? ' on' : ''), onclick: () => {
            A.ensure(); A.fresh(); A.strum(guitarMidis(c.root, ivs), A.now() + 0.03, 0.65, 0.025, 1.8);
            st.focus = on ? null : { root: c.root, n: ivs.length, pcs: ivs.map(x => (c.root + x) % 12) };
            mark(scaleOf(st.scale).steps, flats); drawChords(flats);
          } }, h('span', { class: 'mono small', text: c.roman }), h('b', { text: prettySym(st.sev ? c.seventh : c.triad) }));
        })));
    }
    function ctxOpen(id, params) { openTool(id, { params, returnTab: 'skills' }); }
    draw();
  }
});

/* ---------- Circle of fifths ---------- */
const MAJ_ORDER = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
const SIG = ['', '1♯', '2♯', '3♯', '4♯', '5♯', '6♯/6♭', '5♭', '4♭', '3♭', '2♭', '1♭'];
const MAJ_LABEL = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯/G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
const MIN_LABEL = ['Am', 'Em', 'Bm', 'F♯m', 'C♯m', 'G♯m', 'D♯m/E♭m', 'B♭m', 'Fm', 'Cm', 'Gm', 'Dm'];
export function CircleWidget(opts = {}) {
  let sel = opts.key ?? 0; // index in MAJ_ORDER
  const wrap = h('div', { class: 'circle-wrap' });
  const svg = s('svg', { viewBox: '-170 -170 340 340', class: 'circle', role: 'img', 'aria-label': 'Circle of fifths' });
  const panel = h('div', { class: 'stack' });
  wrap.append(svg, panel);
  const pt = (r, a) => [r * Math.sin(a), -r * Math.cos(a)];
  function seg(r0, r1, i) {
    const a0 = (i - 0.5) * Math.PI / 6, a1 = (i + 0.5) * Math.PI / 6;
    const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
    return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
  }
  function draw() {
    svg.innerHTML = '';
    for (let i = 0; i < 12; i++) {
      const near = i === sel ? 'sel' : (i === (sel + 1) % 12 || i === (sel + 11) % 12) ? 'near' : '';
      const g = s('g', { class: 'cseg ' + near, tabindex: '0', role: 'button', 'aria-label': MAJ_LABEL[i] + ' major' });
      g.append(s('path', { d: seg(100, 160, i), class: 'outer' }), s('path', { d: seg(58, 100, i), class: 'inner' }));
      const [tx, ty] = pt(130, i * Math.PI / 6), [mx, my] = pt(79, i * Math.PI / 6), [sx, sy] = pt(46, i * Math.PI / 6);
      g.append(s('text', { x: tx, y: ty, class: 'maj' }, MAJ_LABEL[i].split('/')[0]), s('text', { x: mx, y: my, class: 'min' }, MIN_LABEL[i].split('/')[0]));
      if (i === sel) g.append(s('text', { x: sx, y: sy, class: 'sig' }, SIG[i] || '0'));
      g.addEventListener('click', () => { sel = i; draw(); A.ensure(); A.fresh(); A.strum(guitarMidis(MAJ_ORDER[i], [0, 4, 7]), A.now() + 0.03, 0.6, 0.02, 1.5); });
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); g.dispatchEvent(new Event('click')); } });
      svg.append(g);
    }
    svg.append(s('circle', { r: 32, class: 'hub' }), s('text', { x: 0, y: 4, class: 'hubtext' }, 'key'));
    renderPanel();
  }
  function renderPanel() {
    panel.innerHTML = '';
    const tonic = MAJ_ORDER[sel];
    const dc = diatonicChords([0, 2, 4, 5, 7, 9, 11], tonic);
    const flats = keyPrefersFlats(tonic, false);
    const sharpsOrder = ['F♯', 'C♯', 'G♯', 'D♯', 'A♯', 'E♯'], flatsOrder = ['B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'C♭'];
    const n = sel <= 6 ? sel : 12 - sel;
    const acc = sel === 0 ? 'No sharps or flats' : (sel <= 6 && !flats ? sharpsOrder.slice(0, n) : flatsOrder.slice(0, sel <= 6 ? 6 : n)).join(' ');
    panel.append(
      h('div', { class: 'spread' }, h('h2', { text: MAJ_LABEL[sel] + ' major · ' + MIN_LABEL[sel] }), h('span', { class: 'mono small muted', text: SIG[sel] || '0 ♯/♭' })),
      h('p', { class: 'small mn-aside', 'data-name': 'About this key', text: 'Key signature: ' + acc + '. Neighbours on the circle (' + MAJ_LABEL[(sel + 11) % 12].split('/')[0] + ' and ' + MAJ_LABEL[(sel + 1) % 12].split('/')[0] + ') share all but one note: they are the IV and V keys.' }),
      h('div', { class: 'dchords' }, dc.map(c => h('button', { class: 'dchord', onclick: () => { A.ensure(); A.fresh(); A.strum(guitarMidis(c.root, c.iv), A.now() + 0.03, 0.65, 0.025, 1.6); } }, h('span', { class: 'mono small', text: c.roman }), h('b', { text: prettySym(c.triad) })))),
      h('div', { class: 'row' },
        h('button', { class: 'btn small', onclick: () => playProg([0, 3, 4, 0]) }, '▶ I–IV–V–I'),
        h('button', { class: 'btn small', onclick: () => playProg([0, 4, 5, 3]) }, '▶ I–V–vi–IV'),
        h('button', { class: 'btn small', onclick: () => playProg([1, 4, 0, 0]) }, '▶ ii–V–I')));
    function playProg(degs) { A.ensure(); A.fresh(); const t = A.now() + 0.05; progressionMidis(degs.map(d => [dc[d].root, dc[d].iv])).forEach((ms, i) => A.strum(ms, t + i * 0.9, 0.6, 0.02, 0.85)); }
  }
  draw();
  return wrap;
}
tool('circle', {
  tab: 'skills', skill: null, title: 'Circle of fifths', eyebrow: 'Theory · keys',
  desc: 'Every key, its relative minor, its key signature and its chords. Tap a key to hear it.',
  render(body) { body.append(h('div', { class: 'card' }, CircleWidget())); }
});

/* ---------- Tuner and reference tones ---------- */
const TUNINGS = E.TUNINGS.map(t => [t.name, t.midi]);
/* the dial: an arc from −50 to +50 cents, the in-tune zone in the middle, a needle */
function TunerDial() {
  const W = 240, H = 132, cx = 120, cy = 122, R = 104;
  const pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const arc = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return 'M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 0 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1); };
  const ticks = [];
  for (let c = -50; c <= 50; c += 5) {
    const big = c % 25 === 0, [x0, y0] = pt(needleAngle(c), R - (big ? 14 : 8)), [x1, y1] = pt(needleAngle(c), R);
    ticks.push(s('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'td-tick' + (big ? ' big' : '') }));
  }
  const labs = [[-50, '−50'], [-25, '−25'], [25, '+25'], [50, '+50']].map(([c, t]) => { const [x, y] = pt(needleAngle(c), R - 26); return s('text', { x, y: y + 4, class: 'td-lab' }, t); });
  const needle = s('g', { class: 'td-needle' }, s('line', { x1: cx, y1: cy, x2: cx, y2: cy - R + 4 }), s('circle', { cx, cy, r: 6 }));
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'tdial', role: 'img', 'aria-hidden': 'true' },
    s('path', { d: arc(needleAngle(-50), needleAngle(50), R), class: 'td-arc' }),
    s('path', { d: arc(needleAngle(-IN_TUNE), needleAngle(IN_TUNE), R - 4), class: 'td-zone' }),
    ...ticks, ...labs, needle);
  return { el: svg, set(cents) { needle.style.transform = cents === null ? '' : 'rotate(' + needleAngle(cents).toFixed(1) + 'deg)'; svg.classList.toggle('idle', cents === null); } };
}
/* the tuning systems to choose from, for a select: the presets by group, then your own */
export function systemOptions(mine) {
  const groups = [];
  PRESETS.forEach(p => { let g = groups.find(x => x.group === p.group); if (!g) groups.push(g = { group: p.group, items: [] }); g.items.push({ value: p.id, text: systemOf(p.id).name }); });
  const own = (Array.isArray(mine) ? mine : []).map(m => systemOf(m.id, mine)).filter(x => x.mine);
  if (own.length) groups.push({ group: 'Your own', items: own.map(x => ({ value: x.id, text: x.name })) });
  return groups;
}
export const periodWord = sys => Math.abs(sys.period - 1200) < 0.01 ? 'octave' : Math.abs(sys.period - 1901.955) < 0.01 ? 'tritave' : 'period';
export function sysLine(sys) {
  const n = sys.steps.length, even = sys.steps.every((c, i) => Math.abs(c - i * sys.period / n) < 0.01);
  return n + ' steps' + (even ? ' of ' + (sys.period / n).toFixed(1) + ' cents' : '') + ' in each ' + periodWord(sys) + ' (' + sys.period.toFixed(1) + ' cents)' + (sys.note ? '. ' + sys.note : '.');
}
tool('tuner', {
  tab: 'play', skill: null, title: 'Tuner', eyebrow: 'Tune up',
  desc: 'A chromatic and guitar tuner that listens through the mic: the note, how many cents sharp or flat, and which way to turn the peg, in ten tunings and at any A from 430 to 450 Hz, or in Bohlen-Pierce, other equal divisions, just ratios and Scala files. Reference tones below for tuning by ear.',
  render(body, ctx) {
    const saved = Object.assign({ mode: 'guitar', a4: 440 }, E.state.settings.tuner || {});
    const opt = { mode: saved.mode === 'chromatic' ? 'chromatic' : 'guitar', a4: a4Of(saved.a4) };
    const keep = () => E.setSetting('tuner', { mode: opt.mode, a4: opt.a4 });
    let ti = Math.max(0, E.TUNINGS.findIndex(t => t.id === E.guitar().tuning)), stopFn = null, playing = -1, cycle = null;
    let pinned = -1, done = new Set(), inSince = 0, heardSi = -1, quiet = null;
    const steady = Steady();
    // the tuning system (settings.xen, shared with the fret calculator): 12 equal uses the app's tunings,
    // any other names the steps of that system above a root, with six open strings as steps above it
    const xs = () => E.state.settings.xen || {};
    let sys = systemOf(xs().sys, xs().mine);
    const rootMidi = () => { const r = +xs().root; return r >= 24 && r <= 60 ? r : 40; };
    const openSteps = () => openOf(sys, (xs().open || {})[sys.id]);
    const saveXen = patch => E.setSetting('xen', Object.assign({}, xs(), patch));
    const curMidis = () => sys.std ? TUNINGS[ti][1] : openSteps().map(k => rootMidi() + stepCents(sys, k) / 100);
    const strName = i => sys.std ? flatName(TUNINGS[ti][1][i]) : stepName(sys, openSteps()[i]).name;
    // the standard note beside a step of another system, as "D3 +24¢"
    const strStd = i => sys.std ? '' : stdText(curMidis()[i]).replace(' ', '\n');
    const stdEl = h('div', { class: 'mono tn-std', text: '' });
    const sysSel = h('div', { class: 'tn-tuning mn-aside', 'data-name': 'Tuning system' });
    // the listening tuner
    const tcard = h('div', { class: 'card tuner' });
    const dial = TunerDial(); dial.set(null);
    const noteEl = h('div', { class: 'tn-note', text: '—' });
    const centsEl = h('div', { class: 'mono tn-cents', text: '' });
    const adviceEl = h('p', { class: 'tn-advice', 'aria-live': 'polite', text: 'Turn on the mic, then play one string at a time and let it ring.' });
    const modeSeg = h('div', { class: 'seg tn-mode' });
    const strRow = h('div', { class: 'tn-strings' });
    const a4Lbl = h('b', { class: 'mono', text: '' });
    const tunSel = h('div', { class: 'tn-tuning mn-aside', 'data-name': 'Tuning' });
    const idle = () => { dial.set(null); noteEl.textContent = '—'; centsEl.textContent = ''; stdEl.textContent = ''; heardSi = -1; tcard.classList.remove('intune', 'live'); paintStrings(); };
    function paintMode() {
      modeSeg.innerHTML = '';
      [['guitar', 'Guitar'], ['chromatic', 'Chromatic']].forEach(([id, t]) => modeSeg.append(h('button', { type: 'button', 'aria-pressed': String(opt.mode === id), onclick: () => { opt.mode = id; keep(); paintMode(); idle(); } }, t)));
      strRow.hidden = tunSel.hidden = opt.mode !== 'guitar';
      if (opt.mode === 'chromatic') adviceEl.textContent = 'Any note, on any instrument: the nearest note and how far off it is.';
      else adviceEl.textContent = pinned >= 0 ? 'Tuning string ' + (6 - pinned) + '. Tap Auto to let the tuner pick.' : isMini() ? 'Play one string and let it ring.' : 'Play one string at a time and let it ring. Tap a string to tune only that one.';
    }
    function paintStrings() {
      strRow.innerHTML = '';
      const midis = curMidis();
      strRow.append(h('button', { type: 'button', class: 'tn-str auto', 'aria-pressed': String(pinned < 0), onclick: () => { pinned = -1; steady.reset(); paintMode(); paintStrings(); } }, h('b', { text: 'Auto' }), h('span', { class: 'small muted', text: 'any string' })));
      midis.forEach((m, i) => strRow.append(h('button', { type: 'button', class: 'tn-str' + (heardSi === i ? ' heard' : '') + (done.has(i) ? ' done' : ''), 'aria-pressed': String(pinned === i), 'aria-label': 'String ' + (6 - i) + ', ' + strName(i) + (done.has(i) ? ', in tune' : ''),
        onclick: () => { pinned = pinned === i ? -1 : i; steady.reset(); paintMode(); paintStrings(); } },
      h('b', { text: strName(i) }), sys.std ? null : h('span', { class: 'tn-strstd', text: strStd(i) }), h('span', { class: 'small muted', text: done.has(i) ? '✓' : String(6 - i) }))));
    }
    function paintA4() { a4Lbl.textContent = 'A = ' + opt.a4 + ' Hz'; }
    const stepA4 = d => { opt.a4 = a4Of(Math.max(A4_MIN, Math.min(A4_MAX, opt.a4 + d))); keep(); paintA4(); steady.reset(); if (playing >= 0) { stopTone(); draw(); } };
    let pitchOff = null;
    const mic = MicToggle({ label: 'Tune with the mic', onLabel: 'Listening', hint: '',
      onOn: () => { keepAwake(true, 'tuner'); pitchOff = Mic.on('pitch', ev => {
        const m = steady.push(freqToMidi(ev.freq, opt.a4));
        if (m === null) return;
        tcard.classList.add('live');
        let cents, label;
        if (opt.mode === 'guitar') {
          const midis = curMidis(), p = pickString(m, midis, pinned);
          const moved = heardSi !== p.si;
          if (moved) inSince = 0;
          cents = p.cents; heardSi = p.si; label = strName(p.si);
          noteEl.textContent = label; noteEl.dataset.sub = 'string ' + (6 - p.si);
          stdEl.textContent = sys.std ? '' : 'Target ' + stdText(midis[p.si], true) + ' · ' + (opt.a4 * Math.pow(2, (midis[p.si] - 69) / 12)).toFixed(2) + ' Hz · you play ' + stdText(m, true);
          adviceEl.textContent = 'String ' + (6 - p.si) + ' (' + label + '): ' + advice(cents);
          if (Math.abs(cents) <= IN_TUNE) {
            if (!inSince) inSince = Date.now();
            else if (Date.now() - inSince >= HOLD_MS && !done.has(p.si)) { done.add(p.si); paintStrings(); }
          } else inSince = 0;
          if (moved) paintStrings();
        } else if (sys.std) {
          const n = nearestNote(m);
          cents = n.cents; label = noteLabel(n.midi).split(' ')[0];
          noteEl.textContent = label; noteEl.dataset.sub = ''; stdEl.textContent = '';
          adviceEl.textContent = advice(cents);
        } else {
          const n = nearestStep(sys, (m - rootMidi()) * 100), st = stepName(sys, n.k);
          cents = n.cents; label = st.name;
          noteEl.textContent = label; noteEl.dataset.sub = 'step ' + st.m + ' of ' + sys.steps.length + ' · ' + periodWord(sys) + ' ' + (st.period + 1);
          const tm = rootMidi() + stepCents(sys, n.k) / 100;
          stdEl.textContent = 'Target ' + stdText(tm, true) + ' · ' + (opt.a4 * Math.pow(2, (tm - 69) / 12)).toFixed(2) + ' Hz · you play ' + stdText(m, true);
          adviceEl.textContent = advice(cents);
        }
        dial.set(cents);
        centsEl.textContent = centsText(cents) + ' cents · ' + ev.freq.toFixed(2) + ' Hz';
        tcard.classList.toggle('intune', Math.abs(cents) <= IN_TUNE);
        clearTimeout(quiet); quiet = setTimeout(() => { inSince = 0; steady.reset(); idle(); }, 1500);
      }); },
      onOff: () => { keepAwake(false, 'tuner'); if (pitchOff) pitchOff(); pitchOff = null; clearTimeout(quiet); steady.reset(); idle(); paintMode(); } });
    tcard.append(h('div', { class: 'spread' }, modeSeg, mic.el), sysSel,
      h('div', { class: 'tn-dialwrap' }, dial.el, h('div', { class: 'tn-read' }, noteEl, centsEl)), stdEl, adviceEl, strRow, tunSel,
      h('div', { class: 'row tn-a4 mn-aside', 'data-name': 'A above middle C' }, h('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'Lower A by 1 Hz', onclick: () => stepA4(-1) }, '−'), a4Lbl,
        h('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'Raise A by 1 Hz', onclick: () => stepA4(1) }, '+'),
        h('button', { class: 'btn small ghost', type: 'button', onclick: () => stepA4(440 - opt.a4) }, '440')));
    body.append(tcard);
    const card = h('div', { class: 'card mn-aside' }); body.append(card);
    function stopTone() { if (stopFn) stopFn(); stopFn = null; playing = -1; clearTimeout(cycle); cycle = null; }
    const toneOf = m => at440(m, opt.a4);
    function drawSys() {
      sysSel.innerHTML = '';
      sysSel.append(selectEl('tn-sys', 'Tuning system', systemOptions(xs().mine), sys.id, v => {
        stopTone(); saveXen({ sys: v }); sys = systemOf(v, xs().mine); done = new Set(); pinned = -1; steady.reset();
        drawSys(); drawTuning(); idle(); paintMode(); draw();
      }));
      if (!sys.std) sysSel.append(h('p', { class: 'small muted', text: sysLine(sys) }));
    }
    function drawTuning() {
      tunSel.innerHTML = '';
      if (!sys.std) { tunSel.append(openEditor()); return; }
      tunSel.append(selectEl('tun-sel', 'Tuning', TUNINGS.map((t, i) => ({ value: String(i), text: t[0] + ' · ' + t[1].map(m => flatName(m)).join(' ') })), String(ti), v => { stopTone(); ti = +v; done = new Set(); pinned = -1; steady.reset(); drawTuning(); paintStrings(); paintMode(); draw(); }));
    }
    /* the six open strings of a system other than 12 equal: the root (step 0) as a note at the A above, and
       each string as a step of the system above it */
    function openEditor() {
      const open = openSteps(), n = sys.steps.length, root = rootMidi();
      const set = (i, k) => { const o = open.slice(); o[i] = k; for (let j = i + 1; j < 6; j++) if (o[j] < o[j - 1]) o[j] = o[j - 1]; saveXen({ open: Object.assign({}, xs().open, { [sys.id]: o }) }); changed(); };
      const changed = () => { stopTone(); done = new Set(); steady.reset(); drawTuning(); paintStrings(); draw(); };
      const roots = []; for (let m = 24; m <= 60; m++) roots.push({ value: String(m), text: flatName(m) + (Math.floor(m / 12) - 1) });
      const stepOpts = from => { const o = []; for (let k = from; k <= Math.max(n * 3, 30); k++) { const st = stepName(sys, k); o.push({ value: String(k), text: st.name + ['', '′', '″', '‴'][Math.min(3, st.period)] + ' (' + k + ') · ' + stdText(root + stepCents(sys, k) / 100) }); } return o; };
      const presets = tuningsFor(sys), cur = presets.find(p => p.root === root && p.open.join() === open.join());
      const pick = presets.length ? h('div', { class: 'stack' },
        selectEl('tn-preset', 'Tuning', (cur ? [] : [{ value: '', text: 'Your own · ' + open.map(k => stepName(sys, k).name).join(' ') }]).concat(presets.map(p => ({ value: p.id, text: p.name + ' · ' + p.open.map(k => stepName(sys, k).name).join(' ') }))), cur ? cur.id : '', v => {
          const p = presets.find(x => x.id === v); if (!p) return;
          saveXen({ root: p.root, open: Object.assign({}, xs().open, { [sys.id]: p.open.slice() }) }); changed();
        }),
        cur ? h('p', { class: 'small muted tn-why', text: cur.note }) : null) : null;
      const wrap = h('div', { class: 'stack tn-open' }, pick,
        h('div', { class: 'row' }, selectEl('tn-root', 'Lowest string (step 0)', roots, String(root), v => { saveXen({ root: +v }); changed(); }),
          h('p', { class: 'small muted', text: 'Step 0 is called ' + stepName(sys, 0).name + '. It sounds at ' + (opt.a4 * Math.pow(2, (root - 69) / 12)).toFixed(2) + ' Hz with A = ' + opt.a4 + '.' })),
        h('div', { class: 'tn-opengrid' }, open.slice(1).map((k, j) => selectEl('tn-open-' + (j + 1), 'String ' + (5 - j), stepOpts(open[j]), String(k), v => set(j + 1, +v)))),
        h('div', { class: 'row' },
          h('button', { class: 'btn small ghost', type: 'button', onclick: () => { const o = Object.assign({}, xs().open); delete o[sys.id]; saveXen({ open: o, root: 40 }); changed(); } }, 'Back to ' + defaultOpen(sys).map(k => stepName(sys, k).name).join(' ')),
          h('button', { class: 'btn small ghost', type: 'button', onclick: () => openTool('frets', { returnTab: 'skills' }) }, 'Fret calculator')));
      return wrap;
    }
    function draw() {
      card.innerHTML = '';
      const name = sys.std ? TUNINGS[ti][0] : sys.name + ' · ' + openSteps().map(k => stepName(sys, k).name).join(' '), midis = curMidis();
      card.append(h('h3', { text: 'Reference tones' }),
        h('div', { class: 'strings' }, midis.map((m, i) => h('button', { class: 'stringbtn' + (playing === i ? ' on' : ''), onclick: () => {
          A.ensure(); const was = playing === i; stopTone();
          if (!was) { stopFn = A.tone(toneOf(m), A.now() + 0.02, 30); playing = i; cycle = setTimeout(() => { stopTone(); draw(); }, 30400); } // the tone ends after 30 s: so does the lit button
          draw();
        } }, h('b', { text: strName(i) }), sys.std ? null : h('span', { class: 'tn-strstd', text: strStd(i) + '\n' + (opt.a4 * Math.pow(2, (m - 69) / 12)).toFixed(1) + ' Hz' }), h('span', { class: 'small muted', text: (6 - i) + (i === 0 ? ' (low)' : i === 5 ? ' (high)' : '') })))),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => {
            A.ensure(); stopTone();
            let i = 0;
            const step = () => { if (i >= midis.length) { stopTone(); draw(); return; } stopFn && stopFn(); stopFn = A.tone(toneOf(midis[i]), A.now() + 0.02, 2.2); playing = i; draw(); i++; cycle = setTimeout(step, 2400); };
            step();
          } }, '▶ Play all strings'),
          h('button', { class: 'btn ghost', onclick: () => { stopTone(); draw(); } }, 'Stop')),
        !sys.std ? h('p', { class: 'small', text: 'Tune the open strings to these; the frets give the rest. The Fret calculator places them for your scale length.' }) : E.TUNINGS[ti].id !== E.guitar().tuning ? h('div', { class: 'row' }, h('button', { class: 'btn small brass', onclick: () => { E.setGuitar({ tuning: E.TUNINGS[ti].id }); toast('The whole app now uses ' + name); draw(); } }, 'Use ' + name + ' everywhere in the app')) : h('p', { class: 'small', text: 'This is the tuning the app uses' + (E.guitar().capo ? ', with a capo at fret ' + E.guitar().capo + ' (tune the open strings without it)' : '') + '.' }),
        h('p', { class: 'small muted', text: name + '. Tones use A = ' + opt.a4 + ' Hz, without a capo. Tap a string to hold its note; tap again to stop.' }));
    }
    paintA4(); drawSys(); drawTuning(); paintStrings(); paintMode(); draw();
    if (isMini() && ctx.dock) ctx.dock({ mic }); // on the stand it has no dock
    return () => { stopTone(); clearTimeout(quiet); keepAwake(false, 'tuner'); mic.cleanup(); };
  }
});

/* ---------- Free practice (your own item) ---------- */
tool('free', {
  tab: 'routine', skill: null, title: 'Free practice', eyebrow: 'Your own item',
  desc: 'A timer, your notes and an optional click for anything that isn\'t in the app: pieces, songs, études.',
  render(body, ctx) {
    const p = ctx.params || {};
    const kept = E.state.settings.freeBpm || {}, item = String(p.title || '').slice(0, 80) + '|' + (p.bpm || ''); // each item's own tempo, until its tempo in the routine is changed
    let bpm = kept[item] || p.bpm || 80, loop = null;
    const t0 = Date.now();
    const card = h('div', { class: 'card' }); body.append(card);
    if (p.title && p.title !== 'Free practice') card.append(h('h2', { text: p.title }));
    if (p.notes) card.append(h('p', { class: 'notes', text: p.notes }));
    const clock = h('div', { class: 'big-number mono', role: 'timer', 'aria-label': 'Time practised', text: '0:00' });
    const bpmLbl = h('b', { text: bpm });
    const btn = h('button', { class: 'btn primary' }, '▶ Click');
    const nudge = d => { bpm = Math.max(30, Math.min(260, bpm + d)); bpmLbl.textContent = bpm; E.setSetting('freeBpm', Object.assign({}, E.state.settings.freeBpm || {}, { [item]: bpm })); }; // the click reads it on every beat
    function start() { A.ensure(); loop = A.Loop({ steps: 4, stepDur: () => 60 / bpm, onStep: (i, t) => A.hit(i === 0 ? 'clickHi' : 'click', t, 0.9) }); loop.start(); btn.textContent = '■ Stop'; ctx.setActive(true); }
    btn.onclick = () => { if (loop) { loop.stop(); loop = null; btn.textContent = '▶ Click'; } else start(); };
    ctx.dock({ play: btn, tempo: { label: bpmLbl, nudge } });
    card.append(h('div', { class: 'spread' }, h('div', { class: 'stack', style: { gap: '0' } }, h('span', { class: 'eyebrow', text: 'Time on this' }), clock)),
      h('p', { class: 'small muted', text: 'Pick a small goal for this block: two clean bars, one passage at a new tempo, a song from memory. Record yourself once at the end.' }));
    ctx.setActive(true);
    const tm = setInterval(() => { const sec = Math.floor((Date.now() - t0) / 1000); clock.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }, 1000);
    return () => { clearInterval(tm); if (loop) loop.stop(); };
  }
});

/* ---------- Break ---------- */
tool('rest', {
  tab: 'routine', skill: null, title: 'Break', eyebrow: 'Rest is practice too',
  desc: 'Put the guitar down for a few minutes.',
  render(body) {
    body.append(h('div', { class: 'card rest-card' },
      h('div', { class: 'breathe', 'aria-hidden': 'true' }),
      h('h2', { text: 'Hands down, shoulders loose.' }),
      h('ul', { class: 'list' },
        h('li', { text: 'Open and close your hands slowly, five times. Spread the fingers wide.' }),
        h('li', { text: 'Wrist stretch: arm out, palm up, gently pull the fingers back for 15 seconds. Then palm down.' }),
        h('li', { text: 'Roll your shoulders back ten times and let your neck drop side to side.' }),
        h('li', { text: 'Look at something far away for 20 seconds. Drink some water.' }),
        h('li', { text: 'Hum the last thing you played. Can you still hear it?' }))));
  }
});

/* ---------- No guitar: drills for when the instrument isn't with you ---------- */
const FINGER_PATTERNS = { '1234': [1, 2, 3, 4], '4321': [4, 3, 2, 1], '1324': [1, 3, 2, 4], '1423': [1, 4, 2, 3], '2413': [2, 4, 1, 3], 'pairs': ['1+3', '2+4', '1+3', '2+4'] };
const KONNAKOL = { 3: ['ta', 'ki', 'ta'], 4: ['ta', 'ka', 'di', 'mi'], 5: ['ta', 'di', 'ki', 'na', 'tom'], 7: ['ta', 'ki', 'ta', 'ta', 'ka', 'di', 'mi'] };
tool('away', {
  tab: 'skills', skill: null, title: 'No-guitar drills', eyebrow: 'Practice away from the instrument',
  desc: 'Finger independence on a tabletop, konnakol, seeing scales and arpeggios on the neck in your head and singing scale degrees. All you need is the phone.',
  render(body, ctx) {
    const asked = (ctx.params || {}).drill, last = E.state.settings.awayDrill;
    let drill = DRILLS[asked] ? asked : DRILLS[last] ? last : 'fingers'; // the one you did last
    let loop = null, drone = null, cleanupExtra = null;
    const seg = h('div', { class: 'seg big wrap mn-aside', 'data-name': 'Pick a drill' });
    const holder = h('div', { class: 'section' });
    const line = h('div', { class: 'mn-only' });
    body.append(seg, line, holder);
    function stopAll() { if (loop) loop.stop(); loop = null; if (drone) drone.stop(); drone = null; if (cleanupExtra) cleanupExtra(); cleanupExtra = null; ctx.setActive(false); }
    function drawSeg() {
      seg.innerHTML = '';
      line.replaceChildren(pick(DRILLS[drill].split(' (')[0].split(':')[0], seg, 'Pick a drill'));
      Object.entries(DRILLS).forEach(([k, t]) => seg.append(h('button', { 'aria-pressed': k === drill ? 'true' : 'false', onclick: () => { drill = k; E.setSetting('awayDrill', k); closeLayers(); drawSeg(); show(); } }, t.split(' (')[0].split(':')[0])));
    }
    // Start, the tempo and Reveal, in the dock; each drill comes back at the tempo it was left at
    const tempos = () => E.state.settings.awayBpm || {};
    function clickRow(state, onStart, onStop, extra) {
      const lbl = h('b', { text: state.bpm });
      const btn = h('button', { class: 'btn primary' }, '▶ Start');
      const nudge = d => { state.bpm = Math.max(30, Math.min(220, state.bpm + d)); lbl.textContent = state.bpm; E.setSetting('awayBpm', Object.assign({}, tempos(), { [drill]: state.bpm })); }; // the click reads it on every beat
      btn.onclick = () => { if (loop) { stopAll(); btn.textContent = '▶ Start'; onStop && onStop(); } else { onStart(); btn.textContent = '■ Stop'; } };
      ctx.dock({ play: btn, extra: [].concat(extra || []), tempo: { label: lbl, nudge } });
      return '';
    }
    function show() {
      stopAll(); holder.innerHTML = '';
      const card = h('div', { class: 'card' }); holder.append(card);
      if (drill === 'fingers') {
        const st = { bpm: tempos().fingers || 60, pat: '1234' };
        const big = h('div', { class: 'big-number mono finger', text: '—' });
        const sel = selectEl('fing-pat', 'Pattern', Object.keys(FINGER_PATTERNS).map(k => ({ value: k, text: k === 'pairs' ? '1+3 / 2+4 pairs' : k.split('').join('-') })), st.pat, v => { st.pat = v; });
        card.append(h('h2', { class: 'mn-gone', text: 'Finger independence' }),
          h('p', { class: 'mn-aside', 'data-name': 'How to do it', text: 'Rest your fretting-hand fingertips on a table, curved as if on the neck. On each click, lift only the finger shown and tap it down firmly. The other fingers stay touching the table.' }),
          h('div', { class: 'formgrid' }, sel), big,
          clickRow(st, () => {
            A.ensure();
            loop = A.Loop({ steps: 4, stepDur: () => 60 / st.bpm, onStep: (i, t) => A.hit(i === 0 ? 'clickHi' : 'click', t, 0.9), onVisual: i => { big.textContent = String(FINGER_PATTERNS[st.pat][i]); } });
            loop.start(); ctx.setActive(true);
          }, () => { big.textContent = '—'; }),
          h('ul', { class: 'list small mn-aside', 'data-name': 'Tips' }, h('li', { text: 'Two minutes per hand, then swap. Index = 1, little finger = 4.' }), h('li', { text: 'Go up 4 bpm only when no other finger lifts.' }), h('li', { text: 'Picking hand: tap thumb–index–middle–ring (p-i-m-a) the same way.' })));
      } else if (drill === 'konnakol') {
        const st = { bpm: tempos().konnakol || 70, group: 3 };
        const syl = h('div', { class: 'syllables' });
        const sel = selectEl('kon-grp', 'Group', [[4, 'Fours: ta ka di mi'], [3, 'Threes: ta ki ta'], [5, 'Fives: ta di ki na tom'], [7, 'Sevens: ta ki ta ta ka di mi']].map(([v, t]) => ({ value: String(v), text: t })), String(st.group), v => { st.group = +v; drawSyl(-1); });
        function drawSyl(on) {
          syl.innerHTML = '';
          const g = KONNAKOL[st.group];
          const total = st.group === 4 ? 16 : st.group * 4; // cycle until the group lands back on the beat
          for (let i = 0; i < total; i++) syl.append(h('span', { class: 'syl' + (i % st.group === 0 ? ' acc' : '') + (i % 4 === 0 ? ' beat' : '') + (i === on ? ' on' : ''), text: g[i % st.group] }));
        }
        drawSyl(-1);
        card.append(h('h2', { class: 'mn-gone', text: 'Konnakol: say and clap' }),
          h('p', { class: 'mn-aside', 'data-name': 'How to do it', text: 'Clap on every click (the beat). Speak four syllables per beat, and accent the first syllable of each group. With groups of 3, 5 or 7 the accents drift across the beats and land back on beat 1 at the end of the cycle.' }),
          h('div', { class: 'formgrid' }, sel), syl,
          clickRow(st, () => {
            A.ensure();
            const total = st.group === 4 ? 16 : st.group * 4;
            loop = A.Loop({ steps: total, stepDur: () => 60 / st.bpm / 4,
              onStep: (i, t) => { if (i % 4 === 0) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.9); if (i % st.group === 0) A.hit('high', t, 0.5); },
              onVisual: i => drawSyl(i) });
            loop.start(); ctx.setActive(true);
          }, () => drawSyl(-1)),
          h('p', { class: 'small muted mn-aside', 'data-name': 'Why', text: 'Carnatic drummers learn every rhythm by voice first. Once you can say it, playing it on the guitar is easy.' }));
      } else if (drill === 'visualise') {
        // you choose the scale, key and position (the last choice is kept); a session block brings its own
        const p = ctx.params || {}, saved = E.state.settings.visualise || {};
        const scales = warmScales(), easy = scales.filter(x => x.tier <= 3);
        const known = id => !!(id && scales.some(x => x.id === id));
        const st = {
          scale: known(p.scale) ? p.scale : known(saved.scale) ? saved.scale : 'major',
          tonic: Number.isInteger(p.tonic) ? p.tonic : Number.isInteger(saved.tonic) ? saved.tonic : 7,
          start: null, bpm: tempos()[drill] || 60, click: saved.click !== false
        };
        const persist = () => E.setSetting('visualise', { scale: st.scale, tonic: st.tonic, click: st.click });
        const prompt = h('div', { class: 'prompt' });
        // time seen in your head on this scale and key, while the timer runs
        const timeLbl = h('p', { class: 'small muted scaletime-line mn-aside', 'data-name': 'Time on this scale' });
        const keyName = () => spell(st.tonic, keyPrefersFlats(st.tonic, scaleOf(st.scale).steps[2] === 3));
        const paintTime = () => { timeLbl.textContent = scaleTimeText('v', st.scale, st.tonic, keyName()); };
        const clock = scaleClock('v', () => ({ scale: st.scale, tonic: st.tonic }), paintTime);
        const fb = Fretboard({});
        const fbWrap = h('div', { hidden: true }, fb.el);
        const setup = h('div', { class: 'stack mn-aside', 'data-name': 'What to picture' });
        const draw = () => {
          const sc = scaleOf(st.scale), ps = rootPositions(st.tonic);
          if (st.start === null || !ps.includes(st.start)) { const f = ((st.tonic - E.STRINGS[0].midi) % 12 + 12) % 12; st.start = ps.includes(Math.max(0, f - 1)) ? Math.max(0, f - 1) : ps[0]; }
          prompt.textContent = keyName() + ' ' + sc.name + ', frets ' + st.start + '–' + (st.start + 4);
          clock.flush(); paintTime();
          const notes = positionNotes(sc.steps, st.tonic, st.start);
          fb.mark(notes.map(n => ({ s: n.s, f: n.f, kind: n.deg === 0 ? 'root' : 'tone', label: degreeLabel(n.deg) })));
          fbWrap.hidden = true;
          setup.innerHTML = '';
          setup.append(
            h('div', { class: 'formgrid' },
              selectEl('vis-scale', 'Scale', scaleOptions(scales), st.scale, v => { st.scale = v; persist(); draw(); }),
              selectEl('vis-pos', 'Position', ps.map((f, i) => ({ value: String(f), text: (i + 1) + ' · frets ' + f + '–' + (f + 4) })), String(st.start), v => { st.start = +v; draw(); })),
            h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Key' }), keyChips(st.tonic, i => { st.tonic = i; st.start = null; persist(); draw(); })));
        };
        const surprise = () => {
          st.scale = easy[Math.floor(Math.random() * easy.length)].id; st.tonic = Math.floor(Math.random() * 12);
          const ps = rootPositions(st.tonic); st.start = ps[Math.floor(Math.random() * ps.length)];
          draw();
        };
        draw();
        const revealBtn = h('button', { class: 'btn brass', onclick: () => { fbWrap.hidden = !fbWrap.hidden; } }, 'Reveal / hide');
        card.append(h('h2', { class: 'mn-gone', text: 'See the neck in your head' }), prompt, pick('Pick another', setup, 'What to picture'), timeLbl, setup,
          h('p', { class: 'mn-aside', 'data-name': 'How to do it', text: 'Close your eyes. Picture the neck and "play" this scale in position, one note per click, up and down. Say each note name or degree under your breath. Then reveal it and check where you went wrong. The time counts while the click runs (turn the sound off to work in silence).' }),
          clickRow(st, () => {
            A.ensure();
            loop = A.Loop({ steps: 4, stepDur: () => 60 / st.bpm, onStep: (i, t) => { if (st.click) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.8); } });
            loop.start(); ctx.setActive(true);
            clock.start(); cleanupExtra = () => clock.stop(); // stopAll clears this, so it is set again on every start
          }, null, revealBtn),
          h('div', { class: 'row' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.click ? true : null, onchange: e => { st.click = e.target.checked; persist(); } }), 'Click sound'),
            h('button', { class: 'btn small ghost mn-act', onclick: () => statsPage({ section: 'scales' }) }, 'Time on every scale →')),
          h('div', { class: 'row' },
            h('button', { class: 'btn ghost mn-act', onclick: surprise }, 'Surprise me')),
          fbWrap,
          h('p', { class: 'small muted mn-aside', 'data-name': 'Why', text: 'Mental practice works: players who rehearse in their heads keep much of their progress. Do the same with a piece you are learning.' }));
      } else if (drill === 'arps') {
        // an arpeggio in one position, or a progression's chords one after another, pictured on the neck
        const p = ctx.params || {}, saved = E.state.settings.visArp || {};
        const S = () => E.STRINGS.map(x => x.midi);
        const ivOf = type => (QUAL.find(([k]) => k === type) || QUAL[QUAL.length - 1])[1];
        const known = id => ARP_ORDER.includes(id);
        const st = {
          mode: p.mode === 'changes' || (!p.chord && saved.mode === 'changes') ? 'changes' : 'one',
          chord: known(p.chord) ? p.chord : known(saved.chord) ? saved.chord : 'maj7',
          root: Number.isInteger(p.root) ? p.root : Number.isInteger(saved.root) ? saved.root : 7,
          prog: progOf(saved.prog || 'iiVI').id, key: Number.isInteger(saved.key) ? saved.key : 0, bars: saved.bars || 2,
          start: null, bpm: tempos()[drill] || 60, click: saved.click !== false
        };
        const persist = () => E.setSetting('visArp', { mode: st.mode, chord: st.chord, root: st.root, prog: st.prog, key: st.key, bars: st.bars, click: st.click });
        const prompt = h('div', { class: 'prompt' }), nextLbl = h('p', { class: 'small muted' });
        const fb = Fretboard({});
        const fbWrap = h('div', { hidden: true }, fb.el);
        const setup = h('div', { class: 'stack mn-aside', 'data-name': 'What to picture' });
        let chords = [], at = 0;
        const flatsOf = (root, minor) => keyPrefersFlats(root, minor);
        const symOf = c => prettySym(spell(c.root, flatsOf(st.key, !!progOf(st.prog).minor)) + c.type);
        const tones = (iv, root, flats, id) => iv.map(x => spell(root + x, flats) + ' (' + toneLabel(x, id) + ')').join(', ');
        const markWin = (W, id) => fb.mark(W.map(n => ({ s: n.s, f: n.f, kind: n.iv === 0 ? 'root' : 'tone', label: toneLabel(n.iv, id) })));
        const answer = h('p', { class: 'small muted', hidden: true });
        function showChord(i) {
          const c = chords[i]; if (!c) return;
          at = i;
          const iv = ivOf(c.type), flats = flatsOf(st.key, !!progOf(st.prog).minor);
          prompt.textContent = symOf(c) + ', frets ' + st.start + '–' + (st.start + 4);
          nextLbl.textContent = 'Next: ' + symOf(chords[(i + 1) % chords.length]);
          answer.textContent = tones(iv, c.root, flats, c.type === 'dim7' ? 'dim7' : '');
          markWin(windowNotes(iv, c.root, st.start, S(), false), c.type === 'dim7' ? 'dim7' : '');
        }
        const draw = () => {
          setup.innerHTML = ''; fbWrap.hidden = true; answer.hidden = true;
          const modeSeg = h('div', { class: 'seg' }, [['one', 'One arpeggio'], ['changes', 'Through the changes']].map(([k, t]) => h('button', { 'aria-pressed': st.mode === k ? 'true' : 'false', onclick: () => { st.mode = k; st.start = null; persist(); draw(); } }, t)));
          setup.append(modeSeg);
          if (st.mode === 'one') {
            const c = arpOf(st.chord), ps = arpPositions(st.root, S());
            if (st.start === null || !ps.includes(st.start)) { const f = ((st.root - S()[0]) % 12 + 12) % 12; st.start = ps.includes(Math.max(0, f - 1)) ? Math.max(0, f - 1) : ps[0]; }
            const flats = flatsOf(st.root, c.iv[1] === 3);
            prompt.textContent = spell(st.root, flats) + ' ' + c.name.toLowerCase() + ', frets ' + st.start + '–' + (st.start + 4);
            nextLbl.textContent = '';
            answer.textContent = tones(c.iv, st.root, flats, c.id);
            markWin(windowNotes(c.iv, st.root, st.start, S()), c.id);
            setup.append(
              h('div', { class: 'formgrid' },
                selectEl('visarp-chord', 'Arpeggio', ARP_ORDER.map(id => ({ value: id, text: arpOf(id).name })), st.chord, v => { st.chord = v; persist(); draw(); }),
                selectEl('visarp-pos', 'Position', ps.map((f, i) => ({ value: String(f), text: (i + 1) + ' · frets ' + f + '–' + (f + 4) })), String(st.start), v => { st.start = +v; draw(); })),
              h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Root' }), keyChips(st.root, i => { st.root = i; st.start = null; persist(); draw(); })));
          } else {
            chords = progChords(progOf(st.prog), st.key);
            st.start = bestPosition(chords, ivOf, st.key, S());
            showChord(0);
            setup.append(
              h('div', { class: 'formgrid' },
                selectEl('visarp-prog', 'Progression', PROGRESSIONS.map(x => ({ value: x.id, text: x.name })), st.prog, v => { st.prog = v; persist(); draw(); }),
                selectEl('visarp-bars', 'New chord every', [1, 2, 4].map(v => ({ value: String(v), text: v === 1 ? 'bar' : v + ' bars' })), String(st.bars), v => { st.bars = +v; persist(); })),
              h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Key' }), keyChips(st.key, i => { st.key = i; persist(); draw(); })));
          }
        };
        const surprise = () => {
          if (st.mode === 'one') { const easy = ARP_ORDER.filter(id => arpOf(id).tier <= 4); st.chord = easy[Math.floor(Math.random() * easy.length)]; st.root = Math.floor(Math.random() * 12); const ps = arpPositions(st.root, S()); draw(); st.start = ps[Math.floor(Math.random() * ps.length)]; }
          else { st.prog = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)].id; st.key = Math.floor(Math.random() * 12); }
          draw();
        };
        draw();
        const revealBtn = h('button', { class: 'btn brass', onclick: () => { fbWrap.hidden = !fbWrap.hidden; answer.hidden = fbWrap.hidden; } }, 'Reveal / hide');
        card.append(h('h2', { class: 'mn-gone', text: 'See arpeggios in your head' }), prompt, nextLbl, pick('Pick another', setup, 'What to picture'), setup,
          h('p', { class: 'mn-aside', 'data-name': 'How to do it', text: 'Close your eyes. Picture the neck and "play" the arpeggio in this position, one note per click, up and down from the lowest root. Say each chord tone under your breath (root, 3rd, 5th, 7th). Through the changes, the chord moves on every few bars: find its nearest note without moving your hand. Then reveal it and check.' }),
          clickRow(st, () => {
            A.ensure();
            const per = () => st.bars * 4;
            loop = A.Loop({ steps: 4, stepDur: () => 60 / st.bpm,
              onStep: (i, t) => { if (st.click) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.8); },
              onVisual: (() => { let beat = 0; return () => {
                if (st.mode === 'changes' && chords.length) {
                  if (beat && beat % per() === 0) { showChord((at + 1) % chords.length); fbWrap.hidden = true; answer.hidden = true; }
                  if (beat % per() === per() - 1) nextLbl.textContent = 'Next: ' + symOf(chords[(at + 1) % chords.length]) + ' →';
                }
                beat++;
              }; })() });
            loop.start(); ctx.setActive(true);
          }, null, revealBtn),
          h('div', { class: 'row' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.click ? true : null, onchange: e => { st.click = e.target.checked; persist(); } }), 'Click sound')),
          h('div', { class: 'row' },
            h('button', { class: 'btn ghost mn-act', onclick: surprise }, 'Surprise me')),
          answer, fbWrap,
          h('p', { class: 'small muted mn-aside', 'data-name': 'Spell it first', text: 'Spell each chord before you picture it: knowing that G7 is G B D F makes finding it on the neck much faster.' }));
      } else {
        // sing the degrees over a drone
        const pool = D.DEGREES.filter(x => x.tier <= 3);
        let tonic = 48 + Math.floor(Math.random() * 7), cur = null, n = 0;
        const prompt = h('div', { class: 'prompt' }), sub = h('p', { class: 'small muted' });
        const sungEl = h('div', { class: 'sung' });
        let inTuneSince = 0;
        const next = () => { cur = pool[Math.floor(Math.random() * pool.length)]; n++; inTuneSince = 0; sungEl.textContent = ''; sungEl.className = 'sung'; prompt.textContent = 'Sing ' + cur.id + ' (' + cur.solf + ' / ' + cur.sargam + ')'; sub.textContent = 'Round ' + n + '. Hold the note, then check it.'; };
        // with the mic, show how close the sung note is to the target degree (any octave)
        let pitchOff = null;
        const mic = MicToggle({ label: 'Let the app hear me sing', onLabel: 'Listening to your voice', hint: 'Headphones keep the drone out of the mic.',
          onOn: () => { pitchOff = Mic.on('pitch', ev => {
            let d = (ev.midi - (tonic + cur.semi)) % 12; if (d > 6) d -= 12; if (d < -6) d += 12;
            const c = Math.round(d * 100);
            if (Math.abs(c) <= 25) { if (!inTuneSince) inTuneSince = ev.t; } else inTuneSince = 0;
            const held = inTuneSince && ev.t - inTuneSince > 0.6;
            sungEl.className = 'sung' + (held ? ' ok' : Math.abs(c) <= 25 ? ' near' : '');
            sungEl.textContent = held ? '✓ ' + cur.id + ', in tune. Next degree when ready.' : 'You: ' + noteLabel(ev.midi).split(' ')[0] + ' · ' + (Math.abs(c) <= 25 ? 'close' : Math.abs(c) > 150 ? 'a different note' : c > 0 ? c + '¢ sharp' : -c + '¢ flat');
          }); },
          onOff: () => { if (pitchOff) pitchOff(); pitchOff = null; sungEl.textContent = ''; } });
        cleanupExtra = () => mic.cleanup();
        const droneBtn = h('button', { class: 'btn' }, 'Start drone');
        droneBtn.onclick = () => { A.ensure(); if (drone) { drone.stop(); drone = null; droneBtn.textContent = 'Start drone'; ctx.setActive(false); } else { drone = A.Drone(tonic); drone.start(); droneBtn.textContent = 'Stop drone'; ctx.setActive(true); } };
        next();
        ctx.dock({ play: h('button', { class: 'btn primary', onclick: () => { A.ensure(); A.fresh(); A.note(tonic + 12 + cur.semi, A.now() + 0.02, 0.8, 1.6); } }, '▶ Check'),
          extra: [h('button', { class: 'btn brass', onclick: next }, 'Next →')] });
        card.append(h('h2', { class: 'mn-gone', text: 'Sing the degrees' }),
          h('p', { class: 'mn-aside', 'data-name': 'How to do it', text: 'A drone holds the tonic (Sa, Do, 1). Sing the degree shown, hold it against the drone, then tap Check to hear the right note. Sing quietly; humming is fine.' }),
          droneBtn, prompt, sub, mic.el, sungEl,
          h('p', { class: 'small muted', text: 'Singing builds the same inner ear that lets you play what you hear.' }));
      }
    }
    drawSeg(); show();
    return () => stopAll();
  }
});
