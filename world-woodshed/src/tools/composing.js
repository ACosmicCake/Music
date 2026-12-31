/* World Woodshed — the Composing quizzes: Interval names, Chords as composers write them, What is this note doing?
   Questions from src/content/composing.js, drawn on the staff at written pitch, answered a step at a time
   (src/ui/answers.js) with hints that say a little more each time (src/explain.js). Every answer goes into its own
   skill (ivnames, chordread, notejob), so what you miss comes back; Guided score study sends its misses here too. The
   quizzes about how music works (src/tools/composing2.js) add themselves to QUIZZES and use the same page. */
import A from '../audio.js';
import E from '../engine.js';
import { h, tool, TOOLS, covered } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { renderStaff, renderGrand, writeBars } from '../notation.js';
import { Steps, intervalSteps, chordSteps, jobSteps, writeSteps } from '../ui/answers.js';
import { intervalCard, chordCard, jobCard, jobChoices, IV_LEVELS, CH_LEVELS, JOB_LEVELS } from '../content/composing.js';
import { classes, QUALITY, NUMBER } from '../analysis.js';
import { noteName } from '../score.js';
import { an, intervalHints, intervalWhy, INTERVAL_USE, chordHints, chordWhy, jobHints, jobWhy } from '../explain.js';

const cap = t => t[0].toUpperCase() + t.slice(1);
export const at = (notes, s, e) => notes.map(n => Object.assign({}, n, { s, e }));
export const seqOf = parts => { let t = 0; return parts.flatMap(p => { const x = at(p.notes, t, t + p.q); t += p.q; return x; }); };
export const widthOf = box => Math.max(200, Math.min(box.clientWidth || 320, 640));

/* What each quiz is made of: make(id), draw(box, q) → mark(ok), steps(q), right(q) (the answer's id per step),
   ok(q, got), hints(q), why(q), hear(q) */
