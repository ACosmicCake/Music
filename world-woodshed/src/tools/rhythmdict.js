/* World Woodshed — Rhythm dictation: the app plays a bar, you tap it onto a grid, and see it as notation while you do. Two
   tries: the first check says which beats are right, the second shows the answer. Figures come from
   src/content/rhythmdict.js and go into the skill rhythmDict, so the ones you miss come back in new bars. */
import A from '../audio.js';
import E from '../engine.js';
import { h, tool, covered } from '../ui/core.js';
import { openThing } from '../ui/things.js';
import { stage } from '../ui/layout.js';
import { tempoText } from '../ui/dock.js';
import { renderStaff } from '../notation.js';
import { RD_LEVELS, rhythmCard, checkRhythm, rhythmHints, rhythmBars, maskOf, cellText } from '../content/rhythmdict.js';
import './rhythmdict.css';

const opts = () => Object.assign({ level: 0, bars: 1, bpm: 72 }, E.state.settings.rhythmDict || {}), save = v => E.setSetting('rhythmDict', Object.assign(opts(), v));
const dots = c => c.replace(/x/g, '●').replace(/\./g, '·');
const COUNT = { 4: ['', 'e', '&', 'a'], 3: ['', 'ki', 'da'] };

tool('rhythmdict', {
  tab: 'skills', skill: 'rhythmDict', title: 'Rhythm dictation', eyebrow: 'Rhythm · hear it, write it',
  desc: 'Hear a bar and write it down by tapping it onto a grid. From quarters to clave, a figure at a time.',
  render(body, ctx) {
    let q = null, mine = [], tries = 0, done = false, used = 0, right = 0, asked = 0, t0 = 0, playing = null;
    const card = h('div', { class: 'card stack cq-card rd-card' }), prompt = h('div', { class: 'prompt', 'aria-live': 'polite' }), tally = h('span', { class: 'small muted' }), hintBtn = h('button', { class: 'btn small ghost', onclick: hint });
    const grid = h('div', { class: 'rd-grid', role: 'group', 'aria-label': 'The grid: tap where you hear a note' }), staff = h('div', { class: 'cq-staff' }), hints = h('div', { class: 'cq-hints small', 'aria-live': 'polite' }), fb = h('div', { class: 'feedback', hidden: true, role: 'status' });
    const mineBtn = h('button', { class: 'btn small ghost mn-act', onclick: () => play(mine.join(''), mineBtn) }, '▶ Hear what I wrote'), clearBtn = h('button', { class: 'btn small ghost mn-act', onclick: () => { mine = mine.map(() => '.'); draw(); } }, 'Clear');
    const hearBtn = h('button', { class: 'btn primary', onclick: () => play(maskOf(q), hearBtn) }, '▶ Hear it'), goBtn = h('button', { class: 'btn brass', onclick: () => (done ? next() : check()) }), bpmLbl = h('div', { class: 'big-number mono' });
    const setup = h('div', { class: 'card stack mn-aside', 'data-name': 'Level' });
    card.append(h('div', { class: 'spread cq-head' }, prompt, h('div', { class: 'row' }, tally, hintBtn)), grid, staff, hints, fb, h('div', { class: 'row' }, mineBtn, clearBtn));
    body.append(stage({ play: card, read: [h('p', { class: 'small', text: 'Listen first without touching the grid, and sing the bar back. Then find the notes that fall right on a beat, and only after that the ones between.' }), h('p', { class: 'small', text: 'The click is on the beats, and the bar comes twice after four clicks to count you in. Hear it as often as you like. A slower tempo is not cheating: it is how you learn to hear it fast.' }), h('p', { class: 'small', text: 'The staff under the grid shows what you have written so far, as a score would.' })], side: setup }));
    ctx.dock({ play: hearBtn, extra: [goBtn], tempo: { label: bpmLbl, unit: '', nudge: d => { save({ bpm: Math.max(40, Math.min(140, opts().bpm + d)) }); tempoText(bpmLbl, opts().bpm); } }, focus: card });
    tempoText(bpmLbl, opts().bpm);

    function stopPlay() { if (!playing) return; const f = playing; playing = null; A.fresh(); f(); }
    /* four clicks, then the bar twice (what you wrote: once), a note against the click, the beat lit as it goes by */
    function play(mask, btn) {
      const again = playing && btn.textContent[0] === '■'; stopPlay(); if (again) return;
      A.ensure(); A.fresh();
      const bd = 60 / opts().bpm, times = btn === hearBtn ? 2 : 1, start = A.now() + 0.12, text = btn.textContent, lit = b => grid.querySelectorAll('.rd-beat').forEach((x, i) => x.classList.toggle('now', i === b));
      for (let b = 0; b < 4 + times * q.beats; b++) {
        const first = b < 4 ? b === 0 : (b - 4) % 4 === 0; A.hit(first ? 'clickHi' : 'click', start + b * bd, b < 4 ? 0.8 : 0.5);
        if (b >= 4) A.later(() => lit((b - 4) % q.beats), (start - A.now() + A.latency() + b * bd) * 1000);
      }
      for (let k = 0; k < times; k++) [...mask].forEach((c, i) => { if (c === 'x') A.note(64, start + (4 + k * q.beats + i / q.per) * bd, 0.9, Math.min(0.3, bd / q.per * 1.2)); });
      const over = () => { if (playing === over) playing = null; btn.textContent = text; lit(-1); };
      btn.textContent = '■ Stop'; playing = over; A.later(over, (start - A.now() + A.latency() + (4 + times * q.beats) * bd) * 1000 + 150, over);
    }
    function draw(res) {
      const want = maskOf(q), show = done;
      grid.replaceChildren(...Array.from({ length: q.beats }, (_, b) => h('div', { class: 'rd-beat' + (res ? (res.beats[b] ? ' good' : ' bad') : ''), 'data-b': b }, Array.from({ length: q.per }, (_, s) => {
        const i = b * q.per + s, on = mine[i] === 'x', name = 'Beat ' + (b + 1) + (s ? ', ' + COUNT[q.per][s] : '');
        return h('button', { class: 'rd-cell' + (show && !on && want[i] === 'x' ? ' miss' : show && on && want[i] !== 'x' ? ' over' : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': name, disabled: done ? true : null, onclick: () => { mine[i] = on ? '.' : 'x'; draw(); const c = grid.querySelectorAll('.rd-cell')[i]; if (c) c.focus({ preventScroll: true }); } }, h('span', { text: s ? COUNT[q.per][s] : String(b % 4 + 1) }), h('i', { 'aria-hidden': 'true' }));
      }))));
      const cells = done ? q.cells : Array.from({ length: q.beats }, (_, b) => mine.slice(b * q.per, (b + 1) * q.per).join('')), comp = q.focus === null && q.per === 3;
      const w = Math.max(200, Math.min(staff.clientWidth || card.clientWidth - 32 || 320, 760)), st = renderStaff({ bars: rhythmBars(cells, q.per, comp), key: 'C', time: comp ? '12/8' : '4/4', width: w, barsPerLine: w < 480 ? 1 : 2, scale: w < 300 ? 0.72 : w < 480 ? 1 : 1.2, label: done ? 'The rhythm as written' : 'What you have written so far' });
      staff.replaceChildren(st.el);
      goBtn.textContent = done ? 'Next →' : 'Check'; mineBtn.hidden = clearBtn.hidden = !mine.includes('x') || done; paintHint();
    }
    const paintHint = () => { hintBtn.hidden = done || used >= 3; hintBtn.textContent = used ? 'Hint ' + (used + 1) : 'Hint'; };
    function hint() { if (done || used >= 3) return; hints.append(h('p', { text: rhythmHints(q)[used] })); used++; paintHint(); }
    function next() {
      stopPlay();
      const o = opts(), all = E.universe('rhythmDict'), open = E.unlockedTier('rhythmDict'), pool = all.filter(x => (o.level ? x.tier === o.level : x.tier <= open)), item = E.pick('rhythmDict', pool.length ? pool : all);
      q = rhythmCard(item.id, Math.random, o.bars); mine = Array(q.per * q.beats).fill('.'); tries = used = 0; done = false; t0 = performance.now();
      prompt.textContent = 'Write what you hear'; hints.replaceChildren(); fb.hidden = true; draw();
      if (asked) play(maskOf(q), hearBtn);
    }
    function check() {
      if (!mine.includes('x')) { prompt.textContent = 'Hear it, then tap where the notes fall'; return; }
      stopPlay(); const res = checkRhythm(q, mine.join('')); tries++;
      if (tries === 1) { asked++; if (res.ok) right++; E.record('rhythmDict', q.id, res.ok || (res.focus && res.right === q.beats - 1), { rt: performance.now() - t0, score: res.ok ? 1 - used * 0.12 : res.right / q.beats * 0.5 }); ctx.tick(1); tally.textContent = right + ' of ' + asked + ' right'; drawSetup(); }
      done = res.ok || tries > 1; if (done) prompt.textContent = 'Hear it again while you look'; draw(res); hints.replaceChildren(); fb.hidden = false; fb.className = 'feedback ' + (res.ok ? 'ok' : 'no');
      const wrong = res.beats.map((x, i) => (x ? 0 : i + 1)).filter(Boolean).join(', ').replace(/, (\d+)$/, ' and $1'), what = q.name ? q.name + ': ' + q.from + '.' : '';
      if (res.ok) fb.replaceChildren(h('b', { text: tries === 1 ? 'Correct.' : 'That’s it.' }), h('span', { text: what || 'Beat ' + (q.focus + 1) + ' is ' + dots(q.cells[q.focus]) + ', ' + cellText(q.cells[q.focus]) + '. Tap your foot and say it once more.' }));
      else if (!done) { fb.replaceChildren(h('b', { text: 'Not yet.' }), h('span', { text: 'Listen again to beat' + (/\d+ and|,/.test(wrong) ? 's ' : ' ') + wrong + ', then change your answer.' })); prompt.textContent = 'Once more'; } else fb.replaceChildren(h('b', { text: 'Here it is.' }), h('span', { text: (what ? what + ' ' : '') + 'Beat ' + (res.first.beat + 1) + ' was ' + dots(res.first.was) + (cellText(res.first.was) ? ', ' + cellText(res.first.was) : '') + '; you wrote ' + dots(res.first.had) + (cellText(res.first.had) ? ', ' + cellText(res.first.had) : '') + '.' }));
      if (done && q.atlas) fb.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => openThing('rhythm', q.atlas, { returnTab: 'skills' }) }, 'Play it in the Rhythm atlas')));
      if (done) goBtn.focus({ preventScroll: true });
    }
    function drawSetup() {
      const o = opts(), open = E.unlockedTier('rhythmDict'), now = o.level ? RD_LEVELS[o.level - 1] : null;
      const lv = (v, name) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(v === o.level), onclick: () => { save({ level: v }); drawSetup(); next(); } }, name);
      setup.replaceChildren(h('h3', { text: 'Level' }), h('div', { class: 'chips' }, lv(0, 'Everything open'), RD_LEVELS.map(l => lv(l.tier, l.tier + '. ' + l.name))),
        h('p', { class: 'small', text: now ? now.text + (now.tier > open ? ' Not open yet, but you can try it.' : '') : 'Levels 1 to ' + open + ' mixed, what you miss first. ' + (open < RD_LEVELS.length ? E.levelProgress('rhythmDict').text : 'Every level is open.') }),
        h('div', { class: 'seg' }, [1, 2].map(n => h('button', { type: 'button', 'aria-pressed': String(n === o.bars), onclick: () => { save({ bars: n }); drawSetup(); next(); } }, n === 1 ? 'One bar' : 'Two bars'))));
    }
    const onKey = e => {
      if (covered() || e.ctrlKey || e.metaKey || e.altKey || (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName))) return;
      if (e.key.toLowerCase() === 'h' && !done) { e.preventDefault(); hint(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const all = [...grid.querySelectorAll('.rd-cell')], i = all.indexOf(document.activeElement); e.preventDefault(); const c = all[i < 0 ? 0 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]; if (c) c.focus({ preventScroll: true }); }
    };
    document.addEventListener('keydown', onKey);
    drawSetup(); next(); requestAnimationFrame(() => { if (q && !done) draw(); });
    return () => { stopPlay(); document.removeEventListener('keydown', onKey); };
  }
});
