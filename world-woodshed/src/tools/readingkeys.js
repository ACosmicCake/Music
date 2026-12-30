/* World Woodshed — Sight-reading → Exercise: Signatures: name the signatures switched on (the setup's keys), or the
   notes they change (src/content/keydrills.js). */
import E from '../engine.js';
import { h } from '../ui/core.js';
import { renderStaff, keyName, KEYS } from '../notation.js';
import { relativeOf, changedLetters, signOf, sigQuestion, lettersRight } from '../content/keydrills.js';

const SKILL = 'reading';
const item = id => { const ss = E.skillState(SKILL); return (ss && ss.items && ss.items[id]) || null; };
const pretty = k => keyName(k).replace(/ (major|minor)$/, '');
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

export function signaturesMode(root, ctx, { keys, options }) {
  const card = h('div', { class: 'card stack' }); root.append(card);
  const tally = h('span', { class: 'mono small' }), title = h('h3', {}), staffBox = h('div', { class: 'sr-staff sr-card' }), answers = h('div', { class: 'sr-siganswers' }), fb = h('div', { class: 'feedback', hidden: true, role: 'status' });
  const nextBtn = h('button', { class: 'btn primary', disabled: true, onclick: () => next() }, 'Next →');
  ctx.dock({ play: nextBtn, options });
  card.append(h('div', { class: 'spread' }, title, tally), staffBox, answers, fb);
  let q = null, last = null, done = false, t0 = 0, right = 0, total = 0, auto = 0;
  const picked = new Set();
  function staff(show) {
    staffBox.innerHTML = ''; staffBox.hidden = !show;
    if (show) staffBox.append(renderStaff({ bars: [[]], key: q.key, time: '4/4', showTime: false, endBar: 'none', width: 120 + 14 * Math.abs(KEYS[q.key].fifths), scale: 1.5, label: done ? 'The signature of ' + keyName(q.key) : 'A key signature' }).el);
  }
  function next() {
    clearTimeout(auto); done = false; picked.clear(); nextBtn.disabled = true; fb.hidden = true; answers.innerHTML = '';
    q = sigQuestion({ keys, last, seen: k => item('sig:' + k) }); last = q.key; t0 = performance.now();
    if (q.kind === 'name') {
      title.textContent = 'Which ' + (KEYS[q.key].minor ? 'minor' : 'major') + ' key is this?';
      staff(true);
      answers.append(h('div', { class: 'sr-sigchoices' }, q.choices.map(k => h('button', { class: 'choice', 'data-k': k, onclick: () => finish(k === q.key, k) }, h('b', { text: pretty(k) })))));
    } else {
      const sg = signOf(q.key);
      title.textContent = 'Which notes are ' + (sg === '♯' ? 'sharp' : 'flat') + ' in ' + keyName(q.key) + '?';
      staff(false);
      const check = h('button', { class: 'btn brass', disabled: true, onclick: () => finish(lettersRight(q.key, [...picked])) }, 'Check');
      answers.append(h('div', { class: 'sr-letters' }, ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map(l => h('button', { class: 'choice', 'data-l': l, 'aria-pressed': 'false', onclick: e => {
        if (picked.has(l)) picked.delete(l); else picked.add(l);
        e.currentTarget.setAttribute('aria-pressed', picked.has(l) ? 'true' : 'false'); check.disabled = !picked.size;
      } }, h('b', { text: l + sg })))), h('div', { class: 'row' }, check));
    }
  }
  function finish(ok, chose) {
    if (done) return;
    done = true; total++; if (ok) right++;
    E.record(SKILL, 'sig:' + q.key, ok, { rt: performance.now() - t0 }); ctx.tick(1);
    tally.textContent = right + ' / ' + total; nextBtn.disabled = false;
    const L = changedLetters(q.key), sg = signOf(q.key);
    answers.querySelectorAll('button').forEach(b => {
      b.disabled = true;
      if (b.dataset.k === q.key || (b.dataset.l && L.includes(b.dataset.l))) b.classList.add('correct');
      else if ((chose && b.dataset.k === chose) || (b.dataset.l && picked.has(b.dataset.l))) b.classList.add('wrong');
    });
    staff(true);
    const f = KEYS[q.key].fifths, tonic = pretty(q.key);
    const how = KEYS[q.key].minor ? 'The same signature as ' + keyName(relativeOf(q.key)) + ', whose key note is three frets up.'
      : f > 0 ? 'The last sharp, ' + L[L.length - 1] + '♯, is a half step under the key note, ' + tonic + '.'
        : f === -1 ? 'One flat is F major: the one to remember.' : f < 0 ? 'The last flat but one, ' + L[L.length - 2] + '♭, names the key.' : 'No sharps or flats is C major.';
    fb.hidden = false; fb.className = 'feedback ' + (ok ? 'ok' : 'no'); fb.innerHTML = '';
    fb.append(h('b', { text: (ok ? 'Correct: ' : 'It’s ') + keyName(q.key) + (L.length ? ', ' + list(L.map(l => l + sg)) : '') + '.' }), h('span', { class: 'small', text: how }));
    if (ok) auto = setTimeout(next, 1600);
  }
  next();
  return {
    redraw: () => {},
    keys: () => [{ on: ['Enter', ' ', 'n', 'ArrowRight'], label: 'Next signature, once answered', when: () => done, run: () => next() }],
    cleanup() { clearTimeout(auto); }
  };
}
