import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { h, rand, choice, shuffle, noteName, toast, TOOLS, tool, pickFor, Quiz, Fretboard, positionsOfPc, openTool, isMini } from '../ui/core.js';
import { pick } from '../ui/lines.js';
import { Drone, onKeep } from '../ui/keep.js';
import Mic from '../listen.js';
import { MicToggle } from '../ui/mic.js';
import { guitarMidis } from '../voicings.js';
import { BarsQuiz, BARS_READ } from './changes.js';
import { KINDS, keyLabel, scalePhrase, heardInterval } from '../content/changes.js';

/* An item you know: tried at least four times and mostly right. What helps at first (a chord spelled out, a scale in
   order) goes away for that item only. */
const known = (skill, id) => { const it = ((E.state.skills[skill] || {}).items || {})[id]; return !!it && it.n >= 4 && it.ema >= 0.8; };
const seg = (name, list, cur, on) => { const el = h('div', { class: 'seg', role: 'group', 'aria-label': name }, list.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === cur()), onclick: () => { on(v); [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === cur()))); } }, t))); return el; };
const optCard = (name, ...kids) => h('div', { class: 'card stack mn-aside', 'data-name': name }, h('h3', { text: name }), kids);

/* ======================================================
   EAR TOOLS
   ====================================================== */
