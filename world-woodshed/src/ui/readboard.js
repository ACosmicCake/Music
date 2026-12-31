/* World Woodshed — Sight-reading's switchboard: every switch of a setup (src/content/readsetup.js) in nine groups, each
   one line that says what is chosen until it is opened. A tap on a note value, a figure or a jump goes round
   off → on → more; the rest are on or off, or Off / Few / Some / Many. Made for a thumb first: every switch is at
   least 44 px high, and a group opens in place, so nothing jumps (steady: the tapped switch stays where it was). */
import E from '../engine.js';
import { h, Fretboard, toast, isMini } from './core.js';
import { renderStaff, KEYS, keyName, spell } from '../notation.js';
import { FAMILIES, TIMES, GROUPINGS, timeOk } from '../content/readfigures.js';
import { EXERCISES, VALUES, DOTTED, TRIPLETS, AMOUNT, LENGTHS, JUMPS, TWO, THREE, PLACES, placeOf, MAJORS, MINORS, STRING_NAMES,
  clean, setFig, setVal, setFamily, setAmount, lostFigs, hasGroup, rhythmWords, figureCount, words, keyWords, timeWords, keyShort, joinAnd } from '../content/readsetup.js';
import { tonesOf } from '../content/readgen.js';
import './readboard.css';

const NOTE = 71;
/* your open strings, as written */
export const strings = () => E.STRINGS.map(s => s.midi + 12);
/* ---------- a figure as notes: drawn once by the staff's own renderer, its lines left out ---------- */
const drawn = new Map();
const NS = 'http://www.w3.org/2000/svg';
function figure(key, parts) {
  if (!drawn.has(key)) {
    const bars = parts.map(ev => ev.map(e => { const n = { midi: e.rest ? null : NOTE, dur: e.dur }; if (e.dot) n.dot = true; if (e.tup) n.tup = 3; if (e.tie) n.tie = true; return n; }));
    const el = renderStaff({ bars, key: 'C', time: '4/4', showTime: false, endBar: 'none', oneLine: true, scale: 1, width: 300 }).el;
    // measured on the page, out of sight
    const host = h('div', { class: 'sb-measure' }); document.body.append(host); host.append(el);
    const keep = [...el.querySelectorAll('.nt, .st-beam, .st-tup, .st-tie')].filter((g, i, a) => !a.some(o => o !== g && o.contains(g)));
    if (bars.length > 1) { const b = el.querySelector('.st-bar'); if (b) keep.push(b); }
    const out = document.createElementNS(NS, 'svg'), box = document.createElementNS(NS, 'g');
    keep.forEach(g => box.append(g.cloneNode(true)));
    out.append(box); host.append(out);
    const b = box.getBBox(), pad = 3; host.remove();
    const top = Math.min(b.y, -12), bottom = Math.max(b.y + b.height, 32);
    out.setAttribute('viewBox', [b.x - pad, top - pad, b.width + 2 * pad, bottom - top + 2 * pad].map(x => Math.round(x * 10) / 10).join(' '));
    const k = 0.72; out.setAttribute('width', Math.round((b.width + 2 * pad) * k)); out.setAttribute('height', Math.round((bottom - top + 2 * pad) * k));
    out.setAttribute('class', 'sb-fig'); out.setAttribute('aria-hidden', 'true');
    drawn.set(key, out);
  }
  return drawn.get(key).cloneNode(true);
}
const one = (dur, o = {}) => [[Object.assign({ dur }, o)]];
const SAY = ['off', 'on', 'more'];
// said wherever switches have three states
const ORANGE = 'Tap once for on. Tap again for orange: it comes more often. A third tap turns it off.', orange = () => h('p', { class: 'small muted sb-orange', text: ORANGE });

/* o: { get() the cfg, set(cfg, { music }), bad() a Set of features with no place now, keep() the groups Surprise me
   leaves alone, setKeep(list), extra: { how: [elements] } } */
