/* World Woodshed — Sing, then play: the app sets a key and names a degree, you sing it, then you find the same note on
   the guitar. The mic checks both; without it you say yourself whether you sang it, and tap the neck. An answer is right
   when both were right the first time. Degrees and levels: D.DEGREES. What counts as held: src/content/neckdrills.js. */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { h, tool, rand, noteName, Fretboard, positionsOfPc, pickFor, isMini } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { MicToggle } from '../ui/mic.js';
import './neck.css';
import { Holder, sungOff } from '../content/neckdrills.js';

tool('singplay', {
  quiet: true, tab: 'skills', skill: 'singplay', title: 'Sing, then play', eyebrow: 'Ear · voice to hands',
  desc: 'A key sounds and the app names a degree. Sing it, then find it on your guitar. The mic checks both.',
  render(body, ctx) {
    const card = h('div', { class: 'card stack sp-sing' }), prompt = h('div', { class: 'prompt', 'aria-live': 'polite' }), sub = h('p', { class: 'small muted' }), tally = h('span', { class: 'small muted' }), heard = h('div', { class: 'sung' }), row = h('div', { class: 'row' }), fbk = h('div', { class: 'feedback', hidden: true, role: 'status' });
    const keyBtn = h('button', { class: 'btn primary', onclick: () => playKey() }, isMini() ? '▶ Key' : '▶ Hear the key'), nextBtn = h('button', { class: 'btn brass', onclick: () => next() }, 'Next →');
    let q = null, step = 'sing', sang = null, hold = null, off = [], t0 = 0, right = 0, asked = 0;
    const fb = Fretboard({ onTap: (si, f) => { A.ensure(); A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.2); hush(1.2); if (step === 'play') play(E.STRINGS[si].midi + f, { s: si, f }); } });
    const hush = secs => { Mic.muteUntil(A.now() + secs + Mic.latencyMs() / 1000); if (hold) hold.reset(); };
    const mic = MicToggle({ label: 'Let the app hear me', onLabel: 'Listening to your voice and guitar', hint: 'It listens for your voice first, then for the guitar.',
      onOn: () => { off = [Mic.on('pitch', onPitch), Mic.on('note', ev => { if (step === 'play') play(Math.round(ev.midi)); })]; paint(); }, onOff: () => { off.forEach(f => f()); off = []; paint(); } });
    card.append(h('div', { class: 'spread cq-head' }, h('div', {}, prompt, sub), tally), heard, row, fb.el, fbk, mic.el);
    body.append(stage({ play: card, read: ['Hear the note in your head before you open your mouth, and hold it for a moment. Humming is fine, in any octave.', 'If you are lost, sing up or down the scale from home until you reach it.', 'Then find that note on the guitar. If your finger lands somewhere else, your ear will tell you, and that is the skill: playing what you hear.'].map(t => h('p', { class: 'small', text: t })) }));
    ctx.dock({ play: keyBtn, extra: [nextBtn], mic, focus: card });

    function playKey() {
      A.ensure(); A.fresh(); const t = q.tonic, k = q.minor ? 1 : 0, at = A.now() + 0.05;
      [[t - 12, t - 5, t, t + 4 - k], [t - 7, t - 3 - k, t, t + 5], [t - 5, t - 1, t + 2, t + 7], [t - 12, t - 5, t, t + 4 - k]].forEach((c, i) => A.strum(c, at + i * 0.6, 0.6, 0.02, 0.8));
      hush(3.4);
    }
    const target = () => q.tonic + q.dg.semi, say = () => q.dg.id + ' (' + q.dg.solf + ')';
    function onPitch(ev) {
      if (step !== 'sing') return;
      const c = sungOff(ev.midi, target()), x = hold.feed(ev);
      if (x) { sung(x.ok, x.off); return; }
      heard.className = 'sung' + (Math.abs(c) <= 40 ? ' near' : ''); heard.textContent = Math.abs(c) <= 40 ? 'That’s it, hold it…' : Math.abs(c) > 150 ? 'You are on another note' : c > 0 ? 'A little high' : 'A little low';
    }
    function sung(ok, c) {
      sang = ok; step = 'play'; heard.className = 'sung' + (ok ? ' ok' : ''); 
      if (ok) heard.textContent = '✓ You sang ' + q.dg.id + '.';
      else {
        const got = D.DEGREES.find(d => d.semi === (((q.dg.semi + Math.round((c || 0) / 100)) % 12) + 12) % 12);
        heard.textContent = (c ? 'You sang ' + got.id + '. ' : '') + 'This is ' + q.dg.id + '. Sing it once more, then find it.';
        A.ensure(); A.note(target(), A.now() + 0.05, 0.85, 1.4); hush(1.6);
      }
      paint();
    }
    function play(midi, at) {
      const got = (((midi - q.tonic) % 12) + 12) % 12, ok = got === q.dg.semi, all = sang && ok;
      step = 'done'; asked++; if (all) right++; tally.textContent = right + ' of ' + asked; ctx.tick(1);
      E.record('singplay', q.dg.id, all, { rt: performance.now() - t0, score: (sang ? 0.5 : 0) + (ok ? 0.5 : 0) });
      const w = positionsOfPc([(target()) % 12]).map(p => Object.assign(p, { kind: 'good', label: q.dg.id }));
      fb.mark(w.concat(!ok && at ? [{ s: at.s, f: at.f, kind: 'bad', label: D.DEGREES.find(d => d.semi === got).id }] : []));
      fbk.hidden = false; fbk.className = 'feedback ' + (ok ? 'ok' : 'no');
      fbk.replaceChildren(h('b', { text: all ? 'Sung and found.' : ok ? 'Found it.' : 'Not quite.' }), h('span', { text: ok ? say() + ' in ' + noteName(q.tonic) + (q.minor ? ' minor' : ' major') + ' is ' + noteName(target()) + '.' + (sang ? '' : ' Your hand knew it before your voice did.') : 'You played ' + D.DEGREES.find(d => d.semi === got).id + '. ' + say() + ' is ' + noteName(target()) + ', shown in green.' }));
      paint();
    }
    function paint() {
      card.classList.toggle('sing', step === 'sing');
      prompt.textContent = step === 'sing' ? 'Sing ' + say() : step === 'play' ? 'Now play it' : say();
      sub.textContent = 'Key of ' + noteName(q.tonic) + (q.minor ? ' minor' : ' major') + (step === 'play' ? '. Any octave, the first note counts.' : '. Any octave.');
      const b = (t, on, cls = '') => h('button', { class: 'btn small ' + cls, type: 'button', onclick: on }, t);
      // without the mic you hear the note and say whether it was yours
      row.replaceChildren(...(step === 'sing' ? (mic.on ? [b('I can’t find it', () => sung(false, 0), 'ghost')] : sang === null ? [b('I sang it: check', () => { sang = 'ask'; A.ensure(); A.fresh(); A.note(target(), A.now() + 0.05, 0.85, 1.6); paint(); })] : [h('span', { class: 'small', text: 'Was that your note?' }), b('Yes', () => sung(true), 'brass'), b('No', () => sung(false, 0))]) : step === 'play' ? [b('Hear the note', () => { A.ensure(); A.fresh(); A.note(target(), A.now() + 0.05, 0.85, 1.4); hush(1.6); }, 'ghost')] : []));
      row.hidden = !row.children.length; nextBtn.textContent = step === 'done' ? 'Next →' : 'Skip';
    }
    function next() {
      const first = !q, item = pickFor('singplay', ctx), dg = D.DEGREES.find(d => d.id === item.id);
      q = { dg, tonic: rand(48, 57), minor: ['♭3', '♭6', '♭7'].includes(dg.id) || (['1', '2', '4', '5'].includes(dg.id) && E.unlockedTier('singplay') >= 3 && Math.random() < 0.4) };
      step = 'sing'; sang = null; hold = Holder(target()); heard.textContent = ''; heard.className = 'sung'; fbk.hidden = true; fb.clear(); t0 = performance.now();
      paint(); setTimeout(() => { if (card.isConnected) playKey(); }, first ? 250 : 60);
    }
    next();
    return () => { step = 'done'; mic.cleanup(); };
  }
});
