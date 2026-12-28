/* World Woodshed — answering a question about written music one choice at a time: first the number, then the quality; first
   the root, then the kind of chord. The same rows of buttons serve the Composing quizzes and Guided score study, on a phone
   as on a laptop. One step shows at a time, with what you chose so far above it (tap it to go back). */
import { h, covered } from './core.js';
import { NUMBER, QUALITY, CHORDS, TONE, JOBS, qualitiesOf, classes } from '../analysis.js';
import { noteName } from '../score.js';
import './answers.css';

/* steps: [{ label, options: got => [[id, text, small text]], letters: true (one row of note letters, with ♭ ♮ ♯) }];
   onDone([id per step]). → { el, lock(right: [id per step]), reset() } */
export function Steps(steps, onDone) {
  const el = h('div', { class: 'ans', role: 'group' }), said = h('div', { class: 'ans-said' }), label = h('div', { class: 'eyebrow ans-label' }), row = h('div', { class: 'ans-row' });
  el.append(h('div', { class: 'ans-top' }, label, said), row);
  let got = [], texts = [], locked = false, acc = 0;
  const optsAt = i => steps[i].options(got);
  function draw() {
    const i = got.length;
    said.replaceChildren(...texts.map((t, k) => h('button', { class: 'chip', type: 'button', disabled: locked ? true : null, 'aria-label': 'Change ' + t, onclick: () => { got = got.slice(0, k); texts = texts.slice(0, k); draw(); } }, t)));
    if (i >= steps.length) { label.textContent = locked ? 'You said' : ''; row.replaceChildren(); return; }
    const st = steps[i];
    label.textContent = st.label;
    const btn = ([id, text, small]) => h('button', { class: 'choice', type: 'button', 'data-id': id, onclick: () => choose(id, text) }, h('b', { text }), small ? h('span', { text: small }) : '');
    if (st.letters) {
      const seg = h('div', { class: 'seg ans-acc', role: 'group', 'aria-label': 'Sharp or flat' }, [[-1, '♭'], [0, '♮'], [1, '♯']].map(([a, t]) => h('button', { type: 'button', 'aria-pressed': a === acc ? 'true' : 'false', onclick: () => { acc = a; draw(); } }, t)));
      row.className = 'ans-row letters';
      row.replaceChildren(...'CDEFGAB'.split('').map((l, L) => btn([L + ':' + acc, l + ['♭', '', '♯'][acc + 1]])), seg);
    } else { const o = optsAt(i); row.className = 'ans-row' + (st.byNumber ? ' num' : o.some(x => x[1].length > 9) ? ' long' : o.length > 5 ? ' many' : ''); row.replaceChildren(...o.map(btn)); }
  }
  function choose(id, text) {
    if (locked) return;
    got = got.concat(id); texts = texts.concat(text); acc = 0;
    draw();
    if (got.length === steps.length) onDone(got.slice(), texts.slice());
  }
  // on a keyboard: 1 to 9 for the choices, letters with + and − for notes, Backspace goes back
  const key = e => {
    if (locked || !el.isConnected || covered() || e.ctrlKey || e.metaKey || e.altKey || (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName))) return;
    const st = steps[got.length];
    if (e.key === 'Backspace' && got.length) { e.preventDefault(); got.pop(); texts.pop(); draw(); return; }
    if (!st) return;
    if (st.letters) {
      if (/^[a-g]$/i.test(e.key)) { e.preventDefault(); const L = 'CDEFGAB'.indexOf(e.key.toUpperCase()); choose(L + ':' + acc, 'CDEFGAB'[L] + ['♭', '', '♯'][acc + 1]); } else if ('+#'.includes(e.key)) { e.preventDefault(); acc = 1; draw(); } else if (e.key === '-') { e.preventDefault(); acc = -1; draw(); }
      return;
    }
    const o = optsAt(got.length), n = st.byNumber ? o.findIndex(x => String(x[0]) === e.key) : +e.key - 1;
    if (/^[1-9]$/.test(e.key) && o[n]) { e.preventDefault(); choose(o[n][0], o[n][1]); }
  };
  document.addEventListener('keydown', key, true);
  draw();
  return {
    el,
    /* what was right, said beside what you chose */
    lock(right = []) {
      locked = true; draw();
      [...said.children].forEach((c, i) => { if (right[i] !== undefined) c.classList.add(String(right[i]) === String(got[i]) ? 'right' : 'wrong'); });
    },
    reset() { got = []; texts = []; locked = false; acc = 0; draw(); },
    cleanup: () => document.removeEventListener('keydown', key, true)
  };
}

/* The steps of each kind of question */
export const intervalSteps = (max = 8, ask = 'name', from = 2) => {
  const num = { label: 'How many letters?', byNumber: true, options: () => Array.from({ length: max - from + 1 }, (_, i) => from + i).filter(n => n !== 11 || max > 10).map(n => [n, String(n), NUMBER[n]]) };
  return ask === 'number' ? [num] : [num, { label: 'Which kind?', options: got => qualitiesOf(+got[0]).map(q => [q, QUALITY[q], q]) }];
};
export const chordSteps = (notes, quals, askBass) => {
  const steps = [{ label: 'Which note is the root?', options: () => classes(notes).slice().sort((a, b) => (a.L + 2) % 7 - (b.L + 2) % 7 || a.alter - b.alter).map(n => [n.L + ':' + n.alter, noteName(n)]) },
    { label: 'Which kind of chord?', options: () => quals.map(q => [q, CHORDS[q].sym || 'maj', CHORDS[q].name]) }];
  if (askBass) steps.push({ label: 'What is at the bottom?', options: got => TONE.slice(0, CHORDS[got[1]].t.length + 1).map((t, i) => [i, t]) });
  return steps;
};
export const jobSteps = kinds => [{ label: '', options: () => kinds.map(k => [k, JOBS[k].name]) }];
export const writeSteps = () => [{ label: 'Which note?', letters: true }];
