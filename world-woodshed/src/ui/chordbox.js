/* World Woodshed — a chord diagram: the strings upright, the nut at the top, a dot per finger with the
   chord tone it plays (R, 3, ♭7, ♯9…), x for a muted string and a ring for an open one. Left-handed players
   see it mirrored, as they see the neck. Under each string is the finger that frets it (1 the index, 4 the
   little finger), and a bar behind the dots is one finger lying flat over them. shape: a shape from src/chordshapes.js ({ frets, notes, pos, fingers, barre }). */
import { s } from './core.js';
import E from '../engine.js';

const W = 112, H = 154, L = 18, R = 94, TOP = 30, ROWS = 5;
const ROW = (H - TOP - 24) / ROWS;

export function chordBox(shape, o = {}) {
  const lefty = o.lefty != null ? o.lefty : !!(E.state.settings && E.state.settings.lefty);
  const n = shape.frets.length;
  const gap = (R - L) / Math.max(1, n - 1);
  const X = si => (lefty ? R - si * gap : L + si * gap);
  const fretted = shape.frets.filter(f => f > 0);
  const max = fretted.length ? Math.max(...fretted) : 0;
  // from the nut when the shape fits in the first five frets, otherwise from its lowest fret
  const first = max <= ROWS ? 1 : Math.min(...fretted);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chordbox' + (o.cls ? ' ' + o.cls : ''), role: 'img',
    'aria-label': o.label || ('Chord shape, strings low to high: ' + shape.frets.map((f, i) => (f === null ? 'muted' : f === 0 ? 'open' : 'fret ' + f + (shape.fingers && shape.fingers[i] ? ' finger ' + shape.fingers[i] : ''))).join(', ')) });
  const g = s('g');
  if (first === 1) g.append(s('rect', { class: 'cb-nut', x: Math.min(X(0), X(n - 1)) - 1, y: TOP - 4, width: Math.abs(X(n - 1) - X(0)) + 2, height: 4, rx: 1 }));
  else g.append(s('text', { class: 'cb-pos', x: lefty ? R + 4 : L - 5, y: TOP + ROW / 2 + 1, 'text-anchor': lefty ? 'start' : 'end' }, first + 'fr'));
  for (let r = 0; r <= ROWS; r++) g.append(s('line', { class: 'cb-fret', x1: L, x2: R, y1: TOP + r * ROW, y2: TOP + r * ROW }));
  for (let si = 0; si < n; si++) g.append(s('line', { class: 'cb-str', x1: X(si), x2: X(si), y1: TOP, y2: TOP + ROWS * ROW }));
  const fg = shape.fingers, bar = shape.barre;
  if (bar) g.append(s('line', { class: 'cb-barre', x1: X(bar.from), x2: X(bar.to), y1: TOP + (bar.fret - first + 0.5) * ROW, y2: TOP + (bar.fret - first + 0.5) * ROW }));
  if (fg) fg.forEach((k, si) => { if (k) g.append(s('text', { class: 'cb-fg', x: X(si), y: H - 11 }, String(k))); });
  const byString = new Map((shape.notes || []).map(nt => [nt.s, nt]));
  shape.frets.forEach((f, si) => {
    const nt = byString.get(si), x = X(si);
    if (f === null) { g.append(s('text', { class: 'cb-x', x, y: TOP - 10 }, '×')); return; }
    const deg = nt ? nt.deg : '';
    const root = nt && (nt.root || deg === 'R'), bass = deg === 'bass';
    if (f === 0) {
      g.append(s('circle', { class: 'cb-open' + (root ? ' root' : ''), cx: x, cy: TOP - 13, r: 6.5 }));
      if (o.degrees !== false && deg) g.append(s('text', { class: 'cb-ol', x, y: TOP - 13 }, bass ? 'B' : deg));
      return;
    }
    const y = TOP + (f - first + 0.5) * ROW;
    g.append(s('circle', { class: 'cb-dot' + (root ? ' root' : '') + (bass ? ' bass' : ''), cx: x, cy: y, r: 8 }));
    if (o.degrees !== false && deg) g.append(s('text', { class: 'cb-l' + (deg.length > 2 ? ' long' : ''), x, y }, bass ? 'B' : deg));
  });
  svg.append(g);
  return svg;
}
