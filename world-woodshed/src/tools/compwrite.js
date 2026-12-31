/* World Woodshed — the writing exercises of Composing: Motif lab, Answer the phrase, Second line, Harmonise it, Borrow the
   frame, Eight bars. You write on a staff (src/ui/scorepad.js); what is given and what can be said about what you wrote is
   src/writing.js. Nothing is graded: a check says what is so, and the rest is something to listen for. What you are writing
   is kept (settings.write_<tool>), and Save to Songs keeps it for good, as Write by playing does. */
import A from '../audio.js';
import E from '../engine.js';
import * as Samples from '../samples.js';
import { h, tool, openTool, toast, isMini } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { tempoText } from '../ui/dock.js';
import { ScorePad, sound } from '../ui/scorepad.js';
import { renderStaff, renderGrand, writeBars } from '../notation.js';
import { stepOf, noteName } from '../score.js';
import { keyWith, keyId, keyText } from '../tonal.js';
import { change, between } from '../shapes.js';
import * as W from '../writing.js';
import { STARTERS, openSource } from '../studysource.js';
import { sectionsOf, melodyStaff, pickStaves } from '../study.js';
import { weekStart } from '../stats.js';
import { toMusicXML, toMidi, fileBase } from '../notate.js';
import { addToLibrary, addFiles, getFile } from '../library.js';

const kept = id => E.state.settings['write_' + id] || null, keep = (id, v) => E.setSetting('write_' + id, v);
const bpmOf = () => Math.max(40, Math.min(200, E.state.settings.writeBpm || 84));
const widthOf = box => Math.max(200, Math.min(box.clientWidth || 320, 900));
const keyFromId = id => { for (let f = -6; f <= 6; f++) for (const m of [false, true]) { const k = keyWith(f, m); if (keyId(k) === id) return k; } return keyWith(0); };
const plain = n => ({ L: n.L, alter: n.alter, oct: n.oct, midi: n.midi, s: n.s, e: n.e });
const itemsOf = line => { const out = []; let t = line.length ? line[0].s : 0; line.forEach(n => { if (n.s - t > 0.01) out.push({ len: n.s - t, rest: true }); out.push({ len: n.e - n.s, step: stepOf(n), alter: n.alter }); t = n.e; }); return out; };
const field = (label, el) => h('label', { class: 'field' }, h('span', { text: label }), el);
const chordRow = (chords, bars, barQ, num) => Array.from({ length: bars }, (_, b) => chords.filter(c => c && c.s >= b * barQ - 1e-6 && c.s < (b + 1) * barQ - 1e-6).map(c => ({ text: c.sym + (num ? ' ' + num(c) : ''), at: c.s - b * barQ })));
const notesList = list => h('ul', { class: 'cw-list' }, list.map(x => h('li', { class: x.good === true ? 'good' : x.good === false ? 'bad' : '' }, h('span', { 'aria-hidden': 'true', text: x.good === true ? '✓' : x.good === false ? '✗' : '♪' }), h('span', { text: x.text }))));

