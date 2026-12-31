import { scoreTaps, steadyDelay } from '../tapscore.js';
import { keepAwake } from '../native.js';
import D from '../data.js';
import A from '../audio.js';
import { kitFor, prepare } from '../drumkit.js';
import E from '../engine.js';
import { tapLag, phonesOf } from '../phones.js';
import { h, s, shuffle, regionName, tool, pickFor, Quiz, hooks, toast, isMini, covered, onTouch } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { keptBpm, keepBpmOf } from '../ui/kepttempo.js';
import Mic from '../listen.js';
import { MicToggle, micSettingsCard } from '../ui/mic.js';
import { Click, ClickCard, onKeep } from '../ui/keep.js';
import { phonesCard } from '../ui/phones.js';
import { soloAt, SOLO_LENS, SOLO_EVERY } from '../solobreak.js';
import { sayRow, takaRow, sayLegend, isOdd, oddRow } from '../syllables.js';
import { SOUNDS, MIN_STEPS, MAX_STEPS, MINE, soundName, blankRhythm, resize, cycleCell, addSound, removeSound, checkRhythm, toAtlas } from '../myrhythms.js';
import { stage } from '../ui/layout.js';

/* ======================================================
   RHYTHM TOOLS
   ====================================================== */
export const SOUND_FOR = { clave: 'clave', bell: 'bell', low: 'low', mid: 'mid', high: 'high', shaker: 'shaker', clap: 'clap', chick: 'chick', hat: 'hat', ride: 'ride' };
export function stepDurFn(r, bpm) { const sd = 60 / bpm / r.spb; return () => sd; }
function targetSteps(r) {
  const out = [];
  for (let i = 0; i < r.steps; i++) {
    if (r.target === 'all') { if (Object.entries(r.tracks).some(([k, v]) => (k === 'low' || k === 'high') && v[i] !== '.')) out.push(i); }
    else if (r.tracks[r.target][i] !== '.') out.push(i);
  }
  return out;
}
function beatSteps(r) {
  if (r.groups) { const out = []; let acc = 0; r.groups.forEach(g => { out.push(acc); acc += g; }); return out; }
  const out = []; for (let i = 0; i < r.steps; i += r.spb) out.push(i); return out;
}
export function RhythmGrid(r) {
  prepare(Object.keys(r.tracks).map(n => SOUND_FOR[n] || 'mid').concat('hat'), kitFor(r.region), r.region); // its drums (and the hi-hat that marks the subdivisions) load before it plays
  const wrap = h('div', { class: 'rgrid-wrap' });
  const grid = h('div', { class: 'rgrid' });
  const cols = `56px repeat(${r.steps}, minmax(12px, 1fr))`;
  const gstarts = new Set(); if (r.groups) { let a = 0; r.groups.forEach(g => { if (a) gstarts.add(a); a += g; }); } else for (let i = r.spb; i < r.steps; i += r.spb) gstarts.add(i);
  const cells = [];
  Object.entries(r.tracks).forEach(([name, pat]) => {
    const row = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
    row.append(h('span', { class: 'rname', text: name === 'low' ? 'dum/low' : name === 'high' ? 'tek/high' : name }));
    for (let i = 0; i < r.steps; i++) {
      const ch = pat[i];
      const isT = (r.target === name) || (r.target === 'all' && (name === 'low' || name === 'high'));
      const c = h('span', { class: 'cell' + (ch === 'X' ? ' acc' : ch !== '.' ? ' on' : '') + (isT && ch !== '.' ? ' target' : '') + (gstarts.has(i) ? ' gstart' : '') });
      row.append(c); (cells[i] = cells[i] || []).push(c);
    }
    grid.append(row);
  });
  const nowAt = []; // every label to light up on each step
  const mark = (i, el) => (nowAt[i] = nowAt[i] || []).push(el);
  // say: a syllable per drum sound (or the rhythm's own bols), each one running on over the silent steps after it so it can be read whole
  const say = sayRow(r);
  const sayEl = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
  sayEl.append(h('span', { class: 'rname', text: 'say', title: isOdd(r) && !r.labels ? 'ta ki for each two, ga ma la for each three: say it out loud' : 'A syllable for each drum sound: say the pattern out loud' }));
  for (let i = 0; i < r.steps;) {
    let n = 1; if (!r.labels) while (i + n < r.steps && !say[i + n] && !gstarts.has(i + n)) n++;
    const l = h('span', { class: 'lab say' + (gstarts.has(i) ? ' gstart' : ''), text: say[i], title: say[i], style: n > 1 ? { gridColumn: 'span ' + n } : {} });
    for (let k = 0; k < n; k++) mark(i + k, l);
    sayEl.append(l); i += n;
  }
  grid.append(sayEl);
  const labRow = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
  labRow.append(h('span', { class: 'rname', text: 'count' }));
  for (let i = 0; i < r.steps; i++) {
    let t = r.count ? r.count[i] : (i % r.spb === 0 ? String(i / r.spb + 1) : r.spb === 2 ? '&' : r.spb === 4 ? ['', 'e', '&', 'a'][i % 4] : r.spb === 3 ? ['', '&', 'a'][i % 3] : '');
    if (r.groups && !r.count) { let a = 0; for (const g of r.groups) { if (i >= a && i < a + g) { t = String(i - a + 1); break; } a += g; } }
    const l = h('span', { class: 'lab' + (gstarts.has(i) ? ' gstart' : ''), text: t, title: t });
    mark(i, l); labRow.append(l);
  }
  grid.append(labRow);
  const taka = takaRow(r);
  if (taka) { // Takadimi: ta on the beat, ka di mi between, ta ki da in threes; ta ki ga ma la in an odd meter
    const tRow = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
    tRow.append(h('span', { class: 'rname', text: isOdd(r) ? 'ta ki' : 'ta ka', title: isOdd(r) ? 'ta ki for each two, ga ma la for each three' : 'Takadimi counting: ta on each beat, then ka di mi (or ki da in threes) between' }));
    for (let i = 0; i < r.steps; i++) { const l = h('span', { class: 'lab' + (gstarts.has(i) ? ' gstart' : ''), text: taka[i] }); mark(i, l); tRow.append(l); }
    grid.append(tRow);
  }
  if (r.alt) { // the same pattern counted twice as slowly, as many teachers count clave
    const aRow = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
    aRow.append(h('span', { class: 'rname', text: 'slow' }));
    for (let i = 0; i < r.steps; i++) aRow.append(h('span', { class: 'lab' + (gstarts.has(i) ? ' gstart' : ''), text: r.alt[i] || '', title: r.alt[i] || '' }));
    grid.append(aRow);
  }
  if (r.marks) {
    const mRow = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
    mRow.append(h('span', { class: 'rname', text: 'hand' }));
    for (let i = 0; i < r.steps; i++) mRow.append(h('span', { class: 'lab', text: r.marks[i] || '' }));
    grid.append(mRow);
  }
  wrap.append(grid);
  let prev = -1;
  return {
    el: wrap,
    setNow(i) {
      if (prev >= 0) { (cells[prev] || []).forEach(c => c.classList.remove('now')); (nowAt[prev] || []).forEach(l => l.classList.remove('now')); }
      if (i >= 0) { (cells[i] || []).forEach(c => c.classList.add('now')); (nowAt[i] || []).forEach(l => l.classList.add('now')); }
      prev = i;
    }
  };
}
// the groups of an odd meter as words: taki taki gamala
const oddWords = r => oddRow(r).join('').replace(/taki|gamala/g, '$& ').trim();
export function playRhythmStep(r, i, t, mute) {
  const o = { kit: kitFor(r.region), region: r.region };
  Object.entries(r.tracks).forEach(([name, pat]) => {
    if (mute && mute.has(name)) return;
    const ch = pat[i];
    if (ch !== '.') A.hit(SOUND_FOR[name] || 'mid', t, ch === 'X' ? 1 : 0.7, undefined, o);
  });
}

