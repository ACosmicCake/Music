/* World Woodshed — the Pocket neck: exercises for a portable practice neck with six strings and five frets, at Pan's
   request, to do anywhere with the phone beside it. The neck makes no sound of its own, so nothing here listens: the app
   plays the chords and notes, and you say how it went or tap. Shapes and steps are src/pocket.js, content src/content/pocket.js.
   Changes between chords are answers for the skill `switching`; how fast each pair goes is kept in settings.pocketBest. */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { h, s, tool, toast, pickFor, isMini } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { tempoText } from '../ui/dock.js';
import { chordBox } from '../ui/chordbox.js';
import { TapPad } from './rhythm.js';
import { selectEl } from './practice.js';
import { spell, keyPrefersFlats, QUAL } from '../theory.js';
import { pretty } from '../chordsym.js';
import { ARP_PATTERNS, PROGRESSIONS, progOf, progChords } from '../arpeggios.js';
import { warmScales } from '../routines.js';
import { POCKET, LEVELS, LOOPS, BARRES, FINGERS, ORDERS, TRILLS, pairId } from '../content/pocket.js';
import { TUNING, FRETS, shapeOf, chordRun, movesText, itemFor, parseItem, RACE, GOOD_SECS, raceResult, fingerSteps, scaleSteps, arpSteps, placesOf } from '../pocket.js';
import './chordbook.css';
import './pocket.css';

const STRING_NAMES = ['low E', 'A', 'D', 'G', 'B', 'high E'], FINGER_NAMES = ['open', 'index', 'middle', 'ring', 'little finger'];
const check = (on, label, onchange) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on ? true : null, onchange: e => onchange(e.target.checked) }), label);
const small = t => h('p', { class: 'small', text: t });
const aside = (name, ...kids) => h('div', { class: 'card stack mn-aside', 'data-name': name }, h('h3', { text: name }), ...kids);
const prefs = () => Object.assign({ what: 'auto', own: 'G D Em C', beats: 4, names: false, click: true, hear: true, barre: '2', kind: 'walk', order: '1234', pos: 1, pair: '12', mover: 4, scale: 'major', tonic: 7, start: 0, pattern: 'updown', prog: 'iiVI', key: 0, per: {} }, E.state.settings.pocket || {});
const save = v => E.setSetting('pocket', Object.assign(prefs(), v));
const BPM = { time: 60, lift: 60, barre: 60, fingers: 60, scale: 60, arp: 60 };
const bpmOf = ex => (E.state.settings.pocketBpm || {})[ex] || BPM[ex];
const bests = () => E.state.settings.pocketBest || {};
const setBest = (k, v) => E.setSetting('pocketBest', Object.assign({}, bests(), { [k]: v }));

/* ---------- the five frets, drawn as wide as the phone ---------- */
const N = { W: 330, nut: 34, fw: 58, top: 18, gap: 33 };
function Neck({ onTap } = {}) {
  const lefty = !!E.state.settings.lefty, X = x => (lefty ? N.W - x : x), Y = si => N.top + (5 - si) * N.gap, FX = f => (f ? N.nut + (f - 0.5) * N.fw : N.nut / 2);
  const H = N.top + 5 * N.gap + 34, bottom = Y(0) + 12, dots = s('g');
  const svg = s('svg', { viewBox: `0 0 ${N.W} ${H}`, class: 'pk-neck', role: 'img', 'aria-label': 'Five frets of a guitar neck, the high E string at the top' + (lefty ? ', left-handed' : '') });
  svg.append(s('rect', { class: 'wood', x: lefty ? N.W - N.nut - FRETS * N.fw : N.nut, y: N.top - 12, width: FRETS * N.fw, height: bottom - N.top + 12, rx: 4 }));
  [3, 5].forEach(f => svg.append(s('circle', { class: 'inlay', cx: X(FX(f)), cy: N.top + 2.5 * N.gap, r: 6 })));
  for (let f = 0; f <= FRETS; f++) svg.append(s('line', { class: f ? 'fret' : 'nut', x1: X(N.nut + f * N.fw), x2: X(N.nut + f * N.fw), y1: N.top - 12, y2: bottom }));
  for (let si = 0; si < 6; si++) svg.append(s('line', { class: 'str', x1: X(4), x2: X(N.nut + FRETS * N.fw), y1: Y(si), y2: Y(si), 'stroke-width': 1.2 + (5 - si) * 0.4 }));
  for (let f = 1; f <= FRETS; f++) svg.append(s('text', { class: 'fnum', x: X(FX(f)), y: H - 4 }, String(f)));
  svg.append(dots);
  if (onTap) svg.addEventListener('click', ev => {
    const m = svg.getScreenCTM(); if (!m) return;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()), x = X(p.x);
    onTap(Math.max(0, Math.min(5, Math.round(5 - (p.y - N.top) / N.gap))), Math.max(0, Math.min(FRETS, Math.ceil((x - N.nut) / N.fw))));
  });
  return { el: svg, mark: list => dots.replaceChildren(...list.flatMap(m => [
    s('circle', { class: 'pk-dot ' + m.kind, cx: X(FX(m.f)), cy: Y(m.s), r: m.kind === 'faint' ? 9 : 14 }), m.label ? s('text', { class: 'pk-lbl ' + m.kind, x: X(FX(m.f)), y: Y(m.s) }, m.label) : null].filter(Boolean))) };
}

