/* World Woodshed — Call & response and Finish the phrase: the band keeps going, the app plays, you answer in time. In
   Call & response you play its phrase straight back, notes and rhythm (or, in your own time, the notes only). In Finish the
   phrase you carry its opening on and land on a named tone of the next chord. The phrases and the judging are plain
   functions in src/content/respond.js. The guitar is heard through the mic, or tapped on the neck; without either, in Finish
   the phrase, you say yourself whether you landed. */
import A from '../audio.js';
import D from '../data.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { h, tool, rand, choice, noteName, Fretboard, positionsOfPc, pickFor } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { stage } from '../ui/layout.js';
import { MicToggle } from '../ui/mic.js';
import { selectEl } from './practice.js';
import { Band } from '../band.js';
import { parseChord, prettySym } from '../theory.js';
import { keepAwake } from '../native.js';
import { callPhrase, homeOf, judgeAnswer, answerWords, finishCard, judgeLanding, landingWords, MOVES } from '../content/respond.js';
import './respond.css';

const pc = m => ((Math.round(m) % 12) + 12) % 12;
const plainSym = s => s.replace(/♭/g, 'b').replace(/♯/g, '#');
const FOURS = () => Object.keys(D.GROOVES).filter(g => Math.round(D.GROOVES[g].steps / D.GROOVES[g].spb) === 4);
const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const BARS = 4; // every round is four bars
const known = (skill, id) => { const it = ((E.state.skills[skill] || {}).items || {})[id]; return !!it && it.n >= 3 && it.ema >= 0.7; };
const seg = (label, opts, cur, on) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === cur), onclick: e => { [...e.target.parentNode.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.target))); on(k); } }, t)));
const P = l => l.map(t => h('p', { class: 'small', text: t }));

/* What both share: the page, the band in rounds of four bars, and every note you play placed on its beats. key: the settings;
   barsFor(round) → four chord symbols, notesFor(round) → the app's notes, onBeat({ round, bar, beat, b (0 to 15) }), heard(note).
   → { card, state, fb, notes(round, from, to), start, stop, running, ... } */