export { scoreTaps };
export function OffsetChart(errs, win) {
  const W = 640, Hh = 150, pad = 30;
  const svg = s('svg', { viewBox: `0 0 ${W} ${Hh}`, class: 'chart', role: 'img', 'aria-label': 'Tap timing: points above the line are late, below are early' });
  const lim = Math.ceil(win * 1000 / 20) * 20;
  const y = ms => Hh / 2 - (ms / lim) * (Hh / 2 - 14);
  [-lim, -lim / 2, 0, lim / 2, lim].forEach(v => {
    svg.append(s('line', { class: v === 0 ? 'zero' : 'grid', x1: pad, x2: W - 6, y1: y(v), y2: y(v) }));
    svg.append(s('text', { x: pad - 4, y: y(v) + 3, 'text-anchor': 'end' }, (v > 0 ? '+' : '') + Math.round(v)));
  });
  svg.append(s('text', { x: W - 6, y: 12, 'text-anchor': 'end' }, 'late (ms)'), s('text', { x: W - 6, y: Hh - 4, 'text-anchor': 'end' }, 'early'));
  const n = errs.length, step = (W - pad - 16) / Math.max(1, n - 1);
  errs.forEach((x, i) => {
    const cx = pad + 8 + i * step;
    if (x.d === null) svg.append(s('text', { x: cx, y: Hh / 2 + 4, 'text-anchor': 'middle', fill: 'currentColor', class: '' }, '×'));
    else svg.append(s('circle', { cx, cy: y(Math.max(-lim, Math.min(lim, x.d * 1000))), r: 4.5, class: Math.abs(x.d * 1000) < 35 ? 'pt-good' : 'pt-bad' }));
  });
  return svg;
}
export function describeOffset(meanMs) {
  if (Math.abs(meanMs) < 12) return 'Right in the pocket on average.';
  return meanMs > 0 ? 'You drag by ' + Math.round(meanMs) + ' ms on average (late).' : 'You rush by ' + Math.round(-meanMs) + ' ms on average (early).';
}
/* How wide (in its own units) a one-bar timeline is drawn: half as wide on a phone, so its numbers stay readable */
export const tlWidth = () => (window.innerWidth < 480 ? 320 : 640);
/* Tap input. With opts.mic, the player can switch to playing on the guitar: each attack the mic
   hears counts as a tap, already corrected for latency (ev.micTime, audio clock). */
export function TapPad(onTap, label = 'Tap here (or space bar)', opts = {}) {
  if (isMini() || onTouch()) label = label.replace(' (or space bar)', '');
  const pad = h('button', { class: 'tappad', type: 'button' }, label);
  const flash = () => { pad.classList.add('flash'); setTimeout(() => pad.classList.remove('flash'), 80); };
  const fire = ev => { ev.preventDefault(); onTap(ev); flash(); };
  pad.addEventListener('pointerdown', fire);
  const key = ev => { if (ev.code === 'Space' && !ev.repeat && !covered() && !(ev.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName))) fire(ev); };
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  document.addEventListener('keydown', key);
  let micOff = null, micT = null;
  if (opts.mic) {
    micT = MicToggle({
      label: 'Play on the guitar instead', onLabel: 'Listening: play on your guitar', hint: 'The app leaves its own click and guide out of what the mic hears. If it still hears itself, wear headphones.',
      onOn: () => { micOff = Mic.on('onset', ev => { if (ev.own) return; onTap({ micTime: ev.t - Mic.latencyMs() / 1000 }); flash(); }); pad.textContent = 'Play on your guitar (tapping still works)'; },
      onOff: () => { if (micOff) micOff(); micOff = null; pad.textContent = label; }
    });
  }
  return { el: micT ? h('div', { class: 'stack' }, pad, micT.el) : pad, cleanup: () => { document.removeEventListener('keydown', key); if (micOff) micOff(); if (micT) micT.cleanup(); } };
}
/* Audio-clock time of a tap or a heard note */
export const tapTime = (ev, lat) => (ev.micTime !== undefined ? ev.micTime : A.eventToAudioTime(ev) - lat);

/* ---------- What plays in each cycle ----------
   The player's own part (the target) stays the same; the music around it varies: the basic pattern and its
   traditional variations rotate, a fill (tihai, remate, break) closes a phrase now and then, and in ghost
   cycles the player's part drops out so they keep it going alone. Variable practice and retrieval of the pulse. */
function sliceTracks(tracks, from, len) { const o = {}; Object.entries(tracks).forEach(([k, p]) => { o[k] = p.slice(from, from + len); }); return o; }
export function cycleSchedule(r, o = {}) {
  const V = (r.var && r.var.variations) || [], F = (r.var && r.var.fills) || [];
  const pool = [{ name: 'Basic pattern', tracks: r.tracks, labels: r.labels, note: r.note }].concat(o.variations === false ? [] : V);
  const plan = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  function extend() {
    const c = plan.length;
    if (o.fillEvery && F.length && c > 0 && (c + 1) % o.fillEvery === 0) {
      const f = F[Math.floor(c / o.fillEvery) % F.length], n = f.cycles || 1;
      for (let k = 0; k < n; k++) plan.push({ kind: 'fill', name: f.name + (n > 1 ? ' (' + (k + 1) + '/' + n + ')' : ''), note: f.note, tracks: sliceTracks(f.tracks, k * r.steps, r.steps), labels: f.labels ? f.labels.slice(k * r.steps, (k + 1) * r.steps) : r.labels });
      return;
    }
    const v = o.fixed !== undefined && pool[o.fixed] ? pool[o.fixed] : pool[Math.floor(c / (o.varEvery || 4)) % pool.length];
    const ghost = !!o.ghostRate && c >= 2 && rnd() < o.ghostRate;
    plan.push(Object.assign({}, v, { kind: ghost ? 'ghost' : v === pool[0] ? 'base' : 'var', ghost }));
  }
  return c => { while (plan.length <= c) extend(); return plan[c]; };
}
const targetTracks = r => (r.target === 'all' ? ['low', 'high'] : [r.target]);
/* "Feel the 16ths": a soft pulse of sixteenths under everything (six per beat in compound meters).
   Steps are 16ths when spb is 4; aksak rhythms count in eighths; talas in matras (beats). */
