/* World Woodshed — Changes by ear: a small band plays four or five bars and you name the chord of each one. The page
   (BarsQuiz) is also the Progressions trainer's (src/tools/ear.js), which asks for plain major-key triads. What is
   asked comes from src/content/changes.js. And Bass and inversions: which note of the chord is at the bottom. */
import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { Band } from '../band.js';
import { parseChord, prettySym } from '../theory.js';
import { h, tool, pickFor, Quiz, covered } from '../ui/core.js';
import { stage } from '../ui/layout.js';
import { KINDS, changeItems, changeCard, symOf, keyLabel, bluesPlace, PLACES, INVERSIONS, inversionCard } from '../content/changes.js';
import './changes.css';

const ALL = { drums: true, bass: true, comp: true };
/* next() gives a question: { kind, seq, ask, choices, key, groove, bpm, sub, after }. record(i, right, said) is called for
   each bar asked. side: cards beside it. Returns the page's cleanup, with .next to ask again. */
export function BarsQuiz(body, ctx, { next, record, read, side }) {
  let q = null, said = [], at = 0, done = false, band = null, only = false, right = 0, asked = 0, alive = true, timer = null;
  const card = h('div', { class: 'card stack' }), prompt = h('div', { class: 'prompt', 'aria-live': 'polite' }), sub = h('p', { class: 'small muted' }), tally = h('span', { class: 'small muted' });
  const strip = h('div', { class: 'cg-bars', role: 'group', 'aria-label': 'The bars' }), row = h('div', { class: 'ans-row num' }), fb = h('div', { class: 'feedback', hidden: true, role: 'status' });
  const playBtn = h('button', { class: 'btn primary', onclick: () => (band ? stop() : play()) }, '▶ Hear it'), goBtn = h('button', { class: 'btn brass', onclick: () => (done ? ask() : check()) }, 'Check');
  const bassBtn = h('button', { class: 'btn small ghost', 'aria-pressed': 'false', onclick: () => { only = !only; bassBtn.setAttribute('aria-pressed', String(only)); if (band) band.set({ parts: parts() }); else play(); } }, 'Only the bass');
  const parts = () => (only ? { bass: true } : ALL), sym = n => symOf(q.kind, n, q.key), chord = n => parseChord(sym(n)), job = n => KINDS[q.kind].chords[n].job;
  card.append(h('div', { class: 'spread cq-head' }, h('div', {}, prompt, sub), h('div', { class: 'row' }, tally, bassBtn)), strip, row, fb);
  body.append(stage({ play: card, read, side }));
  ctx.dock({ play: playBtn, extra: [goBtn], focus: card });

  function stop() { clearTimeout(timer); if (band) band.stop(); band = null; ctx.setActive(false); playBtn.textContent = '▶ Hear it'; paint(-1); }
  /* the bars twice round, after a bar of clicks */
  function play() {
    stop(); A.ensure(); A.fresh();
    const mine = band = Band({ bars: q.seq.map(n => [chord(n)]), groove: D.GROOVES[q.groove], grooveId: q.groove, bpm: () => q.bpm, parts: parts(), comp: 'piano', feel: 'two', countIn: true, onCount: () => {},
      onBeat: ({ bar, beat, chorus }) => { if (band !== mine) return; if (chorus > 1) { stop(); return; } if (beat === 0) paint(bar); } });
    band.start(); ctx.setActive(true); playBtn.textContent = '■ Stop';
  }
  const paint = now => [...strip.children].forEach((b, i) => b.classList.toggle('now', i === now));
  function draw() {
    strip.replaceChildren(...q.seq.map((n, i) => {
      const asks = q.ask.includes(i), mine = said[i], ok = mine === n;
      return h('button', { class: 'cg-bar' + (!done && i === at ? ' at' : '') + (done && asks ? (ok ? ' good' : ' bad') : ''), type: 'button', disabled: !asks || done ? true : null, 'aria-label': 'Bar ' + (i + 1) + ': ' + (asks && !done ? mine || 'empty' : n), onclick: () => { at = i; draw(); } },
        h('b', { text: !asks || done ? n : mine || '?' }), h('small', { text: done || !asks ? prettySym(sym(n)) : 'bar ' + (i + 1) }), done && asks && !ok ? h('s', { text: mine || '' }) : null);
    }));
    row.hidden = done;
    row.replaceChildren(...q.choices.map(c => h('button', { class: 'choice', type: 'button', onclick: () => put(c) }, h('b', { text: c }))));
    goBtn.textContent = done ? 'Next →' : 'Check'; goBtn.disabled = !done && q.ask.some(i => !said[i]);
    bassBtn.hidden = done;
  }
  function put(c) { if (done) return; said[at] = c; const free = q.ask.find(i => i > at && !said[i]) || q.ask.find(i => !said[i]); if (free) at = free; draw(); }
  /* home, then one chord or the other: what you mixed up, side by side */
  function compare(a, b) {
    stop(); A.ensure(); A.fresh(); const t = A.now() + 0.05, home = KINDS[q.kind].home;
    const v = n => { const c = chord(n), r = 40 + ((c.root - 4 + 12) % 12); return [r].concat(c.iv.map(x => { let m = 52 + ((c.root + x - 4) % 12 + 12) % 12; if (m > 64) m -= 12; return m; }).sort((x, y) => x - y)); };
    [home, a, home, b].forEach((n, i) => A.strum(v(n), t + i * 0.95 + (i > 1 ? 0.5 : 0), 0.65, 0.02, 0.9));
  }
  function check() {
    if (q.ask.some(i => !said[i])) return;
    done = true; stop();
    const wrong = q.ask.filter(i => said[i] !== q.seq[i]);
    // a chord that comes more than once counts once, as right only if every time was
    new Map(q.ask.map(i => [q.seq[i], 0])).forEach((_, n) => { const at2 = q.ask.filter(i => q.seq[i] === n), miss = at2.find(i => said[i] !== n); record(n, miss === undefined, miss === undefined ? undefined : said[miss], q); });
    asked++; if (!wrong.length) right++; ctx.tick(1); tally.textContent = right + ' of ' + asked + ' right'; draw();
    fb.hidden = false; fb.className = 'feedback ' + (wrong.length ? 'no' : 'ok');
    const w = wrong[0], first = w === undefined ? q.ask.map(i => q.seq[i]).find(n => n !== KINDS[q.kind].home) : null;
    fb.replaceChildren(h('b', { text: !wrong.length ? 'Every bar right.' : q.ask.length - wrong.length + ' of ' + q.ask.length + ' right.' }),
      h('span', { text: w === undefined ? first + ': ' + job(first) + '.' : 'Bar ' + (w + 1) + ' was ' + q.seq[w] + ' (' + prettySym(sym(q.seq[w])) + '): ' + job(q.seq[w]) + '. You said ' + said[w] + ' (' + prettySym(sym(said[w])) + '): ' + job(said[w]) + '.' }), q.after ? h('span', { class: 'small', text: q.after }) : '');
    if (w !== undefined) fb.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => compare(q.seq[w], said[w]) }, 'Hear ' + q.seq[w] + ', then ' + said[w])));
    goBtn.focus({ preventScroll: true });
  }
  function ask() {
    const first = !q; stop(); q = next(); said = []; done = false; at = q.ask[0]; fb.hidden = true;
    prompt.textContent = 'Name each chord'; sub.textContent = q.sub; draw();
    timer = setTimeout(() => { if (alive) play(); }, first ? 250 : 120);
  }
  const onKey = e => {
    if (covered() || e.ctrlKey || e.metaKey || e.altKey || (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
    const n = parseInt(e.key, 10); if (!done && n >= 1 && n <= q.choices.length) put(q.choices[n - 1]);
    if (!done && e.key === 'Backspace') { e.preventDefault(); const l = q.ask.filter(i => said[i]).pop(); if (l) { delete said[l]; at = l; draw(); } }
  };
  document.addEventListener('keydown', onKey); ask();
  const end = () => { alive = false; stop(); document.removeEventListener('keydown', onKey); };
  end.next = ask; return end;
}
export const BARS_READ = ['Follow the bass first. It nearly always has the root on beat 1, and where it lands tells you which chord it is before you hear what kind.', 'Then ask how each chord feels against home: rested, leaning away, or pulling back. That feeling is the same in every key.', 'Only the bass leaves out the band, for when you are lost. Sing the bass line back before you answer.'].map(t => h('p', { class: 'small', text: t }));

tool('changes', {
  quiet: true, tab: 'skills', skill: 'changes', title: 'Changes by ear', eyebrow: 'Ear · harmony with a band',
  desc: 'A band plays a few bars and you name each chord: minor keys, sevenths, the blues, and ii–V–I with its relatives.',
  render(body, ctx) {
    const side = h('div', { class: 'card stack mn-aside', 'data-name': 'What it plays' });
    const kind = () => (KINDS[(E.state.settings.changes || {}).kind] && (E.state.settings.changes || {}).kind !== 'major' ? E.state.settings.changes.kind : 'all');
    let run = null;
    const drawSide = () => side.replaceChildren(h('h3', { text: 'What it plays' }),
      h('div', { class: 'chips' }, [['all', 'As you’re ready']].concat(Object.entries(KINDS).filter(([k]) => k !== 'major').map(([k, v]) => [k, v.name])).map(([k, t]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(kind() === k), onclick: () => { E.setSetting('changes', { kind: k }); drawSide(); if (run) run.next(); } }, t))),
      h('p', { class: 'small', text: kind() === 'all' ? 'Mixed from what is open, what you miss first. ' + E.levelProgress('changes').text + '.' : 'Only ' + KINDS[kind()].name.toLowerCase() + ', new chords one at a time.' }));
    drawSide();
    run = BarsQuiz(body, ctx, { side, read: BARS_READ,
      next: () => {
        const open = ctx.params.test ? 5 : E.unlockedTier('changes'), k = kind(), all = changeItems();
        let pool = all.filter(x => (k === 'all' ? x.tier <= open : x.id.startsWith(k + ':')));
        // one kind picked before its level opens: its first chords, then the next ones as you get them right
        if (k !== 'all') { const lv = [...new Set(pool.map(x => x.tier))].sort(); let top = Math.max(open, lv[0]); for (const t of lv) if (t > top && pool.filter(x => x.tier <= top).every(x => ((E.state.skills.changes || { items: {} }).items[x.id] || {}).ema >= 0.6)) top = t; pool = pool.filter(x => x.tier <= top); }
        const item = (ctx.params.contrast && pickFor('changes', ctx)) || E.pick('changes', pool), q = changeCard(item.id, Math.max(open, item.tier || 1));
        q.sub = 'Key of ' + keyLabel(q.kind, q.key) + '. The first bar is ' + KINDS[q.kind].home + '.';
        q.after = q.kind === 'blues' ? 'You meet these four in ' + bluesPlace(q.prog) + ' of a twelve-bar blues.' : '';
        return q;
      },
      record: (n, ok, was, q) => { if (n !== KINDS[q.kind].home) { E.record('changes', q.kind + ':' + n, ok, { confused: was && was !== KINDS[q.kind].home ? q.kind + ':' + was : undefined }); drawSide(); } } });
    return run;
  }
});