function Rounds(body, ctx, { key, bpm: bpm0, barsFor, notesFor, onBeat, onNote, onStart, onStop, grooves, read, options, micHint }) {
  const o = () => Object.assign({ bpm: bpm0, groove: 'auto', phones: false }, E.state.settings[key] || {}), save = v => E.setSetting(key, Object.assign(o(), v));
  const card = h('div', { class: 'card stack rs-card' }), state = h('div', { class: 'rs-state', 'aria-live': 'polite' }), dots = h('div', { class: 'rs-dots', 'aria-hidden': 'true' }, Array.from({ length: 4 }, () => h('i')));
  const playBtn = h('button', { class: 'btn primary', onclick: () => (band ? stop() : start()) }, '▶ Start'), bpmLbl = h('div', { class: 'big-number mono' });
  let band = null, got = [], micOff = null;
  const where = t => { const x = band && band.barAt(t); return x ? { round: x.chorus, at: x.bi * 4 + (t - x.t) / band.beatDur() } : null; };
  function take(midi, t, tapped) {
    if (!band) { if (onNote) onNote(midi, null, tapped); return; }
    const w = where(t); if (!w) return;
    got.push({ round: w.round, at: w.at, midi }); if (got.length > 200) got.shift();
    if (onNote) onNote(midi, w, tapped);
  }
  const fb = Fretboard({ onTap: (si, f) => { A.ensure(); const m = E.STRINGS[si].midi + f; A.note(m, A.now() + 0.01, 0.8, 0.9); take(m, A.heard(), true); } });
  // on speakers the mic hears the band too: the chords drop out and the bass's notes are left alone
  const parts = () => ({ drums: true, bass: true, comp: !mic.on || o().phones });
  const mic = MicToggle({ label: 'Answer by playing', onLabel: 'Listening to your guitar', hint: micHint,
    onOn: () => { micOff = Mic.on('note', ev => { if (band && !o().phones && ev.midi < 51.5) return; take(ev.midi, ev.t - Mic.latencyMs() / 1000, false); }); if (band) band.set({ parts: parts() }); },
    onOff: () => { if (micOff) micOff(); micOff = null; if (band) band.set({ parts: parts() }); } });
  function start() {
    A.ensure(); A.fresh(); got = [];
    if (onStart) onStart();
    const g = o().groove, gid = g !== 'auto' && FOURS().includes(g) ? g : choice(grooves());
    const bars = c => barsFor(c).map(s => [parseChord(plainSym(s))]);
    band = Band({ bars: bars(0), barsFor: bars, groove: D.GROOVES[gid], grooveId: gid, bpm: () => o().bpm, parts: parts(), comp: 'piano', feel: 'two', countIn: true, melody: { notes: [], notesFor, on: true },
      onCount: n => { card.classList.remove('rs-you'); state.textContent = n + '…'; },
      onBeat: ({ bar, beat, chorus }) => { if (!band) return; [...dots.children].forEach((d, i) => d.classList.toggle('on', i === beat)); onBeat({ round: chorus, bar, beat, b: bar * 4 + beat }); } });
    band.start(); swing = gid === 'swing' || gid === 'shuffle';
    playBtn.textContent = '■ Stop'; ctx.setActive(true); keepAwake(true, key);
  }
  let swing = false;
  function stop() {
    if (band) band.stop(); band = null;
    playBtn.textContent = '▶ Start'; ctx.setActive(false); keepAwake(false, key); card.classList.remove('rs-you');
    [...dots.children].forEach(d => d.classList.remove('on')); if (onStop) onStop();
  }
  const setup = h('div', { class: 'card stack mn-aside', 'data-name': 'Set up' });
  function drawSetup() {
    setup.replaceChildren(h('h3', { text: 'Set up' }), ...(options ? options(o(), save) : []),
      selectEl('rs-groove-' + key, 'Groove', [{ value: 'auto', text: 'One that fits' }].concat(FOURS().map(g => ({ value: g, text: D.GROOVES[g].name || g }))), o().groove, v => { save({ groove: v }); if (band) { stop(); start(); } }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o().phones ? true : null, onchange: e => { save({ phones: e.target.checked }); if (band) band.set({ parts: parts() }); } }), 'I’m wearing headphones'),
      h('p', { class: 'small muted', text: 'With headphones the mic hears only you, so the whole band plays. On speakers the chords drop out while the mic listens, and it leaves the bass’s low notes alone.' }));
  }
  drawSetup();
  body.append(stage({ play: card, read: P(read), side: setup }));
  ctx.dock({ play: playBtn, tempo: { label: bpmLbl, unit: '', nudge: d => { save({ bpm: Math.max(50, Math.min(180, o().bpm + d)) }); tempoText(bpmLbl, o().bpm); } }, mic, focus: card });
  tempoText(bpmLbl, o().bpm);
  return {
    card, state, dots, fb, mic, playBtn, o, save, start, stop, drawSetup, running: () => !!band,
    // where the band's swing puts an off-beat
    place: b => { const f = b - Math.floor(b); return swing && Math.abs(f - 0.5) < 1e-6 ? Math.floor(b) + (o().bpm < 110 ? 0.66 : 0.63) : b; },
    notes: (round, from, to) => got.map(x => ({ at: x.at + (x.round - round) * BARS * 4 - from, midi: x.midi })).filter(x => x.at >= -0.45 && x.at < to - from + 0.45),
    cleanup: () => { if (band) band.stop(); band = null; mic.cleanup(); keepAwake(false, key); }
  };
}