export const QUIZZES = {
  ivnames: {
    levels: IV_LEVELS, make: intervalCard,
    prompt: q => (q.ask === 'write' ? 'Write the note ' + an(QUALITY[q.iv.q] + ' ' + NUMBER[q.iv.num]) + (q.dir > 0 ? ' above this one' : ' below this one') : q.ask === 'number' ? 'What is the number of this interval?' : 'What interval is this?'),
    steps: q => (q.ask === 'write' ? writeSteps() : intervalSteps(q.id[0] === 'b' ? 12 : 8, q.ask, q.iv.num === 1 || q.id[0] === 'o' ? 1 : 2)),
    right: q => (q.ask === 'write' ? [q.want.L + ':' + q.want.alter] : q.ask === 'number' ? [q.iv.num] : [q.iv.num, q.iv.q]),
    hints: q => (q.ask === 'write' ? ['Count letters ' + (q.dir > 0 ? 'up' : 'down') + ' from ' + noteName(q.given) + ', with ' + noteName(q.given) + ' as 1, until you reach ' + q.iv.num + '. That letter is certain; the sign comes after.',
      'The letter is ' + 'CDEFGAB'[q.want.L] + '. ' + cap(an(QUALITY[q.iv.q])) + ' ' + NUMBER[q.iv.num] + ' is ' + q.iv.semis + ' half steps.', 'Count the half steps from ' + noteName(q.given) + ' to the plain ' + 'CDEFGAB'[q.want.L] + '. Too many or too few? A sharp or flat puts it right.'] : intervalHints(q.iv)),
    why: q => intervalWhy(q.iv) + (q.iv.num <= 8 && 'PMm'.includes(q.iv.q) && INTERVAL_USE[q.iv.num] ? ' ' + INTERVAL_USE[q.iv.num] : ''),
    draw(box, q, done) {
      const shown = q.ask === 'write' && !done ? [q.given] : q.ask === 'write' ? [q.given, q.want] : q.notes;
      const parts = q.stacked ? [{ notes: shown, q: 4 }] : shown.map(n => ({ notes: [n], q: 4 / shown.length }));
      const st = renderStaff({ bars: writeBars(seqOf(parts), 1), key: 'C', time: '4/4', showTime: false, endBar: 'none', clef: q.clef, width: Math.min(widthOf(box), 340), scale: box.clientWidth < 300 ? 1 : 1.45, label: q.stacked ? 'Two notes together' : 'Written notes' });
      box.replaceChildren(st.el);
      return ok => st.items.forEach((_, i) => st.mark(i, ok ? 'good' : 'bad'));
    },
    hear(q) { const two = q.ask === 'write' ? [q.given, q.want] : q.notes; two.forEach((n, i) => A.note(n.midi, A.now() + 0.05 + (q.stacked ? 0 : i * 0.55), 0.8, 1.6)); if (!q.stacked) two.forEach(n => A.note(n.midi, A.now() + 1.35, 0.7, 1.8)); }
  },
  chordread: {
    levels: CH_LEVELS, make: chordCard,
    prompt: q => (q.askBass ? 'What chord, and what is at the bottom?' : 'What chord is this?'),
    steps: q => chordSteps(q.notes, qualsFor(q), q.askBass),
    right: q => [q.chord.root.L + ':' + q.chord.root.alter, q.chord.q].concat(q.askBass ? [q.chord.inv] : []),
    hints: q => chordHints(q.chord, classes(q.notes)), why: q => chordWhy(q.chord),
    draw(box, q) {
      const o = { key: 'C', time: '4/4', showTime: false, endBar: 'none', width: widthOf(box), scale: box.clientWidth < 300 ? 0.8 : box.clientWidth < 460 ? 1.05 : 1.3, label: 'A chord as written' };
      const st = q.bass && q.treble ? renderGrand(Object.assign(o, { treble: writeBars(seqOf(q.treble), 1), bass: writeBars(seqOf(q.bass), 1) })) : renderStaff(Object.assign(o, { bars: writeBars(seqOf(q.treble || q.bass), 1), clef: q.treble ? 'treble' : 'bass' }));
      box.replaceChildren(st.el);
      return ok => (st.top ? [st.top, st.bot] : [st]).forEach(x => x.items.forEach((_, i) => x.mark(i, ok ? 'good' : 'bad')));
    },
    hear(q) { [q.treble, q.bass].forEach(p => { if (p) seqOf(p).forEach(n => A.note(n.midi, A.now() + 0.05 + n.s * 0.45, 0.75, Math.max(0.6, (n.e - n.s) * 0.55))); }); const c = classes(q.notes); c.forEach((n, i) => A.note(n.midi, A.now() + 2.3 + i * 0.03, 0.65, 1.8)); }
  },
  notejob: {
    levels: JOB_LEVELS, make: jobCard,
    prompt: () => 'What is this note doing?',
    steps: q => jobSteps(jobChoices(Math.max(E.unlockedTier('notejob'), tierOf('notejob', q.id)))),
    right: q => [q.job.job],
    hints: q => jobHints(q.job), why: q => jobWhy(q.job),
    draw(box, q, done) {
      const treble = writeBars(q.line, 2), bass = writeBars(q.chords.flatMap(c => at(c.tones.map(t => lower(t)), c.s, c.e)), 2);
      const st = renderGrand({ treble, bass, key: q.key, time: '4/4', endBar: 'single', width: widthOf(box), scale: box.clientWidth < 300 ? 0.76 : box.clientWidth < 460 ? 0.95 : 1.25, label: 'A melody over two chords, one note marked', chords: q.named || done ? q.chords.map(c => [{ text: c.sym, at: 0 }]) : null });
      box.replaceChildren(st.el);
      const on = st.top.items.filter(it => (it.n.of || []).some(n => n.s === q.line[q.mark].s && n.midi === q.line[q.mark].midi));
      on.forEach(it => st.top.mark(it.i, 'now'));
      return ok => on.forEach(it => st.top.mark(it.i, ok ? 'good' : 'bad'));
    },
    hear(q) { const beat = 0.6, t0 = A.now() + 0.05; q.line.forEach((n, i) => A.note(n.midi, t0 + n.s * beat, i === q.mark ? 0.95 : 0.7, (n.e - n.s) * beat * 1.1)); q.chords.forEach(c => c.tones.forEach((t, i) => A.note(lower(t).midi, t0 + c.s * beat + i * 0.02, 0.45, (c.e - c.s) * beat))); }
  }
};
// the accompaniment sits under the line: two octaves down, but no lower than the bass staff reads easily
const lower = t => { const d = t.midi - 24 < 43 ? 1 : 2; return Object.assign({}, t, { midi: t.midi - 12 * d, oct: t.oct - d }); };
const tierOf = (skill, id) => (E.universe(skill).find(x => x.id === id) || { tier: 1 }).tier;
const qualsFor = q => { const t = tierOf('chordread', q.id), base = ['maj', 'min']; return t <= 3 ? base.concat('dim', 'aug') : base.concat('dim', '7', 'maj7', 'm7', 'm7b5', 'dim7'); };