export const feel16On = () => E.state.settings.feel16 !== false;
export function sixteenthsPerStep(r) { return r.spb === 4 ? 1 : r.spb === 2 ? 2 : r.spb === 3 ? 2 : r.unit === '♪' ? 2 : 4; }
export function feelTicks(n, t, sd) { for (let k = 0; k < n; k++) A.hit('hat', t + k * sd / n, k === 0 ? 0.16 : 0.1); }
function playCycleStep(r, plan, i, t) {
  const mute = plan.ghost ? new Set(targetTracks(r)) : null;
  playRhythmStep(Object.assign({}, r, { tracks: plan.tracks }), i, t, mute);
}
/* Guided and ghost cycles for a test: support fades step by step (1, then 2, then 3 silent cycles in a row) */
function testPlan(n) {
  const out = [false, false];
  let run = 1;
  while (out.length < n) { for (let k = 0; k < run && out.length < n; k++) out.push(true); if (out.length < n) out.push(false); run = Math.min(3, run + 1); }
  out[n - 1] = true;
  return out.slice(0, n);
}
function testCycles(r) {
  if (r.var && r.var.cycles) return Math.max(4, Math.min(16, r.var.cycles));
  const beats = r.groups ? r.groups.length : r.steps / r.spb;
  return Math.max(4, Math.min(12, Math.ceil(32 / Math.max(1, beats))));
}

