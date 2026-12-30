/* World Woodshed — Chord charts (Train → Guitar → Reading and writing): read a lead-sheet chord chart and
   play it in time. A chart comes from src/chartgen.js (pop, jazz, blues, funk or free with no key, at four
   levels of chord vocabulary, with repeats, endings and pushes), from one you type, or from a Repertoire tune.
   It plays over the Repertoire band (bass and drums, the piano if you want it) or a click, after a count-in,
   with a cursor on the bar and the chord being played; the next chord's shape can be shown, easy to hold and near where your
   hand is (src/chordshapes.js). With the mic on, each chord you strum is checked against the chart
   (heardFits in src/chordsym.js) and marked ✓ or ✗. Tap any chord for the ways to play it (the chord lookup). */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { h, tool, tapButton, toast, pickFor } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { MicToggle } from '../ui/mic.js';
import { keepAwake } from '../native.js';
import { parseChord } from '../theory.js';
import { Band } from '../band.js';
import { parseSym, pretty, heardFits, rootSpelling, pcOf } from '../chordsym.js';
import { STYLES, LEVELS, LENGTHS, makeChart, playOrder, parseOwnChart, fromBars, transposeChart, seeded, keyPrefersFlats, keepReading, pastReadings } from '../chartgen.js';
import { playable } from '../mytunes.js';
import { ChordEar } from '../chordid.js';
import { planShapes as planChart } from '../chordshapes.js';
import { chordBox } from '../ui/chordbox.js';
import { shapesOf, openChordSheet } from './chordbook.js';
import './chordbook.css';
import './chartread.css';
import { stage } from '../ui/layout.js';

const GROOVE_IDS = ['swing', 'bossa', 'funk', 'rock', 'shuffle', 'son', 'reggae', 'bolero'];
const beatsOf = id => { const g = D.GROOVES[id]; return g ? Math.round(g.steps / g.spb) || 4 : 4; };
const DENSITY = [['one', '1 a bar'], ['two', 'Up to 2'], ['four', 'Up to 4']];
const HINT_FAMS = [['auto', 'Best for the chart'], ['grip', 'Full grips'], ['shell', 'Shells'], ['drop2', 'Drop 2'], ['drop3', 'Drop 3'], ['rootless', 'Rootless']];
const OWN_EXAMPLE = '[A] |: Dm9 | G13 | Cmaj9 | A7alt :|\n[B] Fm7 >Bb13 | Ebmaj7#11 | Dm7b5 | G7b9#11 |';