export function ReadBoard(o) {
  const open = new Set(), rows = new Map();
  const say = h('p', { class: 'sb-words', role: 'status' }), probs = h('div', { class: 'sb-probs', role: 'status', hidden: true });
  const el = h('section', { class: 'card sb', 'aria-label': 'Switches', 'data-name': 'Switches' }, h('div', { class: 'sb-top' }, h('div', { class: 'spread' }, h('h2', { class: 'sb-title', text: 'Switches' }), o.surprise || ''), say, o.save || ''), probs);

  /* a change: the new cfg is made whole, what it took with it is said, and the board repainted */
  function put(next, music = true) {
    const was = o.get(), c = clean(next), lost = [...new Set(lostFigs(was, c))], at = spot();
    o.set(c, { music }); paint(at);
    if (lost.length && lostTold) toast('Also off: ' + (lost.length > 2 ? lost.length + ' figures that need it' : joinAnd(lost)) + '.', ['Undo', () => { o.set(was, { music }); paint(); }]);
  }
  // the switch last touched and where it stands on the screen, so it can be put back under the finger
  let hot = null;
  ['pointerdown', 'keydown', 'focusin'].forEach(ev => el.addEventListener(ev, e => { const x = e.target.closest && e.target.closest('[data-k]'); if (x) hot = x.dataset.k; }, true));
  const byKey = k => [...el.querySelectorAll('[data-k]')].find(x => x.dataset.k === k);
  const spot = () => { const x = hot && byKey(hot); return x ? { k: hot, top: x.getBoundingClientRect().top, focus: x === document.activeElement } : null; };
  let lostTold = false; // true while a note value, rests or ties were what changed (not a figure itself)
  const change = (v, music) => { lostTold = false; put(Object.assign({}, o.get(), v), music); };
  const taking = next => { lostTold = true; put(next); lostTold = false; };

  /* ---------- the switches ---------- */
  // a chip that goes off → on (→ more); bad: it has no place among the others now
  const chip = (id, label, v, tap, { three = false, name, feature, count } = {}) => {
    const none = v && feature && o.bad().has(feature);
    return h('button', { type: 'button', class: 'sb-chip' + (v === 2 ? ' more' : v ? ' on' : '') + (none ? ' none' : ''), 'data-k': id, 'aria-pressed': v ? 'true' : 'false',
      'aria-label': (name || label) + ', ' + SAY[v] + (none ? ', no place in these switches' : ''), title: (name || label) + (none ? ' (no place in these switches)' : ''),
      onclick: () => tap(three ? (v + 1) % 3 : v ? 0 : 1) }, label, count ? h('span', { class: 'sb-count', text: count }) : null);
  };
  const chips = (...kids) => h('div', { class: 'sb-chips' }, kids);
  const seg = (id, label, opts, v, tap) => h('div', { class: 'seg sb-seg', role: 'group', 'aria-label': label }, opts.map(([k, t]) => h('button', { type: 'button', 'data-k': id + ':' + k, 'aria-pressed': k === v ? 'true' : 'false', onclick: () => { if (k !== v) tap(k); } }, t)));
  const row = (label, ctl, note) => h('div', { class: 'sb-row' }, h('span', { class: 'sb-label', text: label }), ctl, note ? h('span', { class: 'small muted sb-note', text: note }) : null);
  const amount = (id, label, v, tap) => row(label, seg(id, label, (id === 'sync' ? ['Off', 'A little', 'Some', 'A lot'] : AMOUNT).map((t, i) => [i, t]), v, tap));
  const check = (id, label, v, tap) => h('label', { class: 'check sb-check' }, h('input', { type: 'checkbox', 'data-k': id, checked: v ? true : null, onchange: e => tap(e.target.checked) }), label);
  const sub = (k, v, x) => ({ [k]: Object.assign({}, o.get()[k], { [v]: x }) });
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

  const G = {
    read: { name: 'What you read', say: c => EXERCISES.find(e => e.id === c.ex).name + (c.ex === 'notes' || c.ex === 'sigs' ? '' : ' · ' + c.bars + (c.bars === 1 ? ' bar' : ' bars')),
      draw: c => [
        row('Exercise', chips(EXERCISES.map(e => h('button', { type: 'button', class: 'sb-chip' + (e.id === c.ex ? ' on' : ''), 'data-k': 'ex:' + e.id, 'aria-pressed': e.id === c.ex ? 'true' : 'false', onclick: () => {
          if (e.id === c.ex) return;
          // a quiz on one signature would have one answer: the first few come with it
          change(Object.assign({ ex: e.id }, e.id === 'sigs' && c.keys.length < 4 ? { keys: MAJORS.filter(k => Math.abs(KEYS[k].fifths) <= 3), noSig: false } : {}));
        } }, e.name)))),
        ...(c.ex === 'notes' || c.ex === 'sigs' ? [] : [
          row('Bars', seg('bars', 'Bars', LENGTHS.map(n => [n, String(n)]), c.bars, v => change({ bars: v }))),
          check('on', 'Keep going: the next one follows after a count-in bar', c.on, v => change({ on: v }, false)),
          c.ex === 'melody' || c.ex === 'chords' ? row('The notes', seg('tune', 'The notes', [['tuneful', 'Tuneful'], ['mixed', 'Mixed'], ['random', 'Can’t guess']], c.tune, v => change({ tune: v }))) : '',
          row('Same rhythm in every', seg('same', 'Same rhythm', [[0, 'Off'], [1, 'Bar'], [2, '2 bars']], c.same, v => change({ same: v })))])] },
    rhythm: { name: 'Note values', say: c => cap(joinAnd(rhythmWords(c)) || 'Figures only'),
      draw: c => {
        const val = (part, k, name, svg, feature) => chip(part + k, svg, c[part][k], v => taking(setVal(o.get(), part, k, v)), { three: true, name, feature });
        return [
          orange(),
          chips(VALUES.map(([k, n]) => val('vals', k, n + ' notes', figure('v' + k, one(k)), 'v:' + k)), DOTTED.map(([k, n]) => val('dots', k, n + ' notes', figure('d' + k, one(k, { dot: true })), 'd:' + k))),
          row('Triplets', chips(TRIPLETS.map(([k, n]) => val('trips', k, n, figure('t' + k, [[1, 2, 3].map(() => ({ dur: k, tup: 3 }))]))))),
          c.times.some(t => !t.endsWith('/8')) ? row('Notes may start on', chips(['1', 'e', '&', 'a'].map(k => chip('st' + k, k, c.starts[k], v => change(sub('starts', k, v)), { three: true, name: 'Start on ' + (k === '1' ? 'the beat' : '“' + k + '”') })))) : '',
          row('How full', seg('busy', 'How full', [[0, 'Calm'], [1, 'Even'], [2, 'Busy']], c.busy, v => change({ busy: v })))];
      } },
    figures: { name: 'Rhythm figures', say: c => { const n = figureCount(c); return (n ? n + ' on' : 'None') + (c.sync ? ', ' + ['', 'a little', 'some', 'a lot of'][c.sync] + ' syncopation' : ''); },
      draw: c => [
        amount('sync', 'Syncopation', c.sync, v => taking(setAmount(o.get(), 'sync', v))), orange(),
        ...FAMILIES.map(fam => {
          const n = fam.figs.filter(f => c.figs[f.id]).length, all = n === fam.figs.length;
          return h('details', { class: 'sb-fam', open: famOpen.has(fam.id) ? true : null, ontoggle: e => { if (e.target.open) famOpen.add(fam.id); else famOpen.delete(fam.id); } },
            h('summary', {}, h('b', { text: fam.name }), h('span', { class: 'small muted', text: n ? n + ' of ' + fam.figs.length : 'off' })),
            h('div', { class: 'sb-figs' }, fam.figs.map(f => h('div', { class: 'sb-figrow' }, chip('f' + f.id, figure('f' + f.id, f.parts), c.figs[f.id] || 0, v => put(setFig(o.get(), f.id, v)), { three: true, name: f.name, feature: 'f:' + f.id }),
              h('span', { class: 'small' }, h('b', { text: f.name }), h('span', { class: 'muted', text: f.count + (f.times ? ' · only in ' + f.times.join(', ') : '') }))))),
            h('button', { type: 'button', class: 'btn small ghost', 'data-k': 'fam' + fam.id, onclick: () => put(setFamily(o.get(), fam.id, all ? 0 : 1)) }, all ? 'All off' : 'All on'));
        })] },
    rests: { name: 'Rests and ties', say: c => { const t = [c.rests ? AMOUNT[c.rests].toLowerCase() + ' rests' : '', c.ties ? AMOUNT[c.ties].toLowerCase() + ' ties' : ''].filter(Boolean); return t.length ? cap(t.join(', ')) : 'Off'; },
      draw: c => [
        amount('rests', 'Rests', c.rests, v => taking(setAmount(o.get(), 'rests', v))),
        c.rests ? row('How long', chips([['w', 'Whole-bar'], ['h', 'Half'], ['q', 'Quarter'], ['8', 'Eighth'], ['16', 'Sixteenth']].map(([k, n]) => chip('rl' + k, figure('r' + k, one(k, { rest: true })), c.restLens[k], v => taking(Object.assign({}, o.get(), sub('restLens', k, v))), { name: n + ' rests', feature: 'rl:' + k })))) : '',
        c.rests ? row('Where', chips([['one', 'Beat 1'], ['beat', 'Other beats'], ['off', 'Off the beat']].map(([k, n]) => chip('ra' + k, n, c.restAt[k], v => change(sub('restAt', k, v)), { name: 'Rests: ' + n, feature: 'ra:' + k })))) : '',
        amount('ties', 'Ties', c.ties, v => taking(setAmount(o.get(), 'ties', v))),
        c.ties ? row('Over', chips([['beat', 'A beat'], ['mid', 'The middle'], ['bar', 'The bar line']].map(([k, n]) => chip('to' + k, n, c.tieOver[k], v => change(sub('tieOver', k, v)), { name: 'Ties over ' + n.toLowerCase(), feature: 'to:' + k })))) : ''] },
    time: { name: 'Time signature', say: c => cap(timeWords(c)),
      draw: c => {
        const flip = t => { const on = c.times.includes(t), l = on ? c.times.filter(x => x !== t) : c.times.concat(t); if (l.length) change({ times: l }); else toast('At least one time signature stays on.'); };
        const own = c.times.filter(t => !TIMES.includes(t)), msg = h('span', { class: 'small muted', role: 'status' });
        const box = h('input', { type: 'text', class: 'sb-type', placeholder: '11/8', 'aria-label': 'Another time signature', 'data-k': 'timetype', inputmode: 'text', autocomplete: 'off', maxlength: 5, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
        const add = () => { const t = box.value.replace(/\s/g, ''); if (!timeOk(t)) { msg.textContent = 'Write it like 11/8: up to 16 on top, and 2, 4 or 8 below.'; return; } if (!c.times.includes(t)) change({ times: c.times.concat(t) }); };
        return [
          chips(TIMES.concat(own).map(t => chip('m' + t, t, c.times.includes(t) ? 1 : 0, () => flip(t), { feature: 'm:' + t }))),
          row('Another', h('span', { class: 'sb-inline' }, box, h('button', { type: 'button', class: 'btn small', onclick: add }, 'Add'), msg)),
          ...[5, 7].filter(n => c.times.some(t => +t.split('/')[0] === n)).map(n => row(n + ' beats as', seg('g' + n, n + ' beats as', GROUPINGS[n].map(g => [g, g]), c.group[n], v => change(sub('group', n, v)))))];
      } },
    key: { name: 'Key, sharps and flats', say: c => cap(keyWords(c)) + (c.acc && c.ex !== 'chart' && c.ex !== 'sigs' ? ', ' + AMOUNT[c.acc].toLowerCase() + ' ♯♭' : ''),
      draw: c => {
        const flip = k => { const on = c.keys.includes(k), l = on ? c.keys.filter(x => x !== k) : c.keys.concat(k); if (l.length) change({ keys: l, noSig: false }); else toast('At least one key stays on.'); };
        const f = k => { const n = KEYS[k].fifths; return n ? Math.abs(n) + (n > 0 ? '♯' : '♭') : '♮'; };
        const keys = list => h('div', { class: 'sb-chips sb-keys' + (c.noSig ? ' dim' : '') }, list.map(k => chip('k' + k, keyShort(k).replace(' minor', 'm'), !c.noSig && c.keys.includes(k) ? 1 : 0, () => (c.noSig ? change({ keys: [k], noSig: false }) : flip(k)), { name: keyName(k), count: f(k), feature: 'k:' + k })));
        const all = (name, list) => h('button', { type: 'button', class: 'btn small ghost', 'data-k': 'all' + name, onclick: () => change({ keys: list, noSig: false }) }, name);
        const notes = c.ex !== 'chart' && c.ex !== 'sigs';
        return [
          row('Major', keys(MAJORS)), row('Minor', keys(MINORS)),
          h('div', { class: 'row' }, all('Up to 3 sharps or flats', MAJORS.concat(MINORS).filter(k => Math.abs(KEYS[k].fifths) <= 3)), all('All keys', MAJORS.concat(MINORS)), all('Only C', ['C'])),
          c.ex === 'sigs' ? '' : check('nosig', 'No key signature: every sharp and flat is written beside its note', c.noSig, v => change({ noSig: v })),
          notes ? amount('acc', 'Beside the notes', c.acc, v => change({ acc: v })) : '',
          notes && (c.acc || c.noSig) ? row('Signs', chips([['#', '♯', 'Sharps'], ['b', '♭', 'Flats'], ['n', '♮', 'Naturals']].map(([k, t, n]) => chip('a' + k, t, c.signs[k], v => change(sub('signs', k, v)), { name: n, feature: 'a:' + k })))) : '',
          notes && c.acc && c.ex === 'melody' ? row('They go', seg('move', 'They go', [['into', 'Into the next note'], ['any', 'Anywhere']], c.move, v => change({ move: v }))) : '',
          c.keys.some(k => KEYS[k].minor) && (c.ex === 'melody' || c.ex === 'chords') ? row('Minor', seg('minor', 'Minor', [['natural', 'Natural'], ['harmonic', 'Raised 7th'], ['melodic', 'Raised 6th, 7th']], c.minor, v => change({ minor: v }))) : '',
          notes && c.ex !== 'chords' ? check('lean', 'Go oftener to the notes the signature changes', c.lean, v => change({ lean: v })) : ''];
      } },
    neck: { name: 'Notes and the neck', say: c => placeOf(c.place).name + (c.strings.length < 6 ? ', ' + c.strings.length + (c.strings.length === 1 ? ' string' : ' strings') : '') + (c.ex === 'melody' && Object.entries(c.jumps).some(([k, v]) => v && +k > 4) ? ', big jumps' : ''),
      draw: c => [
        row('Place', h('select', { 'data-k': 'place', 'aria-label': 'Place on the neck', onchange: e => change({ place: e.target.value, lo: null, hi: null }) }, PLACES.map(p => h('option', { value: p.id, selected: p.id === c.place ? true : null, text: p.name })))),
        row('Strings', chips(STRING_NAMES.map((n, i) => chip('str' + i, n, c.strings.includes(i) ? 1 : 0, v => { const l = v ? c.strings.concat(i).sort() : c.strings.filter(x => x !== i); if (l.length) change({ strings: l }); else toast('At least one string stays on.'); }, { name: ['Low E', 'A', 'D', 'G', 'B', 'High E'][i] + ' string' })))),
        rangeRow(c),
        c.ex === 'melody' ? row('Jumps', chips(JUMPS.map(([k, n]) => chip('j' + k, n, c.jumps[k], v => change(sub('jumps', k, v)), { three: true, feature: 'j:' + k }))), ORANGE) : '',
        c.ex === 'melody' ? row('Shape', seg('shape', 'Shape', [['mixed', 'Mixed'], ['steps', 'Scales'], ['broken', 'Arpeggios'], ['zigzag', 'Zigzag']], c.shape, v => change({ shape: v }))) : '',
        row('Ledger lines', seg('ledger', 'Ledger lines', [[0, 'Off'], [1, 'On'], [2, 'More']], c.ledger, v => change({ ledger: v }))),
        h('details', { class: 'sb-fam', open: famOpen.has('neck') ? true : null, ontoggle: e => { if (e.target.open) { famOpen.add('neck'); if (!e.target.querySelector('svg')) e.target.append(...neck(o.get())); } else famOpen.delete('neck'); } },
          h('summary', {}, h('b', { text: 'Note by note' }), h('span', { class: 'small muted', text: Object.keys(c.tones).length ? Object.keys(c.tones).length + ' changed' : 'as above' })), famOpen.has('neck') ? neck(c) : ''),
        check('missed', 'Notes I miss come back sooner', c.missed, v => change({ missed: v }))] },
    chords: { name: 'Chords', say: c => { const on = c.ex === 'chords' ? 'On every note' : AMOUNT[c.chord]; return !c.chord && c.ex !== 'chords' ? 'Off' : on + ', ' + [c.voices[2] ? '2 notes' : '', c.voices[3] ? '3 notes' : ''].filter(Boolean).join(' and '); },
      draw: c => [
        c.ex === 'chords' ? '' : amount('chord', 'Chords in the melody', c.chord, v => change({ chord: v })),
        ...(c.chord || c.ex === 'chords' ? [
          row('Notes at once', chips([['2', 'Two'], ['3', 'Three']].map(([k, n]) => chip('vo' + k, n, c.voices[k], v => change(sub('voices', k, v)), { name: n + ' notes' })))),
          c.ex === 'chords' ? '' : row('Where', seg('cat', 'Where', [['strong', 'Strong beats'], ['long', 'Long notes'], ['any', 'Anywhere']], c.chordAt, v => change({ chordAt: v }))),
          c.voices[2] ? row('Two notes', chips(TWO.map(([k, n]) => chip('two' + k, n, c.two[k], v => change(sub('two', k, v)), { feature: 's:two:' + k })))) : '',
          c.voices[3] ? row('Three notes', chips(THREE.map(([k, n]) => chip('thr' + k, n, c.three[k], v => change(sub('three', k, v)), { feature: 's:three:' + k })))) : '',
          c.voices[3] ? row('Spacing', seg('open', 'Spacing', [['close', 'Close'], ['spread', 'Spread'], ['both', 'Both']], c.open, v => change({ open: v }))) : '',
          c.voices[3] ? check('names', 'Chord names above the staff', c.names, v => change({ names: v })) : ''] : [])] },
    marks: { name: 'Marks', say: c => { const t = [['acc', 'accents'], ['stac', 'staccato'], ['rep', 'repeats'], ['tab', 'tab']].filter(x => c.marks[x[0]] && fits(c, x[0])).map(x => x[1]); return t.length ? cap(t.join(', ')) : 'Off'; },
      draw: c => [chips([['acc', 'Accents >'], ['stac', 'Staccato ·'], ['rep', 'Repeat signs'], ['tab', 'Tab under the staff']].filter(x => fits(c, x[0])).map(([k, n]) => chip('x' + k, n, c.marks[k], v => change(sub('marks', k, v)))))] },
    how: { name: 'Click and cursor', say: c => (c.ex === 'notes' || c.ex === 'sigs' ? '' : (c.click === 'plain' ? 'Plain click' : 'Click with beat 1') + (c.clickBars > 1 ? ', every ' + (c.clickBars === 2 ? '2nd' : '4th') + ' bar' : '')),
      draw: c => [
        ...(c.ex === 'notes' || c.ex === 'sigs' ? [] : [
          clickRows(c, v => change(v, false), row, seg),
          c.ex === 'rhythm' ? '' : row('Cursor', seg('cursor', 'Cursor', [['note', 'Every note'], ['bar', 'Each bar'], ...(/^bar\d/.test(c.cursor) ? [[c.cursor, 'Every ' + c.cursor.slice(3) + ' bars']] : []), ['off', 'Off']], c.cursor, v => change({ cursor: v }, false)))]),
        ...((o.extra && o.extra.how) || [])] }
  };
  const fits = (c, k) => (k === 'stac' ? c.ex !== 'chart' : k === 'tab' ? c.ex === 'melody' : true);
  const famOpen = new Set(FAMILIES.filter(f => f.figs.some(x => o.get().figs[x.id])).map(f => f.id).slice(0, 1));

  /* the range, dragged on a staff: the lowest and the highest note it may use */
  function rangeRow(c) {
    const P = placeOf(c.place), all = tonesOf(Object.assign({}, c, { lo: null, hi: null, tones: {}, ledger: 1 }), strings()); if (!all.length) return '';
    const natural = all.filter(m => [0, 2, 4, 5, 7, 9, 11].includes(m % 12)), list = natural.length > 1 ? natural : all;
    const at = m => list.reduce((a, x, i) => (Math.abs(x - m) < Math.abs(list[a] - m) ? i : a), 0);
    let lo = c.lo === null ? 0 : at(c.lo), hi = c.hi === null ? list.length - 1 : at(c.hi);
    const holder = h('div', { class: 'sb-range' }), say = h('span', { class: 'small muted' });
    const name = m => spell(m, 'C').name;
    const draw = () => {
      const st = renderStaff({ bars: [[{ midi: list[lo], dur: 'w' }], [{ midi: list[hi], dur: 'w' }]], key: 'C', time: '4/4', showTime: false, endBar: 'none', width: 190, scale: 1, label: 'From ' + name(list[lo]) + ' to ' + name(list[hi]) });
      holder.replaceChildren(st.el); say.textContent = 'Lowest ' + name(list[lo]) + ', highest ' + name(list[hi]);
    };
    const keep = () => change({ lo: lo === 0 ? null : list[lo], hi: hi === list.length - 1 ? null : list[hi] });
    const move = (which, d) => { if (which === 'lo') lo = Math.max(0, Math.min(hi, lo + d)); else hi = Math.max(lo, Math.min(list.length - 1, hi + d)); };
    let drag = null;
    holder.onpointerdown = e => { const r = holder.getBoundingClientRect(); drag = { which: e.clientX < r.left + r.width * 0.6 ? 'lo' : 'hi', y: e.clientY, from: null }; drag.from = drag.which === 'lo' ? lo : hi; holder.setPointerCapture(e.pointerId); e.preventDefault(); };
    holder.onpointermove = e => { if (!drag) return; const want = drag.from + Math.round((drag.y - e.clientY) / 9), now = drag.which === 'lo' ? lo : hi; if (want !== now) { move(drag.which, want - now); draw(); } };
    holder.onpointerup = holder.onpointercancel = () => { if (!drag) return; const moved = (drag.which === 'lo' ? lo : hi) !== drag.from; drag = null; if (moved) keep(); };
    const nudge = (which, d, t, label) => h('button', { type: 'button', class: 'btn small', 'data-k': 'rg' + which + d, 'aria-label': label, onclick: () => { move(which, d); keep(); } }, t);
    draw();
    return row('Range', h('div', { class: 'sb-rangebox' }, h('span', { class: 'sb-nudge' }, nudge('lo', 1, '▲', 'Lowest note up'), nudge('lo', -1, '▼', 'Lowest note down')), holder, h('span', { class: 'sb-nudge' }, nudge('hi', 1, '▲', 'Highest note up'), nudge('hi', -1, '▼', 'Highest note down'))), 'Drag a note up or down. ' + say.textContent + ' (' + P.name.toLowerCase() + ').');
  }
  /* single notes, tapped on the neck: on → more → left out */
  function neck(c) {
    const P = placeOf(c.place), open = strings(), all = new Set(tonesOf(Object.assign({}, c, { tones: {} }), open));
    const fb = Fretboard({ label: 'Tap a note: on, more often, left out', onTap: (si, f) => {
      const m = open[si] + f;
      if (!all.has(m)) return;
      const v = c.tones[m], t = Object.assign({}, c.tones); if (v === 2) t[m] = 0; else if (v === 0) delete t[m]; else t[m] = 2;
      if (tonesOf(Object.assign({}, c, { tones: t }), open).length) change({ tones: t }); else toast('At least one note stays on.');
    } });
    const marks = [];
    open.forEach((op, s) => {
      if (!c.strings.includes(s)) return;
      for (let f = P.lo; f <= Math.min(12, P.hi); f++) {
        const m = op + f, v = c.tones[m], sp = spell(m, 'C'); if (!all.has(m)) continue;
        // sharps and flats stay small until they are changed: there are many, and they follow the key
        marks.push(sp.alter && v === undefined ? { s, f, kind: 'tone sb-dim' } : { s, f, kind: v === 2 ? 'root' : v === 0 ? 'tone sb-out' : 'tone', label: sp.name });
      }
    });
    fb.mark(marks);
    return [h('p', { class: 'small muted', text: 'A tap makes a note come more often (orange), a second leaves it out, a third brings it back. A note on two strings is the same note.' }), fb.el,
      Object.keys(c.tones).length ? h('button', { type: 'button', class: 'btn small ghost', 'data-k': 'tonesback', onclick: () => change({ tones: {} }) }, 'All as they were') : ''];
  }

  /* ---------- the groups ---------- */
  const ORDER = ['read', 'rhythm', 'figures', 'rests', 'time', 'key', 'neck', 'chords', 'marks', 'how'];
  ORDER.forEach(id => {
    const say = h('span', { class: 'small muted sb-say' }), lock = h('span', { class: 'sb-lock', 'aria-hidden': 'true' });
    const body = h('div', { class: 'sb-body', hidden: true }), btn = h('button', { type: 'button', class: 'sb-head', 'aria-expanded': 'false', onclick: () => show(id, !open.has(id)) }, h('b', { text: G[id].name }), lock, say, h('span', { class: 'sb-chev', 'aria-hidden': 'true', text: '▾' }));
    const box = h('div', { class: 'sb-group', 'data-g': id }, btn, body);
    rows.set(id, { box, btn, say, body, lock }); el.append(box);
  });
  function show(id, on) {
    if (on) { if (isMini()) open.clear(); open.add(id); } else open.delete(id); // a small screen has room for one open group
    paint();
    if (on && isMini()) rows.get(id).box.scrollIntoView({ block: 'start' });
  }
  function paint(at = spot()) {
    const c = o.get(), all = o.problems ? o.problems() : [];
    say.replaceChildren(o.say ? o.say() : words(c), ...(o.note && o.note() ? [h('span', { class: 'small muted sb-note', text: ' ' + o.note() })] : []));
    // what can't be done, two at a time, each with the one change that mends it
    const loud = all.filter(x => !x.quiet).slice(0, 2);
    probs.replaceChildren(...loud.map(x => h('div', { class: 'sb-prob' }, h('span', { text: x.text }), x.fix ? h('button', { type: 'button', class: 'btn small', onclick: () => put(x.fix.cfg) }, x.fix.label) : null)));
    probs.hidden = !loud.length;
    ORDER.forEach(id => {
      const r = rows.get(id), g = G[id], on = open.has(id);
      r.box.hidden = !hasGroup(c, id); r.say.textContent = g.say(c); r.btn.setAttribute('aria-expanded', on ? 'true' : 'false'); r.body.hidden = !on;
      const kept = o.keep().includes(id); r.lock.textContent = kept ? '🔒' : '';
      if (!on) { r.body.replaceChildren(); return; }
      const canKeep = !['how', 'marks'].includes(id);
      r.body.replaceChildren(...g.draw(c).flat().filter(x => x !== '' && x != null), ...(canKeep ? [h('label', { class: 'check small sb-check sb-keep' }, h('input', { type: 'checkbox', 'data-k': 'keep' + id, checked: kept ? true : null, onchange: e => { o.setKeep(e.target.checked ? o.keep().concat(id) : o.keep().filter(x => x !== id)); paint(); } }), 'Surprise me leaves this alone')] : []));
    });
    if (at) {
      const again = byKey(at.k);
      if (again) {
        if (at.focus) again.focus({ preventScroll: true });
        // the tapped switch stays under the finger, whatever grew or shrank above it
        const by = again.getBoundingClientRect().top - at.top;
        if (Math.abs(by) > 1) { let p = el.parentElement; while (p && p !== document.body && !(p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; if (p && p !== document.body) p.scrollTop += by; else window.scrollBy(0, by); }
      }
    }
  }
  paint();
  return { el, paint, open: id => show(id, true) };
}

/* The click: beat 1 louder or every beat the same, and in which bars it sounds (Your scores uses these rows too) */
const mkRow = (label, ctl) => h('div', { class: 'sb-row' }, h('span', { class: 'sb-label', text: label }), ctl);
const mkSeg = (id, label, opts, v, tap) => h('div', { class: 'seg sb-seg', role: 'group', 'aria-label': label }, opts.map(([k, t]) => h('button', { type: 'button', 'data-k': id + ':' + k, 'aria-pressed': k === v ? 'true' : 'false', onclick: () => { if (k !== v) tap(k); } }, t)));
export function clickRows(c, set, row = mkRow, seg = mkSeg) {
  return [row('Click', seg('click', 'Click', [['accent', 'Louder on beat 1'], ['plain', 'All the same']], c.click === 'plain' ? 'plain' : 'accent', v => set({ click: v }))),
    row('It sounds in', seg('cb', 'It sounds in', [[1, 'Every bar'], [2, 'Every 2nd'], [4, 'Every 4th']], c.clickBars || 1, v => set({ clickBars: v })), 'Silent in the bars between, so you keep the time. The count-in always sounds.')];
}