tool('intervals', {
  quiet: true, tab: 'ear', skill: 'intervals', title: 'Intervals', eyebrow: 'Ear · anchor songs',
  desc: 'Hear two notes and name the distance. Anchor songs help at first, then fade as you get it right.',
  render(body, ctx) {
    const anchorsBtn = h('button', { class: 'btn small ghost mn-act' }, 'Edit my anchor songs');
    const editor = h('div', { class: 'card', hidden: true });
    anchorsBtn.onclick = () => { editor.hidden = !editor.hidden; if (!editor.hidden) buildEditor(); };
    function buildEditor() {
      editor.innerHTML = '';
      editor.append(h('h3', { text: 'Your anchor songs' }), h('p', { class: 'small muted', text: 'Use songs you already know well. Your versions replace the defaults.' }));
      D.INTERVALS.forEach(iv => {
        ['up', 'down'].forEach(dir => {
          const id = 'anc-' + iv.id + '-' + dir;
          const inp = h('input', { type: 'text', id, value: E.anchor(iv.id, dir) || '', placeholder: dir === 'up' ? 'Song that starts going up' : 'Song that starts going down' });
          inp.addEventListener('change', () => E.setAnchor(iv.id, dir, inp.value.trim()));
          editor.append(h('label', { class: 'stack small', for: id }, h('span', { text: iv.name + (dir === 'up' ? ' ↑' : ' ↓') }), inp));
        });
      });
    }
    const gameBtn = TOOLS.tower && !ctx.block ? h('button', { class: 'btn small ghost mn-act', onclick: () => openTool('tower', { returnTab: 'skills' }) }, '🎮 Play as a game') : '';
    /* answered by playing or singing it back: two notes, in any octave, and the distance between them is the answer */
    let cur = null, first = null, micOff = null, quiz = null;
    const heardEl = h('p', { class: 'small muted', 'aria-live': 'polite' });
    const hush = secs => Mic.muteUntil(A.now() + secs + Mic.latencyMs() / 1000);
    const onNote = ev => {
      if (!cur || quiz.answered()) return;
      const name = m => D.NOTE_NAMES[((Math.round(m) % 12) + 12) % 12];
      if (first === null) { first = ev.midi; heardEl.textContent = 'Heard ' + name(first) + '. Now the other note.'; return; }
      if (Math.abs(ev.midi - first) < 0.6) return; // the same note again
      const d = heardInterval(first, ev.midi, cur.dir), iv = D.INTERVALS.find(x => x.semi === d);
      heardEl.textContent = 'Heard ' + name(first) + ', then ' + name(ev.midi) + (iv ? '.' : cur.dir === 'up' ? '. This one goes up: try again.' : cur.dir === 'down' ? '. This one goes down: try again.' : '. Try again.');
      first = null; if (iv) quiz.answer(iv.id);
    };
    const mic = MicToggle({ label: 'Answer by playing or singing', onLabel: 'Listening: play or sing it back', hint: 'After it stops, play or sing the two notes in the same order. Start on any note you like.', onOn: () => { micOff = Mic.on('note', onNote); }, onOff: () => { if (micOff) micOff(); micOff = null; heardEl.textContent = ''; } });
    const quizBox = h('div'); body.append(quizBox, heardEl, isMini() ? '' : mic.el, h('div', { class: 'row' }, anchorsBtn, gameBtn), editor);
    quiz = Quiz(quizBox, ctx, () => {
      const item = pickFor('intervals', ctx); first = null; heardEl.textContent = '';
      const [ivId, dir] = item.id.split(':');
      const iv = D.INTERVALS.find(i => i.id === ivId);
      const root = dir === 'down' ? rand(53, 62) : rand(48, 60);
      const pool = ctx.params.test ? E.universe('intervals') : E.unlocked('intervals');
      let ids = [...new Set(pool.filter(x => x.id.endsWith(':' + dir)).map(x => x.id.split(':')[0]))];
      if (ids.length < 4) ids = [...new Set(pool.map(x => x.id.split(':')[0]))];
      if (!ids.includes(ivId)) ids.push(ivId);
      if (ctx.params.contrast) ids = [...new Set(ctx.params.contrast.map(x => x.split(':')[0]).concat([ivId]))];
      const choices = D.INTERVALS.filter(i => ids.includes(i.id)).map(i => ({ id: i.id, label: i.id, sub: i.name }));
      cur = { dir };
      const playIv = semi => {
        const t = A.now() + 0.05; first = null; hush(dir === 'harm' ? 1.9 : 2.0);
        if (dir === 'up') { A.note(root, t, 0.8, 1.0); A.note(root + semi, t + 0.75, 0.8, 1.4); }
        else if (dir === 'down') { A.note(root + semi, t, 0.8, 1.0); A.note(root, t + 0.75, 0.8, 1.4); }
        else { A.note(root, t, 0.65, 1.8); A.note(root + semi, t, 0.65, 1.8); }
      };
      const anc = dir === 'harm' ? 'Sounds ' + iv.feel : E.anchor(ivId, dir);
      const mode = !ctx.params.test && anc ? 'button' : 'none';
      const anchorFor = id => { if (dir === 'harm') return D.INTERVALS.find(i => i.id === id).feel; return E.anchor(id, dir) || D.INTERVALS.find(i => i.id === id).feel; };
      return {
        eyebrow: dir === 'up' ? 'Ascending' : dir === 'down' ? 'Descending' : 'Played together',
        prompt: 'Which interval?', replayLabel: isMini() ? 'Again' : undefined,
        play: () => playIv(iv.semi), choices, answer: ivId,
        hint: { mode, text: (dir === 'harm' ? '' : 'Think: ') + anc },
        compare: id => playIv(D.INTERVALS.find(i => i.id === id).semi),
        onResult: (ok, id, rt) => E.record('intervals', item.id, ok, { confused: id + ':' + dir, rt }),
        explain: (ok, id) => {
          const lines = [h('span', { text: iv.name + ': ' + anchorFor(ivId) })];
          if (!ok) lines.push(h('span', { class: 'small', text: 'You chose ' + D.INTERVALS.find(i => i.id === id).name + ': ' + anchorFor(id) }));
          return h('div', { class: 'stack' }, lines);
        }
      };
    }, { mic });
    return () => { quiz(); mic.cleanup(); };
  }
});