/* The page every one of them shares */
export function quizPage(body, ctx, skill) {
  const Q = QUIZZES[skill], levels = Q.levels;
  let level = (E.state.settings.composeLevel || {})[skill] || 0; // 0: everything open, mixed
  if (ctx.params && ctx.params.level) level = ctx.params.level;
  const card = h('div', { class: 'card stack cq-card' });
  const prompt = h('div', { class: 'prompt', 'aria-live': 'polite' }), tally = h('span', { class: 'small muted' });
  const staff = h('div', { class: 'cq-staff' }), ansBox = h('div'), hintsBox = h('div', { class: 'cq-hints small', 'aria-live': 'polite' }), fb = h('div', { class: 'feedback', hidden: true, role: 'status' });
  const hintBtn = h('button', { class: 'btn small ghost', onclick: () => hint() });
  const hearBtn = h('button', { class: 'btn primary', onclick: () => { A.ensure(); A.fresh(); Q.hear(q); } }, '▶ Hear it');
  const nextBtn = h('button', { class: 'btn brass', onclick: () => next() }, 'Next →');
  const setup = h('div', { class: 'card stack mn-aside', 'data-name': 'Level' });
  card.append(h('div', { class: 'spread cq-head' }, prompt, h('div', { class: 'row' }, tally, hintBtn)), staff, ansBox, hintsBox, fb);
  body.append(stage({ play: card, read: [h('p', { class: 'small', text: TOOLS[skill].desc }), h('p', { class: 'small', text: HELP[skill] })], side: setup }));
  ctx.dock({ play: hearBtn, extra: [nextBtn], focus: card });
  let q = null, ans = null, mark = null, answered = false, used = 0, right = 0, asked = 0, t0 = 0;

  function drawSetup() {
    const open = E.unlockedTier(skill);
    const btn = (v, name, text) => h('button', { class: 'chip', 'aria-pressed': v === level ? 'true' : 'false', title: text, onclick: () => { level = v; E.setSetting('composeLevel', Object.assign({}, E.state.settings.composeLevel || {}, { [skill]: v })); drawSetup(); next(); } }, name + (v > open ? ' 🔒' : ''));
    const now = level ? levels[level - 1] : null;
    setup.replaceChildren(h('h3', { text: 'Level' }), h('div', { class: 'chips' }, btn(0, 'Everything open', ''), ...levels.map(l => btn(l.tier, l.tier + '. ' + l.name, l.text))),
      h('p', { class: 'small', text: now ? now.text + (now.tier > open ? ' Not open yet, but you can try it.' : '') : 'Levels 1 to ' + open + ' mixed, what you miss first. ' + (open < levels.length ? E.levelProgress(skill).text + ' You can try a 🔒 level any time.' : 'Every level is open.') }));
  }
  function next() {
    A.fresh();
    const open = E.unlockedTier(skill), all = E.universe(skill), pool = all.filter(x => (level ? x.tier === level : x.tier <= open));
    const item = E.pick(skill, pool.length ? pool : all);
    q = Q.make(item.id) || Q.make(all[0].id);
    answered = false; used = 0; t0 = performance.now();
    prompt.textContent = Q.prompt(q); fb.hidden = true; hintsBox.replaceChildren();
    if (ans) ans.cleanup();
    ans = Steps(Q.steps(q), answer);
    ansBox.replaceChildren(ans.el);
    if (Q.sub) ansBox.prepend(h('p', { class: 'small muted', text: Q.sub(q) }));
    hearBtn.disabled = q.ask === 'write'; nextBtn.disabled = true;
    paintHint();
    mark = Q.draw(staff, q, false);
  }
  const paintHint = () => { hintBtn.hidden = answered || used >= 3; hintBtn.textContent = used ? 'Hint ' + (used + 1) : 'Hint'; };
  function hint() { if (answered || used >= 3) return; hintsBox.append(h('p', { text: Q.hints(q)[used] })); used++; paintHint(); hintsBox.lastChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  function answer(got) {
    const want = Q.right(q), ok = want.every((w, i) => String(w) === String(got[i]));
    answered = true; asked++; if (ok) right++;
    // a right answer after hints counts, but for less, so it comes back sooner
    const part = want.filter((w, i) => String(w) === String(got[i])).length / want.length;
    E.record(skill, q.id, ok, { rt: performance.now() - t0, score: ok ? 1 - used * 0.15 : part * 0.4 });
    ctx.tick(1);
    ans.lock(want); paintHint(); hintsBox.replaceChildren();
    tally.textContent = right + ' of ' + asked + ' right';
    mark = Q.draw(staff, q, true); if (mark) mark(ok);
    hearBtn.disabled = false; nextBtn.disabled = false;
    fb.hidden = false; fb.className = 'feedback ' + (ok ? 'ok' : 'no');
    fb.replaceChildren(h('b', { text: ok ? 'Correct.' : 'Not quite.' }), h('span', { text: Q.why(q, got) }));
    drawSetup();
    nextBtn.focus({ preventScroll: true });
  }
  const onKey = e => { if (covered() || e.ctrlKey || e.metaKey || e.altKey || (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName))) return; if (!answered && e.key.toLowerCase() === 'h') { e.preventDefault(); hint(); } };
  document.addEventListener('keydown', onKey);
  drawSetup(); next();
  let rsz = null, w0 = window.innerWidth;
  const onResize = () => { clearTimeout(rsz); rsz = setTimeout(() => { if (Math.abs(window.innerWidth - w0) < 40) return; w0 = window.innerWidth; mark = Q.draw(staff, q, answered); }, 250); };
  window.addEventListener('resize', onResize);
  return () => { document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); clearTimeout(rsz); if (ans) ans.cleanup(); };
}
export const HELP = {
  ivnames: 'Always the number first: count letters, both ends included, and leave the signs out. Then the quality: compare the half steps with the major or perfect one. Notes are at written pitch, as in piano music, not an octave up as for guitar.',
  chordread: 'Collect the different notes, then stack them in thirds. The bottom of that stack is the root, whatever the composer put lowest. Notes are at written pitch.',
  notejob: 'First ask if the note is in the chord. If not, look at both sides of it: how the line gets there and how it leaves. That gives every one of these its name.'
};
export const EYEBROW = 'Composing · reading what is written';
tool('ivnames', { tab: 'skills', skill: 'ivnames', title: 'Interval names', eyebrow: EYEBROW, desc: 'Two notes on the staff: name how far apart they are, or write the note that is a given distance away.', render: (body, ctx) => quizPage(body, ctx, 'ivnames') });
tool('chordread', { tab: 'skills', skill: 'chordread', title: 'Chords as written', eyebrow: EYEBROW, desc: 'Name a chord the way composers write it: broken up, spread over two staves, turned over, or with a note left out.', render: (body, ctx) => quizPage(body, ctx, 'chordread') });
tool('notejob', { tab: 'skills', skill: 'notejob', title: 'What is this note doing?', eyebrow: EYEBROW, desc: 'One note of a melody is marked: is it part of the chord, passing through, held over from before, or something else?', render: (body, ctx) => quizPage(body, ctx, 'notejob') });
