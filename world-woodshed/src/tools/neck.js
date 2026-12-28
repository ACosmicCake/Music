/* World Woodshed — the neck drills: Fretboard notes (find the note), Name this spot (the other way round) and Chord
   tones nearby. One page (NeckDrill) asks, takes taps, notes from the mic or a choice, and can ask in time with a click:
   a new question every 2, 4 or 8 beats, where one left unanswered is a miss. What is asked: src/content/neckdrills.js. */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import Mic from '../listen.js';
import { h, tool, TOOLS, openTool, pickFor, Fretboard, covered } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { tempoText } from '../ui/dock.js';
import { MicToggle, noteLabel } from '../ui/mic.js';
import { nearbyCard, spotCard, toneName, longName, NEAR_CHORDS } from '../content/neckdrills.js';
import './neck.css';

const names = () => D.NOTE_NAMES, fretsOf = l => [...new Set(l.map(x => x.f))].join(' and ');
const known = (skill, id) => { const it = ((E.state.skills[skill] || {}).items || {})[id]; return !!it && it.n >= 4 && it.ema >= 0.8; };
const sound = (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.2);

/* ask() gives a question: { prompt, sub, paint(fb), choices?: [{ id, label }], answer?, take?(si, f, midi, heard) →
   null (not an answer) or { ok, said, confused, s, f }, shown: the places to show afterwards, right, wrong(said), record(ok, confused, rt) } */