tool('chartread', {
  tab: 'skills', skill: 'reading', title: 'Chord charts', eyebrow: 'Reading · chord symbols in time',
  desc: 'Read a chord chart and play it in time with the band or a click: pop, jazz, blues, funk or free charts with no key, in triads up to altered and extended chords, with repeats, endings and pushes. Tap any chord to see the ways to play it.',
  render(body, ctx) {
    const saved = E.state.settings.chartRead || {};
    const st = Object.assign({ src: 'new', style: 'jazz', level: 2, length: 'medium', density: 'two', pushes: false, key: 'any', seed: 1, own: OWN_EXAMPLE, tune: 'autumn', shift: 0,
      backing: 'band', groove: 'auto', piano: false, bpm: null, hint: true, hintFam: 'auto', loop: false }, saved);
    // from the plan: the style and level due, on a new chart
    if (ctx.params && ctx.params.auto) { const [style, level] = pickFor('chartread', ctx).id.split(':'); Object.assign(st, { src: 'new', style, level: +level, seed: (Math.random() * 1e9) | 0, bpm: null }); }
    const persist = () => E.setSetting('chartRead', Object.assign({}, st));
    /* readings are kept: heard by the mic, or how you say it went. A new chart's count in the Chord charts skill. */
    const readingId = () => (st.src === 'new' ? st.style + ':' + st.level : st.src === 'tune' ? 'tune:' + st.tune : 'own');
    function keep(score, right, of) {
      const id = readingId();
      if (st.src === 'new') E.record('chartread', id, score >= 0.8, { score });
      if (of) { st.log = keepReading(st.log, { t: Date.now(), id, right, of, bpm }); persist(); }
      ctx.tick(1);
    }
    let chart = null, order = [], errors = [];
    // beats in a bar: four, but three for a waltz and two (of a dotted quarter) for a zamba in 6/8
    const bpb = () => (chart && chart.bpb) || 4;
    // the groove picked, if it has the chart's bar; otherwise the chart's own
    const grooveOf = () => (st.groove !== 'auto' && D.GROOVES[st.groove] && beatsOf(st.groove) === bpb() ? st.groove : D.GROOVES[chart.groove] ? chart.groove : 'swing');
    let running = null; // { stop, t0, bd, slots, ... }
    let bpm = st.bpm || 100;

    /* ---------- the chart ---------- */
    function build() {
      errors = [];
      if (st.src === 'own') {
        const r = parseOwnChart(st.own); chart = r.chart; errors = r.errors;
      } else if (st.src === 'tune') {
        const t = tuneList().find(x => x.id === st.tune) || tuneList()[0];
        st.tune = t.id;
        chart = fromBars(t.bars, t.form, t.name, beatsOf(t.groove));
        if (st.shift) chart = transposeChart(chart, st.shift);
        chart.bpm = t.bpm; chart.groove = t.groove;
      } else {
        chart = makeChart({ style: st.style, level: st.level, length: st.length, density: st.density, pushes: st.pushes, key: st.key === 'any' ? null : +st.key, rng: seeded(st.seed) });
      }
      order = playOrder(chart);
      if (!st.bpm) bpm = chart.bpm || 100;
      shapePlan = null;
    }
    function tuneList() {
      const mine = (E.listTunes ? E.listTunes() : []).map(playable).filter(Boolean);
      return D.TUNES.concat(mine);
    }

    /* ---------- the shapes to play, kept near one another ---------- */
    let shapePlan = null;
    function famsFor() {
      if (st.hintFam !== 'auto') return [st.hintFam, 'grip', 'triad'];
      const lv = st.src === 'new' ? st.level : 3;
      return lv <= 1 ? ['grip', 'triad'] : lv === 2 ? ['grip', 'shell', 'drop2'] : ['drop2', 'shell', 'rootless', 'grip'];
    }
    function planShapes() {
      // one shape per chord as played: easy to hold, and near the ones around it (src/chordshapes.js)
      shapePlan = planChart(slotsOf().map(sl => ({ c: parseSym(sl.sym), beats: sl.end - sl.start })), shapesOf, famsFor(), st.hintFam === 'auto' ? 0.5 : 4);
    }
    /* the chords as played: { k (played bar), bar (written), j, sym, start, end } in beats from the first downbeat */
    function slotsOf() {
      const out = [];
      order.forEach((b, k) => chart.bars[b].chords.forEach((c, j) => out.push({ k, bar: b, j, sym: c.sym, start: k * bpb() + c.at - (c.push && (k || c.at) ? 0.5 : 0) })));
      out.forEach((s, i) => { s.end = i + 1 < out.length ? out[i + 1].start : order.length * bpb(); });
      return out;
    }

    /* ---------- layout ---------- */
    const setupCard = h('div', { class: 'card stack' });
    const playCard = h('div', { class: 'card stack cr-play' });
    const chartCard = h('div', { class: 'card stack cr-chartcard' });
    // the chart first; where it comes from and how it plays are the options
    const setUp = h('div', { class: 'stack' }, setupCard, playCard);
    body.append(stage({ play: chartCard, side: setUp }));

    function drawSetup() {
      setupCard.innerHTML = '';
      setupCard.append(h('div', { class: 'seg big', role: 'group', 'aria-label': 'Where the chart comes from' },
        [['new', 'New chart'], ['own', 'Your chart'], ['tune', 'A tune']].map(([k, t]) => h('button', { 'aria-pressed': String(st.src === k), onclick: () => { if (st.src === k) return; stop(); st.src = k; st.bpm = null; persist(); build(); drawAll(); } }, t))));
      if (st.src === 'new') {
        const chips = (label, list, cur, set) => h('div', { class: 'stack cr-opt' }, h('span', { class: 'eyebrow', text: label }),
          h('div', { class: 'chips', role: 'group', 'aria-label': label }, list.map(([k, t, title]) => h('button', { class: 'chip', title: title || null, 'aria-pressed': String(cur === k), onclick: () => { set(k); stop(); st.seed = (Math.random() * 1e9) | 0; st.bpm = null; persist(); build(); drawAll(); } }, t))));
        const keySel = h('select', { 'aria-label': 'Key', onchange: () => { st.key = keySel.value; stop(); st.seed = (Math.random() * 1e9) | 0; persist(); build(); drawAll(); } },
          h('option', { value: 'any', text: 'Any key' }), Array.from({ length: 12 }, (_, pc) => h('option', { value: String(pc), text: pretty(rootSpelling(pc, keyPrefersFlats(pc, false))) })));
        keySel.value = String(st.key);
        setupCard.append(
          chips('Style', STYLES.map(s => [s.id, s.name, s.about]), st.style, v => { st.style = v; }),
          chips('Chords', LEVELS.map(l => [l.id, l.name, l.about]), st.level, v => { st.level = v; }),
          h('div', { class: 'cr-row2' },
            chips('Length', LENGTHS.map(l => [l.id, l.name]), st.length, v => { st.length = v; }),
            chips('Chords a bar', DENSITY, st.density, v => { st.density = v; })),
          h('div', { class: 'row cr-row3' },
            h('label', { class: 'row small' }, h('input', { type: 'checkbox', checked: st.pushes || st.style === 'funk', disabled: st.style === 'funk', onchange: e => { st.pushes = e.target.checked; stop(); persist(); build(); drawAll(); } }), st.style === 'funk' ? 'Pushes (always in funk)' : 'Pushes'),
            h('label', { class: 'row small' }, 'Key ', keySel),
            h('button', { class: 'btn brass', onclick: () => { stop(); st.seed = (Math.random() * 1e9) | 0; persist(); build(); drawAll(); } }, '↻ New chart')),
          h('p', { class: 'small muted', text: (STYLES.find(s => s.id === st.style) || STYLES[0]).about }));
      } else if (st.src === 'own') {
        // what you type is kept as you type it, read or not
        const ta = h('textarea', { class: 'cr-own', rows: 5, spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Your chord chart', oninput: () => { mine = null; exBtn.textContent = 'Example'; st.draft = ta.value.slice(0, 4000); persist(); } });
        let mine = null; // your own text while the example stands in its place
        const exBtn = h('button', { class: 'btn ghost', onclick: () => {
          if (mine !== null) { ta.value = mine; mine = null; } else { mine = ta.value; ta.value = OWN_EXAMPLE; }
          exBtn.textContent = mine === null ? 'Example' : 'Back to mine';
        } }, 'Example');
        ta.value = st.draft ?? st.own;
        setupCard.append(ta,
          h('p', { class: 'small muted', text: 'Bars split by | or new lines, one to four chords a bar (two or four share it evenly, three are 2 + 1 + 1 beats). % repeats the bar before. |: and :| are repeat signs, 1. and 2. start the endings, [A] names a section, and > before a chord pushes it an eighth early. Any chord the lookup reads works, slash chords too.' }),
          errors.length ? h('ul', { class: 'small bad-text' }, errors.slice(0, 6).map(e => h('li', { text: e }))) : '',
          h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: () => { st.own = ta.value.slice(0, 4000); st.draft = null; stop(); persist(); build(); drawAll(); } }, 'Read this chart'),
            exBtn));
      } else {
        const list = tuneList();
        const groups = [...new Set(list.map(t => t.group || 'Tunes'))];
        const sel = h('select', { 'aria-label': 'Tune', onchange: () => { st.tune = sel.value; st.shift = 0; st.bpm = null; stop(); persist(); build(); drawAll(); } },
          groups.map(g => h('optgroup', { label: g }, list.filter(t => (t.group || 'Tunes') === g).map(t => h('option', { value: t.id, text: t.name })))));
        sel.value = st.tune;
        const shiftSel = h('select', { 'aria-label': 'Key', onchange: () => { st.shift = +shiftSel.value; stop(); persist(); build(); drawAll(); } },
          Array.from({ length: 12 }, (_, i) => i - 5).map(k => h('option', { value: String(k), text: k === 0 ? 'As written' : (k > 0 ? 'Up ' : 'Down ') + Math.abs(k) + (Math.abs(k) === 1 ? ' half step' : ' half steps') })));
        shiftSel.value = String(st.shift);
        setupCard.append(h('div', { class: 'row' }, h('label', { class: 'row small' }, 'Tune ', sel), h('label', { class: 'row small' }, 'Key ', shiftSel)),
          h('p', { class: 'small muted', text: 'The Repertoire gym’s tunes and your own, read as a chart. The band follows the form.' }));
      }
    }

    /* ---------- play controls ---------- */
    const nowEl = h('div', { class: 'cr-now', 'aria-live': 'polite' });
    const resultEl = h('p', { class: 'small cr-result', hidden: true });
    let tempo;
    const playBtn = h('button', { class: 'btn primary', onclick: () => (running ? stop() : start()) }, '▶ Play');
    const newBtn = h('button', { class: 'btn', onclick: () => { stop(); st.seed = (Math.random() * 1e9) | 0; persist(); build(); drawAll(); } }, '↻ New');
    const tempoLbl = h('span', { class: 'mono small' });
    let earOff = null, ear = null, lastOnset = -1;
    const mic = MicToggle({ label: 'Check my chords', onLabel: 'Listening to your chords', hint: 'Headphones help: the mic hears the band too.',
      onOn: () => {
        keepAwake(true, 'chartread');
        ear = ChordEar(Mic.sampleRate || A.ensure().sampleRate, { onChord: heard });
        const a = Mic.on('block', (buf, t0) => ear && ear.push(buf, t0));
        const b = Mic.on('onset', ev => { if (ev.own) return; lastOnset = ev.t; if (ear) ear.strum(ev.t); });
        earOff = () => { a(); b(); };
      },
      onOff: () => { keepAwake(false, 'chartread'); if (earOff) earOff(); earOff = null; ear = null; } });

    function drawPlay() {
      playCard.innerHTML = '';
      playBtn.textContent = running ? '■ Stop' : '▶ Play'; newBtn.hidden = st.src !== 'new';
      tempo = h('input', { type: 'range', min: 40, max: 260, value: bpm, 'aria-label': 'Tempo', disabled: !!running, oninput: () => { bpm = +tempo.value; tempoText(tempoLbl, bpm); st.bpm = bpm; persist(); } });
      tempoText(tempoLbl, bpm);
      const tap = tapButton(v => { if (running) return; bpm = Math.max(40, Math.min(260, v)); tempo.value = bpm; tempoText(tempoLbl, bpm); st.bpm = bpm; persist(); }, { min: 40, max: 260 });
      const grooveSel = h('select', { 'aria-label': 'Groove', disabled: !!running, onchange: () => { st.groove = grooveSel.value; persist(); } },
        h('option', { value: 'auto', text: 'Groove: ' + ((D.GROOVES[chart.groove] || D.GROOVES.swing).name) }), GROOVE_IDS.filter(g => D.GROOVES[g] && beatsOf(g) === bpb()).map(g => h('option', { value: g, text: D.GROOVES[g].name })));
      grooveSel.value = [...grooveSel.options].some(o => o.value === st.groove) ? st.groove : 'auto';
      const famSel = h('select', { 'aria-label': 'Shapes to show', onchange: () => { st.hintFam = famSel.value; persist(); shapePlan = null; drawNow(curSlot); } }, HINT_FAMS.map(([k, t]) => h('option', { value: k, text: t })));
      famSel.value = st.hintFam;
      const toggle = (label, key, after) => h('label', { class: 'row small' }, h('input', { type: 'checkbox', checked: !!st[key], onchange: e => { st[key] = e.target.checked; persist(); if (after) after(); } }), label);
      playCard.append(
        h('div', { class: 'row cr-transport' }, toggle('🔁 Loop', 'loop', () => drawNow(curSlot)), h('div', { class: 'row cr-tempo' }, tempo, tap)),
        h('div', { class: 'row cr-back' },
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Backing' }, [['band', 'Band'], ['click', 'Click']].map(([k, t]) => h('button', { 'aria-pressed': String(st.backing === k), disabled: !!running, onclick: () => { st.backing = k; persist(); drawPlay(); } }, t))),
          st.backing === 'band' ? grooveSel : null,
          st.backing === 'band' ? toggle('Piano too', 'piano', () => { if (running && running.band) running.band.set({ parts: { drums: true, bass: true, comp: st.piano } }); }) : null),
        h('div', { class: 'row cr-hint' }, toggle('Show the shapes', 'hint', () => drawNow(curSlot)), st.hint ? famSel : null));
    }

    /* ---------- the chart on screen ---------- */
    let barEls = [], chordEls = [];
    function drawChart() {
      chartCard.innerHTML = '';
      barEls = []; chordEls = [];
      const played = order.length, written = chart.bars.length;
      chartCard.append(nowEl,
        h('div', { class: 'spread cr-title mn-gone' }, h('h3', { text: chart.title }),
          h('span', { class: 'small muted', text: written + ' bars' + (played !== written ? ', ' + played + ' played' : '') })));
      if (!chart.bars.length) { chartCard.append(h('p', { class: 'muted', text: 'No bars to read yet.' })); return; }
      const sheet = h('div', { class: 'cr-chart', role: 'list', 'aria-label': 'Chord chart' });
      let line = null, inLine = 0;
      const secAt = new Map(chart.sections.map(s => [s.at, s.label]));
      chart.bars.forEach((b, i) => {
        if (!line || inLine === 4 || (secAt.has(i) && inLine)) { line = h('div', { class: 'cr-line' }); sheet.append(line); inLine = 0; }
        const end = (chart.endings || []).find(e => i >= e[0] && i <= e[1]);
        const cls = ['cr-bar'];
        if (chart.repeats.some(r => r[0] === i)) cls.push('rep-start');
        if (chart.repeats.some(r => r[1] === i)) cls.push('rep-end');
        if (end) cls.push('ending'); if (end && end[0] === i) cls.push('ending-first');
        if (i === written - 1) cls.push('final');
        const cells = b.chords.map(c => {
          const p = parseSym(c.sym);
          const m = /^([A-G][#b]?)([^/]*)(\/.*)?$/.exec(c.sym) || [null, c.sym, '', ''];
          const el = h('button', { class: 'cr-chord' + (c.push ? ' push' : ''), 'aria-label': (c.push ? 'pushed, ' : '') + (p ? pretty(c.sym) + ', ' + p.name : c.sym) + '. Ways to play it',
            onclick: () => openChordSheet(c.sym) },
          c.push ? h('span', { class: 'cr-push', 'aria-hidden': 'true', text: '^' }) : null,
          h('span', { class: 'cr-root', text: pretty(m[1]) }), m[2] ? h('span', { class: 'cr-q', text: pretty('C' + m[2]).slice(1) }) : null,
          m[3] ? h('span', { class: 'cr-bass', text: '/' + pretty(m[3].slice(1)) }) : null);
          return el;
        });
        chordEls[i] = cells;
        // long symbols get a smaller type; two that still don't fit share the bar on two lines
        const chars = b.chords.reduce((a, c) => a + pretty(c.sym).length, 0);
        if (chars > (b.chords.length > 1 ? 8 : 7)) cls.push('tight');
        const bar = h('div', { class: cls.join(' '), role: 'listitem', 'data-n': String(b.chords.length) },
          secAt.has(i) ? h('span', { class: 'cr-sec', text: secAt.get(i) }) : null,
          end && end[0] === i ? h('span', { class: 'cr-end', text: end[2] + '.' }) : null,
          h('div', { class: 'cr-cells' }, cells));
        barEls[i] = bar;
        line.append(bar); inLine++;
      });
      chartCard.append(sheet, h('p', { class: 'small muted', text: 'Tap a chord to see the ways to play it. ^ over a chord is a push: play it on the & before its beat.' }));
      drawNow(curSlot);
    }

    /* the strip at the top of the chart: the chord now and the next one, with shapes when asked */
    let curSlot = -1;
    function drawNow(i) {
      nowEl.innerHTML = '';
      const slots = slotsOf();
      if (!slots.length) return;
      if (st.hint && !shapePlan) planShapes();
      const at = Math.max(0, i), now = slots[at], next = slots[at + 1] || (st.loop ? slots[0] : null);
      const cell = (sl, idx, label) => {
        if (!sl) return h('div', { class: 'cr-nowcell muted' }, h('span', { class: 'eyebrow', text: label }), h('b', { class: 'cr-nowsym', text: 'End' }));
        const sh = st.hint && shapePlan ? shapePlan[idx] : null;
        return h('div', { class: 'cr-nowcell' + (label === 'Next' ? ' next' : '') }, h('span', { class: 'eyebrow', text: label }), h('b', { class: 'cr-nowsym', text: pretty(sl.sym) }),
          sh ? chordBox(sh, { cls: 'cr-box' }) : null);
      };
      nowEl.append(cell(now, at, i < 0 ? 'First' : 'Now'), cell(next, next === slots[0] && at + 1 >= slots.length ? 0 : at + 1, 'Next'));
    }

    /* ---------- playing ---------- */
    function highlight(k, beat) {
      const b = order[k];
      barEls.forEach((el, i) => el && el.classList.toggle('on', i === b));
      const chords = chart.bars[b].chords;
      let j = 0; chords.forEach((c, x) => { if (c.at <= beat + 0.01) j = x; });
      chordEls.forEach((list, i) => list && list.forEach((el, x) => el.classList.toggle('on', i === b && x === j)));
      const el = barEls[b];
      if (el && beat === 0) {
        const r = el.getBoundingClientRect();
        if (r.top < 140 || r.bottom > window.innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
    function onBeat(i, cycle) {
      if (!running) return;
      if (cycle !== running.cycle) { newPass(cycle); }
      const k = Math.floor(i / bpb()), beat = i % bpb();
      running.beat = i;
      highlight(k, beat);
      const slots = running.slots;
      let si = slots.findIndex(s => s.start <= i + 0.01 && i + 0.01 < s.end);
      if (si < 0) si = 0;
      if (si !== curSlot) { curSlot = si; drawNow(si); }
      judgeUntil(i);
    }
    function newPass(cycle) {
      judgeUntil(Infinity);
      if (running.cycle >= 0 && running.checked >= 4) keep(running.right / running.checked, running.right, running.checked);
      if (running.cycle >= 0 && running.checked) running.last = running.right + ' of ' + running.checked;
      running.cycle = cycle; running.right = 0; running.checked = 0; running.judged = new Set();
      running.heard = new Map();
      chordEls.forEach(list => list && list.forEach(el => el.classList.remove('ok', 'miss')));
      showResult();
    }
    /* each chord, once the beat has passed it: did the mic hear it? */
    function judgeUntil(beat) {
      if (!running || !mic.on) return;
      running.slots.forEach((s, idx) => {
        if (s.end > beat + 0.01 || running.judged.has(idx)) return;
        running.judged.add(idx);
        const heardPcs = running.heard.get(idx);
        const el = chordEls[s.bar] && chordEls[s.bar][s.j];
        if (!heardPcs || !heardPcs.size) { if (el) el.classList.add('miss'); running.checked++; return; }
        const c = parseSym(s.sym), r = c ? heardFits(c, heardPcs) : { ok: false };
        running.checked++; if (r.ok) running.right++;
        if (el) { el.classList.remove('ok', 'miss'); el.classList.add(r.ok ? 'ok' : 'miss'); }
      });
      showResult();
    }
    function heard(ch) {
      if (!running || running.t0 == null) return;
      const lat = (Mic.latencyMs ? Mic.latencyMs() : 0) / 1000;
      const t = lastOnset > 0 && ch.t - lastOnset < 0.8 ? lastOnset : ch.t - 0.2;
      const beat = (t - lat - running.t0) / running.bd - running.cycleLen * Math.max(0, running.cycle) + 0.25;
      const idx = running.slots.findIndex(s => s.start <= beat && beat < s.end);
      if (idx < 0) return;
      if (!running.heard.has(idx)) running.heard.set(idx, new Set());
      ch.notes.forEach(m => running.heard.get(idx).add(pcOf(m)));
    }
    function showResult() {
      if (!running && !resultEl.dataset.final) { resultEl.hidden = true; return; }
      const r = running || {};
      const parts = [];
      if (mic.on && r.checked) parts.push('Chords heard right: ' + r.right + ' of ' + r.checked + '.');
      if (r.last) parts.push('Last time round: ' + r.last + '.');
      resultEl.hidden = !parts.length; resultEl.textContent = parts.join(' ');
    }

    function start() {
      if (!chart.bars.length) { toast('Nothing to play yet.'); return; }
      if (errors.length && st.src === 'own') { toast('Fix the chart first: ' + errors[0]); return; }
      stop();
      A.ensure(); A.fresh();
      delete resultEl.dataset.final;
      const slots = slotsOf();
      const bd = 60 / bpm, cycleLen = order.length * bpb();
      running = { slots, bd, cycleLen, cycle: -1, t0: null, right: 0, checked: 0, judged: new Set(), heard: new Map(), beat: -1 };
      if (st.hint && !shapePlan) planShapes();
      curSlot = -1; drawNow(-1);
      ctx.setActive(true); ctx.timeSkill = 'reading';
      keepAwake(true, 'chartread-run');
      const countLbl = n => { nowEl.dataset.count = n; nowEl.classList.add('counting'); };
      if (st.backing === 'band') {
        const gid = grooveOf();
        // the band shares a bar evenly among its chords: a bar of 2 + 1 + 1 beats goes to it as four quarters
        const bars = order.map(b => chart.bars[b].chords.flatMap(c => Array(bpb() === 4 && chart.bars[b].chords.length === 3 ? c.beats : 1).fill(c.sym)).map(sym => parseChord(sym)));
        const band = Band({ bars, groove: D.GROOVES[gid], grooveId: gid, bpm: () => bpm, parts: { drums: true, bass: true, comp: !!st.piano }, comp: 'piano', feel: gid === 'swing' ? 'walk' : 'two', countIn: true,
          onCount: n => countLbl(n),
          onChorus: () => { if (!st.loop) setTimeout(() => stop(true), 0); },
          onBeat: ({ bar, beat, chorus }) => { nowEl.classList.remove('counting'); onBeat(bar * bpb() + beat, chorus); } });
        running.band = band;
        running.t0 = band.start();
        running.stopFn = () => band.stop();
      } else {
        const t = A.now() + 0.12;
        const count = bpb() === 2 ? 4 : bpb(); // a bar counts you in, two when the bar has only two beats
        for (let i = 0; i < count; i++) {
          A.hit(i % bpb() === 0 ? 'clickHi' : 'click', t + i * bd, 1);
          A.later(() => countLbl(String(i % bpb() + 1)), Math.max(0, (t + i * bd - A.now() + A.latency()) * 1000));
        }
        // Loop is read as each pass ends, so switching it while playing counts from that pass
        const loop = A.Loop({ steps: cycleLen, stepDur: () => bd,
          onStep: (i, when, cycle) => {
            if (running && running.endCycle == null && i === 0 && cycle > 0 && !st.loop) running.endCycle = cycle;
            if (running && running.endCycle != null && cycle >= running.endCycle) return;
            A.hit(i % bpb() === 0 ? 'clickHi' : 'click', when, i % bpb() === 0 ? 1 : 0.75);
          },
          onVisual: (i, cycle) => {
            if (running && running.endCycle != null && cycle >= running.endCycle) { stop(true); return; }
            nowEl.classList.remove('counting'); onBeat(i, cycle);
          },
          onEnd: () => { if (running && running.loop === loop) stop(true); } });
        running.loop = loop;
        running.t0 = loop.start(t + count * bd);
        running.stopFn = () => loop.stop();
      }
      drawPlay();
    }
    // no mic: you say how the reading went
    function askHow() {
      const box = h('span', { class: 'row cr-how' }, h('span', { text: 'How did it go?' }), [['Every chord', 1], ['Most of them', 0.75], ['I got lost', 0.3]].map(([t, v]) => h('button', { class: 'btn small', type: 'button', onclick: () => { keep(v); box.replaceChildren(h('span', { text: 'Noted: ' + t.toLowerCase() + '.' })); } }, t)));
      return box;
    }
    function stop(finished) {
      if (!running) return;
      // stopped early: only the chords that went by count
      judgeUntil(finished ? Infinity : running.beat);
      const r = running, before = pastReadings(st.log, readingId());
      running = null;
      try { r.stopFn && r.stopFn(); } catch (e) { console.error(e); }
      ctx.setActive(false); keepAwake(false, 'chartread-run');
      nowEl.classList.remove('counting');
      barEls.forEach(el => el && el.classList.remove('on'));
      chordEls.forEach(list => list && list.forEach(el => el.classList.remove('on')));
      curSlot = -1; drawNow(-1);
      if (r.checked) { resultEl.dataset.final = '1'; resultEl.hidden = false; resultEl.textContent = (finished ? 'Done. ' : 'Stopped. ') + 'Chords heard right: ' + r.right + ' of ' + r.checked + '. The ✗ chords are marked on the chart. ' + before; if (r.checked >= 4) keep(r.right / r.checked, r.right, r.checked); }
      else if (finished) { resultEl.dataset.final = '1'; resultEl.hidden = false; resultEl.textContent = 'Done. ' + (st.src === 'new' ? 'Another one? Press ↻ New.' : 'Play it again, or faster.'); if (!mic.on) resultEl.append(' ', askHow()); }
      drawPlay();
    }

    chartCard.after(h('div', { class: 'stack' }, resultEl, mic.el));
    ctx.dock({ play: playBtn, extra: [newBtn], mic, options: setUp, focus: chartCard, tempo: { label: tempoLbl, unit: '', nudge: d => { if (running) { toast('Stop first, then change the tempo.'); return; } tempo.value = bpm + d; tempo.dispatchEvent(new Event('input')); } } });
    function drawAll() { drawSetup(); drawPlay(); drawChart(); }
    build();
    drawAll();

    // Space starts and stops, as everywhere else in the app
    const onKey = e => {
      if (e.key !== ' ' || e.repeat || document.querySelector('.sheet-back')) return;
      const tg = e.target; if (tg && (tg.closest('input, textarea, select') || (tg.closest('button') && tg !== document.body))) return;
      e.preventDefault(); running ? stop() : start();
    };
    document.addEventListener('keydown', onKey);
    return () => { stop(); document.removeEventListener('keydown', onKey); mic.cleanup(); keepAwake(false, 'chartread'); };
  }
});