/* the button that plays, the tempo, and a second button, as every one of these pages has them in the dock */
function sounds(ctx, what, extra, focus, mic) {
  let stopIt = null;
  const label = h('div', { class: 'big-number mono' }), btn = h('button', { class: 'btn primary', onclick: () => (stopIt ? stop() : go()) }, '▶ Hear it');
  const paint = () => tempoText(label, bpmOf(), '');
  function stop() { if (!stopIt) return; const f = stopIt; stopIt = null; A.fresh(); f(); }
  function go(parts = what()) { // parts: [{ line, chords }] played one after the other
    stop(); A.ensure(); A.fresh(); Samples.load('piano');
    const q = 60 / bpmOf(); let t = A.now() + 0.1, at = 0, end = 0; // end: when the last note stops, so bars still empty don't leave it on Stop
    parts.forEach(({ line = [], chords = [], low = [], from = 0, len }) => {
      line.concat(low).forEach(n => sound(n.midi, t + (n.s - from) * q, low.includes(n) ? 0.62 : 0.8, Math.max(0.2, (n.e - n.s) * q)));
      chords.filter(Boolean).forEach(c => { const root = 36 + (c.pcs[0] + 0) % 12, up = c.pcs.map(p => 52 + ((p - 52) % 12 + 12) % 12); [root + (root < 40 ? 12 : 0), ...up].forEach((m, i) => sound(m, t + (c.s - from) * q + i * 0.012, 0.42, (c.e - c.s) * q)); });
      const all = line.concat(low, chords.filter(Boolean)), d = len || Math.max(0, ...all.map(x => x.e)) - from; if (all.length) end = at + Math.max(...all.map(x => x.e - from)) * q; t += d * q; at += d * q;
    });
    if (!end) { toast('Nothing to play yet'); return; }
    let over = false; const fin = () => { if (over) return; over = true; btn.textContent = '▶ Hear it'; if (stopIt === fin) stopIt = null; };
    btn.textContent = '■ Stop'; stopIt = fin; A.later(fin, end * 1000 + 300, fin);
  }
  paint();
  ctx.dock({ play: btn, extra: extra.filter(Boolean), tempo: { label, nudge: d => { E.setSetting('writeBpm', Math.max(40, Math.min(200, bpmOf() + d))); paint(); } }, mic: mic || undefined, focus });
  return { stop, go };
}
/* keep a line in Songs: MusicXML, MIDI and the draft Write by playing opens */
async function saveSong(line, { title, time = '4/4', key, notes = '', source }) {
  if (line.length < 2) { toast('Write a few notes first'); return null; }
  try {
    const draft = W.toDraft(line, { title, bpm: bpmOf(), time, key }), base = fileBase(draft), opts = { strings: E.STRINGS ? E.STRINGS.map(s => s.midi) : undefined };
    const files = [{ blob: new Blob([toMusicXML(draft, opts)], { type: 'application/vnd.recordare.musicxml+xml' }), name: base + '.musicxml', type: 'application/vnd.recordare.musicxml+xml' }, { blob: new Blob([toMidi(draft, opts)], { type: 'audio/midi' }), name: base + '.mid', type: 'audio/midi' },
      { blob: new Blob([JSON.stringify({ app: 'world-woodshed', kind: 'wwscore', v: 1, draft })], { type: 'application/json' }), name: base + '.wwscore.json', type: 'application/json' }];
    const id = await addToLibrary({ title: title || 'Untitled', source, status: 'want', notes, files: [] }), res = await addFiles(id, files);
    toast(res.failed.length ? 'Saved, but some files could not be stored' : 'Saved in Songs', ['Open it', () => { location.hash = '#library/entry/' + id; }]);
    return id;
  } catch (e) { toast('Couldn’t save to Songs: ' + (e && e.message ? e.message : 'unknown error')); return null; }
}
const chordText = (chords, bars, barQ) => 'Chords: ' + Array.from({ length: bars }, (_, b) => chords.filter(c => c && c.s >= b * barQ - 1e-6 && c.s < (b + 1) * barQ - 1e-6).map(c => c.sym).join(' ') || '%').join(' | ');
const EYEBROW = 'Composing · writing with it';
const DESC = {
  motiflab: 'Write a few notes, then make them into something else: moved, upside down, backwards, longer, shorter.', answerphrase: 'The app plays two bars that stop open. Write the two that answer them, ending where it asks.', secondline: 'Write a line against another one, a note to each note, and hear when the two agree, clash or merge.',
  harmonise: 'Put chords under a melody, hear them, then try another set and compare.', borrow: 'Take a passage you have studied, keep its chords, length and breaths, and write your own melody in it.', eightbars: 'One short piece a week, with a rule or two from what you have been practising.'
};
const def = (id, title, render) => tool(id, { tab: 'skills', skill: 'compose', title, eyebrow: EYEBROW, desc: DESC[id], render });
const head = (title, ...right) => h('div', { class: 'spread cq-head' }, h('div', { class: 'prompt', text: title }), h('div', { class: 'row' }, right));
const HOWTO = 'Pick a length, then a letter. Tap a note to change it: the arrows move it, ♯ and ♭ alter it. On a keyboard: A to G, 3 to 7 for the lengths, the arrow keys, Backspace. Or play the notes in on your guitar.';

