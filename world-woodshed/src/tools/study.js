/* World Woodshed — Guided score study: a score you like, taken apart with you doing the looking. A passage of eight bars at
   a time: listen and write what you notice, then its intervals, its chords and what the melody notes do, then ideas to
   steal. The app asks before it tells: a hint at a time, two tries, and only then the answer; it shows how for the first
   spot of a layer you are new to and helps less as you get them right (src/study.js picks and words it all).
   What you answer counts in the Composing quizzes' skills; what you write is kept with the study (src/studystate.js). */
import './study.css';
import A from '../audio.js';
import E from '../engine.js';
import Samples from '../samples.js';
import * as L from '../library.js';
import { h, tool, toast, openTool, covered, isMini } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { Steps, intervalSteps, chordSteps, jobSteps } from '../ui/answers.js';
import { barAt, placeText, noteName } from '../score.js';
import { classes, JOBS, chordSym } from '../analysis.js';
import { intervalHints, intervalWhy, chordHints, chordWhy, jobHints, jobWhy } from '../explain.js';
import { LAYERS, layerOf, sectionsOf, spotsOf, choose, another, stageAfter, firstStage, whyOf, ideasIn, melodyStaff, pickStaves } from '../study.js';
import { newStudy } from '../studystate.js';
import { STARTERS, STUDY_FILES, LIMITS, openSource } from '../studysource.js';
import { songFromFiles, isReading, fixNotes } from '../ui/library.js';

const MAX_STAVES = 4;
const field = (label, el) => h('label', { class: 'field' }, h('span', { text: label }), el);
const PHASES = [['listen', 'Listen'], ...LAYERS.map(l => [l.id, l.name]), ['sum', 'Look back']];
const EXTRA = new Set(LAYERS.filter(l => l.extra).map(l => l.id));
const QUALS = ['maj', 'min', 'dim', 'aug', '7', 'maj7', 'm7', 'm7b5', 'dim7'];
const keyFor = src => (src.starter ? 's:' + src.starter : src.file ? 'f:' + src.entry + ':' + src.file : 'e:' + src.entry);
const tierOf = skill => E.unlockedTier(skill);

/* ---------- playing it ---------- */
const sound = (midi, when, vel, dur) => { if (!Samples.play('piano', midi, when, vel, dur, A.channel('guitar'))) A.note(midi, when, vel, dur); };
/* the notes of a stretch, a bar at a time, telling which bar sounds; → stop() */
function playStretch(score, notes, s, e, bpm, { onBar, onEnd }) {
  A.ensure(); A.fresh();
  const q = 60 / bpm, t0 = A.now() + 0.12; let off = false;
  const list = notes.filter(n => n.s >= s - 1e-6 && n.s < e - 1e-6).concat(notes.filter(n => n.s < s - 1e-6 && n.e > s + 0.05).map(n => Object.assign({}, n, { s })));
  const bars = score.bars.filter(b => b.s < e - 1e-6 && b.s + b.len > s + 1e-6);
  bars.forEach((b, i) => {
    const from = Math.max(s, b.s), to = Math.min(e, b.s + b.len);
    A.later(() => {
      if (off) return;
      onBar(b.i);
      list.filter(n => n.s >= from - 1e-6 && n.s < to - 1e-6).forEach(n => sound(n.midi, t0 + (n.s - s) * q, n.staff === 0 ? 0.8 : 0.6, Math.max(0.15, (Math.min(n.e, e) - n.s) * q)));
    }, i ? ((from - s) * q) * 1000 : 0);
  });
  const end = () => { if (off) return; off = true; onEnd(); };
  A.later(end, (e - s) * q * 1000 + 350, end);
  return () => { A.fresh(); end(); };
}