/* ---------- a click with a count-in: onNote(n, t) as it is scheduled, onSee(n) as it sounds, n from 0 after the count-in ---------- */
function Runner({ ex, per = () => 1, onNote, onSee, onCount }) {
  let loop = null;
  const start = () => {
    const p = per(), lead = 4 * p;
    loop = A.Loop({ steps: 1, stepDur: () => 60 / bpmOf(ex) / p,
      onStep: (_, t, cycle) => { const beat = cycle % p === 0; if (beat && (prefs().click || cycle < lead)) A.hit(cycle % lead === 0 ? 'clickHi' : 'click', t, cycle % lead === 0 ? 0.8 : 0.5); if (cycle >= lead) onNote(cycle - lead, t); },
      onVisual: (_, cycle) => { if (cycle < lead) { if (cycle % p === 0) onCount(cycle / p + 1); } else onSee(cycle - lead); } });
    loop.start();
  };
  return { start, stop: () => { if (loop) loop.stop(); loop = null; }, get on() { return !!loop; } };
}
/* Start, tempo and options in the dock, for every exercise that runs on the click */
function transport(ctx, ex, { run, begin, end, extra, options, focus }) {
  const lbl = h('div', { class: 'big-number mono' }), btn = h('button', { class: 'btn primary' }, '▶ Start');
  const setBpm = v => { E.setSetting('pocketBpm', Object.assign({}, E.state.settings.pocketBpm, { [ex]: Math.max(30, Math.min(220, Math.round(v))) })); tempoText(lbl, bpmOf(ex)); };
  const stop = () => { if (!run.on) return; run.stop(); btn.textContent = '▶ Start'; ctx.setActive(false); end(); };
  const start = () => { A.ensure(); A.fresh(); begin(); run.start(); btn.textContent = '■ Stop'; ctx.setActive(true); };
  btn.onclick = () => (run.on ? stop() : start());
  tempoText(lbl, bpmOf(ex));
  ctx.dock({ play: btn, extra, tempo: { label: lbl, unit: '', nudge: d => setBpm(bpmOf(ex) + d) }, options, focus });
  return { stop, setBpm, again: change => { const was = run.on; stop(); change(); if (was) start(); } };
}
/* Clean and Not clean: how the last time round went, which moves the tempo */
const verdicts = (yes, no) => h('div', { class: 'row pk-how' }, h('button', { class: 'btn brass', type: 'button', onclick: yes }, 'Clean ✓ +4'), h('button', { class: 'btn', type: 'button', onclick: no }, 'Not clean −8'));
const soundChecks = what => [check(prefs().hear, 'Hear the ' + what, v => save({ hear: v })), check(prefs().click, 'Click', v => save({ click: v }))];

/* ---------- what to switch between ---------- */
const pairName = p => p.split(' ').map(pretty).join(' and ');
function whatOptions({ loops, own }) {
  const out = [{ value: 'auto', text: 'As I learn it (level ' + E.unlockedTier('switching') + ')' }];
  LEVELS.forEach((L, i) => out.push({ group: (i + 1) + '. ' + L.name, items: [{ value: 'l:' + i, text: 'All of level ' + (i + 1) }].concat(L.pairs.map(p => ({ value: 'p:' + pairId(p, L.closed), text: pairName(p) }))) }));
  if (loops) out.push({ group: 'Runs of chords', items: LOOPS.map(l => ({ value: 'r:' + l.id, text: l.name })) });
  if (own) out.push({ value: 'own', text: 'My own chords' });
  return out;
}
/* { id (a skill item, or null), text, closed, name } for the choice; a level or auto picks a new pair each time */
function pickWhat(what, ctx, not) {
  const [k, ref] = [what[0], what.slice(2)];
  if (what === 'own') return { id: null, text: prefs().own, closed: false, name: 'Your chords' };
  if (k === 'r') { const l = LOOPS.find(x => x.id === ref); if (l) return { id: null, text: l.chords, closed: !!l.closed, name: l.name }; }
  let item = k === 'p' ? E.universe('switching').find(x => x.id === ref) : null;
  for (let i = 0; !item || (i < 6 && k !== 'p' && item.id === not); i++) item = k === 'l' ? E.pick('switching', E.universe('switching').filter(x => x.tier === +ref + 1)) : pickFor('switching', ctx);
  const { pair, closed } = parseItem(item.id);
  return { id: item.id, text: pair, closed, name: 'Level ' + item.tier + '. ' + LEVELS[item.tier - 1].name };
}