tool('rhythms', {
  item: ['rhythm'], tab: 'rhythm', skill: 'rhythmTap', title: 'Rhythm atlas', eyebrow: 'Rhythm · play & tap along',
  desc: 'Clave, talas, iqa\'at, aksak meters, flamenco compás and more. The studio plays long passes with traditional variations, fills and silent cycles; the test checks your time with the support fading out.',
  render(body, ctx) {
    const regionFilter = (x, region) => D.RHYTHMS.find(r => r.id === x.id).region === region;
    const mineList = () => E.listRhythms().map(toAtlas).filter(Boolean);
    const findR = id => (String(id || '').startsWith(MINE) ? mineList() : D.RHYTHMS).find(x => x.id === id);
    let r = findR(ctx.params.rhythm) || D.RHYTHMS.find(x => x.id === (pickFor('rhythmTap', ctx, regionFilter) || {}).id) || D.RHYTHMS[0];
    let bpm = r.bpm, loop = null, testing = false, padObj = null;
    const opt = Object.assign({ varEvery: 4, fills: 8, ghost: 'some', laya: false, fixed: undefined, solo: 0, soloEvery: 2, soloClick: 'soft' }, E.state.settings.rhythmStudio || {}, { feel16: feel16On() });
    if (!SOLO_LENS.includes(opt.solo)) opt.solo = 0;
    if (!SOLO_EVERY.includes(opt.soloEvery)) opt.soloEvery = 2;
    const saveOpt = () => E.setSetting('rhythmStudio', { varEvery: opt.varEvery, fills: opt.fills, ghost: opt.ghost, solo: opt.solo, soloEvery: opt.soloEvery, soloClick: opt.soloClick });
    const card = h('div', { class: 'card' });
    const sel = h('select', { id: 'rhythm-pick', 'aria-label': 'Rhythm' });
    const NEW = '__new';
    function fillSel() {
      sel.innerHTML = '';
      const mine = h('optgroup', { label: 'Your rhythms' });
      mineList().forEach(x => mine.append(h('option', { value: x.id, text: x.name })));
      mine.append(h('option', { value: NEW, text: '＋ Make your own rhythm…' }));
      sel.append(mine);
      D.REGIONS.forEach(reg => {
        const list = D.RHYTHMS.filter(x => x.region === reg.id); if (!list.length) return;
        const g = h('optgroup', { label: reg.name });
        list.forEach(x => g.append(h('option', { value: x.id, text: x.name })));
        sel.append(g);
      });
      if (r) sel.value = r.id;
    }
    fillSel();
    const head = h('div', { class: 'stack' });
    const gridHolder = h('div');
    const now = h('div', { class: 'studio-now' });
    const tempo = h('input', { type: 'range', min: 40, max: 400, id: 'rhythm-tempo', 'aria-label': 'Tempo' });
    const tempoLbl = h('span', { class: 'mono small' }), tempoRange = h('span', { class: 'small muted' });
    const playBtn = h('button', { class: 'btn primary' }, '▶ Play');
    const testBtn = h('button', { class: 'btn brass' }, 'Test');
    const opts = h('div', { class: 'studio-opts' });
    const phase = h('div', { class: 'phase', hidden: true, role: 'status' });
    const padHolder = h('div', { class: 'pad-live' });
    const result = h('div', { class: 'stack' });
    const tipsBox = h('div');
    const editor = h('div', { class: 'stack my-rhythm', hidden: true });
    const setUp = h('div', { class: 'card stack' }, h('h3', { text: 'Options' }), h('label', { class: 'stack', for: 'rhythm-tempo' }, h('span', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'Tempo' }), tempoRange), tempo), opts);
    const part = h('p', { class: 'small muted' }), mineRow = h('div', { class: 'row', hidden: true });
    const studio = h('div', { class: 'stack' }, gridHolder, now, phase, padHolder, result, part, mineRow);
    // while you make a rhythm of your own, what belongs to the one on show steps aside
    const page = stage({ play: card, read: [head, tipsBox], side: setUp, label: 'About this rhythm' });
    body.append(page);
    const showSide = on => { page.querySelector('.st-side').hidden = !on; };
    const dockStudio = () => ctx.dock({ play: playBtn, extra: [testBtn], focus: gridHolder, options: setUp, tempo: { label: tempoLbl, unit: '', nudge: d => { tempo.value = Math.round(bpm) + d; tempo.oninput(); } } });
    card.append(sel, editor, studio);
    let grid = null, shownTracks = null;
    const unitLbl = () => (r.unit ? r.unit + '/min' : 'bpm');
    function showGrid(plan) {
      const tracks = plan ? plan.tracks : r.tracks;
      if (tracks === shownTracks && grid) return;
      shownTracks = tracks;
      gridHolder.innerHTML = '';
      grid = RhythmGrid(Object.assign({}, r, { tracks, labels: (plan && plan.labels) || r.labels }));
      gridHolder.append(grid.el);
    }
    const seg = (label, key, vals, fmt, after) => {
      const w = h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: label }));
      const sg = h('div', { class: 'seg' });
      vals.forEach(v => sg.append(h('button', { 'aria-pressed': opt[key] === v ? 'true' : 'false', onclick: e => { opt[key] = v; sg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false')); saveOpt(); if (after) after(); if (loop && !testing) { stop(); play(); } } }, fmt ? fmt(v) : String(v))));
      w.append(sg); return w;
    };
    function drawOpts() {
      opts.innerHTML = '';
      const V = (r.var && r.var.variations) || [], F = (r.var && r.var.fills) || [];
      const varSel = h('select', { 'aria-label': 'Variation', id: 'rhythm-var' });
      varSel.append(h('option', { value: '', text: 'Rotate through all ' + (V.length + 1) }));
      [{ name: 'Basic pattern' }].concat(V).forEach((v, i) => varSel.append(h('option', { value: String(i), selected: opt.fixed === i ? true : null, text: v.name })));
      varSel.onchange = () => { opt.fixed = varSel.value === '' ? undefined : +varSel.value; if (loop && !testing) { stop(); play(); } };
      opts.append(
        V.length ? h('label', { class: 'stack field', for: 'rhythm-var' }, h('span', { class: 'eyebrow', text: 'Variation' }), varSel) : '',
        h('div', { class: 'row' },
          V.length ? seg('Change every', 'varEvery', [2, 4, 8], v => v + ' cycles') : '',
          F.length ? seg('Fills', 'fills', [0, 4, 8], v => (v ? 'every ' + v : 'off')) : '',
          seg('Silent cycles', 'ghost', ['off', 'some', 'many']),
          seg('Tempo', 'laya', [false, true], v => (v ? 'speed up' : 'steady')),
          seg('Feel the 16ths', 'feel16', [true, false], v => (v ? 'on' : 'off'), () => E.setSetting('feel16', opt.feel16))),
        h('div', { class: 'row' },
          seg('Solo break (cycles)', 'solo', SOLO_LENS, v => (v ? String(v) : 'off'), drawOpts),
          opt.solo ? seg('Play between (cycles)', 'soloEvery', SOLO_EVERY) : '',
          opt.solo ? seg('Click in the break', 'soloClick', ['soft', 'off']) : ''),
        h('p', { class: 'small muted', text: 'Silent cycles drop your part out so you keep it going alone. ' + (opt.solo ? 'In a solo break the whole rhythm stops for you to solo while the count goes on; the last cycle is silent, then the rhythm comes back in on 1. ' : '') + (r.var && r.var.layaRamp ? 'This tradition speeds up as a piece builds: try “speed up”.' : '') }));
    }
    function setR(nr) {
      stop(); r = nr; bpm = r.bpm; sel.value = r.id; opt.fixed = undefined;
      opt.laya = false; // every rhythm starts at a steady tempo; speed up is a choice
      const lo = r.var && r.var.tempo ? r.var.tempo[0] : Math.round(r.bpm * 0.45), hi = r.var && r.var.tempo ? r.var.tempo[1] : Math.round(r.bpm * 1.6);
      tempo.min = Math.min(40, lo, r.bpm); tempo.max = Math.max(hi, r.bpm);
      bpm = keptBpm('rhythmBpm', r.id, r.bpm, +tempo.min, +tempo.max); // the tempo you left it at
      tempo.value = bpm; // every rhythm can be slowed to 40 to learn it
      tempoRange.textContent = tempo.min + ' to ' + tempo.max + ', usually ' + r.bpm;
      tempoText(tempoLbl, bpm, unitLbl());
      head.innerHTML = '';
      const st = E.skillState('rhythmTap').items[r.id];
      const nv = r.var ? (r.var.variations || []).length : 0, nf = r.var ? (r.var.fills || []).length : 0;
      // changing the rhythm takes the screen's place: Back leaves the atlas, it does not walk through the ones you tried
      ctx.showItem({ rhythm: r.id }, true);
      ctx.thing('rhythm', r.id);
      head.append(h('p', { class: 'small muted', text: [nv ? nv + ' variations' : '', nf ? nf + ' fills' : ''].filter(Boolean).join(' · ') + (st ? ' · best recent score ' + Math.round(st.ema * 100) + '%' : '') }), h('p', { class: 'small', text: r.note }));
      part.textContent = 'Outlined cells are your part: ' + (r.target === 'all' ? 'every dum and tek' : r.mine ? soundName(r.target).toLowerCase() : r.target) + '. It stays the same while the rest varies.';
      mineRow.hidden = !r.mine;
      mineRow.replaceChildren(...(r.mine ? [h('button', { class: 'btn small', onclick: () => openEditor(E.state.myRhythms[r.mine]) }, '✎ Edit this rhythm')] : []));
      shownTracks = null; showGrid(null); now.innerHTML = '';
      tipsBox.innerHTML = '';
      tipsBox.append(h('details', { class: 'sr-tips' }, h('summary', { class: 'small', text: 'How to say it' }),
        h('p', { class: 'small', text: r.labels ? 'The say row is this rhythm\'s own syllables, as players of the tradition speak it. Say it out loud with the grid before you play it.' : isOdd(r) ? 'The say row speaks the meter by its groups, ' + r.groups.join('+') + ': ta ki for each two and ga ma la for each three (capitals are loud): ' + oddWords(r) + '. Say it round and round without a gap, then play only on your notes while you keep saying it.' : 'The say row gives each drum sound a syllable (capitals are loud), so you can speak the whole pattern: ' + sayLegend(r).map(([n, w]) => w + ' = ' + (n === 'low' ? 'low drum' : n === 'high' ? 'high drum' : n === 'mid' ? 'middle drum' : n)).join(', ') + '. Your own part comes first where two sounds fall together.' }),
        takaRow(r) ? h('p', { class: 'small', text: isOdd(r) ? 'The ta ki row speaks the meter by its groups, ' + r.groups.join('+') + ': ta ki for each two and ga ma la for each three: ' + oddWords(r) + '. It keeps the uneven beats clear while you learn the pattern on top.' : 'The ta ka row counts where each note falls in the beat (Takadimi): ta on every beat, then ta ka di mi for four in a beat, ta di for two and ta ki da for three. Say it steadily, then clap or play only on your notes while you keep saying it.' }) : ''));
      if (r.words) tipsBox.append(h('details', { class: 'sr-tips' }, h('summary', { class: 'small', text: 'Words used here' }), h('ul', { class: 'list small' }, r.words.map(([w, m]) => h('li', {}, h('b', { text: w }), ': ' + m)))));
      if (r.var && r.var.tips && r.var.tips.length) tipsBox.append(h('details', { class: 'sr-tips' }, h('summary', { class: 'small', text: 'Practice tips for ' + r.name }), h('ul', { class: 'list small' }, r.var.tips.map(t => h('li', { text: t })))));
      drawOpts();
      result.innerHTML = '';
    }
    function stop() {
      if (loop) loop.stop(); loop = null; testing = false;
      playBtn.textContent = '▶ Play'; ctx.setActive(false);
      grid && grid.setNow(-1);
      if (padObj) { padObj.cleanup(); padObj = null; } padHolder.innerHTML = ''; phase.hidden = true;
      testBtn.disabled = false;
    }
    // stopped from the Android app's "playing" notification: the button goes back to ▶ Play
    const offHalt = A.onHalt(() => { if (!playBtn.isConnected) { offHalt(); return; } if (loop && !loop.running) stop(); });
    // Studio: an open-ended pass through the rhythm and its variations
    function play() {
      A.ensure();
      const sched = cycleSchedule(r, { varEvery: opt.varEvery, fillEvery: opt.fills, ghostRate: { off: 0, some: 0.2, many: 0.4 }[opt.ghost], fixed: opt.fixed });
      const top = +tempo.max;
      let cur = sched(0), cyc = -1;
      const beats = new Set(beatSteps(r));
      loop = A.Loop({
        steps: r.steps, stepDur: () => 60 / bpm / r.spb,
        onStep: (i, t, cycle) => {
          const so = soloAt(cycle, opt.soloEvery, opt.solo);
          if (so.solo) {
            if (i === 0 && opt.laya && cycle > 0) { bpm = Math.min(top, Math.round(bpm * 1.02 * 10) / 10); }
            // the rhythm stops but the count goes on: a soft click on the beats (or nothing); the last cycle is silent, so the player brings it back in on 1 alone
            if (opt.soloClick !== 'off' && !so.last && beats.has(i)) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.3);
            return;
          }
          if (i === 0) {
            cur = sched(so.played);
            if (opt.laya && cycle > 0) { bpm = Math.min(top, Math.round(bpm * 1.02 * 10) / 10); }
          }
          playCycleStep(r, cur, i, t);
          if (cur.ghost && beats.has(i)) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.35);
          if (opt.feel16) feelTicks(sixteenthsPerStep(r), t, 60 / bpm / r.spb);
        },
        onVisual: (i, cycle) => {
          if (i === 0 && cycle !== cyc) {
            cyc = cycle;
            const so = soloAt(cycle, opt.soloEvery, opt.solo), soNx = soloAt(cycle + 1, opt.soloEvery, opt.solo);
            if (so.solo) {
              tempoText(tempoLbl, Math.round(bpm), unitLbl()); tempo.value = Math.round(bpm);
              now.innerHTML = ''; now.className = 'studio-now solo';
              now.append(h('span', { class: 'mono small', text: 'Cycle ' + (cycle + 1) }),
                h('b', { text: 'Solo: cycle ' + so.n + ' of ' + so.of }),
                h('span', { class: 'small ' + (so.last ? 'studio-next' : 'muted'), text: so.last ? 'The rhythm comes back in next cycle, on 1' : 'Keep counting: the rhythm comes back in after ' + (so.of - so.n + 1 === 1 ? 'this cycle' : (so.of - so.n + 1) + ' cycles') }));
              grid.setNow(i);
              return;
            }
            const p = sched(so.played), nx = soNx.solo ? { kind: 'solo', name: 'Solo break' } : sched(soNx.played);
            showGrid(p);
            tempoText(tempoLbl, Math.round(bpm), unitLbl()); tempo.value = Math.round(bpm);
            now.innerHTML = '';
            now.className = 'studio-now ' + p.kind;
            now.append(h('span', { class: 'mono small', text: 'Cycle ' + (cycle + 1) }),
              h('b', { text: p.kind === 'ghost' ? 'Your part is silent: keep it going' : p.kind === 'fill' ? 'Fill: ' + p.name : p.name }),
              p.note && p.kind !== 'ghost' && p.note !== r.note ? h('span', { class: 'small muted', text: p.note }) : '',
              (nx.kind === 'fill' || nx.kind === 'solo') && p.kind !== 'fill' ? h('span', { class: 'small studio-next', text: 'Next cycle: ' + nx.name }) : '');
          }
          grid.setNow(i);
        }
      });
      loop.start(); playBtn.textContent = '■ Stop'; ctx.setActive(true);
    }
    playBtn.onclick = () => (loop ? stop() : play());
    // the studio reads the tempo on every step, so it changes on the next note without starting over
    tempo.oninput = () => { if (testing) { tempo.value = Math.round(bpm); return; } bpm = +tempo.value; tempoText(tempoLbl, bpm, unitLbl()); keepBpmOf('rhythmBpm', r.id, bpm, r.bpm); };
    sel.onchange = () => { if (sel.value === NEW) { sel.value = r.id; openEditor(null); return; } closeEditor(); setR(findR(sel.value) || D.RHYTHMS[0]); };

    /* ---------- Your own rhythm: a run of sixteenths of any length, one row per sound ---------- */
    let draft = null, edLoop = null, delArmed = false;
    const stopHear = () => { if (edLoop) edLoop.stop(); edLoop = null; };
    function closeEditor() { stopHear(); draft = null; editor.hidden = true; editor.innerHTML = ''; if (studio.hidden) { studio.hidden = false; showSide(true); dockStudio(); } }
    function openEditor(saved) {
      stop(); stopHear(); delArmed = false;
      draft = saved ? JSON.parse(JSON.stringify(saved)) : blankRhythm();
      editor.hidden = false; studio.hidden = true; showSide(false); ctx.dock(null);
      drawEditor();
      const nm = editor.querySelector('input'); if (nm && !saved) nm.focus();
    }
    function drawEditor() {
      editor.innerHTML = '';
      const d = draft, n = d.steps, rows = SOUNDS.map(x => x[0]).filter(k => d.tracks[k] !== undefined);
      const beats = Math.floor(n / 4), rest = n % 4;
      prepare(rows.map(k => SOUND_FOR[k] || 'mid'), kitFor('mine'), 'mine');
      const name = h('input', { type: 'text', id: 'my-rhythm-name', maxlength: 60, placeholder: 'e.g. My clave idea', value: d.name || '' });
      name.oninput = () => { d.name = name.value; };
      const bpmIn = h('input', { type: 'number', id: 'my-rhythm-bpm', min: 30, max: 300, value: d.bpm, class: 'my-rhythm-bpm' });
      bpmIn.onchange = () => { d.bpm = Math.max(30, Math.min(300, Math.round(+bpmIn.value) || 90)); bpmIn.value = d.bpm; };
      const len = (k, label, aria) => h('button', { class: 'btn small', 'aria-label': aria, disabled: n + k < MIN_STEPS || n + k > MAX_STEPS ? true : null, onclick: () => { Object.assign(d, resize(d, n + k)); drawEditor(); if (edLoop) hear(true); } }, label);
      // the grid you tap: rest → hit → loud → rest
      const cols = `84px repeat(${n}, minmax(22px, 1fr))`;
      const grid = h('div', { class: 'rgrid my-rgrid' });
      const cellsAt = [];
      rows.forEach(k => {
        const row = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
        row.append(h('span', { class: 'rname', text: soundName(k) + (d.target === k ? ' ★' : ''), title: d.target === k ? 'Your part' : soundName(k) }));
        for (let i = 0; i < n; i++) {
          const ch = d.tracks[k][i];
          const c = h('button', { class: 'cell' + (ch === 'X' ? ' acc' : ch === 'x' ? ' on' : '') + (d.target === k && ch !== '.' ? ' target' : '') + (i && i % 4 === 0 ? ' gstart' : ''),
            'aria-label': soundName(k) + ', sixteenth ' + (i + 1) + ': ' + (ch === 'X' ? 'loud' : ch === 'x' ? 'hit' : 'rest'),
            onclick: () => { d.tracks[k] = cycleCell(d.tracks[k], i); drawEditor(); } });
          row.append(c); (cellsAt[i] = cellsAt[i] || []).push(c);
        }
        grid.append(row);
      });
      const cRow = h('div', { class: 'rrow', style: { gridTemplateColumns: cols } });
      cRow.append(h('span', { class: 'rname', text: 'count' }));
      for (let i = 0; i < n; i++) cRow.append(h('span', { class: 'lab' + (i && i % 4 === 0 ? ' gstart' : ''), text: i % 4 === 0 ? String(i / 4 + 1) : ['', 'e', '&', 'a'][i % 4] }));
      grid.append(cRow);
      editor._cells = cellsAt;
      // the sounds in it, and which one is your part
      const chips = h('div', { class: 'chips' });
      SOUNDS.forEach(([k, label]) => chips.append(h('button', { class: 'chip', 'aria-pressed': d.tracks[k] !== undefined ? 'true' : 'false',
        onclick: () => { Object.assign(d, d.tracks[k] !== undefined ? removeSound(d, k) : addSound(d, k)); drawEditor(); } }, label)));
      const part = h('select', { id: 'my-rhythm-part' });
      rows.forEach(k => part.append(h('option', { value: k, text: soundName(k), selected: d.target === k ? true : null })));
      part.onchange = () => { d.target = part.value; drawEditor(); };
      const hearBtn = h('button', { class: 'btn', onclick: () => (edLoop ? stopHear() || drawEditor() : hear()) }, edLoop ? '■ Stop' : '▶ Hear it');
      const delBtn = d.id ? h('button', { class: 'btn small danger', onclick: () => {
        if (!delArmed) { delArmed = true; delBtn.textContent = 'Tap again to delete'; return; }
        E.deleteRhythm(d.id); toast('Deleted ' + (d.name || 'the rhythm') + '.');
        closeEditor(); r = D.RHYTHMS[0]; fillSel(); setR(r);
      } }, 'Delete') : '';
      editor.append(
        h('h2', { text: d.id ? 'Edit your rhythm' : 'Make your own rhythm' }),
        h('p', { class: 'small muted', text: 'A run of sixteenth notes, as long as you like: no time signature to pick. Every four sixteenths is a beat (1 e & a). Tap a cell once for a note, again for a loud one, a third time to clear it. The ★ row is your part, the one the studio drops out and the test listens for.' }),
        h('label', { class: 'stack', for: 'my-rhythm-name' }, h('span', { class: 'eyebrow', text: 'Name' }), name),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Length' }),
          h('div', { class: 'row' }, len(-4, '− beat', 'Four sixteenths shorter'), len(-1, '−', 'One sixteenth shorter'),
            len(1, '+', 'One sixteenth longer'), len(4, '+ beat', 'Four sixteenths longer')),
          h('span', { class: 'small', text: n + (n === 1 ? ' sixteenth' : ' sixteenths') + (n >= 4 ? ': ' + beats + (beats === 1 ? ' beat' : ' beats') + (rest ? ' and ' + rest + (rest === 1 ? ' sixteenth' : ' sixteenths') : '') : '') })),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Sounds' }), chips),
        h('div', { class: 'rgrid-wrap' }, grid),
        h('div', { class: 'row' },
          h('label', { class: 'stack', for: 'my-rhythm-part' }, h('span', { class: 'eyebrow', text: 'Your part ★' }), part),
          h('label', { class: 'stack', for: 'my-rhythm-bpm' }, h('span', { class: 'eyebrow', text: 'Tempo (beats a minute)' }), bpmIn)),
        h('div', { class: 'row' }, hearBtn, h('button', { class: 'btn primary', onclick: saveDraft }, 'Save'),
          h('button', { class: 'btn small', onclick: () => { closeEditor(); setR(r); } }, 'Cancel'), delBtn));
    }
    function hear(restart) {
      stopHear(); A.ensure();
      const d = draft, a = toAtlas(Object.assign({ id: 'draft' }, d));
      if (!a) return;
      const beats = new Set(beatSteps(a));
      let prevCells = null;
      edLoop = A.Loop({
        steps: a.steps, stepDur: () => 60 / draft.bpm / 4,
        onStep: (i, t) => { playRhythmStep(toAtlas(Object.assign({ id: 'draft' }, draft)) || a, i, t); if (beats.has(i)) A.hit(i === 0 ? 'clickHi' : 'click', t, 0.3); },
        onVisual: i => { if (prevCells) prevCells.forEach(c => c.classList.remove('now')); prevCells = (editor._cells || [])[i] || null; if (prevCells) prevCells.forEach(c => c.classList.add('now')); }
      });
      edLoop.start();
      if (!restart) drawEditor();
    }
    function saveDraft() {
      const err = checkRhythm(draft);
      if (err) { toast(err); return; }
      const was = draft.id && E.state.myRhythms[draft.id];
      if (was && was.bpm !== draft.bpm) keepBpmOf('rhythmBpm', MINE + draft.id, 0, 0); // the tempo just given is the one to play
      const saved = E.saveRhythm(draft);
      closeEditor();
      r = toAtlas(saved); fillSel(); setR(r);
      toast('Saved ' + saved.name + '.');
    }
    testBtn.onclick = () => runTest();

    // Test: a count-in, then longer than before, with the accompaniment varying and the support fading out
    function runTest() {
      stop(); A.ensure(); testing = true; testBtn.disabled = true; result.innerHTML = '';
      const N = testCycles(r), ghosts = testPlan(N);
      const sched = cycleSchedule(r, { varEvery: 2 });
      const tgt = new Set(targetSteps(r));
      const beats = new Set(beatSteps(r));
      const sd = 60 / bpm / r.spb;
      const expected = [], taps = [];
      const lat = tapLag(E.state.settings);
      padObj = TapPad(ev => { taps.push(tapTime(ev, lat)); }, undefined, { mic: true });
      padHolder.append(padObj.el);
      phase.hidden = false;
      loop = A.Loop({
        steps: r.steps, stepDur: () => sd, maxSteps: r.steps * (N + 1),
        onStep: (i, t, cycle) => {
          const k = cycle - 1, ghost = k >= 0 && ghosts[k];
          const plan = Object.assign({}, sched(Math.max(0, k)), { ghost });
          if (cycle === 0) playRhythmStep(r, i, t, new Set(targetTracks(r)));
          else playCycleStep(r, plan, i, t);
          if ((cycle === 0 || ghost) && beats.has(i)) A.hit(i === 0 ? 'clickHi' : 'click', t, cycle === 0 ? 0.8 : 0.45);
          if (feel16On()) feelTicks(sixteenthsPerStep(r), t, sd);
          if (cycle >= 1 && tgt.has(i)) expected.push({ t, cycle, ghost });
        },
        onVisual: (i, cycle) => {
          grid.setNow(i);
          if (i === 0) {
            const k = cycle - 1;
            phase.textContent = cycle === 0 ? 'Count-in: listen…' : 'Cycle ' + cycle + ' of ' + N + ': ' + (ghosts[k] ? 'your part is silent, keep going' : 'play with the pattern' + (sched(k).kind === 'var' ? ' (' + sched(k).name + ')' : ''));
            phase.className = 'phase' + (ghosts[k] ? ' ghost' : '');
          }
        },
        onEnd: finish
      });
      loop.start(); playBtn.textContent = '■ Stop'; ctx.setActive(true);
      function finish() {
        const ts = targetSteps(r);
        let minGap = r.steps;
        ts.forEach((st, k) => { const nx = k + 1 < ts.length ? ts[k + 1] : ts[0] + r.steps; minGap = Math.min(minGap, nx - st); });
        const win = Math.max(0.05, Math.min(0.15, sd * minGap * 0.45));
        const res = scoreTaps(expected, taps, win);
        const ghostRes = scoreTaps(expected.filter(e => e.ghost), taps, win);
        const guidedRes = scoreTaps(expected.filter(e => !e.ghost), taps, win);
        const ok = res.score >= 0.7;
        if (!r.mine) { // your own rhythms are not in the practice plan, so they keep no record
          E.record('rhythmTap', r.id, ok, { score: res.score });
          if (hooks.signal) hooks.signal('rhythm:' + r.id, { score: res.score });
        }
        ctx.tick(1);
        stop();
        result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
          h('div', { class: 'spread' }, h('b', { text: 'Score ' + Math.round(res.score * 100) + '%' }), h('span', { class: 'mono small', text: N + ' cycles · ' + Math.round(res.hitRate * 100) + '% hit · ±' + Math.round(res.sd * 1000) + ' ms spread' })),
          h('span', { text: describeOffset(res.mean * 1000) }),
          h('span', { class: 'small', text: 'With the pattern playing you hit ' + Math.round(guidedRes.hitRate * 100) + '%; on your own, ' + Math.round(ghostRes.hitRate * 100) + '%' + (res.extra ? '. ' + res.extra + ' extra taps' : '') + '.' }),
          ghostRes.hitRate + 0.15 < guidedRes.hitRate ? h('span', { class: 'small', text: 'You lean on the pattern: more silent cycles in the studio will help.' }) : ''),
          OffsetChart(res.errs, win),
          h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: runTest }, 'Try again'),
            h('button', { class: 'btn primary small', onclick: () => { const nx = pickFor('rhythmTap', ctx, regionFilter); setR(D.RHYTHMS.find(x => x.id === nx.id)); } }, 'Next rhythm →')));
      }
    }
    setR(r);
    dockStudio();
    return () => { stop(); stopHear(); };
  }
});

