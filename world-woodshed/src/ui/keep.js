/* World Woodshed — the click and the drone that keep going: one of each for the whole app, started from the stand
   (src/ui/stand.js), the metronome tool or the drone explorer, and playing on while you move between pages until
   you stop them. Their loops are marked keep in src/audio.js, so leaving a tool doesn't stop them. The click gives
   way when a tool starts a beat of its own (a rhythm, the band, a reading run), a tool's own drone takes the
   drone's place, and tools that need a quiet room for listening (def.quiet, the ear trainers) stop both.
   ClickCard and DroneCard are their controls, the same on the stand and on the metronome tool. */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { h, tapButton, typeNumber, covered } from './core.js';

const fns = new Set();
const tell = () => fns.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
export const onKeep = fn => { fns.add(fn); return () => fns.delete(fn); };

/* ---------- the click ---------- */
const CLICK = { beats: [2, 3, 4, 5, 6, 7], sub: [1, 2, 3, 4], play: [1, 2, 4], mute: [0, 1, 2, 4] };
let loop = null, beatFns = new Set();
function clickOpts() {
  const st = E.state.settings, c = Object.assign({ sub: st.feel16 === false ? 1 : 4 }, st.click), of = (k, d) => (CLICK[k].includes(c[k]) ? c[k] : d);
  return { bpm: Math.max(30, Math.min(260, Math.round(+st.metBpm || 90))), beats: of('beats', 4), sub: of('sub', 1), play: of('play', 4), mute: of('mute', 0) };
}
export const Click = {
  get on() { return !!loop; },
  get opts() { return clickOpts(); },
  start() {
    if (loop) loop.stop();
    A.ensure();
    const o = clickOpts();
    // the tempo is read on every step, so it changes on the next beat without starting over
    loop = A.Loop({
      keep: true, steps: o.beats * o.sub * (o.play + o.mute), stepDur: () => 60 / clickOpts().bpm / o.sub,
      onStep: (i, t) => {
        if (Math.floor(i / (o.beats * o.sub)) >= o.play) return;
        const k = i % (o.beats * o.sub);
        if (k === 0) A.hit('clickHi', t, 1); else if (k % o.sub === 0) A.hit('click', t, 0.85); else A.hit('click', t, 0.35);
      },
      onVisual: i => { const k = i % (o.beats * o.sub); if (k % o.sub === 0) beatFns.forEach(fn => fn(k / o.sub)); },
      onEnd: () => { loop = null; tell(); } // stopped from outside (the notification's Stop)
    });
    loop.start(); tell();
  },
  stop() { if (!loop) return; loop.stop(); loop = null; tell(); },
  toggle() { if (loop) Click.stop(); else Click.start(); },
  set(patch) {
    if ('bpm' in patch) E.setSetting('metBpm', Math.max(30, Math.min(260, Math.round(patch.bpm))));
    const rest = Object.assign({}, patch); delete rest.bpm;
    if (Object.keys(rest).length) { E.setSetting('click', Object.assign({}, E.state.settings.click, rest)); if (loop) { Click.start(); return; } }
    tell();
  }
};
A.onToolLoop(() => Click.stop());

/* ---------- the drone ---------- */
let drone = null, tonicOn = null;
export const Drone = {
  get on() { return !!drone; },
  get tonic() { const t = E.state.settings.droneTonic; return Number.isInteger(t) && t >= 0 && t < 12 ? t : 2; }, // D, unless you picked one
  start(tonic) {
    if (Number.isInteger(tonic) && tonic !== Drone.tonic) E.setSetting('droneTonic', tonic);
    if (drone && tonicOn === Drone.tonic) return;
    if (drone) { drone.stop(); drone = null; }
    A.ensure();
    tonicOn = Drone.tonic;
    const d = A.Drone(48 + tonicOn, 7, { keep: true, onEnd: () => { if (drone === d) { drone = null; tell(); } } });
    drone = d; d.start(); tell();
  },
  stop() { if (!drone) return; const d = drone; drone = null; d.stop(); tell(); },
  toggle(tonic) { if (drone) Drone.stop(); else Drone.start(tonic); }
};
export const stopKeep = () => { Click.stop(); Drone.stop(); };
/* what is playing, in words: "Click at 72", "D drone" */
export function keepLabel(hide = {}) {
  return [Click.on && !hide.click ? 'Click at ' + clickOpts().bpm : '', Drone.on && !hide.drone ? D.NOTE_NAMES[Drone.tonic] + ' drone' : ''].filter(Boolean).join(' and ');
}