/* ---------- Call & response ---------- */
tool('callresp', {
  quiet: true, tab: 'play', skill: 'callresp', title: 'Call & response', eyebrow: 'Play · ear to hands',
  desc: 'The band plays, the app calls a phrase and you play it straight back in time, notes and rhythm. Use the mic, tap the neck, or say yourself how it went. Any octave counts.',
  render(body, ctx) {
    let tonic = rand(52, 59), rounds = [], q = null, played = [], asked = 0, right = 0, autoT = null;
    const slow = () => R.o().mode === 'slow';
    const pickPhrase = keep => {
      const item = pickFor('callresp', ctx), li = D.LICK_ITEMS.find(x => x.id === item.id), sc = D.SCALES.find(s => s.id === li.scale);
      return Object.assign({ id: item.id, sc, li, help: false, tonic }, callPhrase({ steps: sc.steps, len: li.len }, tonic, Math.random, !known('callresp', item.id) && li.len < 4), keep);
    };
    /* a round: a one-bar phrase is called twice and answered twice, a two-bar one once each. Missed, it comes round once more
       with its notes on the neck, which doesn't count. */
    const windows = r => (r.bars === 1 ? [[4, 8], [12, 16]] : [[8, 16]]);
    const judge = (n, w) => judgeAnswer(rounds[n].notes, R.notes(n, w[0], w[1]).filter(x => x.at < w[1] - w[0] - 0.3 || x.at < 0.45), { place: R.place });
    // with no mic and nothing tapped the app can't tell, so it asks instead
    const heard = n => R.mic.on || R.notes(n, 0, 16).length > 0;
    const roundOf = n => {
      while (rounds.length <= n) {
        const last = rounds[rounds.length - 1], n0 = rounds.length - 1;
        const missed = last && !last.help && heard(n0) && !windows(last).some(w => judge(n0, w).ok);
        rounds.push(missed ? Object.assign({}, last, { help: true, best: null }) : pickPhrase());
      }
      return rounds[n];
    };
    // the next round is decided when it starts; until then the band only needs to know it stays in the key
    const barsFor = n => { const r = rounds[Math.min(n, rounds.length - 1)] || roundOf(0); return Array(BARS).fill(ROOTS[tonic % 12] + homeOf(r.sc.id).q); };
    const notesFor = n => { const r = roundOf(n); return r.bars === 1 ? r.notes.concat(r.notes.map(x => Object.assign({}, x, { s: x.s + 8, e: x.e + 8 }))) : r.notes; };
    const R = Rounds(body, ctx, {
      key: 'callresp', bpm: 84, micHint: 'Play right after the call, in any octave.', barsFor, notesFor,
      grooves: () => homeOf(roundOf(0).sc.id).grooves,
      read: ['The app plays a phrase, you play it straight back while the band keeps going. A short phrase comes twice; the better answer counts.', 'Sing it in your head while it plays, rhythm first. The rhythm is what makes it sound like the same phrase.', 'Miss both and it comes round once more with the notes on the neck.', 'In my own time drops the band: hear the phrase as often as you like and find its notes.'],
      options: (o, save) => [h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Answer' }), seg('Answer', [['band', 'With the band'], ['slow', 'In my own time']], o.mode || 'band', v => { if (R.running()) R.stop(); save({ mode: v }); setMode(); }))],
      onStart: () => { tonic = rand(52, 59); rounds = []; fbk.hidden = true; R.fb.clear(); },
      onStop: () => { R.state.textContent = 'Press Start: two bars count you in.'; slots.replaceChildren(); },
      onBeat({ round, b }) {
        const r = rounds[round]; if (!r) return;
        const ws = windows(r), mine = ws.some(w => b >= w[0] && b < w[1]), first = r.bars === 1 ? b % 8 < 4 : b < 8;
        R.card.classList.toggle('rs-you', mine);
        R.state.textContent = first ? 'Listen' : 'Your turn';
        if (b === 0) { sub.textContent = r.li.len + ' notes · ' + r.sc.name + ' in ' + noteName(tonic) + (r.help ? ' · once more, with help' : ''); paintSlots(r, null); if (r.help) showNeck(r); else if (!rounds[round - 1]) R.fb.clear(); }
        // an answer is looked at one beat after its bar, when the mic has named the last note
        if (b === 9 && r.bars === 1 && heard(round)) report(r, judge(round, ws[0]), false);
        if (b === 1 && round) { const p = rounds[round - 1]; if (heard(round - 1)) report(p, judge(round - 1, windows(p).pop()), true); else askYou(p); }
      },
      onNote: (midi, w, tapped) => { if (!w && slow()) slowNote(midi, tapped); }
    });
    const prompt = h('div', { class: 'prompt', text: 'Play it back' }), sub = h('p', { class: 'small muted' }), tally = h('span', { class: 'small muted' }), slots = h('div', { class: 'row mono rs-slots', 'aria-hidden': 'true' }), fbk = h('div', { class: 'feedback', hidden: true, role: 'status' }), row = h('div', { class: 'row' });
    R.card.append(h('div', { class: 'spread cq-head' }, h('div', {}, prompt, sub), tally), h('div', { class: 'rs-now' }, R.state, R.dots), slots, fbk, row, R.fb.el);

    const paintSlots = (r, j) => slots.replaceChildren(...r.notes.map((n, i) => { const x = j && j.notes[i], ok = x && x.pitch; return h('span', { class: 'chip' + (x ? (ok && (x.time === 'ok' || j.slow) ? ' right' : ok ? ' near' : ' wrong') : ''), text: (ok || r.help ? noteName(n.midi) : '·') + (ok && !j.slow && x.time === 'late' ? ' late' : ok && !j.slow && x.time === 'early' ? ' early' : '') }); }));
    const showNeck = r => {
      let at = 5; const list = r.notes.map(n => { const c = E.STRINGS.map((s, si) => ({ s: si, f: n.midi - s.midi })).filter(x => x.f >= 0 && x.f <= 12).sort((x, y) => Math.abs(x.f - at) - Math.abs(y.f - at))[0]; if (c) at = c.f; return c; });
      const by = new Map(); list.forEach((x, i) => { if (!x) return; const k = x.s + ':' + x.f; by.set(k, Object.assign({}, x, { kind: 'g3', label: (by.has(k) ? by.get(k).label + ',' : '') + (i + 1) })); });
      R.fb.mark([...by.values()]);
    };
    function askYou(r) {
      if (r.help) return;
      const say = ok => { fbk.hidden = true; asked++; if (ok) right++; tally.textContent = right + ' of ' + asked; ctx.tick(1); E.record('callresp', r.id, ok); };
      fbk.hidden = false; fbk.className = 'feedback rs-ask'; fbk.replaceChildren(h('b', { text: 'Played it back?' }), h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: () => say(true) }, 'Got it'), h('button', { class: 'btn small', type: 'button', onclick: () => say(false) }, 'Not quite')));
    }
    function report(r, j, last) {
      paintSlots(r, j); fbk.hidden = false;
      if (!r.best || j.score > r.best.score) r.best = j;
      fbk.className = 'feedback ' + (j.ok ? 'ok' : 'no');
      fbk.replaceChildren(h('b', { text: j.ok ? 'That’s it. ' : last ? 'Not quite. ' : 'Again. ' }), h('span', { text: answerWords(j) }));
      if (!last) return;
      ctx.tick(1);
      if (r.help) { R.fb.clear(); return; }
      asked++; if (r.best.ok) right++;
      tally.textContent = right + ' of ' + asked;
      E.record('callresp', r.id, r.best.ok, { score: r.best.score });
    }

    /* in your own time: no band, the notes in order, no rhythm asked */
    const giveBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => slowCheck(true) }, 'Show answer'), undoBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { if (q && !q.done) { played.pop(); paintPlayed(); } } }, 'Undo'), nextBtn = h('button', { class: 'btn small brass', type: 'button', onclick: () => slowNext() }, 'Next →');
    const paintPlayed = () => slots.replaceChildren(...q.notes.map((_, i) => h('span', { class: 'chip', text: played[i] !== undefined ? noteName(Math.round(played[i])) : '·' })));
    function hearIt() {
      A.ensure(); A.fresh(); const t = A.now() + 0.05, beat = 60 / R.o().bpm, third = q.sc.steps.includes(3) && !q.sc.steps.includes(4) ? 3 : 4;
      A.strum([tonic - 12, tonic - 5, tonic, tonic + third], t, 0.4, 0.02, 0.9);
      q.notes.forEach(n => A.note(n.midi, t + 1.1 + n.s * beat, 0.85, (n.e - n.s) * beat));
      Mic.muteUntil(t + 1.1 + q.notes[q.notes.length - 1].e * beat + 0.4 + Mic.latencyMs() / 1000);
    }
    function slowNext() { tonic = rand(52, 59); q = pickPhrase(); played = []; fbk.hidden = true; R.fb.clear(); sub.textContent = q.li.len + ' notes · ' + q.sc.name + ' in ' + noteName(tonic); R.state.textContent = 'Find its notes, in order'; paintPlayed(); clearTimeout(autoT); autoT = setTimeout(hearIt, 150); }
    function slowNote(midi) { if (!q || q.done) return; played.push(midi); paintPlayed(); if (played.length === q.notes.length) slowCheck(false); }
    function slowCheck(gaveUp) {
      if (!q || q.done) return; q.done = true;
      const j = { slow: true, notes: q.notes.map((n, i) => ({ pitch: !gaveUp && played[i] !== undefined && pc(played[i]) === pc(n.midi) })) }, n = j.notes.filter(x => x.pitch).length, ok = n === q.notes.length;
      asked++; if (ok) right++; tally.textContent = right + ' of ' + asked; ctx.tick(1);
      // the notes alone are the easier half of it, so they count for a little less
      E.record('callresp', q.id, ok, { score: gaveUp ? 0 : 0.9 * n / q.notes.length });
      paintSlots(Object.assign({}, q, { help: true }), j); showNeck(q);
      fbk.hidden = false; fbk.className = 'feedback ' + (ok ? 'ok' : 'no'); fbk.replaceChildren(h('b', { text: ok ? 'Right. ' : gaveUp ? 'Here it is. ' : n + ' of ' + q.notes.length + ' right. ' }), h('span', { text: 'The numbers on the neck show one way to play it.' }));
    }
    const hearBtn = h('button', { class: 'btn small', type: 'button', onclick: hearIt }, '▶ Hear it');
    function setMode() {
      const s = slow(); clearTimeout(autoT); R.dots.hidden = s; row.hidden = !s; row.replaceChildren(...(s ? [hearBtn, undoBtn, giveBtn, nextBtn] : [])); R.playBtn.hidden = s; fbk.hidden = true; slots.replaceChildren(); R.fb.clear(); sub.textContent = '';
      if (s) slowNext(); else { q = null; R.state.textContent = 'Press Start: two bars count you in.'; }
    }
    setMode();
    return () => { clearTimeout(autoT); R.cleanup(); };
  }
});