/* ---------- Motif lab ---------- */
def('motiflab', 'Motif lab', (body, ctx) => {
  const was = kept('motiflab') || {}, key = keyFromId(was.key || 'C');
  let idea = (was.idea || []).length > 2 ? was.idea : W.newIdea(Math.random, key).map(plain), how = W.LAB.includes(was.how) ? was.how : 'moved', made = was.made || {};
  const save = () => keep('motiflab', { key: keyId(key), idea, how, made });
  const fb = h('div', { class: 'feedback', hidden: true, role: 'status' }), ask = h('p', { class: 'small cw-ask' }), chips = h('div', { class: 'chips' }), row = h('div', { class: 'cw-staff' }), rowCard = h('div', { class: 'card stack mn-aside', 'data-name': 'All of it in a row' });
  const okIdea = () => idea.length > 2;
  const one = ScorePad({ key: keyId(key), bars: 1, items: itemsOf(idea), label: 'Your idea', mic: false, onChange: ns => { idea = ns.map(plain); made = {}; fb.hidden = true; paint(); save(); } });
  const two = ScorePad({ key: keyId(key), bars: 1, label: 'The change you write', onChange: () => { fb.hidden = true; } });
  function start() { ask.textContent = W.LAB_ASK[how] + '.'; two.configure({ bars: how === 'longer' ? 2 : 1 }, made[how] ? itemsOf(made[how]) : []); fb.hidden = true; }
  function paint() {
    chips.replaceChildren(...W.LAB.map(k => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k === how), onclick: () => { how = k; save(); paint(); start(); two.focus(); } }, { moved: 'Moved', inverted: 'Upside down', backwards: 'Backwards', longer: 'Longer', shorter: 'Shorter' }[k] + (made[k] ? ' ✓' : ''))));
    const all = [idea, ...W.LAB.filter(k => made[k]).map(k => made[k])]; rowCard.hidden = all.length < 2;
    if (all.length < 2) return;
    let t = 0; const line = [], names = []; all.forEach((x, i) => { names[t / 4] = [{ text: i ? { moved: 'moved', inverted: 'upside down', backwards: 'backwards', longer: 'longer', shorter: 'shorter' }[W.LAB.filter(k => made[k])[i - 1]] : 'the idea', at: 0 }]; x.forEach(n => line.push(Object.assign({}, n, { s: n.s - x[0].s + t, e: n.e - x[0].s + t }))); t += Math.max(4, Math.ceil((x[x.length - 1].e - x[0].s) / 4 - 1e-6) * 4); });
    const bars = t / 4, w = widthOf(row); row.replaceChildren(renderStaff({ bars: writeBars(line, bars), key: keyId(key), time: '4/4', width: w, scale: w < 480 ? 0.85 : 1.05, chords: Array.from({ length: bars }, (_, i) => names[i] || []), label: 'Your idea and its changes' }).el); whole = line;
  }
  let whole = idea;
  const checkBtn = h('button', { class: 'btn brass', onclick: () => {
    if (!okIdea()) { toast('The idea needs three notes or more'); return; }
    const mine = two.notes(); if (!mine.length) { toast('Write the change first'); return; }
    const from = mine[0].s, r = W.checkChange(idea, mine.map(n => Object.assign({}, n, { s: n.s - from, e: n.e - from })), how, key);
    two.mark(r.marks); fb.hidden = false; fb.className = 'feedback ' + (r.ok ? 'ok' : 'no'); fb.replaceChildren(h('b', { text: r.ok ? 'Yes.' : 'Not yet.' }), h('span', { text: r.text }));
    ctx.tick(1); if (r.ok) { made[how] = mine.map(plain); save(); paint(); }
  } }, 'Check');
  const card = h('div', { class: 'card stack cw-card' }, head('Your idea', h('button', { class: 'btn small ghost mn-act', onclick: () => { one.set(itemsOf(W.newIdea(Math.random, key))); start(); } }, '✦ Another')), one.el, h('h3', { text: 'Now change it' }), chips, ask, two.el, fb,
    h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => { if (!okIdea()) return; const w = change(idea, how, keyAltersOf(key), 1); play.go([{ line: idea, len: 4 }, { line: w, from: w[0].s }]); } }, 'Hear how it should sound')));
  rowCard.append(h('h3', { text: 'All of it in a row' }), row, h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => play.go([{ line: whole }]) }, '▶ Hear the row'), h('button', { class: 'btn small ghost', onclick: () => saveSong(whole, { title: 'Motif lab', key: keyId(key), source: 'motiflab' }) }, 'Save to Songs')));
  body.append(stage({ play: [card, rowCard], read: [h('p', { class: 'small', text: DESC.motiflab }), h('p', { class: 'small', text: HOWTO }), h('p', { class: 'small', text: 'The same five moves run through Bach, Beethoven, Monk and Piazzolla. A change is right when every step and leap of it matches; in a key, a whole step may turn into a half step.' })] }));
  const play = sounds(ctx, () => [{ line: idea, len: 4 }, ...(two.notes().length ? [{ line: two.notes() }] : [])], [checkBtn], card, two.mic);
  start(); two.focus(); requestAnimationFrame(paint);
  return () => { play.stop(); one.cleanup(); two.cleanup(); };
});
const keyAltersOf = key => { const a = [0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < 7; i++) a[i] = W.inKeyNote(28 + i, key).alter; return a; };