/* ---------- choosing what to study ---------- */
function landing(body, ctx, open) {
  ctx.dock(null); ctx.showItem(null);
  const mine = E.listStudies(), box = h('div', { class: 'stack' });
  const row = (title, sub, fn, extra) => h('div', { class: 'gs-row' }, h('button', { class: 'prac-row', type: 'button', onclick: fn }, h('b', { text: title }), h('span', { class: 'small muted', text: sub })), extra || '');
  const where = s => { const n = Object.keys(s.secs).length, found = Object.values(s.done).filter(d => d.ok).length; return (s.by ? s.by + ', ' : '') + (n ? n + (n === 1 ? ' passage' : ' passages') + ' finished, ' : '') + found + (found === 1 ? ' spot' : ' spots') + ' found'; };
  if (mine.length) box.append(h('section', { class: 'card stack' }, h('h3', { text: 'Go on with' }), mine.slice(0, 6).map(s => row(s.title, where(s), () => open(s.src)))));
  const songs = h('section', { class: 'card stack' }, h('h3', { text: 'A score you like' }));
  const input = h('input', { type: 'file', multiple: true, hidden: true, accept: '.musicxml,.xml,.mxl,.mid,.midi,.pdf,image/*', onchange: async () => {
    const files = [...input.files]; input.value = '';
    if (!files.length) return;
    const got = await songFromFiles(files);
    if (!box.isConnected) return;
    if (got.file) open(got); else toast('No notes could be read from that file. A MusicXML file from MuseScore works best.');
  } });
  songs.append(h('p', { class: 'small', text: 'Upload a score and go through it with the app. A MusicXML file is read exactly (in MuseScore: File, Export, MusicXML). A PDF or photos work too, but the app can misread notes, so check them first.' }),
    h('div', { class: 'row' }, h('button', { class: 'btn brass', onclick: () => input.click() }, '＋ Upload a score'), input));
  const list = h('div', { class: 'stack' }); songs.append(list);
  L.localIds().then(have => {
    const all = L.listEntries().map(e => ({ e, f: e.files.filter(f => have.has(f.id) && STUDY_FILES.test(f.name)).sort((a, b) => LIMITS.test(a.name) - LIMITS.test(b.name) || isReading(a) - isReading(b))[0] })).filter(x => x.f);
    if (all.length) list.append(h('span', { class: 'eyebrow', text: 'From your songs' }), ...all.slice(0, 30).map(({ e, f }) => row(e.title, (isReading(f) ? 'Notes read from a page' : LIMITS.test(f.name) ? 'The melody only' : 'Score') + (e.by ? ', ' + e.by : ''), () => open({ entry: e.id, file: f.id }))));
  }).catch(() => {});
  box.append(songs, h('section', { class: 'card stack' }, h('h3', { text: 'Or start with one of these' }), STARTERS.map(s => row(s.title, s.by + '. ' + s.text, () => open({ starter: s.id }))),
    h('p', { class: 'small muted' }, 'Scores from the ', h('a', { href: 'https://github.com/OpenScore/Lieder', target: '_blank', rel: 'noopener' }, 'OpenScore Lieder Corpus'), ', given to the public domain (CC0).')));
  const kept = mine.flatMap(s => s.ideas.filter(i => !i.gone).map(i => ({ i, s })));
  if (kept.length) box.append(h('section', { class: 'card stack' }, h('h3', { text: 'Ideas you kept' }), kept.slice(0, 40).map(({ i, s }) => h('div', { class: 'gs-idea' }, h('p', { text: i.try }), h('p', { class: 'small muted', text: s.title + ', ' + i.where + ': ' + i.text })))));
  body.replaceChildren(box);
}