function chordMidis(root, iv) { return iv.map(x => root + x); }
tool('chords', {
  quiet: true, tab: 'ear', skill: 'chords', title: 'Chord qualities', eyebrow: 'Ear · harmony',
  desc: 'Hear a chord and name its quality. New chords are spelled out first, then only strummed, then as you meet them on the guitar.',
  render(body, ctx) {
    const o = () => Object.assign({ how: 'auto', shape: 'auto' }, E.state.settings.chordEar || {}), save = v => { E.setSetting('chordEar', Object.assign(o(), v)); };
    const box = h('div'); body.append(box);
    const end = Quiz(box, ctx, () => {
      const item = pickFor('chords', ctx);
      const ch = D.CHORDS.find(c => c.id === item.id);
      const root = rand(45, 53);
      const pool = ctx.params.contrast || (ctx.params.test ? E.universe('chords') : E.unlocked('chords')).map(x => x.id);
      let opts = D.CHORDS.filter(c => pool.includes(c.id));
      if (opts.length > 8) opts = shuffle(opts.filter(c => c.id !== ch.id)).slice(0, 7).concat([ch]).sort((a, b) => D.CHORDS.indexOf(a) - D.CHORDS.indexOf(b));
      const st = o(), sure = known('chords', ch.id) && !ctx.params.test, turn = Math.floor(Math.random() * ch.iv.length);
      const spelled = st.how === 'notes' || (st.how === 'auto' && !sure), kind = st.shape === 'auto' ? (sure ? choice(['root', 'inv', 'guitar']) : 'root') : st.shape;
      // close together from the root, turned over with another note at the bottom, or the shape your hand would play
      const notesOf = c => {
        if (kind === 'guitar') return guitarMidis(root % 12, c.iv.map(x => x));
        const ms = chordMidis(root, c.iv);
        if (kind === 'inv') for (let i = 0; i < Math.min(turn, c.iv.length - 1); i++) ms.push(ms.shift() + 12);
        return ms;
      };
      const playCh = (c, slow = spelled) => {
        const t = A.now() + 0.05, ms = notesOf(c);
        if (slow) ms.forEach((m, i) => A.note(m, t + i * 0.16, 0.55, 0.9));
        A.strum(ms, slow ? t + ms.length * 0.16 + 0.35 : t, 0.8, 0.02, 1.8);
      };
      const formula = c => c.iv.map(x => ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♯5', '6', '♭7', '7', '8', '♭9', '9', '♯9'][x]).join(' ');
      return {
        prompt: 'Which chord quality?', sub: 'Root: ' + noteName(root),
        play: () => playCh(ch), choices: opts.map(c => ({ id: c.id, label: c.name })), answer: ch.id,
        extraButtons: spelled ? [] : [{ label: 'Note by note', onclick: () => playCh(ch, true) }],
        compare: id => playCh(D.CHORDS.find(c => c.id === id)),
        onResult: (ok, id, rt) => E.record('chords', ch.id, ok, { confused: id, rt }),
        explain: () => ch.name + ': ' + formula(ch) + (kind === 'inv' && turn ? '. Here its ' + formula(ch).split(' ')[Math.min(turn, ch.iv.length - 1)] + ' was at the bottom.' : '')
      };
    });
    body.append(optCard('How the chord is played', seg('Sound', [['auto', 'As I learn it'], ['notes', 'Notes, then strum'], ['strum', 'Strum only']], () => o().how, v => { save({ how: v }); end.next(); }),
      seg('Shape', [['auto', 'Mixed as I learn it'], ['root', 'Root at the bottom'], ['inv', 'Inversions'], ['guitar', 'Guitar shapes']], () => o().shape, v => { save({ shape: v }); end.next(); }),
      h('p', { class: 'small', text: 'A chord you are still learning is spelled out from its root. Once you know it, you only hear it strummed, turned over or as a shape on the neck, the way it comes in a song.' })));
    return end;
  }
});

function cadence(t, at, minor) {
  const k = minor ? 1 : 0, I = [t - 12, t - 5, t, t + 4 - k], IV = [t - 7, t - 3 - k, t, t + 5], V = [t - 5, t - 1, t + 2, t + 7];
  [I, IV, V, I].forEach((c, i) => A.strum(c, at + i * 0.6, 0.6, 0.02, 0.8));
  return at + 4 * 0.6;
}
const MINOR_JOB = { '♭3': 'It is what makes the key minor.', '♭6': 'It leans down onto 5.', '♭7': 'It sits a whole step under home, without pulling.', '7': 'Raised, as in V: it pulls up to home.', '6': 'Raised, the Dorian colour.' };
tool('degrees', {
  quiet: true, tab: 'ear', skill: 'degrees', title: 'Scale degrees', eyebrow: 'Ear · functional hearing',
  desc: 'A cadence sets the key, major or minor, then one note sounds. Name its degree. This is the core skill for playing by ear.',
  render(body, ctx) {
    const o = () => Object.assign({ key: 'auto', wide: 'auto' }, E.state.settings.degreeEar || {}), save = v => { E.setSetting('degreeEar', Object.assign(o(), v)); };
    // minor keys join once the major scale's first notes are known; a level's review asks for one of them
    const skillNow = () => { const want = ctx.params.key || o().key; if (ctx.params.test) return 'degrees'; return want === 'minor' ? 'degMinor' : want === 'major' ? 'degrees' : E.unlockedTier('degrees') >= 3 && Math.random() < 0.4 ? 'degMinor' : 'degrees'; };
    const quizBox = h('div'); body.append(quizBox);
    if (TOOLS.lighthouse && !ctx.block) body.append(h('div', { class: 'row mn-gone' }, h('button', { class: 'btn small ghost mn-act', onclick: () => openTool('lighthouse', { returnTab: 'skills' }) }, '🎮 Play as a game: Lighthouse Keeper')));
    const end = Quiz(quizBox, ctx, () => {
      const skill = skillNow(), minor = skill === 'degMinor', item = pickFor(skill, ctx);
      const dg = D.DEGREES.find(d => d.id === item.id);
      const wide = !ctx.params.test && (o().wide === 'on' || (o().wide === 'auto' && E.unlockedTier(skill) >= 2 && known(skill, item.id)));
      const t = wide ? rand(52, 59) : rand(55, 63), up = wide ? choice([-12, 0, 12].filter(x => t + dg.semi + x >= 43 && t + dg.semi + x <= 77)) : 0;
      const pool = ctx.params.contrast || (ctx.params.test ? E.universe(skill) : E.unlocked(skill)).map(x => x.id);
      const opts = D.DEGREES.filter(d => pool.includes(d.id)).sort((a, b) => a.semi - b.semi);
      const play = () => { const at = cadence(t, A.now() + 0.05, minor); A.note(t + dg.semi + up, at + 0.4, 0.85, 1.6); };
      return {
        prompt: 'Which degree?', sub: 'Key of ' + noteName(t) + (minor ? ' minor' : ' major') + (wide ? ', any octave' : ''),
        play, choices: opts.map(d => ({ id: d.id, label: d.id, sub: d.solf + ' · ' + d.sargam })), answer: dg.id,
        extraButtons: [{ label: 'Note only', onclick: () => A.note(t + dg.semi + up, A.now() + 0.05, 0.85, 1.5) }, { label: 'Tonic', onclick: () => A.note(t, A.now() + 0.05, 0.85, 1.5) }],
        compare: id => { const d2 = D.DEGREES.find(d => d.id === id); A.note(t, A.now() + 0.05, 0.7, 0.8); A.note(t + d2.semi, A.now() + 0.7, 0.85, 1.4); },
        onResult: (ok, id, rt) => E.record(skill, dg.id, ok, { confused: id, rt }),
        explain: () => 'Degree ' + dg.id + ' — ' + dg.solf + ' in solfège, ' + dg.sargam + ' in sargam. ' + (minor && MINOR_JOB[dg.id] ? MINOR_JOB[dg.id] + ' ' : '') + 'Sing it back from the tonic.'
      };
    });
    if (!ctx.params.test) body.append(optCard('Keys and octaves', seg('Keys', [['auto', 'As I learn it'], ['major', 'Major'], ['minor', 'Minor']], () => ctx.params.key || o().key, v => { delete ctx.params.key; save({ key: v }); end.next(); }),
      seg('Octaves', [['auto', 'As I learn it'], ['off', 'One octave'], ['on', 'Any octave']], () => o().wide, v => { save({ wide: v }); end.next(); }),
      h('p', { class: 'small', text: 'Minor keys join when level 3 in major is open. A degree you know can then come from any octave, because it feels the same wherever it is. Minor has levels of its own: ' + E.levelProgress('degMinor').text + '.' })));
    return end;
  }
});

tool('progressions', {
  quiet: true, tab: 'ear', skill: 'progressions', title: 'Progressions', eyebrow: 'Ear · harmony',
  desc: 'A band plays a four-bar loop that starts on I. Name the other three chords.',
  render(body, ctx) {
    return BarsQuiz(body, ctx, { read: BARS_READ, side: TOOLS.changes && !ctx.block ? h('div', { class: 'card stack mn-aside', 'data-name': 'Then' }, h('h3', { text: 'When these are easy' }), h('p', { class: 'small', text: 'Changes by ear goes on to minor keys, sevenths, the blues and ii–V–I.' }), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => openTool('changes', { returnTab: 'skills' }) }, 'Changes by ear →'))) : null,
      next: () => {
        const pool = (ctx.params.test ? E.universe('progressions') : E.unlocked('progressions')).map(x => x.id), nums = D.NUMERALS.filter(n => n.id === 'I' || pool.includes(n.id)), seq = ['I'];
        for (let i = 1; i < 4; i++) {
          const cand = nums.filter(n => n.id !== seq[i - 1]);
          // weight weak numerals
          const it = E.pick('progressions', E.universe('progressions').filter(x => cand.some(c => c.id === x.id)));
          seq.push(it && Math.random() < 0.6 ? it.id : choice(cand).id);
        }
        const K = KINDS.major, key = rand(0, 11);
        return { kind: 'major', seq, ask: [1, 2, 3], choices: nums.map(n => n.id), key, groove: choice(K.groove), bpm: K.bpm, sub: 'Key of ' + keyLabel('major', key) + '. The first bar is I.' };
      },
      record: (n, ok, was) => { if (n !== 'I') E.record('progressions', n, ok, { confused: was }); } });
  }
});