function NeckDrill(body, ctx, { key, ask, read, side, games, micLabel, micHint }) {
  const o = () => Object.assign({ bpm: 60, beats: 4 }, (E.state.settings.neckTime || {})[key] || {}), save = v => E.setSetting('neckTime', Object.assign({}, E.state.settings.neckTime, { [key]: Object.assign(o(), v) }));
  const card = h('div', { class: 'card stack nk-card' }), prompt = h('div', { class: 'prompt', 'aria-live': 'polite' }), sub = h('p', { class: 'small muted' }), tally = h('span', { class: 'small muted' }), row = h('div', { class: 'ans-row num nk-row' }), fbk = h('div', { class: 'feedback', hidden: true, role: 'status' });
  const goBtn = h('button', { class: 'btn primary', onclick: () => (loop ? stop() : start()) }, '▶ In time'), bpmLbl = h('div', { class: 'big-number mono' });
  let q = null, locked = false, t0 = 0, timer = null, loop = null, right = 0, asked = 0, micOff = null;
  const fb = Fretboard({ onTap: (si, f) => { A.ensure(); sound(si, f); if (!q.choices) take(si, f, E.STRINGS[si].midi + f, false); } });
  const mic = micLabel ? MicToggle({ label: micLabel, onLabel: 'Listening: play it', hint: micHint, onOn: () => { micOff = Mic.on('note', ev => { if (!q.choices) take(null, null, Math.round(ev.midi), true, ev); }); }, onOff: () => { if (micOff) micOff(); micOff = null; } }) : null;
  card.append(h('div', { class: 'spread cq-head' }, h('div', {}, prompt, sub), tally), fb.el, row, fbk, mic ? mic.el : '');
  const beats = h('div', { class: 'seg', role: 'group', 'aria-label': 'A new one every' }), drawBeats = () => beats.replaceChildren(...[8, 4, 2].map(n => h('button', { type: 'button', 'aria-pressed': String(o().beats === n), onclick: () => { save({ beats: n }); drawBeats(); if (loop) { stop(); start(); } } }, n + ' beats')));
  drawBeats();
  body.append(stage({ play: card, read, side: [side ? h('div', { class: 'card stack mn-aside', 'data-name': 'What it asks' }, h('h3', { text: 'What it asks' }), side(() => { stop(); next(); })) : null,
    h('div', { class: 'card stack mn-aside', 'data-name': 'In time' }, h('h3', { text: 'In time' }), h('p', { class: 'small', text: 'Start it once you know most of these: the click runs, and a new one comes every' }), beats, h('p', { class: 'small', text: 'One you don’t answer before the next counts as missed, so begin slowly.' })), games] }));
  ctx.dock({ play: goBtn, tempo: { label: bpmLbl, unit: '', nudge: d => { save({ bpm: Math.max(30, Math.min(160, o().bpm + d)) }); tempoText(bpmLbl, o().bpm); } }, mic, focus: card });
  tempoText(bpmLbl, o().bpm);

  function next(missed) {
    clearTimeout(timer); locked = false; q = ask(); fb.clear(); fb.highlightString(null); q.paint(fb);
    prompt.textContent = q.prompt; sub.textContent = q.sub; row.hidden = !q.choices;
    row.replaceChildren(...(q.choices || []).map(c => h('button', { class: 'choice', type: 'button', 'data-id': c.id, onclick: () => say(c.id) }, h('b', { text: c.label }))));
    if (!missed) fbk.hidden = true;
    t0 = performance.now();
  }
  function say(id) { if (locked) return; done(id === q.answer, { said: id, confused: id }); }
  function take(si, f, midi, heard, ev) {
    if (locked) return;
    const x = q.take(si, f, midi, heard);
    if (!x) { sub.textContent = heard ? 'Heard ' + noteLabel(ev.midi) + '. ' + q.stay : q.stay; return; }
    done(x.ok, x);
  }
  function done(ok, x) {
    locked = true; asked++; if (ok) right++; tally.textContent = right + ' of ' + asked;
    q.record(ok, x.confused, performance.now() - t0); ctx.tick(1);
    if (q.choices) row.querySelectorAll('.choice').forEach(b => { b.disabled = true; b.classList.toggle('correct', b.dataset.id === q.answer); b.classList.toggle('wrong', !ok && b.dataset.id === x.said); });
    fb.mark(q.shown.map(p => Object.assign({ kind: 'good' }, p)).concat(!ok && x.s !== undefined ? [{ s: x.s, f: x.f, kind: 'bad', label: x.label }] : []), q.keep);
    say2(ok ? 'ok' : 'no', ok ? q.right : q.wrong(x));
    if (!loop) timer = setTimeout(next, ok ? 900 : 2600);
  }
  const say2 = (cls, text) => { fbk.hidden = false; fbk.className = 'feedback ' + cls; fbk.textContent = text; };
  function start() {
    A.ensure(); clearTimeout(timer); const n = o().beats; let first = true;
    loop = A.Loop({ steps: n, stepDur: () => 60 / o().bpm, onStep: (i, t) => A.hit(i === 0 ? 'clickHi' : 'click', t, i === 0 ? 0.9 : 0.6),
      onVisual: i => {
        if (i || !loop) return;
        let missed = false;
        if (!first && !locked) { missed = true; asked++; tally.textContent = right + ' of ' + asked; q.record(false, undefined, 9999); say2('no', 'Missed. ' + q.wrong({})); }
        first = false; next(missed);
      } });
    loop.start(); ctx.setActive(true); goBtn.textContent = '■ Stop'; mic && mic.on && Mic.muteUntil(0);
  }
  function stop() { if (loop) loop.stop(); loop = null; ctx.setActive(false); goBtn.textContent = '▶ In time'; }
  const onKey = e => {
    if (covered() || e.ctrlKey || e.metaKey || e.altKey || !q.choices || (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
    const id = q.keyFor ? q.keyFor(e) : /^[1-9]$/.test(e.key) && q.choices[+e.key - 1] ? q.choices[+e.key - 1].id : null;
    if (id !== null && id !== undefined) { e.preventDefault(); say(id); }
  };
  document.addEventListener('keydown', onKey); goBtn.addEventListener('click', () => { if (!loop && locked) next(); });
  next();
  return () => { clearTimeout(timer); stop(); if (mic) mic.cleanup(); document.removeEventListener('keydown', onKey); };
}
const P = l => l.map(t => h('p', { class: 'small', text: t }));

tool('fretboard', {
  tab: 'play', skill: 'fretboard', title: 'Fretboard notes', eyebrow: 'Play · know the neck',
  desc: 'Find the named note on the highlighted string: tap it, or play it on your guitar with the mic. Starts with natural notes on the low strings.',
  render(body, ctx) {
    return NeckDrill(body, ctx, { key: 'find', micLabel: 'Answer by playing', micHint: 'Play the note on the highlighted string.',
      games: TOOLS.firefly && !ctx.block ? h('div', { class: 'row mn-gone' }, h('button', { class: 'btn small ghost mn-act', onclick: () => openTool('firefly', { returnTab: 'skills' }) }, '🎮 Play as a game: Firefly Hunt')) : null,
      read: P(['Say the note out loud as you land on it. Naming it ties the place to the sound and to the word.', 'Work from places you know: the dots at frets 3, 5, 7 and 9, and the octave two strings up and two frets along.', 'When it gets easy, press In time and answer with the click, or ask the other way round with Name this spot.']),
      ask: () => {
        const item = pickFor('fretboard', ctx), [sid, p] = item.id.split(':'), si = E.STRINGS.findIndex(x => x.id === sid), want = +p, full = D.NOTE_FULL[want], places = [];
        for (let f = 0; f <= 12; f++) if ((E.STRINGS[si].midi + f) % 12 === want) places.push({ s: si, f, label: names()[want] });
        return { prompt: 'Find ' + full, sub: 'On the ' + E.STRINGS[si].name + ' string', stay: 'Look for it on the ' + E.STRINGS[si].name + ' string, frets 0 to 12.', paint: fb => fb.highlightString(si), shown: places, right: 'Yes, ' + full + '.',
          wrong: x => (x.got !== undefined ? 'That was ' + D.NOTE_FULL[x.got] + '. ' : '') + full + ' is at fret ' + fretsOf(places) + '.',
          take: (s, f, midi, heard) => { if (heard) { s = si; f = midi - E.STRINGS[si].midi; } if (s !== si || f < 0 || f > 12) return null; const got = (E.STRINGS[si].midi + f) % 12; return { ok: got === want, got, s, f, label: names()[got], confused: sid + ':' + got }; },
          record: (ok, was, rt) => E.record('fretboard', item.id, ok, { confused: was, rt }) };
      } });
  }
});

tool('spot', {
  tab: 'skills', skill: 'neckname', title: 'Name this spot', eyebrow: 'Hands · read your own neck',
  desc: 'A dot lights up on the neck. Name its note, or say what it is over a chord: the root, 3rd, 5th, 7th or higher.',
  render(body, ctx) {
    const kind = () => E.state.settings.spotKind || 'all';
    return NeckDrill(body, ctx, { key: 'spot',
      read: P(['Finding a note and naming the one under your finger are two skills. This is the second, the one you use while you improvise.', 'Over a chord, look for the nearest root first and count from there. In time you see the shape and not the count.', 'On a keyboard, press the note’s letter, with Shift for its sharp.']),
      side: again => { const el = h('div', { class: 'chips' }), draw = () => el.replaceChildren(...[['all', 'As I learn it'], ['notes', 'Note names'], ['chord', 'Degrees over a chord']].map(([k, t]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(kind() === k), onclick: () => { E.setSetting('spotKind', k); draw(); again(); } }, t))); draw(); return el; },
      ask: () => {
        const open = E.unlockedTier('neckname'), k = kind(), all = E.universe('neckname'), fits = x => k === 'all' || (x.id[0] === 'd' && x.id[1] === ':') === (k === 'chord');
        const pool = all.filter(x => fits(x) && x.tier <= Math.max(open, k === 'chord' ? 2 : 1)), item = E.pick('neckname', pool), c = spotCard(item.id, E.STRINGS, Math.max(open, item.tier || 1)), at = E.STRINGS[c.si];
        const base = { stay: '', keep: false, take: () => null, record: (ok, was, rt) => E.record('neckname', item.id, ok, { rt, confused: c.note && was !== undefined ? at.id + ':' + was : undefined }) };
        if (c.note) return Object.assign(base, { prompt: 'Which note is this?', sub: 'On the ' + at.name + ' string', paint: fb => fb.mark([{ s: c.si, f: c.f, kind: 'root', label: '?' }]), choices: names().map((n, i) => ({ id: String(i), label: n })), answer: String(c.pc),
          keyFor: e => { const i = 'CDEFGAB'.indexOf(e.key.toUpperCase()); return e.key.length === 1 && i >= 0 ? String(([0, 2, 4, 5, 7, 9, 11][i] + (e.shiftKey ? 1 : 0)) % 12) : null; },
          shown: [{ s: c.si, f: c.f, label: names()[c.pc] }], right: 'Yes, ' + D.NOTE_FULL[c.pc] + '.', wrong: () => 'It is ' + D.NOTE_FULL[c.pc] + ': the ' + at.name + ' string, ' + (c.f ? 'fret ' + c.f : 'open') + '.' });
        const help = !known('neckname', item.id) && c.near;
        return Object.assign(base, { prompt: 'What is it over ' + c.sym + '?', sub: help ? 'The R is a root close by.' : 'Find the root yourself first.', paint: fb => fb.mark((help ? [{ s: c.near.s, f: c.near.f, kind: 'tone', label: 'R' }] : []).concat([{ s: c.si, f: c.f, kind: 'root', label: '?' }])),
          choices: c.choices.map(x => ({ id: String(x), label: toneName(x) })), answer: String(c.semi), shown: [{ s: c.si, f: c.f, label: toneName(c.semi) }, { s: c.near.s, f: c.near.f, kind: 'tone', label: 'R' }],
          right: 'Yes, ' + longName(c.semi) + ' of ' + c.sym + '.', wrong: () => 'It is ' + longName(c.semi) + ' of ' + c.sym + ', the note ' + names()[(c.root + c.semi) % 12] + '.' });
      } });
  }
});

tool('nearby', {
  tab: 'skills', skill: 'nearby', title: 'Chord tones nearby', eyebrow: 'Hands · land on the chord',
  desc: 'A chord and five frets: find its 3rd, 5th or 7th there, without moving your hand. Tap it or play it, then do it in time.',
  render(body, ctx) {
    let last = null, left = [];
    return NeckDrill(body, ctx, { key: 'nearby', micLabel: 'Answer by playing', micHint: 'Play the note inside the lit frets.',
      read: P(['When the chord changes, the note you want is nearly always under your hand already. This finds it without a jump.', 'See the root first, then the tone by its shape from there: the 3rd, then the 5th, then the 7th of one chord before the next one.', 'A 3rd or 7th on beat 1 tells a listener which chord you mean. The 5th only agrees with it.']),
      ask: () => {
        // the chord's other tones first, then a new chord
        const pool = E.unlocked('nearby'); let item = null, keep = null;
        if (left.length && last) { item = pool.find(x => x.id === left[0]); keep = last; left = left.slice(1); }
        if (!item) { item = pickFor('nearby', ctx); keep = null; const type = item.id.split(':')[0]; left = pool.filter(x => x.id.startsWith(type + ':') && x.id !== item.id).map(x => x.id); }
        const c = last = nearbyCard(item.id, E.STRINGS, Math.random, keep), full = longName(c.semi) + ' of ' + c.sym, label = toneName(c.semi), help = !known('nearby', item.id);
        const where = c.lo ? 'Frets ' + c.lo + ' to ' + c.hi : 'Open strings to fret ' + c.hi, roots = c.roots.map(x => Object.assign({ kind: 'tone', label: 'R' }, x));
        return { prompt: c.sym + ': find ' + longName(c.semi), sub: where + (help ? ', with its roots shown.' : '. Find the root yourself.'), stay: 'Stay inside the lit frets.', paint: fb => { fb.highlightFrets(c.lo, c.hi); if (help) fb.mark(roots); },
          shown: c.places.map(x => Object.assign({ label }, x)).concat(roots), right: 'Yes, ' + full + ': ' + names()[(c.root + c.semi) % 12] + '.',
          wrong: x => (x.got !== undefined ? (Object.values(NEAR_CHORDS[c.type].tones).includes(x.got) ? 'That is ' + longName(x.got) + '. ' : 'That note isn’t in the chord. ') : '') + full[0].toUpperCase() + full.slice(1) + ' is ' + names()[(c.root + c.semi) % 12] + '.',
          take: (s, f, midi, heard) => {
            if (heard) { const at = E.STRINGS.map((st, i) => ({ s: i, f: midi - st.midi })).find(x => x.f >= c.lo && x.f <= c.hi); if (!at) return null; s = at.s; f = at.f; }
            if (f < c.lo || f > c.hi) return null;
            const got = (((E.STRINGS[s].midi + f - c.root) % 12) + 12) % 12; return { ok: got === c.semi, got, s, f, label: toneName(got) };
          },
          record: (ok, was, rt) => E.record('nearby', item.id, ok, { rt }) };
      } });
  }
});