/* ---------- Finish the phrase ---------- */
tool('finish', {
  quiet: true, tab: 'skills', skill: 'finish', title: 'Finish the phrase', eyebrow: 'Improvise · land on the chord',
  desc: 'The app opens a phrase over one chord. You carry it on and land on a named note of the next chord, right on the 1, while the band plays.',
  render(body, ctx) {
    let rounds = [], asked = 0, right = 0, seen = -1, waiting = null;
    // four rounds in one key, then a new one
    const roundOf = n => { while (rounds.length <= n) { const i = rounds.length; rounds.push(finishCard(pickFor('finish', ctx).id, Math.random, i % 4 ? rounds[i - 1].key : null)); } return rounds[n]; };
    const R = Rounds(body, ctx, {
      key: 'finish', bpm: 80, micHint: 'It listens for the note you land on at the chord change.',
      barsFor: n => { const c = roundOf(n); return [c.from, c.from, c.to, c.to]; }, notesFor: n => roundOf(n).open,
      grooves: () => roundOf(0).grooves,
      read: ['One bar is the app’s, one is yours, and then the chord changes. The note you play on that 1 is what people hear as the end of your sentence.', 'Find the landing note first, then work back: a step above it, a step below it, then the note itself.', 'Keep the app’s rhythm or its last two notes going, so it sounds like one idea.', 'No mic? Tap the neck in time, or say yourself whether you landed.'],
      onStart: () => { rounds = []; seen = -1; waiting = null; fbk.hidden = true; }, onStop: () => { idle(); },
      onBeat({ round, bar, beat, b }) {
        const c = rounds[round]; if (!c) return;
        if (b === 0 || seen !== round) { seen = round; show(c); }
        R.card.classList.toggle('rs-you', bar === 1 || b === 8);
        R.state.textContent = bar === 0 ? 'Listen' : bar === 1 ? 'Carry it on…' + (beat === 3 ? ' land!' : '') : bar === 2 ? (beat === 0 ? c.note + '!' : 'Let it ring') : 'Next in ' + (4 - beat);
        from.classList.toggle('on', bar < 2); to.classList.toggle('on', bar >= 2);
        if (b === 10) judge(round);
        if (b === 12) { const n = roundOf(round + 1); next.textContent = 'Next: ' + n.from + ' to ' + n.to + ', the ' + n.toneName + ' (' + n.note + ')'; }
      }
    });
    const prompt = h('div', { class: 'prompt' }), sub = h('p', { class: 'small muted' }), tally = h('span', { class: 'small muted' }), from = h('span', { class: 'rs-chord' }), to = h('span', { class: 'rs-chord' }), next = h('p', { class: 'small muted rs-next' }), fbk = h('div', { class: 'feedback', hidden: true, role: 'status' });
    R.card.append(h('div', { class: 'spread cq-head' }, h('div', {}, prompt, sub), tally), h('div', { class: 'rs-chords' }, from, h('span', { 'aria-hidden': 'true', text: '→' }), to), h('div', { class: 'rs-now' }, R.state, R.dots), next, fbk, R.fb.el);
    function show(c) {
      const help = !known('finish', c.id) || R.o().show === 'on';
      prompt.textContent = 'Land on the ' + c.toneName + ' of ' + c.to; sub.textContent = MOVES[c.id.split(':')[0]].name + (help ? '. It is ' + c.note + '.' : '. Find it yourself.');
      from.textContent = prettySym(plainSym(c.from)); to.textContent = prettySym(plainSym(c.to)); next.textContent = '';
      R.fb.clear(); if (help) R.fb.mark(positionsOfPc([c.target]).map(p => Object.assign(p, { kind: 'g3', label: c.note })));
    }
    function idle() { const c = finishCard(rounds.length ? rounds[Math.max(0, seen)].id : 'VI:3', Math.random, rounds.length ? rounds[Math.max(0, seen)].key : 0); show(c); R.state.textContent = 'Press Start: two bars count you in.'; from.classList.remove('on'); to.classList.remove('on'); }
    function score(c, ok, s) { asked++; if (ok) right++; tally.textContent = right + ' of ' + asked; ctx.tick(1); E.record('finish', c.id, ok, { score: s }); }
    function judge(n) {
      const c = rounds[n], got = R.notes(n, 4, 10), j = judgeLanding(c, got);
      fbk.hidden = false; waiting = null;
      if (!got.length && !R.mic.on) {
        // nothing heard and no mic: your own ears say
        waiting = c; fbk.className = 'feedback rs-ask';
        const say = ok => () => { if (waiting !== c) return; waiting = null; score(c, ok, ok ? 0.85 : 0.2); fbk.className = 'feedback ' + (ok ? 'ok' : 'no'); fbk.replaceChildren(h('span', { text: ok ? 'Good. It comes back a little later.' : 'It comes back soon. ' + c.note + ' is the ' + c.toneName + ' of ' + c.to + '.' })); };
        fbk.replaceChildren(h('span', { text: 'Did you land on ' + c.note + '?' }), h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: say(true) }, 'Landed it'), h('button', { class: 'btn small ghost', type: 'button', onclick: say(false) }, 'Missed')));
        return;
      }
      score(c, j.ok, j.score);
      fbk.className = 'feedback ' + (j.ok ? 'ok' : 'no'); fbk.replaceChildren(h('span', { text: landingWords(c, j) }));
      R.fb.mark(positionsOfPc([c.target]).map(p => Object.assign(p, { kind: 'good', label: c.note })));
    }
    idle();
    return () => R.cleanup();
  }
});