/* a shape with its name over it; air: the hand is off the strings */
function shapeCard(cls) {
  const name = h('b', { class: 'pk-name' }), box = h('div', { class: 'pk-box' }), el = h('div', { class: 'pk-shape ' + cls }, h('span', { class: 'eyebrow', text: cls === 'now' ? 'Now' : 'Next' }), name, box);
  return { el, set(x, hide) { el.classList.toggle('air', !!x && !!x.air); name.textContent = !x ? '' : x.air ? 'Lift' : pretty(x.sym); box.replaceChildren(!x ? '' : hide && !x.air ? h('span', { class: 'pk-blank', text: '?' }) : chordBox(x.shape)); } };
}

/* ---------- Switch in time, Lift and land, Barre builder ---------- */
function chordPage(ex, body, ctx) {
  ctx.timeSkill = ex === 'barre' ? 'technique' : 'switching';
  const now = shapeCard('now'), next = shapeCard('next'), where = h('p', { class: 'small muted pk-where' }), dots = h('div', { class: 'pk-beats', 'aria-hidden': 'true' }), tip = h('p', { class: 'small pk-tip' });
  let what = null, slots = [], at = 0, rounds = 0, judged = 0;
  const air = ex !== 'time', beats = () => (prefs().beats === 1 && air ? 2 : prefs().beats);
  const ownIn = h('input', { type: 'text', class: 'pk-own', value: prefs().own, 'aria-label': 'My own chords', placeholder: 'G D Em C', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', onchange: () => { save({ own: ownIn.value.trim() }); t.again(() => load()); } });
  const ownBox = h('label', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'My own chords, with a space between' }), ownIn);

  function load(not) {
    let list;
    if (ex === 'barre') {
      const b = BARRES.find(x => x.id === prefs().barre) || BARRES[0], flat = /^x*(\d)\1*$/;
      what = { id: null, name: b.name };
      list = b.seq.map(x => ({ sym: flat.test(x) ? 'Fret ' + x[5] : 'Barre at ' + Math.min(...[...x].filter(c => c !== 'x').map(Number)), shape: shapeOf(x) }));
    } else {
      what = pickWhat(prefs().what, ctx, not);
      let r = chordRun(what.text, what.closed);
      const no = r.bad.map(x => '“' + x + '”').concat(r.none.map(x => pretty(x) + ' (no shape on five frets)'));
      if (no.length) toast('Left out: ' + no.join(', '));
      if (!r.list.length) { r = chordRun('G D Em C'); what.name = 'Type the chords you want, for example G D Em C'; }
      list = r.list.length === 2 && ex === 'lift' ? [r.list[0], r.list[0], r.list[1], r.list[1]] : r.list;
    }
    slots = air ? list.flatMap(x => [x, { air: true, sym: x.sym, shape: x.shape }]) : list;
    // in the air you are already shaping the next chord
    if (ex === 'lift') slots.forEach((x, i) => { if (x.air) { const y = slots[(i + 1) % slots.length]; x.sym = y.sym; x.shape = y.shape; } });
    at = 0; rounds = 0; judged = 0; show(0);
    ownBox.hidden = prefs().what !== 'own';
  }
  function show(i) {
    at = i;
    const x = slots[i], y = slots[(i + 1) % slots.length];
    now.set(x, prefs().names); next.set(y, prefs().names);
    where.textContent = what.name + (slots.length > 2 && !air ? ', chord ' + (i + 1) + ' of ' + slots.length : '');
    tip.textContent = ex === 'barre' ? (x.air ? 'Let go and shake the hand out.' : 'Press just behind the fret, on the bony side of the finger. Only as hard as it needs.')
      : air ? (x.air ? 'A centimetre off the strings, already in the shape of ' + pretty(x.sym) + '.' : 'All fingers land together.')
        : slots.length > 1 ? movesText(x.shape, y.shape) : 'Add another chord to switch to.';
  }
  const paintBeats = b => dots.replaceChildren(...Array.from({ length: beats() }, (_, i) => h('i', { class: i <= b ? 'on' : '' })));
  const run = Runner({ ex,
    onNote: (n, tm) => { const b = beats(), x = slots[Math.floor(n / b) % slots.length]; if (n % b === 0 && !x.air && prefs().hear) A.strum(x.shape.midis, tm, 0.6, 0.02, b * 60 / bpmOf(ex) * 0.95); },
    onSee: n => { const b = beats(), i = Math.floor(n / b) % slots.length; rounds = Math.floor(n / b / slots.length); if (n % b === 0) show(i); paintBeats(n % b); },
    onCount: n => { tip.textContent = 'Count-in: ' + n; } });
  const another = h('button', { class: 'btn', type: 'button', onclick: () => t.again(() => load(what.id)) }, 'Another');
  // Clean and Not clean answer for the pairs that went by since the last answer
  function judge(ok) {
    if (rounds <= judged) { toast('Go round it once first.'); return; }
    judged = rounds;
    if (ex === 'time') {
      const ids = new Set(slots.map((x, i) => itemFor(x.sym, slots[(i + 1) % slots.length].sym, what.closed)).filter(Boolean));
      ids.forEach(id => { E.record('switching', id, ok); ctx.tick(1); });
    }
    t.setBpm(bpmOf(ex) + (ok ? 4 : -8)); toast((ok ? 'Up to ' : 'Down to ') + bpmOf(ex) + ' bpm');
  }
  const card = h('div', { class: 'card stack pk-card' }, where, h('div', { class: 'pk-pair' }, now.el, next.el), dots, tip, verdicts(() => judge(true), () => judge(false)));
  const nums = ex === 'time' ? [8, 4, 2, 1] : [4, 2];
  const pick = ex === 'barre' ? selectEl('pk-barre', 'Barre', BARRES.map(b => ({ value: b.id, text: b.name })), prefs().barre, v => { save({ barre: v }); t.again(load); })
    : selectEl('pk-what', 'Switch between', whatOptions({ loops: true, own: true }), prefs().what, v => { save({ what: v }); t.again(() => load()); });
  const setup = aside('Set up', h('div', { class: 'formgrid' }, pick,
    selectEl('pk-beats', ex === 'time' ? 'New chord every' : 'Press and lift for', nums.map(n => ({ value: String(n), text: n + (n === 1 ? ' beat' : ' beats') })), String(nums.includes(prefs().beats) ? prefs().beats : 2), v => t.again(() => { save({ beats: +v }); paintBeats(-1); }))),
  ex === 'barre' ? '' : ownBox, ex === 'barre' ? '' : check(prefs().names, 'Names only, shapes from memory', v => { save({ names: v }); show(at); }), ...soundChecks('chords'));
  const read = { time: ['Look at the next shape, not the one you hold. The change starts in your head a beat before it starts in your hand.', 'Give up the last bit of the old chord rather than be late for the new one: the beat matters more than the note.', 'Clean means every finger down on the beat, close to its fret, with no hunting.'],
    lift: ['Press the shape, lift all the fingers a centimetre, keep the shape in the air, then land it with all of them at once.', 'If one finger always lands last, start with that one for a few rounds.', 'This is what makes a change fast: the hand learns one shape and not four fingers.'],
    barre: ['It starts at fret 5, where the frets are narrow and the strings give most. Fret 1 is the hardest place on the neck for a barre.', 'Roll the finger a little toward the thumb and pull with the weight of the arm. The thumb only steadies it.', 'The rest is part of it. Stop if the thumb or wrist hurts.'] }[ex];
  body.append(stage({ play: card, read: read.map(small), side: setup }));
  const t = transport(ctx, ex, { run, begin: () => { rounds = 0; judged = 0; show(0); paintBeats(-1); }, end: () => paintBeats(-1), extra: ex === 'barre' ? [] : [another], options: setup, focus: card });
  if (!nums.includes(prefs().beats)) save({ beats: 2 });
  load(); paintBeats(-1);
  return () => t.stop();
}