function playScale(tonic, steps, at, dur = 0.34) {
  const asc = steps.concat([12]);
  const notes = asc.concat(asc.slice(0, -1).reverse());
  notes.forEach((st, i) => A.note(tonic + st, at + i * dur, 0.7, 0.9));
  return at + notes.length * dur;
}
tool('scales', {
  quiet: true, tab: 'ear', skill: 'scales', title: 'World scales by ear', eyebrow: 'Ear · ragas, maqamat, modes',
  desc: 'A drone sets the tonic, then a scale or a phrase made from it. Name the scale. Quarter-tone maqamat appear at the top level.',
  render(body, ctx) {
    let drone = null;
    const stopDrone = () => { if (drone) { drone.stop(); drone = null; } };
    // a raga listed under its own name (same: the scale with its notes) stands for that scale here
    const regionFilter = (x, region) => { const r = D.REGIONS.find(rr => rr.id === region); return r && r.scales.some(id => id === x.id || (D.SCALES.find(s => s.id === id) || {}).same === x.id); };
    const cleanup = Quiz(body, ctx, () => {
      stopDrone();
      const item = pickFor('scales', ctx, regionFilter);
      const sc = D.SCALES.find(x => x.id === item.id);
      const tonic = rand(50, 57);
      let pool = (ctx.params.test ? E.universe('scales') : E.unlocked('scales')).map(x => x.id).filter(id => id !== sc.id);
      if (ctx.params.contrast) pool = ctx.params.contrast.filter(id => id !== sc.id);
      else if (pool.length < 3) pool = D.SCALES.filter(x => !x.same && x.tier <= sc.tier + 1 && x.id !== sc.id).map(x => x.id);
      const opts = shuffle(shuffle(pool).slice(0, 3).concat([sc.id])).map(id => D.SCALES.find(x => x.id === id));
      // up and down at first; once you know a scale, only a melody that uses all of it
      const phrase = scalePhrase(sc.steps), asPhrase = !ctx.params.test && known('scales', sc.id);
      const play = (scale = sc, tune = asPhrase) => {
        stopDrone(); A.stopAll();
        drone = A.Drone(tonic, 7, { under: true }); drone.start();
        let at = A.now() + 1.6;
        if (!tune) playScale(tonic + 12, scale.steps, at);
        else (scale === sc ? phrase : scalePhrase(scale.steps)).forEach(n => { A.note(tonic + 12 + n.st, at, 0.75, 0.34 * n.beats + 0.5); at += 0.34 * n.beats; });
      };
      return {
        prompt: 'Which scale is this?', sub: 'Tonic ' + noteName(tonic) + '. ' + (asPhrase ? 'A phrase this time. Listen for the notes that give the scale its colour.' : 'Listen for the small and large steps.'),
        play: () => play(sc), wide: true,
        extraButtons: [{ label: 'Up and down', onclick: () => play(sc, false) }, { label: 'A phrase', onclick: () => play(sc, true) }],
        choices: opts.map(x => ({ id: x.id, label: x.name, sub: x.aka })), answer: sc.id,
        compare: id => play(D.SCALES.find(x => x.id === id)), autoDelay: 2200,
        onResult: (ok, id, rt) => E.record('scales', sc.id, ok, { confused: id, rt }),
        explain: () => h('div', { class: 'stack' }, h('span', { text: sc.name + ' — ' + sc.aka }), h('span', { class: 'small', text: sc.region + '. ' + sc.note }))
      };
    });
    return () => { stopDrone(); cleanup(); };
  }
});

