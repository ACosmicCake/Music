/* World Woodshed — what moved: the first visit to a tab that took over from an older one says what came here, once.
   Only for someone who practised before the tabs changed; put away on one device, it is put away on all. */
import E from '../engine.js';
import { h } from './core.js';
const SINCE = Date.UTC(2026, 11, 23); // the day the tabs changed
const NOTES = {
  library: ['Songs is the Library', 'Your scores, recordings and tunes are here, now one page per song. The three marks on each song open its recording, its score and its chords.'],
  skills: ['Skills holds Train, and half of Learn', 'Every tool is under the skill it trains. The theory course is in Theory, the scale library and chords in Scales and chords, the technique guides in Hands. The search at the top finds any of them by name.'],
  world: ['World is Learn’s styles', 'Every tradition, its records and its musicians. Theory, scales and techniques moved to Skills.']
};
const before = () => Object.keys(E.state.history || {}).some(d => Date.parse(d) < SINCE);
export function movedNote(tab) {
  const seen = E.state.settings.movedSeen || {}, n = NOTES[tab];
  if (!n || seen[tab] || !before()) return '';
  const card = h('section', { class: 'card moved' }, h('b', { text: n[0] }), h('p', { class: 'small', text: n[1] }),
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { E.setSetting('movedSeen', Object.assign({}, E.state.settings.movedSeen, { [tab]: 1 })); card.remove(); } }, 'Got it')));
  return card;
}