/* ---------- Quick switch ---------- */
function racePage(body, ctx) {
  ctx.timeSkill = 'switching';
  const now = shapeCard('now'), next = shapeCard('next'), where = h('p', { class: 'small muted pk-where' }), result = h('p', { class: 'pk-result', 'aria-live': 'polite' });
  let what = null, list = [], on = false, turn = 0, secs = [], t0 = 0;
  const known = v => /^(auto$|[lp]:)/.test(v), mode = () => (known(prefs().what) ? prefs().what : 'auto');
  const hear = x => { if (prefs().hear) { A.fresh(); A.strum(x.shape.midis, A.now() + 0.01, 0.6, 0.02, 1.2); } };
  const label = t => { pad.el.textContent = t; };
  const paint = () => { now.set(list[turn % 2], false); next.set(list[(turn + 1) % 2], prefs().names); };
  function load(not) {
    what = pickWhat(mode(), ctx, not); list = chordRun(what.text, what.closed).list; on = false; turn = 0; secs = [];
    const best = bests()[what.id]; where.textContent = what.name + (best ? '. Best: ' + best + ' s a change' : '. A new pair');
    paint(); label('Hold ' + pretty(list[0].sym) + ', then tap to go');
  }
  function tap(ev) {
    A.ensure();
    const t = ev && ev.timeStamp ? ev.timeStamp : performance.now();
    if (!on) { if (secs.length) { load(what.id); result.textContent = ''; return; } on = true; ctx.setActive(true); t0 = t; result.textContent = movesText(list[0].shape, list[1].shape); label('Tap when ' + pretty(list[1].sym) + ' is down'); return; }
    if (t - t0 < 150) return; // a bounce, no hand is this fast
    secs.push((t - t0) / 1000); t0 = t; turn++; hear(list[turn % 2]); paint();
    if (secs.length < RACE) { result.textContent = secs[secs.length - 1].toFixed(1) + ' s, ' + (RACE - secs.length) + ' to go'; label('Tap when ' + pretty(list[(turn + 1) % 2].sym) + ' is down'); return; }
    on = false; ctx.setActive(false);
    const r = raceResult(secs); if (!r) { result.textContent = 'That took a while, so it isn’t counted.'; label('Tap for another go'); return; }
    const best = bests()[what.id], isBest = !best || r.secs < best;
    E.record('switching', what.id, r.ok, { score: r.score }); ctx.tick(1);
    if (isBest) setBest(what.id, r.secs);
    result.textContent = r.secs.toFixed(1) + ' s a change. ' + (best && isBest ? 'Your best, from ' + best.toFixed(1) + '.' : best ? 'Your best is ' + best.toFixed(1) + '.' : r.ok ? 'Quick enough for a song.' : 'Under ' + GOOD_SECS + ' s is the goal.');
    label('Tap for the next pair');
  }
  const pad = TapPad(tap, ''), padBox = h('div', { class: 'pk-pad pad-live' }, pad.el);
  const card = h('div', { class: 'card stack pk-card' }, where, h('div', { class: 'pk-pair' }, now.el, next.el), result, padBox);
  const setup = aside('Set up', h('div', { class: 'formgrid' }, selectEl('pk-what', 'Switch between', whatOptions({}), mode(), v => { save({ what: v }); result.textContent = ''; load(); })),
    check(prefs().names, 'Hide the next shape', v => { save({ names: v }); paint(); }), check(prefs().hear, 'Hear the chords', v => save({ hear: v })));
  body.append(stage({ play: card, side: setup, read: [small('Your fretting hand makes the change, your other hand taps the phone when every finger is down. Eight changes, there and back, and the middle time counts.'), small('Tap only when the shape is really ready. A fast tap on a half-made chord teaches the half-made chord.'), small('Under ' + GOOD_SECS + ' seconds a change opens the next level. Slow pairs come back sooner.')] }));
  ctx.dock({ extra: [h('button', { class: 'btn', type: 'button', onclick: () => { ctx.setActive(false); result.textContent = ''; load(what.id); } }, 'Another pair')], options: setup });
  load();
  return () => pad.cleanup();
}