tool('rhythmid', {
  quiet: true, tab: 'rhythm', skill: 'rhythmId', title: 'Name that rhythm', eyebrow: 'Rhythm · recognition',
  desc: 'Hear two cycles of a rhythm from somewhere in the world. Name it.',
  render(body, ctx) {
    let loop = null;
    const regionFilter = (x, region) => D.RHYTHMS.find(r => r.id === x.id).region === region;
    const stopLoop = () => { if (loop) loop.stop(); loop = null; };
    const cleanup = Quiz(body, ctx, () => {
      stopLoop();
      const item = pickFor('rhythmId', ctx, regionFilter);
      const r = D.RHYTHMS.find(x => x.id === item.id);
      let pool = (ctx.params.test ? E.universe('rhythmId') : E.unlocked('rhythmId')).map(x => x.id).filter(id => id !== r.id);
      if (ctx.params.contrast) pool = ctx.params.contrast.filter(id => id !== r.id);
      else if (pool.length < 3) pool = D.RHYTHMS.filter(x => x.id !== r.id && x.tier <= r.tier + 1).map(x => x.id);
      const opts = shuffle(shuffle(pool).slice(0, 3).concat([r.id])).map(id => D.RHYTHMS.find(x => x.id === id));
      const play = (rr = r) => { stopLoop(); loop = A.Loop({ shot: true, steps: rr.steps, stepDur: stepDurFn(rr, rr.bpm), maxSteps: rr.steps * 2, onStep: (i, t) => playRhythmStep(rr, i, t) }); loop.start(); };
      return {
        prompt: 'Which rhythm?', play: () => play(r), wide: true, autoDelay: 1800,
        choices: opts.map(x => ({ id: x.id, label: x.name, sub: regionName(x.region) + ' · ' + x.meter })), answer: r.id,
        compare: id => play(D.RHYTHMS.find(x => x.id === id)),
        onResult: (ok, id, rt) => E.record('rhythmId', r.id, ok, { confused: id, rt }),
        explain: () => r.name + ' (' + regionName(r.region) + ', ' + r.meter + '). ' + r.note
      };
    });
    return () => { stopLoop(); cleanup(); };
  }
});