/* ---------- controls ---------- */
/* docked: Start and Tap go into the page's dock instead of the card (the metronome tool) */
export function ClickCard({ docked } = {}) {
  const big = h('b', { class: 'big-number mono', text: '' }), dots = h('div', { class: 'kc-dots', 'aria-hidden': 'true' });
  const bigBox = h('span', {}, big);
  const range = h('input', { type: 'range', min: 30, max: 260, id: 'met-bpm', 'aria-label': 'Tempo', oninput: () => { big.textContent = range.value; }, onchange: () => Click.set({ bpm: +range.value }) });
  const nudge = d => h('button', { class: 'btn small' + (Math.abs(d) === 5 ? ' five' : ''), type: 'button', 'aria-label': (d < 0 ? 'Slower by ' : 'Faster by ') + Math.abs(d), onclick: () => Click.set({ bpm: Click.opts.bpm + d }) }, (d < 0 ? '−' : '+') + Math.abs(d));
  const tap = tapButton(v => Click.set({ bpm: v }), { min: 30, max: 260 });
  // T taps too, so a laptop player can tap with a free hand (not while typing)
  const onKey = e => { if (!covered() && (e.key === 't' || e.key === 'T') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && el.isConnected && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) tap.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); };
  document.addEventListener('keydown', onKey);
  const segs = [];
  const seg = (label, key, fmt) => {
    const bs = CLICK[key].map(v => h('button', { type: 'button', onclick: () => Click.set({ [key]: v }) }, fmt ? fmt(v) : String(v)));
    segs.push(o => bs.forEach((b, i) => b.setAttribute('aria-pressed', String(CLICK[key][i] === o[key]))));
    return h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: label }), h('div', { class: 'seg' }, bs));
  };
  const go = h('button', { class: 'btn primary', type: 'button', onclick: () => Click.toggle() });
  const light = k => { [...dots.children].forEach((d, i) => d.classList.toggle('on', i === k)); };
  const el = h('div', { class: 'card kc-click' },
    h('div', { class: 'spread' }, h('div', { class: 'row kc-bpm' }, nudge(-5), nudge(-1), bigBox, nudge(1), nudge(5)), dots),
    range, docked ? null : h('div', { class: 'row' }, go, tap),
    h('div', { class: 'row kc-segs' }, seg('Beats', 'beats'), seg('Subdivision', 'sub', v => ['♩', '♫', '3', '4'][v - 1])),
    h('div', { class: 'row kc-segs' }, seg('Play bars', 'play'), seg('Then mute bars', 'mute', v => (v === 0 ? 'off' : String(v)))));
  function paint() {
    const o = Click.opts;
    big.textContent = o.bpm; range.value = o.bpm; segs.forEach(fn => fn(o));
    go.textContent = Click.on ? '■ Stop' : '▶ Start';
    if (dots.children.length !== o.beats) dots.replaceChildren(...Array.from({ length: o.beats }, () => h('span')));
    if (!Click.on) light(-1);
  }
  typeNumber(bigBox, big, v => Click.set({ bpm: v }));
  paint(); beatFns.add(light);
  const off = onKeep(paint);
  return { el, go, tap, cleanup() { off(); beatFns.delete(light); document.removeEventListener('keydown', onKey); } };
}
export function DroneCard({ more } = {}) {
  const chips = D.NOTE_NAMES.map((n, i) => h('button', { class: 'chip', type: 'button', onclick: () => { if (Drone.on) Drone.start(i); else { E.setSetting('droneTonic', i); tell(); } } }, n));
  const go = h('button', { class: 'btn primary', type: 'button', onclick: () => Drone.toggle() });
  const el = h('div', { class: 'card' }, h('span', { class: 'eyebrow', text: 'Home note' }), h('div', { class: 'chips' }, chips),
    h('div', { class: 'row' }, go, more ? h('button', { class: 'btn ghost', type: 'button', onclick: more }, 'Scales to play over it →') : null));
  const paint = () => { chips.forEach((c, i) => c.setAttribute('aria-pressed', String(i === Drone.tonic))); go.textContent = Drone.on ? '■ Stop the drone' : '▶ Start the drone'; };
  paint();
  const off = onKeep(paint);
  return { el, cleanup: off };
}