/* ---------- Finger patterns, scales, arpeggios ---------- */
const keyName = (t, minor) => spell(t, keyPrefersFlats(t, minor)), ivOf = type => (QUAL.find(([k]) => k === type) || QUAL[QUAL.length - 1])[1];
function stepPage(ex, body, ctx) {
  ctx.timeSkill = 'technique';
  const neck = Neck(), title = h('div', { class: 'prompt pk-title' }), line = h('p', { class: 'small pk-tip', 'aria-live': 'off' });
  let steps = [], chords = [], back = [], key = '', name = '', rounds = 0, judged = 0;
  const DEF = { fingers: 2, scale: 2, arp: 2 }, per = () => (prefs().per || {})[ex] || DEF[ex];
  function build() {
    const p = prefs(); chords = []; back = [];
    if (ex === 'fingers') {
      const f = FINGERS.find(x => x.id === p.kind) || FINGERS[0];
      steps = fingerSteps(f.id, p); name = f.name; line.textContent = f.about;
      key = ['f', f.id, f.id === 'walk' ? p.order : f.id === 'trill' ? p.pair : f.id === 'hold' ? p.mover : '', p.pos].join(':');
      if (f.id === 'walk') name = 'Fingers ' + [...p.order].join(' ');
      if (f.id === 'trill') name = 'Hammer and pull, ' + [...p.pair].join(' and ');
    } else if (ex === 'scale') {
      const sc = warmScales().find(x => x.id === p.scale) || warmScales()[0];
      steps = scaleSteps(sc.steps, p.tonic, p.start, p.pattern); name = keyName(p.tonic, sc.steps.includes(3)) + ' ' + sc.name; key = ['s', sc.id, p.tonic, p.start, p.pattern].join(':');
      line.textContent = p.start ? 'Frets 1 to 5, no open strings.' : 'Open strings and frets 1 to 4.';
    } else {
      const g = progOf(p.prog), flats = keyPrefersFlats(p.key, !!g.minor);
      chords = progChords(g, p.key).map(c => ({ iv: ivOf(c.type), root: c.root, id: c.type === 'dim7' ? 'dim7' : '', name: pretty(spell(c.root, flats).replace('♭', 'b').replace('♯', '#') + c.type) }));
      steps = arpSteps(chords, p.start, 4 * per()); name = g.name; key = ['a', g.id, p.key, p.start].join(':');
      line.textContent = 'Starts on ' + chords[0].name + ', a new chord every bar.';
    }
    const seen = new Set();
    if (ex !== 'fingers') steps.forEach(n => { const k = n.s + ':' + n.f + ':' + (n.chord ?? ''); if (!seen.has(k)) { seen.add(k); back.push(n); } });
    title.textContent = name + (bests()[key] ? ' · best ' + bests()[key] : ''); see(0, true);
  }
  function see(i, idle) {
    const n = steps[i], y = steps[(i + 1) % steps.length], same = (a, b) => a.s === b.s && a.f === b.f, lbl = q => (ex === 'arp' ? q.label : String(q.k || 0));
    // the whole scale or chord faintly behind the note to play now and the one after it
    const bg = ex === 'fingers' ? (n.hold || []).map(q => Object.assign({ kind: 'hold', label: String(q.k) }, q)) : back.filter(q => q.chord === n.chord && !same(q, n) && !same(q, y)).map(q => ({ s: q.s, f: q.f, kind: 'faint', label: ex === 'arp' ? q.label : '' }));
    neck.mark(bg.concat(!same(n, y) && !bg.some(q => q.kind === 'hold' && same(q, y)) ? [{ s: y.s, f: y.f, kind: 'after', label: lbl(y) }] : [], [{ s: n.s, f: n.f, kind: 'now', label: lbl(n) }]));
    if (idle) return;
    line.textContent = chords.length ? chords[n.chord].name + ', then ' + chords[(n.chord + 1) % chords.length].name
      : (n.how === 'hammer' ? 'Hammer: ' : n.how === 'pull' ? 'Pull off to: ' : '') + STRING_NAMES[n.s] + ' string, ' + (n.f ? 'fret ' + n.f + ', ' + FINGER_NAMES[n.k] : 'open');
  }
  const run = Runner({ ex, per,
    onNote: (n, tm) => { const x = steps[n % steps.length]; if (prefs().hear) A.note(x.m, tm, x.how ? 0.55 : 0.75, 60 / bpmOf(ex) / per() * 1.1); },
    onSee: n => { rounds = Math.floor(n / steps.length); see(n % steps.length); },
    onCount: n => { line.textContent = 'Count-in: ' + n; } });
  function judge(ok) {
    if (rounds <= judged) { toast('Go through it once first.'); return; }
    judged = rounds;
    if (ok && bpmOf(ex) > (bests()[key] || 0)) { setBest(key, bpmOf(ex)); title.textContent = name + ' · best ' + bpmOf(ex); }
    t.setBpm(bpmOf(ex) + (ok ? 4 : -8)); ctx.tick(1); toast((ok ? 'Up to ' : 'Down to ') + bpmOf(ex) + ' bpm');
  }
  const card = h('div', { class: 'card stack pk-card' }, title, neck.el, line, verdicts(() => judge(true), () => judge(false)));
  const setup = aside('Set up'), set = v => t.again(() => { save(v); build(); drawSetup(); });
  const opt = (id, label, list, k, num) => selectEl('pk-' + id, label, list, String(prefs()[k]), v => set({ [k]: num ? +v : v })), o = (v, text) => ({ value: String(v), text });
  function drawSetup() {
    const p = prefs(), keys = D.NOTE_NAMES.map((n, i) => o(i, n)), frets = opt('start', 'Frets', [o(0, 'Open strings to fret 4'), o(1, 'Frets 1 to 5, none open')], 'start', true);
    const own = ex === 'fingers' ? [opt('kind', 'Pattern', FINGERS.map(f => o(f.id, f.name)), 'kind'),
      p.kind === 'walk' ? opt('order', 'Finger order', ORDERS.map(x => o(x, [...x].join(' '))), 'order') : p.kind === 'trill' ? opt('pair', 'Fingers', TRILLS.map(x => o(x, [...x].join(' and '))), 'pair') : p.kind === 'hold' ? opt('mover', 'The finger that moves', [1, 2, 3, 4].map(k => o(k, FINGER_NAMES[k])), 'mover', true) : null,
      opt('pos', 'Frets', [o(1, '1 to 4'), o(2, '2 to 5 (easier)')], 'pos', true)]
      : ex === 'scale' ? [opt('scale', 'Scale', warmScales().map(x => o(x.id, x.name)), 'scale'), opt('tonic', 'Key', keys, 'tonic', true), frets, opt('pattern', 'Pattern', Object.entries(ARP_PATTERNS).filter(([k]) => k !== 'inversions').map(([k, v]) => o(k, v)), 'pattern')]
        : [opt('prog', 'Chords', PROGRESSIONS.map(x => o(x.id, x.name)), 'prog'), opt('key', 'Key', keys, 'key', true), frets];
    setup.replaceChildren(h('h3', { text: 'Set up' }), h('div', { class: 'formgrid' }, own.filter(Boolean),
      selectEl('pk-per', 'Notes per beat', [1, 2, 3, 4].map(n => o(n, String(n))), String(per()), v => set({ per: Object.assign({}, prefs().per, { [ex]: +v }) }))), ...soundChecks('notes'));
  }
  const read = { fingers: ['Slow and even beats fast. Keep the fingers that wait close over the strings.', 'Number 1 is the index, 4 the little finger. Orders with 3 and 4 side by side are the hard ones, because those two fingers share tendons.', 'Stop when the hand tires. Two or three minutes at a time is plenty.'],
    scale: ['Five frets hold every note of the scale, so nothing is missing: a bigger neck only repeats it higher up.', 'The full dot is the note now, the ring the one after it, and the number is the finger. Say the note or its degree as you go.', 'Frets 1 to 5 with none open is a shape you can move anywhere on a guitar.'],
    arp: ['Each chord takes up at the note nearest to where the last one stopped, so your hand never jumps.', 'The labels are chord tones: R the root, then the 3rd, 5th and 7th. Aim to see the next chord’s 3rd before it comes.', 'On a guitar the same line works as a solo.'] }[ex];
  body.append(stage({ play: card, read: read.map(small), side: setup }));
  const t = transport(ctx, ex, { run, begin: () => { rounds = 0; judged = 0; }, end: () => build(), options: setup, focus: card });
  build(); drawSetup();
  return () => t.stop();
}

