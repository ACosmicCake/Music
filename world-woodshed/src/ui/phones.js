/* World Woodshed — the Bluetooth earphones card (Settings → Bluetooth earphones, and beside the metronome): a switch,
   the delay with − and +, measuring it by tapping along, and a light to check it by eye. The arithmetic is src/phones.js. */
import A from '../audio.js';
import E from '../engine.js';
import { h } from './core.js';
import { TapPad } from '../tools/rhythm.js';
import { phonesOf, firstGuess, measure, clampMs, STEP } from '../phones.js';

const BEAT = 60 / 90, LEAD = 4, CLICKS = 12;
export function phonesCard({ onChange } = {}) {
  let loop = null, pad = null, mode = null, said = '';
  const card = h('div', { class: 'card phonescard' });
  const holder = h('div', { class: 'stack' }), light = h('span', { class: 'ph-light', 'aria-hidden': 'true' });
  const info = h('p', { class: 'small', role: 'status' });
  const ms = h('b', { class: 'mono' });
  const box = h('input', { type: 'checkbox', onchange: () => {
    const on = box.checked, p = phonesOf(E.state.settings); // read before stop() paints the box again
    stop(); said = ''; A.ensure();
    save({ on, ms: p.ms === null ? firstGuess(E.state.settings, A.reported()) : p.ms });
  } });
  const nudge = d => () => { said = ''; save({ ms: clampMs((phonesOf(E.state.settings).ms || 0) + d), sure: true }); };
  const tapBtn = h('button', { class: 'btn small brass', type: 'button', onclick: () => (mode === 'tap' ? stop() : run('tap')) });
  const seeBtn = h('button', { class: 'btn small', type: 'button', onclick: () => (mode === 'see' ? stop() : run('see')) });
  const about = h('p', { class: 'small muted', text: 'Their sound arrives late. With this on, the rhythm tools’ cursors and lights wait for it, and your taps and playing are judged by what you hear. Turn it off for the speaker or a cable. Stays on this device.' });
  const delayRow = h('div', { class: 'row' }, h('span', { class: 'eyebrow', text: 'Delay' }),
      h('button', { class: 'btn small', type: 'button', 'aria-label': 'Less delay', onclick: nudge(-STEP) }, '−'), ms,
      h('button', { class: 'btn small', type: 'button', 'aria-label': 'More delay', onclick: nudge(STEP) }, '+'));
  const more = h('div', { class: 'stack' }, delayRow, info, h('div', { class: 'row' }, tapBtn, seeBtn, light), holder);
  card.append(h('h3', { text: 'Bluetooth earphones' }),
    h('label', { class: 'check' }, box, 'I’m on Bluetooth earphones'),
    about, more);

  function save(patch) { E.setSetting('phones', Object.assign({}, phonesOf(E.state.settings), patch)); paint(); if (onChange) onChange(); }
  function paint() {
    const p = phonesOf(E.state.settings);
    box.checked = p.on; more.hidden = !p.on; ms.textContent = (p.ms || 0) + ' ms';
    tapBtn.textContent = mode === 'tap' ? '■ Stop' : 'Measure by tapping'; seeBtn.textContent = mode === 'see' ? '■ Stop' : 'Check with a light';
    light.hidden = mode !== 'see';
    about.hidden = delayRow.hidden = seeBtn.hidden = mode === 'tap'; // room for the pad on a small phone
    info.textContent = mode === 'tap' ? 'Listen to four clicks, then tap on every click you hear.'
      : mode === 'see' ? 'The light should flash with the click. If it flashes before the click, press +; if after, −.'
        : said || (p.sure ? 'Set for your earphones. Measure again if you change to another pair.' : 'This is only a guess. Put the earphones on and measure it.');
  }
  function stop() { if (loop) loop.stop(); loop = null; if (pad) pad.cleanup(); pad = null; holder.innerHTML = ''; light.classList.remove('on'); mode = null; paint(); }
  function run(kind) {
    stop(); A.ensure(); mode = kind; said = '';
    const taps = [], clicks = [], tapping = kind === 'tap';
    if (tapping) {
      // on the clock without the earphones' delay, which is what is being measured
      pad = TapPad(ev => { if (!card.isConnected) { stop(); return; } taps.push(A.eventToAudioTime(ev) + A.phones()); });
      holder.append(pad.el);
    }
    loop = A.Loop(Object.assign({
      steps: 4, stepDur: () => BEAT,
      onStep: (i, t, cycle) => { A.hit(i ? 'click' : 'clickHi', t, 1); if (cycle * 4 + i >= LEAD) clicks.push(t); },
      onVisual: () => { if (!card.isConnected) { stop(); return; } if (!tapping) { light.classList.add('on'); setTimeout(() => light.classList.remove('on'), 110); } },
      onEnd: () => {
        const r = tapping ? measure(clicks, taps, BEAT) : null;
        stop();
        if (!r) return;
        if (r.error) said = r.error === 'few' ? 'Not enough taps to tell. Try again and tap on every click.' : 'The taps were too uneven to tell. Try again, right on each click.';
        else { said = 'Measured: ' + r.ms + ' ms, from ' + r.n + ' taps.'; save({ ms: r.ms, sure: true }); }
        paint();
      }
    }, tapping ? { maxSteps: LEAD + CLICKS } : {}));
    loop.start(); paint();
    if (tapping) pad.el.scrollIntoView({ block: 'nearest' });
  }
  paint();
  return { el: card, cleanup: stop };
}