const GAPS = [2, 4, 8, 16]; // bars without the click
tool('clock', {
  tab: 'rhythm', skill: 'clock', title: 'Internal clock', eyebrow: 'Rhythm · time feel',
  desc: 'Tap every beat. After two bars the click disappears, for as many bars as you choose. Keep going until it comes back.',
  render(body, ctx) {
    const card = h('div', { class: 'card' }); body.append(card);
    let loop = null, padObj = null, item = ctx.params.tempo ? E.universe('clock').find(x => x.id === ctx.params.tempo) : pickFor('clock', ctx);
    const tempoSel = h('div', { class: 'chips' }), gapSel = h('div', { class: 'chips' }), gapOf = () => (GAPS.includes(E.state.settings.clockGap) ? E.state.settings.clockGap : 4);
    const paintGap = () => gapSel.replaceChildren(...GAPS.map(n => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(n === gapOf()), onclick: () => { E.setSetting('clockGap', n); paintGap(); } }, n + ' bars')));
    paintGap();
    const info = h('div', { class: 'phase', role: 'status' });
    const startBtn = h('button', { class: 'btn primary' }, '▶ Start');
    const padHolder = h('div', { class: 'pad-live' }), result = h('div', { class: 'stack' });
    card.append(h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Tempo' }), tempoSel, h('span', { class: 'eyebrow', text: 'Silence' }), gapSel), info, padHolder, result);
    function renderTempos() {
      tempoSel.innerHTML = '';
      E.universe('clock').slice().sort((a, b) => +a.id - +b.id).forEach(x => {
        const st = E.skillState('clock').items[x.id];
        tempoSel.append(h('button', { class: 'chip', 'aria-pressed': x.id === item.id ? 'true' : 'false', onclick: () => { item = x; renderTempos(); } }, x.label + (st ? ' · ' + Math.round(st.ema * 100) + '%' : '')));
      });
    }
    function stop() { if (loop) loop.stop(); loop = null; if (padObj) { padObj.cleanup(); padObj = null; } padHolder.innerHTML = ''; ctx.setActive(false); startBtn.textContent = '▶ Start'; }
    startBtn.onclick = () => {
      if (loop) { stop(); info.textContent = ''; return; }
      stop(); A.ensure(); result.innerHTML = ''; startBtn.textContent = '■ Stop';
      const bpm = +item.id, beat = 60 / bpm, taps = [], expected = [], heard = [], gap = gapOf(), back = 8 + gap * 4;
      const lat = tapLag(E.state.settings);
      padObj = TapPad(ev => taps.push(tapTime(ev, lat)), undefined, { mic: true }); padHolder.append(padObj.el);
      const total = back + 4;
      loop = A.Loop({
        steps: total, stepDur: () => beat, maxSteps: total,
        onStep: (i, t) => {
          const audible = i < 8 || i >= back;
          if (audible) A.hit(i % 4 === 0 ? 'clickHi' : 'click', t, 0.9);
          if (i >= 8 && i < back) expected.push({ t, beat: i }); else if (i < 8) heard.push({ t });
        },
        onVisual: i => { info.textContent = i < 8 ? 'Click on: bar ' + (Math.floor(i / 4) + 1) + ' of 2' : i < back ? 'Silent: bar ' + (Math.floor((i - 8) / 4) + 1) + ' of ' + gap + '. Keep tapping.' : 'Click is back: how close were you?'; },
        onEnd: () => {
          // a steady delay between the click and your taps, while you could hear it, is the speaker's or the screen's
          const late = steadyDelay(heard, taps), res = scoreTaps(expected, taps.map(t => t - late), beat * 0.45);
          const lastHits = res.errs.slice(-4).filter(x => x.d !== null);
          const drift = lastHits.length ? lastHits.reduce((a, x) => a + x.d, 0) / lastHits.length * 1000 : 0;
          const score = Math.max(0, Math.min(1, res.hitRate * 0.5 + Math.max(0, 1 - res.meanAbs * 1000 / 80) * 0.5));
          const ok = score >= 0.7;
          E.record('clock', item.id, ok, { score });
          ctx.tick(1);
          stop(); renderTempos();
          result.append(h('div', { class: 'feedback ' + (ok ? 'ok' : 'no') },
            h('b', { text: 'Score ' + Math.round(score * 100) + '%' }),
            h('span', { text: 'Average error ' + Math.round(res.meanAbs * 1000) + ' ms. By the end of the silence you were ' + (Math.abs(drift) < 15 ? 'still on the beat.' : Math.round(Math.abs(drift)) + ' ms ' + (drift > 0 ? 'late (slowing down).' : 'early (speeding up).')) })),
            OffsetChart(res.errs, beat * 0.45),
            h('p', { class: 'small muted', text: 'Each point is one silent beat, left to right. Drifting upward means you slow down without the click.' }));
        }
      });
      loop.start(); ctx.setActive(true);
    };
    renderTempos();
    ctx.dock({ play: startBtn });
    return () => stop();
  }
});