/* ---------- Answer the phrase ---------- */
def('answerphrase', 'Answer the phrase', (body, ctx) => {
  const was = kept('answerphrase'); let q = was && was.q && was.q.key ? was.q : null, tries = 0;
  const save = () => keep('answerphrase', { q, mine: pad.items() }), out = h('div'), prompt = h('div', { class: 'prompt' }), sub = h('p', { class: 'small gs-sub' });
  const strip = x => ({ key: x.key, line: x.line.map(plain), chords: x.chords.map(c => ({ s: c.s, e: c.e, sym: c.sym, pcs: c.pcs, tones: c.tones.map(plain), rootNote: plain(c.rootNote), q: c.q, inv: 0 })), bars: 4, target: plain(x.target), targetText: x.targetText });
  if (!q) q = strip(W.newQuestion());
  const opts = () => ({ key: keyId(q.key), bars: 4, lead: q.line, chords: chordRow(q.chords, 4, 4) });
  const pad = ScorePad(Object.assign(opts(), { items: was && was.q ? was.mine : [], label: 'Your answer, after the two bars given', onChange: () => { out.replaceChildren(); save(); } }));
  const paint = () => { prompt.textContent = 'Write bars 3 and 4'; sub.textContent = 'In ' + keyText(q.key) + '. End on ' + noteName(q.target) + ', ' + q.targetText + '.'; };
  const check = h('button', { class: 'btn brass', onclick: () => { const mine = pad.notes(); out.replaceChildren(notesList(W.noticeAnswer(q, mine)), mine.length ? h('p', { class: 'small muted', text: ++tries < 2 ? 'Change one thing and hear it again: the ending, the rhythm of bar 3, or the high note.' : 'Now write a second answer that is as different as you can make it. Which one would you keep?' }) : ''); ctx.tick(1); out.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, 'What works?');
  const card = h('div', { class: 'card stack cw-card' }, h('div', { class: 'spread cq-head' }, prompt, h('button', { class: 'btn small ghost mn-act', onclick: () => { q = strip(W.newQuestion()); tries = 0; pad.configure(opts(), []); out.replaceChildren(); paint(); save(); } }, '✦ Another')), sub, pad.el, out);
  const side = h('div', { class: 'card stack mn-aside', 'data-name': 'Keep it' }, h('h3', { text: 'Keep it' }), h('p', { class: 'small', text: 'A question and answer you like is the start of a tune.' }), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => saveSong(q.line.concat(pad.notes()), { title: 'Question and answer in ' + keyText(q.key), key: keyId(q.key), notes: chordText(q.chords, 4, 4), source: 'answerphrase' }) }, 'Save to Songs')));
  body.append(stage({ play: card, read: [h('p', { class: 'small', text: DESC.answerphrase }), h('p', { class: 'small', text: 'Sing the two bars and go on singing before you write: what your voice wants to do next is usually a better answer than what your eyes find.' }), h('p', { class: 'small', text: HOWTO })], side }));
  const play = sounds(ctx, () => [{ line: q.line.concat(pad.notes()), chords: q.chords, len: 16 }], [check], card, pad.mic);
  paint(); return () => { play.stop(); pad.cleanup(); };
});

/* ---------- Second line ---------- */
def('secondline', 'Second line', (body, ctx) => {
  const was = kept('secondline') || {}; let q = was.q && was.q.line ? was.q : null, under = q ? q.under : true, shown = false;
  const strip = x => ({ key: x.key, under: x.under, line: x.line.map(plain) }), out = h('div'), prompt = h('div', { class: 'prompt' }), side = h('div', { class: 'card stack mn-aside', 'data-name': 'Above or below' });
  if (!q) q = strip(W.newCantus(Math.random, under));
  const save = () => keep('secondline', { q, mine: pad.items() });
  const drawTwo = (box, mine, width) => {
    const top = q.under ? q.line : mine, low = q.under ? mine : q.line, k = i => { const u = top.find(n => n.s === i * 4), l = low.find(n => n.s === i * 4); return shown && u && l && u.midi >= l.midi ? ': ' + between(u, l).num : ''; }, o = { key: keyId(q.key), time: '4/4', showTime: false, endBar: 'final', width, label: 'Two lines', scale: width < 300 ? 0.6 : width < 480 ? 0.8 : 1.15, chords: q.line.map((_, i) => [{ text: (i + 1) + k(i), at: 0 }]) };
    const st = renderGrand(Object.assign(o, { treble: writeBars(top, 8), bass: writeBars(low, 8) })); box.replaceChildren(st.el);
    return q.under ? st.bot : st.top;
  };
  const cfg = () => ({ key: keyId(q.key), bars: 8, clef: q.under ? 'bass' : 'treble', slots: q.line.map(() => 4), range: q.under ? [15, 29] : [28, 40] });
  const pad = ScorePad(Object.assign(cfg(), { draw: drawTwo, items: was.mine, label: 'Your line against the given one', onChange: () => { shown = false; out.replaceChildren(); save(); } }));
  const paint = () => { prompt.textContent = q.under ? 'Write a bass under this line' : 'Write a melody over this line'; side.replaceChildren(h('h3', { text: 'Your line goes' }), h('div', { class: 'seg' }, [[true, 'Under it'], [false, 'Over it']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === under), onclick: () => { under = v; fresh(); } }, t))), h('p', { class: 'small', text: 'The numbers over the staff count the notes; after a check they show the interval between the lines too.' }), h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => pad.set([]) }, 'Clear my line'))); };
  function fresh() { q = strip(W.newCantus(Math.random, under)); shown = false; pad.configure(cfg(), []); out.replaceChildren(); paint(); save(); }
  const check = h('button', { class: 'btn brass', onclick: () => {
    const by = q.line.map(n => pad.notes().find(x => x.s === n.s)), r = W.checkLine(q, by); if (!by.some(Boolean)) { toast('Write a note first'); return; }
    shown = true; pad.mark(by.map((n, i) => (n ? r.marks[i] : null)).filter((_, i) => by[i])); ctx.tick(1);
    out.replaceChildren(notesList(r.notes.length ? r.notes : [{ good: true, text: 'So far every note agrees with the other line.' }]), r.done && r.clean ? h('p', { class: 'small', text: 'It works. Now break one rule on purpose, a clash or two fifths, and hear if you like it: rules say how a style sounds, not what is allowed.' }) : '');
    out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } }, 'Check');
  const card = h('div', { class: 'card stack cw-card' }, h('div', { class: 'spread cq-head' }, prompt, h('button', { class: 'btn small ghost mn-act', onclick: fresh }, '✦ Another')), pad.el, out);
  body.append(stage({ play: card, read: [h('p', { class: 'small', text: DESC.secondline }), h('p', { class: 'small', text: 'Thirds, sixths, fifths and octaves agree. Seconds, sevenths and a fourth from the bass clash. Two fifths or two octaves in a row make the lines melt into one. Start and end at home, and go the opposite way when you can.' }), h('p', { class: 'small', text: 'Tap a place, then a letter. The rhythm is given: one note to each note.' })], side }));
  const play = sounds(ctx, () => [{ line: q.under ? q.line : pad.notes(), low: q.under ? pad.notes() : q.line, len: 32 }].map(p => ({ line: p.line.map(half), low: p.low.map(half), len: 16 })), [check], card, pad.mic);
  paint(); return () => { play.stop(); pad.cleanup(); };
});
const half = n => Object.assign({}, n, { s: n.s / 2, e: n.e / 2 });