/* ---------- Find the notes ---------- */
function notesPage(body, ctx) {
  ctx.timeSkill = 'fretboard';
  const prompt = h('div', { class: 'prompt pk-title', 'aria-live': 'polite' }), line = h('p', { class: 'small pk-tip', 'aria-live': 'polite' });
  const NATURAL = [0, 2, 4, 5, 7, 9, 11];
  let want = -1, places = [], found = [], wrong = [], missed = new Set(), done = false, t0 = 0;
  // places count for Fretboard notes when the app's guitar is tuned as this neck is
  const same = E.STRINGS.every((x, i) => x.midi === TUNING[i]);
  const rec = (si, ok, got) => { if (same) E.record('fretboard', E.STRINGS[si].id + ':' + want, ok, got === undefined ? {} : { confused: E.STRINGS[si].id + ':' + got }); };
  const paint = () => neck.mark(found.map(x => Object.assign({ kind: 'good', label: D.NOTE_NAMES[want] }, x)).concat(wrong.map(x => Object.assign({ kind: 'bad', label: D.NOTE_NAMES[(TUNING[x.s] + x.f) % 12] }, x))));
  const has = (l, si, f) => l.some(x => x.s === si && x.f === f);
  const neck = Neck({ onTap: (si, f) => {
    A.ensure(); if (prefs().hear) A.note(TUNING[si] + f, A.now() + 0.01, 0.8, 1.2);
    if (done || has(found, si, f) || has(wrong, si, f)) return;
    if (has(places, si, f)) { found.push({ s: si, f }); if (!missed.has(si)) rec(si, true); wrong = []; }
    // a string that has the note, tapped at the wrong fret, is a miss for that string
    else { wrong = [{ s: si, f }]; if (places.some(x => x.s === si) && !missed.has(si)) { missed.add(si); rec(si, false, (TUNING[si] + f) % 12); } }
    paint();
    if (found.length === places.length) { done = true; ctx.tick(1); line.textContent = 'All ' + places.length + ' in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s.'; } else line.textContent = has(wrong, si, f) ? 'That is ' + D.NOTE_FULL[(TUNING[si] + f) % 12] + '. ' + (places.length - found.length) + ' to go.' : (places.length - found.length) + ' to go.';
  } });
  function next() {
    const pool = (prefs().sharps ? [...Array(12).keys()] : NATURAL).filter(x => x !== want);
    want = pool[Math.floor(Math.random() * pool.length)]; places = placesOf(want); found = []; wrong = []; missed = new Set(); done = false; t0 = performance.now();
    prompt.textContent = 'Find every ' + D.NOTE_FULL[want]; line.textContent = places.length + ' places, open strings included.'; paint();
  }
  const show = () => { found = places.slice(); wrong = []; done = true; paint(); line.textContent = 'Here they are: ' + places.map(x => STRING_NAMES[x.s] + ' ' + (x.f || 'open')).join(', ') + '.'; };
  const setup = aside('Set up', check(prefs().sharps, 'Sharps and flats too', v => { save({ sharps: v }); next(); }), check(prefs().hear, 'Hear the notes', v => save({ hear: v })));
  const card = h('div', { class: 'card stack pk-card' }, prompt, neck.el, line);
  body.append(stage({ play: card, side: setup, read: [small('Press each place on the pocket neck first, say the note, then tap it here to check. Or press them all and use Show me.'), small('Look for octaves: the same note is two strings up and two frets along, or three frets along when you cross to the B string.'), same ? small('What you tap counts for Fretboard notes too.') : ''] }));
  ctx.dock({ play: h('button', { class: 'btn primary', type: 'button', onclick: next }, 'Next note'), extra: [h('button', { class: 'btn', type: 'button', onclick: show }, 'Show me')], options: setup });
  next();
}