tool('drone', {
  tab: 'ear', skill: 'scales', title: 'Drone & scale explorer', eyebrow: 'Ear · improvise over a drone',
  desc: 'Pick a raga, maqam or mode and a tonic. Play it over a tanpura-style drone and see it on the fretboard.',
  render(body, ctx) {
    let scId = ctx.params.scale || 'lydian', tonicPc = ctx.params.tonic !== undefined ? ctx.params.tonic : Drone.tonic;
    ctx.setActive(false);
    const card = h('div', { class: 'card' }); body.append(card);
    const sel = h('select', { id: 'drone-scale', 'aria-label': 'Scale' });
    [1, 2, 3, 4, 5].forEach(t => {
      const g = h('optgroup', { label: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5: microtonal & rare'][t - 1] });
      D.SCALES.filter(x => x.tier === t).forEach(x => g.append(h('option', { value: x.id, selected: x.id === scId ? true : null, text: x.name })));
      sel.append(g);
    });
    const tonics = h('div', { class: 'chips keys' });
    const info = h('div', { class: 'stack' });
    const fb = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.02, 0.8, 1.4) });
    const droneBtn = h('button', { class: 'btn primary' }, 'Start drone');
    const playBtn = h('button', { class: 'btn' }, '▶ Play scale');
    // quarter-tone scales: hear the real intervals against the nearest piano (12-TET) notes
    const abBox = h('div', { class: 'callout abbox', hidden: true });
    const set = h('div', { class: 'stack mn-aside', 'data-name': 'Scale and home note' }, h('label', { class: 'stack', for: 'drone-scale' }, h('span', { class: 'eyebrow', text: 'Scale' }), sel), h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Tonic (Sa)' }), tonics));
    const picked = h('div', { class: 'mn-only' });
    card.append(set, picked, isMini() ? '' : h('div', { class: 'row' }, droneBtn, playBtn), info, fb.el, abBox,
      h('p', { class: 'small muted mn-aside', 'data-name': 'About the neck', text: 'Tap the fretboard to hear a note. Dashed circles are quarter-tone notes: bend the fret below about halfway.' }));
    function tonicMidi() { return 48 + tonicPc; }
    function refresh() {
      const sc = D.SCALES.find(x => x.id === scId);
      tonics.innerHTML = '';
      D.NOTE_NAMES.forEach((n, i) => tonics.append(h('button', { class: 'chip', 'aria-pressed': i === tonicPc ? 'true' : 'false', onclick: () => { tonicPc = i; refresh(); if (Drone.on) Drone.start(i); } }, n)));
      info.innerHTML = '';
      picked.replaceChildren(pick(D.NOTE_NAMES[tonicPc] + ' ' + sc.name, set, 'Scale and home note'));
      info.append(...[h('h2', { class: 'mn-gone', text: sc.name }), h('p', { class: 'small mn-gone', text: sc.aka }), h('p', { class: 'small muted mn-aside', 'data-name': 'About this scale', text: sc.region + '. ' + sc.note })]);
      const names = sc.steps.map(st => { const whole = Number.isInteger(st); return whole ? D.NOTE_NAMES[(tonicPc + st) % 12] : D.NOTE_NAMES[(tonicPc + Math.ceil(st)) % 12] + ' ¼♭'; });
      info.append(h('p', { class: 'mono small', text: names.join('  ') }));
      const marks = [];
      sc.steps.forEach(st => {
        const whole = Number.isInteger(st);
        const p = (tonicPc + Math.round(whole ? st : Math.ceil(st))) % 12;
        positionsOfPc([p]).forEach(m => marks.push(Object.assign(m, { kind: st === 0 ? 'root' : whole ? 'tone' : 'quarter', label: whole ? D.NOTE_NAMES[p] : '¼' })));
      });
      fb.mark(marks);
      const micro = sc.steps.some(st => !Number.isInteger(st));
      abBox.hidden = !micro; abBox.innerHTML = '';
      if (micro) {
        const tempered = sc.steps.map(Math.ceil);
        const at = (steps, when) => playScale(tonicMidi() + 12, steps, when || A.now() + 0.1);
        const go = fn => () => { A.ensure(); A.fresh(); fn(); };
        abBox.append(h('b', { text: 'Real quarter tones vs. the piano' }),
          h('p', { class: 'small', text: 'The ¼ notes sit between two frets. Hear the scale as it is sung and played on the oud or ney, then rounded to the nearest piano note, and listen for how the neutral steps lose their colour.' }),
          h('div', { class: 'row' },
            h('button', { class: 'btn small', onclick: go(() => at(sc.steps)) }, '▶ Real'),
            h('button', { class: 'btn small', onclick: go(() => at(tempered)) }, '▶ Rounded (12-TET)'),
            h('button', { class: 'btn small brass', onclick: go(() => { at(tempered, at(sc.steps) + 0.6); toast('Real first, then rounded'); }) }, '▶ Compare')));
      }
    }
    // the same drone as on the stand (src/ui/keep.js): it goes on when you leave this page, until you stop it
    const paint = () => { droneBtn.textContent = Drone.on ? 'Stop drone' : 'Start drone'; ctx.setActive(Drone.on); };
    droneBtn.onclick = () => Drone.toggle(tonicPc);
    if (isMini()) ctx.dock({ play: droneBtn, extra: [playBtn], focus: fb.el });
    if (Drone.on && Drone.tonic !== tonicPc) Drone.start(tonicPc);
    const off = onKeep(paint); paint();
    playBtn.onclick = () => { A.ensure(); A.fresh(); playScale(tonicMidi() + 12, D.SCALES.find(x => x.id === scId).steps, A.now() + 0.1); };
    sel.onchange = () => { scId = sel.value; refresh(); };
    refresh();
    return off;
  }
});