/* ---------- Harmonise it ---------- */
def('harmonise', 'Harmonise it', (body, ctx) => {
  const was = kept('harmonise') || {}; let q = was.q && was.q.line ? was.q : null, sets = was.sets || [[], []], now = was.now || 0, bar = 0, looked = false;
  const strip = x => ({ key: x.key, line: x.line.map(plain), bars: 8 }); if (!q) q = strip(W.newTune());
  let pal = W.palette(q.key);
  const save = () => keep('harmonise', { q, sets, now }), of = sym => pal.find(c => c.sym === sym) || null, chords = (k = now) => Array.from({ length: 8 }, (_, i) => { const c = of(sets[k][i]); return c ? Object.assign({}, c, { s: i * 4, e: i * 4 + 4 }) : null; });
  const staff = h('div', { class: 'cw-staff' }), slots = h('div', { class: 'cw-bars' }), palBox = h('div', { class: 'cw-pal' }), out = h('div'), prompt = h('div', { class: 'prompt' }), tries = h('div', { class: 'seg' }), whole = h('p', { class: 'small muted cw-ask' });
  function draw() {
    prompt.textContent = 'Chords for this tune in ' + keyText(q.key);
    const w = widthOf(staff), span = w >= 480 ? 8 : isMini() ? 1 : 4, p0 = Math.floor(bar / span) * span, st = renderStaff({ bars: writeBars(q.line, 8).slice(p0, p0 + span), key: keyId(q.key), time: '4/4', showTime: !p0, width: w, endBar: p0 + span < 8 ? 'single' : 'final', barsPerLine: w < 480 ? 2 : 4, scale: w < 300 ? 0.68 : w < 480 ? 0.85 : 1.05, chords: chords().slice(p0, p0 + span).map(c => (c ? [{ text: c.sym, at: 0 }] : [])), barBands: true, label: 'The tune' });
    staff.replaceChildren(st.el); st.bar(bar - p0);
    slots.replaceChildren(...chords().map((c, i) => h('button', { class: 'cw-bar', type: 'button', 'aria-pressed': String(i === bar), 'aria-label': 'Bar ' + (i + 1) + (c ? ', ' + c.sym : ', no chord yet'), onclick: () => { bar = i; draw(); } }, h('span', { text: String(i + 1) }), h('b', { text: c ? c.sym : '–' }), h('span', { text: c ? c.num : '' }))));
    palBox.replaceChildren(...pal.map(c => h('button', { class: 'chip', type: 'button', onclick: () => pick(c), title: 'Bar ' + (bar + 1) + ': ' + c.sym }, c.sym, h('span', { text: c.num }))));
    tries.replaceChildren(...['First try', 'Second try'].map((t, i) => h('button', { type: 'button', 'aria-pressed': String(i === now), onclick: () => { now = i; bar = 0; out.replaceChildren(); save(); draw(); } }, t)));
    whole.textContent = 'Bar ' + (bar + 1) + ': pick its chord. You hear it with the bar’s melody.';
  }
  function pick(c) { sets[now][bar] = c.sym; const b = bar; play.go([{ line: q.line.filter(n => n.s >= b * 4 - 1e-6 && n.s < b * 4 + 4 - 1e-6), chords: [Object.assign({}, c, { s: b * 4, e: b * 4 + 4 })], from: b * 4, len: 4 }]); if (bar < 7) bar++; out.replaceChildren(); save(); draw(); }
  const check = h('button', { class: 'btn brass', onclick: () => { out.replaceChildren(notesList(W.noticeHarmony(q, chords()))); ctx.tick(1); if (!looked && !sets[1].length && chords().every(Boolean)) { looked = true; out.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { now = 1; bar = 0; out.replaceChildren(); save(); draw(); } }, 'Try a second set'))); } out.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, 'What works?');
  const load = x => { q = x; pal = W.palette(q.key); sets = [[], []]; now = 0; bar = 0; looked = false; out.replaceChildren(); save(); draw(); }, mine = () => kept('eightbars');
  const own = () => { const m = mine(); const line = m && m.time === '4/4' && m.line; if (!line || line.length < 6) { toast('Write a piece in Eight bars first, in 4/4'); return; } load({ key: keyFromId(m.key), line, bars: 8 }); };
  const card = h('div', { class: 'card stack cw-card' }, h('div', { class: 'spread cq-head' }, prompt, h('button', { class: 'btn small ghost mn-act', onclick: () => load(strip(W.newTune())) }, '✦ Another')), staff, slots, whole, palBox, out);
  const side = h('div', { class: 'card stack mn-aside', 'data-name': 'Compare and keep' }, h('h3', { text: 'Compare' }), tries, h('p', { class: 'small', text: 'Write two sets, hear one after the other, and say what the second one does to the tune.' }), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { if (!sets[0].length || !sets[1].length) { toast('Write a second set first'); return; } play.go([{ line: q.line, chords: chords(0), len: 32 }, { line: q.line, chords: chords(1), len: 32 }]); } }, '▶ Both, one after the other'), h('button', { class: 'btn small ghost', onclick: own }, 'Use my Eight bars'), h('button', { class: 'btn small ghost', onclick: () => saveSong(q.line, { title: 'Harmonised tune in ' + keyText(q.key), key: keyId(q.key), notes: chordText(chords(), 8, 4), source: 'harmonise' }) }, 'Save to Songs')));
  body.append(stage({ play: card, read: [h('p', { class: 'small', text: DESC.harmonise }), h('p', { class: 'small', text: 'Work from both ends: the last bar is usually home and the one before it leads there. Then look at each bar’s longest note, or the one on beat 1, and ask which chords hold it.' }), h('p', { class: 'small', text: 'The last chords in the list borrow a note from outside the key. Use one where the tune needs a shadow or a push.' })], side }));
  const play = sounds(ctx, () => [{ line: q.line, chords: chords(), len: 32 }], [check], card);
  draw(); requestAnimationFrame(draw);
  return () => play.stop();
});