/* ---------- one score ---------- */
function studyPage(body, ctx, st, xml, whole, mountView, toList) {
  let score = pickStaves(whole, st.staves), staff = melodyStaff(score), secs = sectionsOf(score);
  let sec = secs[Math.min(st.at.sec, secs.length - 1)], phase = PHASES.some(p => p[0] === st.at.layer) ? st.at.layer : 'listen';
  let view = null, dead = false, stopIt = null, ans = null, cur = null, asked = [], queue = [], shown = null, hear = 'all', pending = null, whyLeft = {};
  const save = () => { st.at = { sec: sec.i, layer: phase }; const o = E.saveStudy(st); if (o) st.updatedAt = o.updatedAt; };
  const dkey = spot => sec.i + '/' + spot.key;
  const wide = () => body.clientWidth >= 620, room = () => (sheet.clientWidth < 450 ? 1 : sheet.clientWidth >= 760 ? 3 : 2);
  const sheet = h('div', { class: 'gs-sheet', 'aria-label': 'The score' }, h('p', { class: 'small muted', text: 'Drawing the score…' }));
  const strip = h('div', { class: 'gs-strip', role: 'group', 'aria-label': 'Steps' });
  const prompt = h('div', { class: 'prompt', 'aria-live': 'polite' }), sub = h('p', { class: 'small muted gs-sub' }), work = h('div', { class: 'stack' });
  const hintBtn = h('button', { class: 'btn small ghost', onclick: () => hint() }, 'Hint');
  const card = h('div', { class: 'card stack gs-card' }, strip, sheet, h('div', { class: 'spread cq-head' }, h('div', {}, prompt, sub), hintBtn), work);
  const found = h('div', { class: 'card stack mn-aside', 'data-name': 'What you found' }), setup = h('div', { class: 'card stack mn-aside', 'data-name': 'Passages and parts' });
  const playBtn = h('button', { class: 'btn primary', onclick: () => togglePlay() }, '▶ Hear it');
  const nextBtn = h('button', { class: 'btn brass', onclick: () => nextBtn.go && nextBtn.go() }, 'Next →');
  body.replaceChildren(stage({ play: card, side: [found, setup], read: h('p', { class: 'small', text: 'Hear the passage, look, then answer. A hint says a little more each time and never the answer; the answer comes after two tries. As you get spots right the app helps less. Not every place is asked about, only those it can be sure of, and music can often be heard in more than one way: say so with “I hear it differently”.' }), label: 'How it works' }));
  ctx.dock({ play: playBtn, extra: [nextBtn], focus: card });

  /* the score on show */
  const bars = (a, b) => [a, Math.min(sec.to, Math.max(b, a + 1))];
  async function show(a, b, line, only = null) {
    if (!view || (shown && shown[0] === a && shown[1] === b && shown[2] === only)) { if (view) view.frame(null); return; }
    shown = [a, b, only];
    try { await view.show(a, b, isMini() ? 0.5 : wide() ? 0.85 : 0.65, line, only); } catch (e) { console.error(e); toast('These bars could not be drawn'); }
  }
  /* the bars round a spot: as many as fit on a line, the spot among them */
  function around(spot) {
    const a = barAt(score, spot.s).i, b = barAt(score, spot.e - 1e-4).i + 1, most = room();
    let from = a, to = Math.min(b, a + 4);
    while (to - from < most && (from > sec.from || to < sec.to)) { if (from > sec.from) from--; if (to - from < most && to < sec.to) to++; }
    return [from, to, a, b];
  }
  let drawing = Promise.resolve();
  const draw = fn => { drawing = drawing.then(() => (dead ? null : fn())).catch(e => console.error(e)); return drawing; };
  const paintSpot = (spot, as) => draw(async () => {
    if (!view) return;
    if (spot.whole) {
      const told = as === 'ask' ? [] : spot.reveal || [];
      view.paint([{ notes: spot.beside || [], as: 'with' }, { notes: spot.notes.filter(n => !told.includes(n)), as: spot.reveal && as !== 'ask' ? 'with' : as }, { notes: told, as }]); shown = null;
      await show(sec.from, sec.to, false, staff); view.frame(null); // the melody alone, so the question stays in sight
      return;
    }
    const [from, to, a, b] = around(spot);
    view.paint([{ notes: spot.notes, as }]); shown = null;
    await show(...bars(from, to), true);
    view.frame(Array.from({ length: b - a }, (_, i) => a + i));
  });
  const showAll = only => draw(async () => { if (!view) return; view.paint([]); shown = null; await show(sec.from, sec.to, false, only); view.frame(null); });

  /* hearing what is on show, or the whole passage */
  const range = () => { if (cur && !cur.spot.whole && !['listen', 'sum'].includes(phase)) { const [a, b] = around(cur.spot); return [score.bars[a].s, score.bars[b - 1].s + score.bars[b - 1].len]; } return [sec.s, sec.e]; };
  const speed = () => Math.max(30, Math.min(200, Math.round((st.bpm || score.bpm || 80))));
  function stop() { if (stopIt) { const f = stopIt; stopIt = null; f(); } }
  function togglePlay() {
    if (stopIt) { stop(); return; }
    const [a, b] = range(), ns = hear === 'melody' ? score.notes.filter(n => n.staff === staff) : hear === 'rest' ? score.notes.filter(n => n.staff !== staff) : score.notes;
    Samples.load('piano');
    playBtn.textContent = '■ Stop';
    stopIt = playStretch(score, ns, a, b, speed(), { onBar: i => { if (view) view.heard(i); }, onEnd: () => { stopIt = null; playBtn.textContent = '▶ Hear it'; if (view) view.heard(-1); } });
  }

  /* ---------- the steps of a passage ---------- */
  function drawStrip() {
    strip.replaceChildren(h('span', { class: 'gs-where', text: sec.name }), ...phases().map(([id, name]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': id === phase ? 'true' : 'false', onclick: () => enter(id) }, name + (id !== 'sum' && doneWith(id) ? ' ✓' : ''))));
    const on = strip.querySelector('[aria-pressed=true]'); if (on) strip.scrollLeft = Math.max(0, on.offsetLeft - 90);
  }
  const doneWith = id => (id === 'listen' ? !!(st.words[sec.i + '/notice'] || {}).x : (st.finished || {})[sec.i + '/' + id] || Object.keys(st.done).filter(k => k.startsWith(sec.i + '/' + id + ':')).length >= Math.min(4, choose(spots(id)).length || 9));
  // the layers with something in them here: Phrases, Motifs and the like are left out when there is nothing to ask
  const phases = () => PHASES.filter(([id]) => !EXTRA.has(id) || spots(id).length);
  const cache = new Map();
  const spots = id => { const k = sec.i + id; if (!cache.has(k)) cache.set(k, spotsOf(score, sec, id, staff)); return cache.get(k); };
  function setNext(text, go, on = true) { nextBtn.textContent = text; nextBtn.go = go; nextBtn.disabled = !on; }
  /* a box to write in, kept with the study */
  function writing(key, label, rows = 3, hintText = '') {
    const k = sec.i + '/' + key, t = h('textarea', { rows, maxlength: 2000, 'aria-label': label, placeholder: hintText });
    t.value = (st.words[k] || {}).x || '';
    let timer = null;
    const keep = () => { clearTimeout(timer); const x = t.value.trim(); if (x === ((st.words[k] || {}).x || '')) return; st.words[k] = { x, t: Date.now() }; save(); };
    t.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(keep, 800); }); t.addEventListener('change', keep);
    return t;
  }
  function clearWork() { settle(); if (ans) ans.cleanup(); ans = null; cur = null; hintBtn.hidden = true; work.replaceChildren(); stop(); }
  function enter(id) {
    clearWork(); phase = id; save(); drawStrip(); drawFound();
    if (id === 'listen') return listen();
    if (id === 'sum') return look();
    const l = layerOf(id), all = spots(id), done = k => st.done[sec.i + '/' + k];
    asked = all.filter(x => done(x.key)).map(x => x.key);
    queue = choose(all).filter(x => !done(x.key)); whyLeft[id] = true;
    if (!st.stage[id]) st.stage[id] = { stage: firstStage(tierOf(l.skill)), miss: 0 };
    if (!all.length) return over(l, id === 'chords' && LIMITS.test(st.src.file || '') ? 'This file has one line of notes, so there are no chords to read in it.' : 'There is no place here the app is sure enough about to ask. Look for yourself, then go on.');
    if (!queue.length) return over(l, 'You have been through these. ' + (all.length > asked.length ? 'There are ' + (all.length - asked.length) + ' more places like them.' : ''), all.length > asked.length ? () => { queue = choose(all.filter(x => !asked.includes(x.key))); ask(); } : null);
    ask();
  }
  function listen() {
    prompt.textContent = 'Listen twice, then write what you notice'; sub.textContent = 'Where is the highest point? Where does it rest? What comes back? There is no wrong answer: this is to compare with later.';
    showAll();
    work.append(writing('notice', 'What you notice', 4, 'It starts low and…'));
    const next = phases()[1];
    setNext(next[1] + ' →', () => enter(next[0]));
  }
  /* the end of a layer */
  function over(l, text, more) {
    cur = null; hintBtn.hidden = true; const ps = phases(), [nid, nname] = ps[ps.findIndex(p => p[0] === phase) + 1];
    prompt.textContent = l.name + ' in ' + sec.name.toLowerCase(); sub.textContent = text || '';
    showAll(wide() ? undefined : staff); // on a phone the melody is enough here
    const mine = foundIn(l.id);
    work.replaceChildren(...(mine.length ? [h('div', { class: 'gs-list' }, mine)] : []), more ? h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: more }, 'Ask me more')) : '');
    setNext(nname + ' →', () => enter(nid)); drawStrip();
  }

  /* ---------- one spot ---------- */
  const steps = s => (s.steps ? s.steps.map(x => ({ label: x.label, byNumber: x.byNumber, options: () => x.options })) : s.layer === 'intervals' ? intervalSteps(s.iv.num > 8 ? 12 : 8, 'name') : s.layer === 'chords' ? chordSteps(s.clean ? s.notes : s.chord.tones.filter(Boolean).concat(s.notes), QUALS, s.chord.inv !== null) : jobSteps(Object.keys(JOBS)));
  const right = s => (s.right ? s.right : s.layer === 'intervals' ? [s.iv.num, s.iv.q] : s.layer === 'chords' ? [s.chord.root.L + ':' + s.chord.root.alter, s.chord.q].concat(s.chord.inv !== null ? [s.chord.inv] : []) : [s.kind]);
  const hintsOf = s => (s.hints ? s.hints : s.layer === 'intervals' ? intervalHints(s.iv) : s.layer === 'chords' ? chordHints(s.chord, classes(s.chord.tones.filter(Boolean))).map((t, i) => (i === 0 && !s.clean ? 'Look at the notes that sound longest and come back; one or two only pass by. ' + t : t)) : jobHints(s.job, s.seg.sym));
  const answerOf = s => (s.answer ? s.answer : s.layer === 'intervals' ? intervalWhy(s.iv) : s.layer === 'chords' ? chordWhy(s.chord) : jobWhy(s.job, s.seg.sym));
  function ask() {
    settle();
    const alone = queue.length === 1 && !asked.length; // the only spot of its kind is yours to find
    if (ans) { ans.cleanup(); ans = null; }
    const l = layerOf(phase), spot = queue.shift();
    if (!spot) return over(l, 'That is ' + l.name.toLowerCase() + ' for these bars. What you found is listed below and stays with the score.');
    stop(); asked.push(spot.key);
    cur = { spot, used: 0, tries: 0, stage: alone && st.stage[phase].stage === 'worked' ? 'joint' : st.stage[phase].stage, t0: performance.now(), hints: hintsOf(spot) };
    const at = spot.layer === 'jobs' ? spot.job.at : spot.s;
    prompt.textContent = spot.ask || l.ask; sub.textContent = placeText(score, at)[0].toUpperCase() + placeText(score, at).slice(1) + (queue.length ? ', ' + queue.length + ' more after this' : ', the last one here');
    paintSpot(spot, 'ask'); drawStrip(); card.scrollIntoView({ block: 'start' });
    const hintsBox = h('div', { class: 'cq-hints small', 'aria-live': 'polite' }), ansBox = h('div'), after = h('div', { class: 'stack' });
    cur.hintsBox = hintsBox; cur.after = after; cur.ansBox = ansBox;
    work.replaceChildren(ansBox, hintsBox, after);
    setNext('Next →', ask, false);
    if (cur.stage === 'worked') {
      // the app thinks aloud once, and you follow it on the page
      prompt.textContent = 'Watch how to find this one'; hintBtn.hidden = true;
      hintsBox.append(...cur.hints.map((t, i) => h('p', {}, h('b', { text: (i + 1) + '. ' }), t)), h('p', { text: answerOf(spot) }));
      setNext('My turn →', () => { finish('seen'); ask(); });
      return;
    }
    steps1();
    if (cur.stage === 'joint') hint(); else paintHint();
  }
  function steps1() { if (ans) ans.cleanup(); ans = Steps(steps(cur.spot), answer); cur.ansBox.replaceChildren(ans.el); }
  const paintHint = () => { hintBtn.hidden = !cur || cur.over || cur.used >= cur.hints.length; hintBtn.textContent = cur && cur.used ? 'Hint ' + (cur.used + 1) : 'Hint'; };
  function hint() { if (!cur || cur.over || cur.used >= cur.hints.length) return; cur.hintsBox.append(h('p', { text: cur.hints[cur.used] })); cur.used++; paintHint(); }
  function answer(got) {
    const s = cur.spot, want = right(s), hit = want.map((w, i) => String(w) === String(got[i])), other = (s.also || []).find(x => x[0] === String(got[0])), ok = hit.every(Boolean) || !!other;
    cur.tries++;
    if (cur.first === undefined) cur.first = ok;
    if (!ok && cur.tries < 2) {
      // a second look, with what was right said
      const part = s.steps ? 'Look once more. ' + (cur.used < cur.hints.length ? 'Here is something to go by.' : '') : s.layer === 'intervals' ? (hit[0] ? 'The number is right. Look at the quality again.' : 'Not yet. Start again from the number.') : s.layer === 'chords' ? (hit[0] ? 'The root is right. ' + (hit[1] ? 'Look again at what is at the bottom.' : 'Look at the kind of chord again.') : 'That note isn’t the root. Try the stack of thirds again.') : got[0] === 'chord' ? 'It isn’t in the chord. Look at how it comes and goes.' : 'Not that one. Look at both sides of it again.';
      ans.lock(want.map((w, i) => (hit[i] ? w : undefined))); ans.cleanup();
      cur.after.replaceChildren(h('div', { class: 'feedback no' }, h('b', { text: 'Not quite.' }), h('span', { text: part })), h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: () => { cur.after.replaceChildren(); steps1(); } }, 'Try again')));
      hint();
      return;
    }
    cur.over = true; ans.lock(other ? got : want); hintBtn.hidden = true; cur.hintsBox.replaceChildren();
    paintSpot(s, ok ? 'good' : 'bad');
    const res = ok && cur.first && cur.used <= (cur.stage === 'joint' ? 1 : 0) ? 'ok' : ok ? 'helped' : 'missed';
    finish(res);
    const fb = h('div', { class: 'feedback ' + (ok ? 'ok' : 'no'), role: 'status' }, h('b', { text: ok ? (cur.first ? 'Yes.' : 'Yes, second time.') : 'Here is how the app reads it.' }), h('span', { text: other ? other[1] : answerOf(s) }));
    const differ = ok || s.layer === 'intervals' ? '' : h('button', { class: 'btn small ghost', onclick: () => { if (pending) pending.skip = true; delete st.done[dkey(s)]; save(); differ.replaceWith(h('div', { class: 'stack' }, h('p', { class: 'small', text: 'Good: music can be heard in more than one way. It won’t count as a miss. What do you hear, and which notes make you hear it?' }), writing(s.key + '/mine', 'How you hear it', 2))); } }, 'I hear it differently');
    cur.after.replaceChildren(fb, differ && h('div', {}, differ));
    if (!ok) { const again = another(spots(phase), s, asked.concat(queue.map(x => x.key))); if (again && queue.length < 4) queue.push(again); }
    // why is it there? once a layer, about the best of its spots, in your own words first
    const w = whyLeft[phase] && (ok || !queue.length) && (queue.length <= 1) ? whyOf(score, sec, s, staff) : null;
    if (w) { whyLeft[phase] = false; cur.after.append(whyBox(s, w)); }
    setNext('Next →', ask); drawStrip(); drawFound();
  }
  function whyBox(s, w) {
    const t = writing(s.key + '/why', w.ask, 2, 'In your own words'), say = h('div', { hidden: true, class: 'gs-say' }, h('b', { class: 'small', text: 'What the app would say' }), h('p', { text: w.say }), h('p', { class: 'small muted', text: 'Did you hear something it missed? Your words are kept with the score.' }));
    const b = h('button', { class: 'btn small', onclick: () => { if (t.value.trim().length < 3) { toast('Write a few words first, then compare.'); t.focus(); return; } say.hidden = false; b.hidden = true; } }, 'Compare');
    return h('div', { class: 'gs-why stack' }, h('b', { text: w.ask }), t, h('div', { class: 'row' }, b), say);
  }
  /* what came of a spot: kept with the study at once, and in the quiz's skill when you move on (you may hear it differently) */
  function finish(res) {
    const s = cur.spot, l = layerOf(phase);
    st.stage[phase] = stageAfter(st.stage[phase], res);
    st.done[dkey(s)] = { ok: res === 'missed' ? 0 : 1, h: cur.used, t: Date.now() };
    save(); ctx.tick(1);
    if (res !== 'seen' && E.universe(l.skill).some(x => x.id === s.item)) pending = { skill: l.skill, item: s.item, ok: !!cur.first, rt: performance.now() - cur.t0, score: res === 'ok' ? 1 : res === 'helped' ? 0.6 : 0.15 };
  }
  function settle() { if (pending && !pending.skip) E.record(pending.skill, pending.item, pending.ok, { rt: pending.rt, score: pending.score }); pending = null; }

  /* ---------- what you found, and looking back ---------- */
  const nameOf = s => (s.name ? s.name : s.layer === 'intervals' ? s.iv.name[0].toUpperCase() + s.iv.name.slice(1) + ', ' + noteName(s.notes[0]) + ' to ' + noteName(s.notes[1]) : s.layer === 'chords' ? (s.chord.inv ? chordSym(s.chord) : s.chord.sym) : JOBS[s.kind].name + ', ' + noteName(s.notes[0]) + ' over ' + s.seg.sym);
  const foundIn = id => spots(id).filter(s => st.done[dkey(s)]).map(s => h('button', { class: 'gs-found', type: 'button', onclick: () => paintSpot(s, 'with') }, h('span', { class: 'small muted', text: placeText(score, s.layer === 'jobs' ? s.job.at : s.s).split(',')[0] }), ' ', h('b', { text: nameOf(s) }), st.done[dkey(s)].ok ? '' : h('span', { class: 'small muted', text: ' (shown to you)' })));
  function drawFound() {
    const parts = LAYERS.map(l => [l, foundIn(l.id)]).filter(x => x[1].length);
    found.replaceChildren(h('h3', { text: 'What you found in ' + sec.name.toLowerCase() }), ...(parts.length ? parts.map(([l, xs]) => h('div', { class: 'gs-list' }, h('span', { class: 'eyebrow', text: l.name }), xs)) : [h('p', { class: 'small muted', text: 'Nothing yet. Each spot you work out is listed here; tap one to see it on the page again.' })]));
  }
  function look() {
    prompt.textContent = 'What did the composer do here?'; sub.textContent = 'Say it in a sentence or two, as you would to a friend. Then take an idea with you.';
    showAll();
    const first = (st.words[sec.i + '/notice'] || {}).x, ideas = ideasIn(score, sec, staff), id = i => sec.i + '/' + i.id;
    const kept = i => st.ideas.some(x => x.id === id(i) && !x.gone);
    const idea = i => { const b = h('button', { class: 'btn small', 'aria-pressed': String(kept(i)), onclick: () => { const on = !kept(i); st.ideas = st.ideas.filter(x => x.id !== id(i)).concat([Object.assign({}, i, { id: id(i), where: sec.name, t: Date.now(), gone: on ? 0 : 1 })]); save(); b.textContent = on ? '♥ Kept' : '♡ Keep'; b.setAttribute('aria-pressed', String(on)); } }, kept(i) ? '♥ Kept' : '♡ Keep'); return h('div', { class: 'gs-idea' }, h('p', { class: 'small', text: i.text }), h('p', {}, h('b', { text: 'Try it: ' }), i.try), b); };
    work.append(first ? h('p', { class: 'small' }, h('b', { text: 'At first you noticed: ' }), first) : '', writing('sum', 'How these bars are made', 3, 'The melody… while the chords…'),
      ideas.length ? h('h3', { text: 'Ideas to steal' }) : '', ...ideas.map(idea), ideas.length ? h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => openTool('notate', { returnTab: 'skills' }) }, 'Write one down by playing')) : '');
    const next = secs[sec.i + 1];
    setNext(next ? next.name + ' →' : 'Finish', () => { st.secs[sec.i] = Date.now(); save(); if (next) { sec = next; enter('listen'); drawSetup(); window.scrollTo(0, 0); } else { toast('That is the whole score. What you found is kept with it.'); toList(); } });
  }
  function drawSetup() {
    const parts = whole.staves.filter(s => whole.notes.some(n => n.staff === s.i)), on = st.staves || parts.map(s => s.i);
    setup.replaceChildren(h('h3', { text: 'Passages' }), h('div', { class: 'chips' }, secs.map(s => h('button', { class: 'chip', 'aria-pressed': s.i === sec.i ? 'true' : 'false', onclick: () => { sec = s; enter('listen'); drawSetup(); } }, s.name + (st.secs[s.i] ? ' ✓' : '')))),
      h('span', { class: 'eyebrow', text: 'What you hear' }), h('div', { class: 'seg' }, [['all', 'Everything'], ['melody', 'Melody'], ['rest', 'The rest']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === hear), onclick: () => { hear = v; stop(); drawSetup(); } }, t))),
      field('Speed (beats a minute, in quarters)', h('input', { type: 'number', min: 30, max: 200, value: speed(), onchange: e => { st.bpm = Math.max(30, Math.min(200, Math.round(+e.target.value) || speed())); e.target.value = st.bpm; save(); stop(); } })),
      parts.length > 1 ? h('span', { class: 'eyebrow', text: 'Parts to study' }) : '',
      parts.length > 1 ? h('div', { class: 'chips' }, parts.map(s => h('button', { class: 'chip', 'aria-pressed': on.includes(s.i) ? 'true' : 'false', onclick: () => { const now = on.includes(s.i) ? on.filter(x => x !== s.i) : on.concat(s.i).sort((a, b) => a - b); if (!now.length) { toast('Keep at least one part.'); return; } if (now.length > MAX_STAVES) { toast('Up to ' + MAX_STAVES + ' staves at a time. Take one off first.'); return; } st.staves = now; score = pickStaves(whole, now); staff = melodyStaff(score); cache.clear(); save(); start(); } }, s.name))) : '',
      st.src.file && st.reading ? h('button', { class: 'btn small', onclick: () => fixNotes(st.src.entry, st.src.file, f => { openTool('study', { returnTab: 'skills', params: { entry: st.src.entry, file: f || st.src.file } }); }) }, 'Fix the notes') : '',
      h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: toList }, '← All scores')));
  }
  async function start() {
    if (view) { view.destroy(); view = null; }
    drawSetup(); drawStrip();
    try {
      const used = new Set(score.notes.map(n => n.staff));
      const v = await mountView(sheet, xml, { nums: whole.bars.map(b => (b.num === '0' ? '' : b.num)), all: whole.staves, staves: whole.staves.filter(s => used.has(s.i)) });
      if (dead) { v.destroy(); return; }
      view = v; shown = null;
    } catch (e) { console.error(e); sheet.replaceChildren(h('p', { class: 'small', text: 'The score could not be drawn here. The first time, it needs an internet connection.' })); }
    enter(phase);
  }
  const onKey = e => { if (covered() || e.ctrlKey || e.metaKey || e.altKey || (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName))) return; const k = e.key.toLowerCase(); if (k === 'h') { e.preventDefault(); hint(); } else if ((k === 'n' || e.key === 'ArrowRight') && !nextBtn.disabled) { e.preventDefault(); nextBtn.click(); } };
  document.addEventListener('keydown', onKey);
  start();
  return () => { dead = true; settle(); stop(); document.removeEventListener('keydown', onKey); if (ans) ans.cleanup(); if (view) view.destroy(); };
}