tool('inversions', {
  quiet: true, tab: 'skills', skill: 'inversions', title: 'Bass and inversions', eyebrow: 'Ear · what is at the bottom',
  desc: 'Hear a chord and say which of its notes is in the bass: the root, 3rd, 5th or 7th.',
  render(body, ctx) {
    const box = h('div');
    const end = Quiz(box, ctx, () => {
      const item = pickFor('inversions', ctx), q = inversionCard(item.id), names = D.NOTE_NAMES, say = i => names[(q.root + INVERSIONS.find(x => x.id === q.it.q + ':' + i).semi) % 12];
      const strum = (m, t = 0) => A.strum(m, A.now() + 0.05 + t, 0.75, 0.02, 1.9), withBass = i => [((q.root + INVERSIONS.find(x => x.id === q.it.q + ':' + i).semi - 4 + 24) % 12) + 40].concat(q.home.slice(1));
      return {
        prompt: 'Which note is in the bass?', sub: 'A ' + q.name + ' chord.', play: () => strum(q.midis), replayLabel: 'Hear it',
        choices: PLACES.slice(0, q.n).map((p, i) => ({ id: String(i), label: p })), answer: String(q.it.at), autoDelay: 2000,
        extraButtons: [{ label: 'The chord, then its bass', onclick: () => { strum(q.midis); A.note(q.midis[0], A.now() + 1.6, 0.9, 1.4); } }, { label: 'The same with its root below', onclick: () => strum(q.home) }],
        compare: i => strum(withBass(+i)),
        onResult: (ok, i, rt) => E.record('inversions', item.id, ok, { confused: q.it.q + ':' + i, rt }),
        explain: () => q.it.at ? 'It was ' + names[q.root] + ' ' + q.name + ' over ' + say(q.it.at) + ', written with a slash: the chord, then ' + '/' + say(q.it.at) + '. ' + ['', 'With the 3rd below it leans forward and wants to move.', 'With the 5th below it hangs, as if it isn’t finished.', 'With the 7th below it wants to step down.'][q.it.at] : names[q.root] + ' ' + q.name + ' with its own root below: it sits still.'
      };
    });
    body.append(stage({ play: box, read: ['Hum the lowest note, then hum the note that feels like home for the chord. If they are the same, it is the root.', 'If not, sing down from your bass note to that home, or up to it: a 3rd below, a 5th below or a step above.', 'Hearing the bass by itself is how you catch slash chords and walking bass lines on a record.'].map(t => h('p', { class: 'small', text: t })) }));
    return end;
  }
});