/* ---------- Borrow the frame ---------- */
def('borrow', 'Borrow the frame', (body, ctx) => {
  const was = kept('borrow') || {}, box = h('div', { class: 'stack' }); let pad = null, play = null, dead = false;
  body.append(box);
  const close = () => { if (play) play.stop(); if (pad) pad.cleanup(); play = pad = null; };
  function choose() {
    close(); ctx.dock(null);
    const seen = new Set(), list = E.listStudies().map(s => ({ title: s.title, by: s.by, src: s.src, staves: s.staves })).concat(STARTERS.map(s => ({ title: s.title, by: s.by, src: { starter: s.id } }))).filter(x => { const k = JSON.stringify(x.src); if (seen.has(k)) return false; seen.add(k); return true; });
    box.replaceChildren(h('section', { class: 'card stack' }, h('h3', { text: 'Whose frame?' }), h('p', { class: 'small', text: 'A piece you have studied, or one of the starter songs. You keep its chords, its length and where it breathes. The notes are yours.' }), list.map(x => h('div', { class: 'gs-row' }, h('button', { class: 'prac-row', type: 'button', onclick: () => open(x) }, h('b', { text: x.title }), h('span', { class: 'small muted', text: x.by || '' }))))),
      h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => openTool('study', { returnTab: 'skills' }) }, 'Study another score')));
  }
  async function open(x, sec = 0, items = null, own = false) {
    close(); box.replaceChildren(h('p', { class: 'small', text: 'Reading the score…' }));
    let score; try { score = (await openSource(x.src, getFile)).score; } catch (e) { if (!dead) { toast(e.message); choose(); } return; }
    if (dead) return;
    const picked = pickStaves(score, x.staves), staff = melodyStaff(picked), secs = sectionsOf(score), frames = secs.map(s => W.frameOf(picked, s, staff));
    if (!frames[sec]) sec = frames.findIndex(Boolean);
    if (sec < 0) { toast('The app can’t hear clear chords in this one'); choose(); return; }
    const f = frames[sec], out = h('div'), id = keyId(f.key), time = f.time, save = () => keep('borrow', { x: { title: x.title, by: x.by, src: x.src, staves: x.staves }, sec, own, items: pad.items() });
    const rhythm = () => { const s = []; let t = 0; f.rhythm.forEach(n => { if (n.s - t > 0.05) s.push({ len: n.s - t, rest: true }); s.push(Math.max(0.25, n.e - Math.max(n.s, t))); t = Math.max(t, n.e); }); return s; };
    pad = ScorePad({ key: id, time, barQ: f.barQ, bars: f.bars, items, slots: own ? rhythm() : null, chords: chordRow(f.chords, f.bars, f.barQ), label: 'Your melody over the borrowed chords', onChange: () => { out.replaceChildren(); save(); } });
    const check = h('button', { class: 'btn brass', onclick: () => { out.replaceChildren(notesList(W.noticeFrame(f, pad.notes()))); ctx.tick(1); out.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, 'What works?');
    const card = h('div', { class: 'card stack cw-card' }, h('div', { class: 'spread cq-head' }, h('div', { class: 'prompt', text: 'Your melody on ' + x.title.replace(/ \(.*/, '') }), h('button', { class: 'btn small ghost mn-act', onclick: choose }, 'Another piece')), h('p', { class: 'small gs-sub', text: 'Bars ' + f.first + ' to ' + f.last + ', in ' + keyText(f.key) + (f.ends.length ? '. It breathes after bar ' + f.ends.join(' and ') + ' of these.' : '.') }), pad.el, out);
    const side = h('div', { class: 'card stack mn-aside', 'data-name': 'What you borrow' }, h('h3', { text: 'What you borrow' }), h('div', { class: 'chips' }, secs.map((s, i) => (frames[i] ? h('button', { class: 'chip', 'aria-pressed': String(i === sec), onclick: () => open(x, i, null, own) }, s.name) : ''))), h('div', { class: 'seg' }, [[false, 'Chords only'], [true, 'The rhythm too']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === own), onclick: () => { if (v !== own) open(x, sec, null, v); } }, t))),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => saveSong(pad.notes(), { title: 'After ' + x.title.replace(/ \(.*/, ''), time, key: id, notes: 'Written on the frame of ' + x.title + ', bars ' + f.first + ' to ' + f.last + '. ' + chordText(f.chords, f.bars, f.barQ), source: 'borrow' }) }, 'Save to Songs'), h('button', { class: 'btn small ghost', onclick: () => openTool('study', { returnTab: 'skills', params: x.src.starter ? { starter: x.src.starter } : { starter: '-', entry: x.src.entry, file: x.src.file } }) }, 'See the score')));
    box.replaceChildren(stage({ play: card, read: [h('p', { class: 'small', text: DESC.borrow }), h('p', { class: 'small', text: 'Composers have learned this way for centuries: the hard decisions about length and harmony are made, so you can hear what a melody alone does. When it works, change the chords too, and it is all yours.' }), h('p', { class: 'small', text: HOWTO })], side }));
    play = sounds(ctx, () => [{ line: pad.notes(), chords: f.chords, len: f.bars * f.barQ }], [check], card, pad.mic); save();
  }
  if (ctx.params && ctx.params.src) open({ title: ctx.params.title || 'This score', by: '', src: ctx.params.src }, ctx.params.sec || 0); else if (was.x && (was.items || []).length) open(was.x, was.sec, was.items, was.own); else choose();
  return () => { dead = true; close(); };
});