const PAGE = { race: racePage, notes: notesPage }, STEPS = ['fingers', 'scale', 'arp'];
tool('pocket', {
  item: ['ex'], tab: 'skills', skill: 'switching', title: 'Pocket neck', eyebrow: 'Hands · six strings, five frets',
  desc: 'For a portable practice neck with six strings and five frets: switching chords in time and against the clock, barres, finger patterns, scales, arpeggios and finding notes. Everything stays on frets 1 to 5 in standard tuning, and the app makes the sound.',
  render(body, ctx) {
    const holder = h('div', { class: 'section' }); body.append(holder);
    let off = null;
    const clear = () => { if (off) off(); off = null; ctx.setActive(false); holder.innerHTML = ''; };
    function list() {
      clear(); ctx.dock(null); ctx.head(null); ctx.timeSkill = null;
      const tiles = l => h('div', { class: 'tools' }, l.map(x => h('button', { class: 'tile', onclick: () => open(x.id) }, h('span', { class: 't-title', text: x.name }), h('span', { class: 't-desc', text: x.desc }), h('span', { class: 't-meter', text: BPM[x.id] && (E.state.settings.pocketBpm || {})[x.id] ? bpmOf(x.id) + ' bpm' : '' }))));
      const sec = (name, l) => h('section', { class: 'stack' }, h('h2', { class: 'eyebrow', text: name }), tiles(l));
      holder.append(sec('Switch chords', POCKET.filter(x => x.chords)), sec('More on five frets', POCKET.filter(x => !x.chords)));
      if (!isMini()) holder.append(h('p', { class: 'small muted', text: 'No pocket neck with you? All of these work on the first five frets of a guitar in standard tuning.' }));
    }
    function open(id) {
      const x = POCKET.find(y => y.id === id); if (!x) { list(); return; }
      ctx.showItem({ ex: id }); clear(); save({ ex: id });
      ctx.head({ title: x.name, sub: x.desc, eyebrow: 'Pocket neck', all: ['All exercises', () => ctx.toList(list)], thing: { kind: 'tool', id: 'pocket', name: x.name, sub: x.desc, block: { type: 'pocket', settings: { drill: id } } } });
      off = (PAGE[id] || (STEPS.includes(id) ? (b, c) => stepPage(id, b, c) : (b, c) => chordPage(id, b, c)))(holder, ctx) || null;
    }
    const asked = (ctx.params || {}).ex;
    // a review or a contrast drill of the skill goes straight to the changes
    if (asked) open(asked); else if ((ctx.params || {}).contrast || ctx.block) open('race'); else list();
    return () => { if (off) off(); };
  }
});