tool('metronome', {
  tab: 'rhythm', skill: 'clock', title: 'Metronome & calibration', eyebrow: 'Rhythm · tools',
  desc: 'A metronome with gap bars and subdivisions, plus a tap calibration that makes every timing score fair on your device.',
  render(body, ctx) {
    // the same click as on the stand (src/ui/keep.js): it goes on when you leave this page, until you stop it
    let calLoop = null, calPad = null;
    const click = ClickCard({ docked: true }); body.append(click.el);
    ctx.dock({ play: click.go, extra: [click.tap], stay: true });
    const follow = () => { ctx.setActive(Click.on); keepAwake(Click.on, 'metronome'); }, offKeep = onKeep(follow);
    follow();

    const cal = h('div', { class: 'card mn-aside' }); body.append(cal);
    const calInfo = h('p', { class: 'small' });
    const calBtn = h('button', { class: 'btn' }, 'Calibrate');
    const calPadHolder = h('div');
    // Bluetooth earphones are measured on their own card, and count instead of this while they are on
    const paintCal = () => { const on = phonesOf(E.state.settings).on; calBtn.disabled = on; calInfo.textContent = on ? 'Not used while Bluetooth earphones are on: their own delay is.' : 'Current correction: ' + (E.state.settings.latencyMs || 0) + ' ms.'; };
    const phones = phonesCard({ onChange: () => { if (calPad) { calPad.cleanup(); calPad = null; calPadHolder.innerHTML = ''; } if (calLoop) { calLoop.stop(); calLoop = null; } paintCal(); } });
    phones.el.classList.add('mn-aside'); body.insertBefore(phones.el, cal); paintCal();
    const micCard = micSettingsCard(); micCard.classList.add('mn-aside'); body.append(micCard);
    cal.append(h('h2', { text: 'Tap calibration' }), h('p', { class: 'small muted', text: 'For the speaker or a cable. Tap along with 12 clicks; the app measures this device’s delay and subtracts it from every timing test.' }), calInfo, calBtn, calPadHolder);
    calBtn.onclick = () => {
      Click.stop(); A.ensure(); calBtn.disabled = true;
      const taps = [], clicks = [], beat = 60 / 90;
      calPad = TapPad(ev => taps.push(A.eventToAudioTime(ev))); calPadHolder.innerHTML = ''; calPadHolder.append(calPad.el);
      calLoop = A.Loop({ steps: 16, stepDur: () => beat, maxSteps: 16, onStep: (i, t) => { A.hit(i % 4 === 0 ? 'clickHi' : 'click', t, 1); if (i >= 4) clicks.push(t); }, onEnd: () => {
        const offs = [];
        clicks.forEach(c => { let best = null; taps.forEach(tp => { const d = tp - c; if (Math.abs(d) < beat * 0.45 && (best === null || Math.abs(d) < Math.abs(best))) best = d; }); if (best !== null) offs.push(best * 1000); });
        calPad.cleanup(); calPadHolder.innerHTML = ''; calBtn.disabled = false;
        if (offs.length < 6) { calInfo.textContent = 'Not enough taps landed near the clicks. Try again and tap on every click.'; return; }
        offs.sort((a, b) => a - b);
        const med = Math.round(offs[Math.floor(offs.length / 2)]);
        E.setSetting('latencyMs', med);
        calInfo.textContent = 'Saved: ' + med + ' ms correction (' + offs.length + ' taps measured).';
      } });
      calLoop.start();
    };
    return () => { offKeep(); keepAwake(false, 'metronome'); click.cleanup(); phones.cleanup(); if (calLoop) calLoop.stop(); if (calPad) calPad.cleanup(); };
  }
});
