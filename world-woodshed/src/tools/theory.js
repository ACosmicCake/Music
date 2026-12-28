/* World Woodshed — the two quizzes on what you know: Spell it (the notes inside chords, by name; src/content/spell.js, on
   the page of the Composing quizzes) and Lesson questions (the checks at the end of the theory lessons you have done,
   coming back when you are about to forget them; each answer in a lesson counts here too). */
import A from '../audio.js';
import D from '../data.js';
import E from '../engine.js';
import { h, tool, hooks, Quiz, shuffle } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { loadLessons, drawWhenLoaded } from '../content/lazy.js';
import { renderStaff } from '../notation.js';
import { QUIZZES, HELP, quizPage } from './composing.js';
import { SPELL_LEVELS, spellCard, spellHints, checkSpelling, noteText } from '../content/spell.js';

const id = n => n[0] + ':' + n[1];
const parse = t => t.split(':').map(Number);
QUIZZES.spell = {
  levels: SPELL_LEVELS, make: x => spellCard(x, Math.max((E.universe('spell').find(u => u.id === x) || { tier: 1 }).tier, E.unlockedTier('spell'))),
  prompt: q => q.ask, sub: q => q.sub || '',
  steps: q => q.want.map((_, i) => ({ label: q.want.length > 1 ? (i ? 'Note ' + (i + 1) + ' of ' + q.want.length : 'The root') : 'Pick the sign, then the letter', letters: true })),
  right: q => q.want.map(id), hints: spellHints,
  why: (q, got) => (checkSpelling(q.want, got.map(parse)).enharmonic ? 'Right sound, wrong name. ' : '') + (q.want.length > 1 ? 'It is ' + q.shown + '. ' : '') + q.why,
  /* nothing to read before the answer; then the chord on the staff, spelled */
  draw(box, q, done) {
    box.hidden = !done; box.replaceChildren();
    if (!done || q.run) { box.hidden = true; return () => {}; }
    const as = {}; q.spelled.forEach(([m, n]) => { as[m + 12] = n; });
    const ms = q.spelled.map(x => x[0] + 12);
    box.append(renderStaff({ bars: [[{ midi: Math.max(...ms), chord: ms, as, dur: 'w' }]], key: 'C', time: '4/4', showTime: false, endBar: 'final', width: 180, label: q.spelled.map(x => noteText(x[1])).join(', ') }).el);
    return () => {};
  },
  hear(q) {
    const t = A.now() + 0.05;
    if (q.run) { q.midis.forEach((m, i) => A.note(m, t + i * 0.22, m === q.focus ? 0.95 : 0.6, 0.5)); return; }
    A.strum(q.midis, t, 0.7, 0.03, 1.4); if (q.focus) A.note(q.focus, t + 1.1, 0.9, 1.4);
  }
};
HELP.spell = 'Letters first, signs second. A 3rd is always three letters up, whatever the chord, so the 3rd of any E chord is some kind of G. When this is quick, arpeggios and solos stop being guesswork.';
tool('spell', { tab: 'skills', skill: 'spell', title: 'Spell it', eyebrow: 'Theory · what is in a chord', desc: 'Quick questions about the notes inside chords: the 3rd of E♭7, every note of F♯m7♭5, which chord has G as its 7th. What you miss comes back sooner.', render: (body, ctx) => quizPage(body, ctx, 'spell') });

/* the questions of every lesson done, or answered in one: `<lesson>:<number>` */
export const metQuestions = () => { const it = E.skillState('theory').items; return E.universe('theory').filter(x => it[x.id] || E.lessonDone(x.id.split(':')[0])); };
tool('theoryquiz', {
  tab: 'skills', skill: 'theory', title: 'Lesson questions', eyebrow: 'Theory · what stays with you',
  desc: 'The questions from the theory lessons you have done, coming back just before you would forget them.',
  render(body, ctx) {
    let end = null, alive = true;
    drawWhenLoaded(loadLessons, body, () => {
      if (!alive) return;
      const met = metQuestions();
      if (!met.length) {
        const l = D.LESSONS.find(x => !E.lessonDone(x.id)) || D.LESSONS[0];
        body.append(h('div', { class: 'card stack' }, h('b', { text: 'No questions yet.' }), h('p', { text: 'Do a theory lesson and answer its questions. They come back here, spaced out.' }), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => hooks.openLesson(l) }, l.title + ' →'))));
        return;
      }
      const page = h('div', { class: 'tq' }), read = [h('p', { class: 'small', text: met.length + ' question' + (met.length === 1 ? '' : 's') + ' from the lessons you have done. Answer from memory before you read the choices: that is what makes it stay.' })];
      body.append(stage({ play: page, read }));
      end = Quiz(page, ctx, () => {
        const item = E.pick('theory', met), [lid, n] = item.id.split(':'), l = D.LESSONS.find(x => x.id === lid), c = l.check[+n];
        return { eyebrow: l.title, prompt: c.q, wide: true, answer: c.a, choices: shuffle([c.a].concat(c.w)).map(x => ({ id: x, label: x })), autoDelay: 1500,
          onResult: (ok, got, rt) => E.record('theory', item.id, ok, { rt }),
          explain: ok => h('span', {}, ok ? '' : 'The answer is: ' + c.a + '. ', h('button', { class: 'btn small ghost', onclick: () => hooks.openLesson(l) }, 'Read the lesson')) };
      });
    });
    return () => { alive = false; if (end) end(); };
  }
});