tool('study', {
  tab: 'skills', skill: 'compose', title: 'Guided score study', eyebrow: 'Composing · reading what is written', item: ['starter', 'entry', 'file'],
  desc: 'Open a score you like and take it apart yourself, a passage at a time: intervals, chords, what the notes do, and ideas for your own music.',
  render(body, ctx) {
    let clean = null, turn = 0;
    const leave = () => { if (clean) clean(); clean = null; };
    const list = () => { leave(); turn++; ctx.head(null); landing(body, ctx, open); };
    const toList = () => ctx.toList(list);
    async function open(src) {
      leave(); const me = ++turn;
      ctx.showItem(src.starter ? { starter: src.starter } : { starter: '-', entry: src.entry, file: src.file });
      body.replaceChildren(h('p', { class: 'small muted', text: 'Opening the score…' }));
      try {
        const [{ xml, score }, V] = await Promise.all([openSource(src, L.getFile), import('../ui/studyview.js')]);
        if (me !== turn) return;
        const entry = src.entry && L.getEntry(src.entry), file = entry && entry.files.find(f => f.id === src.file), id = keyFor(src);
        const st = E.getStudy(id) || newStudy(id, src, (entry && entry.title) || score.title || 'Score', (entry && entry.by) || score.by || '');
        const used = [...new Set(score.notes.map(n => n.staff))].sort((a, b) => a - b);
        if (!st.staves && used.length > MAX_STAVES) st.staves = used.slice(0, MAX_STAVES);
        st.reading = !!file && isReading(file);
        ctx.head({ title: st.title, sub: st.by, all: ['All scores', toList] });
        clean = studyPage(body, ctx, st, xml, score, V.mount, toList);
      } catch (e) {
        console.error(e); if (me !== turn) return;
        body.replaceChildren(h('div', { class: 'card stack' }, h('p', { text: e && e.message ? e.message : 'This score could not be opened.' }), h('button', { class: 'btn', onclick: toList }, '← All scores')));
      }
    }
    const p = ctx.params;
    if (p.starter && p.starter !== '-') open({ starter: p.starter }); else if (p.entry && p.file) open({ entry: p.entry, file: p.file }); else list();
    return () => { leave(); turn++; };
  }
});
