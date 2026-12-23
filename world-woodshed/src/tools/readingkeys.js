/* World Woodshed — Sight-reading → Keys: one key signature at a time (src/content/keydrills.js). Pick a key, then
   name its notes, read melodies written in it alone, or name the signatures. The cards and the melodies are the
   tool's own Notes and Melody modes, handed in as `modes`, with the key in place of a level. */
import E from '../engine.js';
import { h, Fretboard } from '../ui/core.js';
import { renderStaff, keyName, KEYS } from '../notation.js';
import { MAJOR_KEYS, MINOR_KEYS, relativeOf, changedLetters, changedPcs, signOf, countText, PLACES, RHYTHMS, SIG_RANGES, keyLevel, keyCards, sigQuestion, lettersRight } from '../content/keydrills.js';

const SKILL = 'reading';
const EXERCISES = [['notes', 'Notes'], ['melody', 'Melodies'], ['sigs', 'Signatures']];
const item = id => { const ss = E.skillState(SKILL); return (ss && ss.items && ss.items[id]) || null; };
const pretty = k => keyName(k).replace(/ (major|minor)$/, '');
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

export function keysMode(root, ctx, p, modes) {
  const saved = () => Object.assign({ key: 'G', ex: 'notes', place: 'first', rhythm: 'long', most: 3 }, E.state.settings.readingKeys || {});
  const keep = v => E.setSetting('readingKeys', Object.assign(saved(), v));
  let { key, ex } = saved();
  if (p && KEYS[p.key]) key = p.key;
  if (p && EXERCISES.some(x => x[0] === p.ex)) ex = p.ex;
  if (!MAJOR_KEYS.includes(key) && !MINOR_KEYS.includes(key)) key = 'G';
  if (!EXERCISES.some(x => x[0] === ex)) ex = 'notes';
  let api = null;

  const minor = () => MINOR_KEYS.includes(key);
  // the key is picked above what you read; what the key is, and its neck, come after it (modes.beside)
  const picker = h('div', { class: 'sr-keyrow' }), facts = h('div', { class: 'card stack sr-keycard' });
  const exSeg = h('div', { class: 'seg big sr-keyex', role: 'group', 'aria-label': 'Exercise' });
  const body = h('div', { class: 'section' });
  root.append(exSeg, picker, body); modes.beside.append(facts);

  // the key's neck is folded away until asked for, and stays as it was left while keys are changed
  let neckOpen = false;
  function drawPicker() {
    picker.innerHTML = ''; facts.innerHTML = ''; facts.hidden = ex === 'sigs';
    const modeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Major or minor' }, [['Major', false], ['Minor', true]].map(([t, m]) =>
      h('button', { 'aria-pressed': m === minor() ? 'true' : 'false', onclick: () => { if (m !== minor()) setKey(relativeOf(key)); } }, t)));
    const chips = h('div', { class: 'sr-keys-pick', role: 'group', 'aria-label': 'Key' }, (minor() ? MINOR_KEYS : MAJOR_KEYS).map(k => {
      const it = item('key:' + k), good = it && it.n >= 5 && it.ema >= 0.85;
      return h('button', { class: 'chip sr-key' + (good ? ' done' : ''), 'aria-pressed': k === key ? 'true' : 'false', 'aria-label': keyName(k) + ', ' + (KEYS[k].fifths ? Math.abs(KEYS[k].fifths) + (KEYS[k].fifths > 0 ? ' sharp' : ' flat') + (Math.abs(KEYS[k].fifths) > 1 ? 's' : '') : 'no sharps or flats') + (it ? ', ' + Math.round(it.ema * 100) + '% lately' : ''), onclick: () => setKey(k) },
        h('b', { text: pretty(k) }), h('span', { class: 'small', text: countText(k) }));
    }));
    picker.append(modeSeg);
    if (ex === 'sigs') return;
    const L = changedLetters(key), sg = signOf(key), it = item('key:' + key);
    picker.append(chips);
    // on one line that slides on a phone: bring the picked key into view
    const on = chips.querySelector('[aria-pressed="true"]');
    if (on) requestAnimationFrame(() => { chips.scrollLeft = on.offsetLeft - chips.offsetLeft - (chips.clientWidth - on.offsetWidth) / 2; });
    facts.append(
      h('h2', { class: 'sr-keyname', text: keyName(key) }),
      h('p', {}, L.length ? h('b', { text: list(L.map(l => l + sg)) + '. ' }) : h('b', { text: 'No sharps or flats. ' }),
        L.length ? 'Every ' + list(L) + ' is ' + (sg === '♯' ? 'sharp' : 'flat') + ', in every octave. ' : '', 'Same signature as ' + keyName(relativeOf(key)) + '.'),
      it ? h('p', { class: 'small muted', text: 'Lately ' + Math.round(it.ema * 100) + '% right in this key, over ' + it.n + (it.n === 1 ? ' answer.' : ' answers.') }) : '');
    const det = h('details', { class: 'sr-tips', open: neckOpen ? true : null, ontoggle: e => { neckOpen = e.target.open; if (neckOpen) neck(); } }, h('summary', { class: 'small' }, 'See it on the neck'));
    const neck = () => {
      if (det.querySelector('.fbwrap, svg')) return;
      const P = PLACES.find(x => x.id === saved().place) || PLACES[0], lo = P.position ? P.position - 1 : 0, hi = P.position ? P.position + 4 : 4;
      const hot = changedPcs(key), scale = new Set(keyLevel(key, { place: P.id }).notes.map(m => m % 12)), raised = minor() && KEYS[key].fifths < 5 ? (KEYS[key].tonic + 11) % 12 : -1;
      const fb = Fretboard({ label: 'The notes of ' + keyName(key) + ', ' + P.name }), marks = [];
      E.STRINGS.forEach((st, si) => { for (let f = lo; f <= hi; f++) { const pc = (st.midi + f) % 12; if (scale.has(pc) && pc !== raised) marks.push({ s: si, f, kind: hot.includes(pc) ? 'root' : 'tone', label: labelOf(pc) }); } });
      fb.mark(marks);
      det.append(h('p', { class: 'small muted', text: P.name + (hot.length ? '. The strong marks are the notes the signature changes.' : '.') }), fb.el);
    };
    if (neckOpen) neck();
    facts.append(det);
  }
  // a pitch class's name in this key
  const labelOf = pc => { const L = changedLetters(key), sg = signOf(key), i = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].findIndex((l, k) => ([0, 2, 4, 5, 7, 9, 11][k] + (L.includes(l) ? (sg === '♯' ? 1 : -1) : 0) + 12) % 12 === pc); return i < 0 ? '' : 'CDEFGAB'[i] + (L.includes('CDEFGAB'[i]) ? sg : ''); };

  const paintEx = () => { exSeg.innerHTML = ''; EXERCISES.forEach(([id, t]) => exSeg.append(h('button', { 'aria-pressed': id === ex ? 'true' : 'false', onclick: () => { if (id === ex) return; ex = id; keep({ ex }); paintEx(); drawPicker(); open(); } }, t))); };
  function setKey(k) { if (k === key) return; key = k; keep({ key }); drawPicker(); open(); }
  function done() { if (api) { try { api.cleanup(); } catch (e) { console.error(e); } } api = null; body.innerHTML = ''; ctx.setActive(false); }

  const pickOne = (label, opts, id, set) => h('label', { class: 'stack small' }, label, h('select', { onchange: e => set(e.target.value) }, opts.map(o => h('option', { value: o.id, selected: o.id === id ? true : null, text: o.name }))));
  const change = v => { keep(v); drawPicker(); open(); };
  function open() {
    done();
    const st = saved();
    if (ex === 'sigs') { api = signatures(body, ctx, { minor: () => minor(), st, keep, redraw: open }); return; }
    const lv = keyLevel(key, { place: st.place, rhythm: st.rhythm, level: E.unlockedTier(SKILL) || 1 });
    lv.extra = h('div', { class: 'row sr-keyopts' }, pickOne('Where on the neck', PLACES, st.place, v => change({ place: v })), ex === 'melody' ? pickOne('Rhythm', RHYTHMS, st.rhythm, v => change({ rhythm: v })) : '');
    lv.cards = keyCards(key, st.place);
    api = (ex === 'melody' ? modes.melody : modes.notes)(body, lv, ctx);
  }
  paintEx(); drawPicker(); open();
  return { redraw: () => api && api.redraw && api.redraw(), keys: () => (api && api.keys ? api.keys() : []), busy: () => !!(api && api.busy && api.busy()), host: () => (api && api.host ? api.host() : null), cleanup: done };
}

