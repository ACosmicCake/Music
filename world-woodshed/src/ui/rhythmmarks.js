/* World Woodshed — More and Never on a rhythm exercise, as two buttons, wherever one is on show (src/rhythmmarks.js) */
import './rhythmtrain.css';
import { h, toast } from './core.js';
import Coach from '../rhythmcoach.js';

/* Set a mark, with a way back when it rules something out */
export function setMark(key, v, name, done) {
  const was = Coach.marks(); Coach.setMark(key, v); if (done) done(v);
  if (v < 0) toast((name || 'It') + ' won’t come up again.', ['Undo', () => { Coach.setSettingBack(was); if (done) done(Coach.mark(key)); }]);
}
/* onChange gets the new mark: 1 more, 0 normal, -1 never. A second tap goes back to normal. */
export function markBtns(key, onChange) {
  const box = h('div', { class: 'row rt-marks' });
  const draw = () => {
    const m = Coach.mark(key), btn = (v, text) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(m === v), onclick: () => setMark(key, m === v ? 0 : v, '', x => { draw(); if (onChange) onChange(x); }) }, text);
    box.replaceChildren(btn(1, '＋ More of this'), btn(-1, '✕ Never this'));
  };
  draw();
  return box;
}