/* ---------- Eight bars ---------- */
const practised = () => { const since = Date.now() - 8 * 864e5; return Object.entries(E.state.skills || {}).filter(([, s]) => s && (s.last || 0) > since).map(([k]) => k); };
const KEY_IDS = ['C', 'G', 'D', 'A', 'F', 'Bb', 'Eb', 'Am', 'Em', 'Bm', 'Dm', 'Gm', 'Cm'];
def('eightbars', 'Eight bars', (body, ctx) => {
  const week = weekStart(Date.now()).toDateString(), was = kept('eightbars');
  let st = was && was.rules ? was : { week, rules: W.rulesFor(practised()), key: 'C', time: '4/4', title: '', items: [], line: [], saved: false, last: [] };
  if (st.week !== week && (st.saved || !st.line.length)) st = Object.assign({}, st, { week, last: st.rules, rules: W.rulesFor(practised(), st.rules), items: [], line: [], title: '', saved: false, idea: '' });
  const save = () => keep('eightbars', st), barQ = () => (st.time === '3/4' ? 3 : 4), list = h('ul', { class: 'cw-list' }), ideas = E.listStudies().flatMap(s => s.ideas.filter(i => !i.gone).map(i => ({ text: i.try, from: s.title }))).slice(0, 12);
  const pad = ScorePad({ key: st.key, time: st.time, barQ: barQ(), bars: 8, items: st.items, label: 'Your eight bars', onChange: ns => { st.items = pad.items(); st.line = ns.map(plain); st.saved = false; save(); rules(); } });
  function rules() {
    const c = { home: st.line.length ? homeOf(st.key) : 0, bars: 8, barQ: barQ() }, left = Math.round(pad.room() * 4) / 4, full = left < 0.01;
    const li = (text, v, by) => h('li', { class: v === true ? 'good' : '' }, h('span', { 'aria-hidden': 'true', text: v === true ? '✓' : v === null ? '♪' : '○' }), h('span', {}, text, by ? h('span', { class: 'muted', text: ' (' + by + ')' }) : ''));
    list.replaceChildren(...st.rules.map(W.ruleOf).filter(Boolean).map(r => { const v = r.check(st.line, c); return li(r.text, st.line.length > 3 && (full || v) ? v : v === null ? null : false, v === null ? 'you decide' : ''); }), st.idea ? li(st.idea, null, 'an idea you kept') : '', li(full ? 'All eight bars are written' : 'Eight bars: ' + left + (left === 1 ? ' beat' : ' beats') + ' to go', full));
  }
  const title = h('input', { type: 'text', maxlength: 80, value: st.title, placeholder: 'A name for it', 'aria-label': 'Title', oninput: e => { st.title = e.target.value; save(); } });
  const keySel = h('select', { onchange: e => { st.key = e.target.value; save(); pad.configure({ key: st.key }, pad.items()); rules(); } }, KEY_IDS.map(k => h('option', { value: k, selected: k === st.key ? true : null, text: keyText(keyFromId(k)) }))), timeSel = h('select', { onchange: e => { st.time = e.target.value; save(); pad.configure({ time: st.time, barQ: barQ() }, pad.items()); st.items = pad.items(); st.line = pad.notes().map(plain); save(); rules(); } }, ['4/4', '3/4'].map(t => h('option', { value: t, selected: t === st.time ? true : null, text: t })));
  const saveBtn = h('button', { class: 'btn brass', onclick: async () => { const id = await saveSong(st.line, { title: st.title.trim() || 'Eight bars, ' + new Date(weekStart(Date.now())).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), time: st.time, key: st.key, notes: 'Rules: ' + st.rules.map(r => W.ruleOf(r).text).join('; ') + (st.idea ? '; ' + st.idea : '') + '.', source: 'eightbars' }); if (id) { st.saved = true; save(); ctx.tick(1); } } }, 'Save');
  const card = h('div', { class: 'card stack cw-card' }, h('div', { class: 'spread cq-head' }, h('div', { class: 'prompt', text: 'This week’s eight bars' }), h('button', { class: 'btn small ghost mn-act', onclick: () => { st.last = st.rules; st.rules = W.rulesFor(practised(), st.rules); save(); rules(); } }, 'Other rules')), pad.el, list);
  const side = h('div', { class: 'card stack mn-aside', 'data-name': 'Key, title and ideas' }, h('h3', { text: 'The piece' }), field('Title', title), h('div', { class: 'row' }, field('Key', keySel), field('Time', timeSel)), h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => { pad.set([]); } }, 'Start again'), h('button', { class: 'btn small ghost', onclick: () => openTool('harmonise', { returnTab: 'skills' }) }, 'Put chords under it')), ideas.length ? h('h3', { text: 'Ideas you kept' }) : '', ideas.length ? h('div', { class: 'stack' }, ideas.map(i => h('button', { class: 'gs-found', type: 'button', onclick: () => { st.idea = st.idea === i.text ? '' : i.text; save(); rules(); } }, i.text, h('span', { class: 'small muted', text: ' (' + i.from + ')' })))) : h('p', { class: 'small muted', text: 'Ideas you keep in Guided score study show here, to use as a rule.' }));
  body.append(stage({ play: card, read: [h('p', { class: 'small', text: DESC.eightbars }), h('p', { class: 'small', text: 'Rules make it easier, not harder: they leave fewer choices. Finish it even if it isn’t good. A finished small piece teaches more than a perfect first bar.' }), h('p', { class: 'small', text: HOWTO })], side }));
  const play = sounds(ctx, () => [{ line: st.line, len: 8 * barQ() }], [saveBtn], card, pad.mic);
  st.line = st.line.length ? st.line : pad.notes().map(plain); save(); rules();
  return () => { play.stop(); pad.cleanup(); };
});
const homeOf = id => { const k = keyFromId(id); return ((W.midiOf(k.L, k.alter, 4) % 12) + 12) % 12; };
