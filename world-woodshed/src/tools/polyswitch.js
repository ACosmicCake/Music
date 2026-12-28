import E from '../engine.js';
import { h } from '../ui/core.js';
import { switchOpts, RATIOS, ratioName, KINDS, EVERY, HELP, SWITCH_PRESETS, pairOf } from '../polyswitch.js';

/* The choices for Polyrhythm switch (src/polyswitch.js), kept in settings.gymSwitch, as the `mix` dalcrozeView takes:
   { opts() the choices, el their card, only(change) a button's action to practise one change, changed() set by the view } */
export function switchMix() {
  const opts = switchOpts(E.state.settings.gymSwitch), el = h('div', { class: 'stack gym-build' });
  const mix = { opts: () => switchOpts(opts), el: h('div', { class: 'card' }, h('h3', { text: 'Your switch' }), el), changed: null, only };
  const chip = (text, on, onclick, extra = {}) => h('button', Object.assign({ class: 'chip', 'aria-pressed': on ? 'true' : 'false', onclick }, extra), text);
  const row = (label, ...chips) => h('div', { class: 'chips gym-row' }, h('span', { class: 'small muted', text: label }), ...chips);
  const set = fn => () => { fn(); Object.assign(opts, switchOpts(opts)); E.setSetting('gymSwitch', switchOpts(opts)); draw(); if (mix.changed) mix.changed(); };
  const same = p => p.seq.length === opts.seq.length && p.seq.every((k, i) => k === opts.seq[i]) && !!p.random === opts.random;
  // a change of rhythm to practise by itself, from the end of a test; nothing to do when it is all you have
  function only(change) {
    const pair = opts.kind === 'new' && opts.seq.length > 2 ? pairOf(change) : null;
    return pair && set(() => { opts.seq = pair; opts.random = false; });
  }
  function draw() {
    el.replaceChildren(
      row('Kind of change', ...Object.entries(KINDS).map(([k, x]) => chip(x.name, opts.kind === k, set(() => { opts.kind = k; })))),
      h('p', { class: 'small', text: KINDS[opts.kind].text }),
      row('Start from', ...SWITCH_PRESETS.map(p => chip(p.name, same(p), set(() => { opts.seq = p.seq.slice(); opts.random = !!p.random; })))),
      row('Rhythms', ...Object.keys(RATIOS).filter(k => k !== 'beat' || opts.kind === 'new').map(k => chip(k === 'beat' ? 'Plain beat' : ratioName(k), opts.seq.includes(k), set(() => {
        if (opts.seq.includes(k)) opts.seq = opts.seq.filter(q => q !== k); else opts.seq.push(k);
      })))),
      opts.seq.length > 1 ? row('Order', chip('In order', !opts.random, set(() => { opts.random = false; })), chip('Shuffle', opts.random, set(() => { opts.random = true; }))) : '',
      row('Change every', ...EVERY.map(n => chip(n ? n + (n === 1 ? ' round' : ' rounds') : 'By surprise', opts.every === n, set(() => { opts.every = n; })))),
      row('Help', ...Object.entries(HELP).map(([k, name]) => chip(name, opts.help === k, set(() => { opts.help = k; })))),
      h('p', { class: 'small muted', text: { fade: 'The app plays both lines when a rhythm is new, then only the beat, then only beat 1. Miss a change and some help comes back.', both: 'The app plays your line with you all the time.', beat: 'You hear the beat; the line on top is yours alone.', one: 'You hear beat 1 of each round and nothing else.' }[opts.help] }));
  }
  draw();
  return mix;
}