/* ---------- name the signature ---------- */
function signatures(root, ctx, o) {
  const card = h('div', { class: 'card stack' }); root.append(card);
  const tally = h('span', { class: 'mono small' }), title = h('h3', {}), staffBox = h('div', { class: 'sr-staff sr-card' }), answers = h('div', { class: 'sr-siganswers' }), fb = h('div', { class: 'feedback', hidden: true, role: 'status' });
  const nextBtn = h('button', { class: 'btn primary', disabled: true, onclick: () => next() }, 'Next →');
  const range = h('div', { class: 'seg', role: 'group', 'aria-label': 'Sharps or flats' }, SIG_RANGES.map(([n, t]) => h('button', { 'aria-pressed': n === o.st.most ? 'true' : 'false', onclick: () => { if (n === o.st.most) return; o.keep({ most: n }); o.redraw(); } }, t)));
  ctx.dock({ play: nextBtn });
  card.append(h('div', { class: 'spread' }, title, tally), staffBox, answers, fb, h('div', { class: 'sr-acctoggle' }, h('span', { class: 'small', text: 'Sharps or flats in the signature' }), range));
  let q = null, last = null, done = false, t0 = 0, right = 0, total = 0, auto = 0;
  const picked = new Set();
  function staff(show) {
    staffBox.innerHTML = ''; staffBox.hidden = !show;
    if (show) staffBox.append(renderStaff({ bars: [[]], key: q.key, time: '4/4', showTime: false, endBar: 'none', width: 120 + 14 * Math.abs(KEYS[q.key].fifths), scale: 1.5, label: done ? 'The signature of ' + keyName(q.key) : 'A key signature' }).el);
  }
  function next() {
    clearTimeout(auto); done = false; picked.clear(); nextBtn.disabled = true; fb.hidden = true; answers.innerHTML = '';
    q = sigQuestion({ most: o.st.most, minor: o.minor(), last, seen: k => item('sig:' + k) }); last = q.key; t0 = performance.now();
    if (q.kind === 'name') {
      title.textContent = 'Which ' + (o.minor() ? 'minor' : 'major') + ' key is this?';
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
    const how = o.minor() ? 'The same signature as ' + keyName(relativeOf(q.key)) + ', whose key note is three frets up.'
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
