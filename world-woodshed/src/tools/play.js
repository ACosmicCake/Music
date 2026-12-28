import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { guitarMidis, voicing } from '../voicings.js';
import { ChordEar } from '../chordid.js';
import { isChord, parseSym } from '../chordsym.js';
import { chordBox } from '../ui/chordbox.js';
import { h, rand, choice, shuffle, pc, noteName, toast, bar, regionName, TOOLS, tool, openTool, pickFor, Quiz, Fretboard, positionsOfPc, hooks, tapButton, go, isMini } from '../ui/core.js';
import { tempoText } from '../ui/dock.js';
import { keptBpm, keepBpmOf } from '../ui/kepttempo.js';
import { withStar } from '../ui/favs.js';
import { TapPad } from './rhythm.js';
import { parseChord, flatName, prettySym } from '../theory.js';
import TN from '../mytunes.js';
import { Band } from '../band.js';
import { techniquePage } from './learn.js';
import Mic from '../listen.js';
import { MicToggle, TimingMeter } from '../ui/mic.js';
import { loadTuneNotes, drawWhenLoaded } from '../content/lazy.js';
import { chartNumerals, keyName, prettyNumeral } from '../harmony.js';
import { SoloTips } from '../ui/solo.js';
import { PLAYERS } from '../taste.js';
import { renderStaff } from '../notation.js';
import { guessKey, cleanDraft } from '../notate.js';
import { parseMel, cleanMelody, packNotes, shiftNotes, trimLead, staffKey, melodyBars, readMelodyFile, MELODY_FILE } from '../melody.js';
import { listEntries, getFile } from '../library.js';
import { stage, panes } from '../ui/layout.js';
import { Fold, Folds, openFold } from '../ui/folds.js';

/* ======================================================
   PLAY TOOLS
   ====================================================== */
const ROOT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/* the same chord k semitones higher */
function transposeChord(c, k) {
  if (!k) return c;
  return parseChord(ROOT_NAMES[(c.root + k) % 12] + c.sym.replace(/^[A-G][#b]?/, '')) || c;
}
tool('callresp', {
  quiet: true, tab: 'play', skill: 'callresp', title: 'Call & response', eyebrow: 'Play · ear to hands',
  desc: 'Hear a short phrase, then play it back on your guitar (the mic listens) or by tapping the fretboard. Any octave counts.',
  render(body, ctx) {
    const card = h('div', { class: 'card' }); body.append(card);
    let item, lick = [], played = [], done = false, tonic, sc, autoT = null;
    const prompt = h('div', { class: 'prompt' }), sub = h('p', { class: 'small muted cr-sub' });
    const slots = h('div', { class: 'row mono cr-slots' });
    const fbk = h('div', { class: 'feedback', hidden: true });
    const add = (si, f, heard) => {
      A.ensure();
      const m = E.STRINGS[si].midi + f;
      if (!heard) A.note(m, A.now() + 0.01, 0.8, 1.0);
      if (done) return;
      played.push({ m, si, f });
      fb.mark(played.map(p => ({ s: p.si, f: p.f, kind: 'tone', label: noteName(p.m) })));
      renderSlots();
      if (played.length === lick.length) check(false);
    };
    const fb = Fretboard({ onTap: (si, f) => add(si, f, false) });
    // Played on the guitar: place each heard note near the previous one on the neck
    let micOff = null;
    const placeNote = m => {
      const prev = played.length ? played[played.length - 1] : { si: 2, f: 5 };
      let best = null;
      E.STRINGS.forEach((st, si) => { const f = m - st.midi; if (f >= 0 && f <= 12) { const cost = Math.abs(f - prev.f) + Math.abs(si - prev.si) * 1.5; if (!best || cost < best.cost) best = { si, f, cost }; } });
      return best;
    };
    const mic = MicToggle({ label: 'Answer by playing', onLabel: 'Listening: play it back', hint: 'Play after the phrase ends. Any octave counts.',
      onOn: () => { micOff = Mic.on('note', ev => { const p = placeNote(Math.round(ev.midi)); if (p) add(p.si, p.f, true); }); },
      onOff: () => { if (micOff) micOff(); micOff = null; } });
    const playBtn = h('button', { class: 'btn primary' }, '▶ Play phrase');
    const undoBtn = h('button', { class: 'btn small' }, 'Undo');
    const giveBtn = h('button', { class: 'btn small ghost' }, 'Show answer');
    card.append(prompt, sub, isMini() ? '' : h('div', { class: 'row' }, playBtn, undoBtn, giveBtn), mic.el, slots, fb.el, fbk);
    if (isMini()) { giveBtn.classList.add('mn-act'); card.append(giveBtn); ctx.dock({ play: playBtn, extra: [undoBtn], mic }); playBtn.textContent = '▶ Phrase'; }
    function renderSlots() {
      slots.innerHTML = '';
      lick.forEach((m, i) => slots.append(h('span', { class: 'chip', text: played[i] ? noteName(played[i].m) : '·' })));
    }
    function playLick() {
      A.ensure(); A.fresh();
      const at = A.now() + 0.05;
      A.strum([tonic - 12, tonic - 5, tonic, tonic + (sc.steps.includes(3) && !sc.steps.includes(4) ? 3 : 4)], at, 0.4, 0.02, 0.9);
      lick.forEach((m, i) => A.note(m, at + 1.1 + i * 0.42, 0.85, 0.8));
      // don't mistake the app's own phrase for your answer
      Mic.muteUntil(at + 1.1 + lick.length * 0.42 + 0.6 + Mic.latencyMs() / 1000);
    }
    function gen() {
      item = pickFor('callresp', ctx);
      const li = D.LICK_ITEMS.find(x => x.id === item.id);
      sc = D.SCALES.find(x => x.id === li.scale);
      tonic = rand(52, 59);
      const poolN = [];
      [-12, 0, 12].forEach(o => sc.steps.forEach(st => { const m = tonic + o + st; if (m >= tonic - 5 && m <= tonic + 16) poolN.push(m); }));
      poolN.sort((a, b) => a - b);
      let idx = poolN.indexOf(choice([tonic, tonic + sc.steps[Math.min(2, sc.steps.length - 1)]]));
      if (idx < 0) idx = poolN.indexOf(tonic);
      lick = [poolN[idx]];
      for (let i = 1; i < li.len; i++) {
        const mv = choice([-2, -1, -1, 1, 1, 2, 1, -1, 3, -3]);
        idx = Math.max(0, Math.min(poolN.length - 1, idx + mv));
        if (poolN[idx] === lick[lick.length - 1]) idx = Math.max(0, Math.min(poolN.length - 1, idx + (idx > 0 ? -1 : 1)));
        lick.push(poolN[idx]);
      }
      played = []; done = false; fbk.hidden = true; fb.clear();
      prompt.textContent = 'Play it back: ' + li.len + ' notes';
      sub.textContent = sc.name + ' in ' + noteName(tonic) + '. A chord sets the key first.';
      renderSlots();
      clearTimeout(autoT); autoT = setTimeout(playLick, 150);
    }
    function check(gaveUp) {
      done = true;
      let match = 0; lick.forEach((m, i) => { if (played[i] && pc(played[i].m) === pc(m)) match++; });
      const ok = !gaveUp && match === lick.length;
      E.record('callresp', item.id, ok, { score: gaveUp ? 0 : match / lick.length });
      ctx.tick(1);
      // show answer positions near the first played or around fret 5
      const ans = lick.map(m => { let best = null; E.STRINGS.forEach((st, si) => { const f = m - st.midi; if (f >= 0 && f <= 12) { const cost = Math.abs(f - 5) + si * 0.1; if (!best || cost < best.cost) best = { s: si, f, cost }; } }); return best; }).filter(Boolean);
      fb.mark(ans.map((a, i) => ({ s: a.s, f: a.f, kind: played[i] && pc(played[i].m) === pc(lick[i]) ? 'good' : 'g3', label: String(i + 1) })));
      fbk.hidden = false; fbk.className = 'feedback ' + (ok ? 'ok' : 'no'); fbk.innerHTML = '';
      fbk.append(h('b', { text: ok ? 'Spot on.' : gaveUp ? 'Here it is.' : match + ' of ' + lick.length + ' notes right.' }), h('span', { text: 'The phrase: ' + lick.map(noteName).join(' – ') + '. Numbers on the neck show one way to play it.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: playLick }, 'Hear again'), h('button', { class: 'btn primary small', onclick: gen }, 'Next →')));
    }
    playBtn.onclick = () => { A.ensure(); playLick(); };
    undoBtn.onclick = () => { if (done) return; played.pop(); fb.mark(played.map(p => ({ s: p.si, f: p.f, kind: 'tone', label: noteName(p.m) }))); renderSlots(); };
    giveBtn.onclick = () => { if (!done) check(true); };
    gen();
    return () => { clearTimeout(autoT); mic.cleanup(); };
  }
});

/* ---- Chords for repertoire ---- */

tool('repertoire', {
  item: ['tune'], tab: 'play', skill: 'repertoire', title: 'Repertoire gym', eyebrow: 'Play · standards & world grooves',
  desc: 'Loop the changes in the right groove, see guide tones on the neck, and drill them until you hear the form.',
  render(body, ctx) {
    // a preset from D.TUNES, or one of your own (checked again here: it may come from another device)
    const findTune = id => D.TUNES.find(t => t.id === id) || TN.playable(E.getTune(id));
    let tune = findTune(ctx.params.tune);
    const listCard = h('div', { class: 'section' });
    const tuneCard = h('div', { class: 'section' });
    body.append(listCard, tuneCard);
    let band = null, drillCleanup = null, stopTune = null, notesCleanup = null;
    function stopLoop() { if (band) { band.stop(); if (stopTune) stopTune(); } band = null; ctx.setActive(false); }
    const dropNotes = () => { if (notesCleanup) { notesCleanup(); notesCleanup = null; } };
    function showList() {
      ctx.dock(null); ctx.head(null);
      stopLoop(); if (drillCleanup) { drillCleanup(); drillCleanup = null; } dropNotes();
      tuneCard.innerHTML = ''; listCard.innerHTML = '';
      const tile = t => {
        const st = E.skillState('repertoire').items[t.id];
        return h('button', { class: 'tile', onclick: () => openTune(t) }, h('span', { class: 't-title', text: t.name }), h('span', { class: 't-desc', text: (t.region ? regionName(t.region) + ' · ' : '') + D.GROOVES[t.groove].name + ' · ' + (t.note || t.bars.length + ' bars') }), h('span', { class: 't-meter', text: st ? Math.round(st.ema * 100) + '%' : '' }));
      };
      const mine = E.listTunes().map(TN.playable).filter(Boolean);
      listCard.append(h('div', { class: 'spread' }, h('h2', { text: 'Your tunes' }), h('button', { class: 'btn small', onclick: () => editTune() }, '+ New tune')));
      listCard.append(mine.length ? h('div', { class: 'tools' }, mine.map(tile)) : h('p', { class: 'small muted', text: 'Type a chord chart, pick a groove and a tempo, and the band plays it like the tunes below.' }));
      const folds = [];
      ['Jazz standards', 'Players', 'Blues, rock & roots', 'World grooves'].forEach(g => {
        const all = D.TUNES.filter(t => t.group === g);
        if (g !== 'Players') { folds.push(Fold('tunes:' + g, g, all.length + ' tunes', () => h('div', { class: 'tools' }, all.map(tile)))); return; }
        // tunes in the manner of a player, a heading each, your favourite players first
        const fav = (E.state.cur && E.state.cur.prefs && E.state.cur.prefs.players) || [];
        folds.push(Fold('tunes:Players', 'Favourite players', all.length + ' tunes', () => PLAYERS.slice().sort((a, b) => fav.includes(b.id) - fav.includes(a.id)).flatMap(pl => {
          const ts = all.filter(t => (t.players || []).includes(pl.id));
          return ts.length ? [h('h3', { class: 'small', text: (fav.includes(pl.id) ? '★ ' : '') + pl.name + (pl.style !== 'jazz' ? ' · ' + regionName(pl.style) : '') }), h('div', { class: 'tools' }, ts.map(tile))] : [];
        })));
      });
      listCard.append(Folds(folds));
    }
    /* Write a tune, edit one of yours, start your own version of a preset (src), or check a draft made from
       a Transcribe song (fromSong: an editor draft with the song's id). Saved tunes have the shape of D.TUNES
       entries, so openTune and the band treat them the same. */
    function editTune(src, fromSong) {
      stopLoop(); if (drillCleanup) { drillCleanup(); drillCleanup = null; } dropNotes(); ctx.dock(null); ctx.head(null);
      listCard.innerHTML = ''; tuneCard.innerHTML = '';
      const forSong = fromSong && !fromSong.song ? fromSong : null; // typed for a song of yours (its entry), or as a new one
      if (forSong) fromSong = null;
      const saved = src && src.mine ? E.getTune(src.id) : null;
      const songOf = fromSong ? fromSong.song : saved ? saved.song : null;
      const toSong = () => openTool('transcribe', { params: { song: fromSong.song }, returnTab: 'library' });
      const leave = () => (src ? openTune(src) : fromSong && E.getSong(fromSong.song) ? toSong() : forSong && forSong.entry ? hooks.openPiece(forSong.entry) : forSong ? go('library') : showList());
      const d0 = fromSong || forSong || (src ? { name: saved ? src.name : src.name + ' (my version)', chart: TN.chartText(src.bars), groove: src.groove, bpm: src.bpm, form: TN.formText(src.form), note: src.note } : { groove: 'swing', bpm: 120 });
      const name = h('input', { type: 'text', id: 'tune-name', maxlength: 60, value: d0.name || '', placeholder: 'Blues in F' });
      const chart = h('textarea', { id: 'tune-chart', rows: 6, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: 'Dm7 | G7 | Cmaj7 | Cmaj7\nEm7 A7 | Dm7 G7 | C | %' });
      chart.value = d0.chart || '';
      const groove = h('select', { id: 'tune-groove' }, Object.entries(D.GROOVES).map(([k, g]) => h('option', { value: k, text: g.name, selected: k === d0.groove ? true : null })));
      const bpmIn = h('input', { type: 'number', id: 'tune-bpm', min: TN.MIN_BPM, max: TN.MAX_BPM, step: 1, inputmode: 'numeric', value: d0.bpm || 120 });
      const formIn = h('input', { type: 'text', id: 'tune-form', maxlength: 80, autocapitalize: 'characters', autocomplete: 'off', value: d0.form || '', placeholder: 'AABA, or A8 B8' });
      const note = h('input', { type: 'text', id: 'tune-note', maxlength: 120, value: d0.note || '', placeholder: 'Key, feel, what to work on' });
      const warn = {};
      const field = (key, label, input, hint, wide) => {
        warn[key] = h('span', { class: 'small warn', hidden: true });
        return h('label', { class: 'stack field' + (wide ? ' wide' : ''), for: input.id }, h('span', { class: 'eyebrow', text: label }), input, hint ? h('span', { class: 'small muted', text: hint }) : null, warn[key]);
      };
      const preview = h('div', { class: 'cform' }), count = h('p', { class: 'mono small muted' });
      const draft = () => ({ name: name.value, chart: chart.value, groove: groove.value, bpm: bpmIn.value, form: formIn.value, note: note.value, song: songOf });
      const showErrors = errs => Object.entries(warn).forEach(([k, el]) => { el.textContent = errs[k] || ''; el.hidden = !errs[k]; });
      let errTimer = null;
      // the chart as it will be played, redrawn while typing; mistakes are named after a pause, not mid-word
      function redraw() {
        const { bars } = TN.parseChart(chart.value), f = TN.parseForm(formIn.value, bars.length);
        preview.innerHTML = '';
        const form = f.form || [['', bars.length]];
        preview.classList.toggle('longlabels', form.some(x => x[0].length > 2));
        let bi = 0;
        form.forEach(([lbl, len]) => {
          const grid = h('div', { class: 'cchart' });
          for (let k = 0; k < len && bi < bars.length; k++, bi++) grid.append(h('div', { class: 'cbar' }, bars[bi].split(' ').filter(Boolean).map(c => h('span', { text: prettySym(c) }))));
          if (grid.children.length) preview.append(lbl ? h('div', { class: 'csection' }, h('span', { class: 'csec', text: lbl }), grid) : grid);
        });
        count.textContent = bars.length ? bars.length + ' bar' + (bars.length === 1 ? '' : 's') + (f.form ? ' · form ' + f.form.map(x => x[0]).join(' ') : '') : '';
        clearTimeout(errTimer);
        errTimer = setTimeout(() => { if (!name.isConnected) return; const e = TN.checkTune(draft()).errors; delete e.name; if (!chart.value.trim()) delete e.chart; showErrors(e); }, 700);
      }
      chart.oninput = redraw; formIn.oninput = redraw;
      const saveBtn = h('button', { class: 'btn primary', onclick: () => {
        clearTimeout(errTimer);
        const r = TN.checkTune(draft());
        showErrors(r.errors);
        if (!r.tune) { const first = Object.keys(warn).find(k => r.errors[k]); if (first) { const f = warn[first].closest('label'); f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.querySelector('input, textarea, select').focus({ preventScroll: true }); } return; }
        if (saved && saved.bpm !== r.tune.bpm) keepBpmOf('tuneBpm', saved.id, 0, 0); // a new tempo in the chart is the one to play
        const t = E.saveTune(saved ? Object.assign({ id: saved.id, created: saved.created }, r.tune) : r.tune);
        toast(saved ? 'Tune saved' : 'Tune added to Your tunes');
        if (forSong && forSong.entry && hooks.joinSong) hooks.joinSong(forSong.entry, 'tune:' + t.id);
        openTune(TN.playable(t), !!(fromSong || forSong));
      } }, saved ? 'Save changes' : 'Save tune');
      const head = h('div', { class: 'spread' }, h('button', { class: 'btn ghost small', onclick: leave }, src ? '← Back to the tune' : fromSong || (forSong && forSong.entry) ? '← Back to the song' : forSong ? '← Songs' : '← All tunes'), h('span', { class: 'eyebrow', text: 'Your tunes' }));
      const FROM = { sections: 'one chart section for each of its sections', loop: 'the bars of its loop', song: 'the whole song, bar by bar' };
      const card = h('div', { class: 'card' }, head,
        h('h2', { text: saved ? 'Edit ' + src.name : src ? 'Your version of ' + src.name : fromSong ? 'A tune from ' + fromSong.title : 'New tune' }),
        fromSong ? h('div', { class: 'callout' }, h('p', { class: 'small', text: 'The chords below are guesses from the recording, one or two per bar of your beat grid, taken from ' + (FROM[fromSong.from] || FROM.song) + (fromSong.capped ? ' (the first ' + TN.MAX_BARS + ' bars)' : '') + '. They are a start, not a transcription: play along, fix what sounds wrong, pick a groove, then save.' })) : null,
        h('div', { class: 'formgrid' },
          field('name', 'Name', name, null, true),
          field('chart', 'Chords', chart, 'Bars split by | or new lines, chords in a bar split by spaces (up to four, one per beat). % repeats the bar before. C-7, CΔ7, Cø and C°7 work too.', true),
          field('groove', 'Groove', groove),
          field('bpm', 'Tempo (bpm)', bpmIn),
          field('form', 'Form (optional)', formIn, 'Letters for equal sections, or each section with its bars.'),
          field('note', 'Note (optional)', note)),
        h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: 'How the band reads it' }), count), preview,
        h('div', { class: 'row' }, saveBtn, h('button', { class: 'btn ghost', onclick: leave }, 'Cancel'),
          saved ? h('button', { class: 'btn ghost', onclick: () => {
            if (card.querySelector('.confirm')) return;
            const c = h('div', { class: 'confirm' }, h('b', { text: 'Delete "' + saved.name + '"?' }),
              h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => c.remove() }, 'Keep it'), h('button', { class: 'btn small danger', onclick: () => { E.deleteTune(saved.id); toast('Tune deleted'); ctx.toList(showList); } }, 'Delete')));
            card.append(c); c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } }, 'Delete') : null));
      tuneCard.append(card);
      redraw();
      if (!src && !fromSong) (forSong && forSong.name ? chart : name).focus();
    }
    function openTune(t, replace) {
      ctx.showItem({ tune: t.id }, replace); if (t.group) openFold('tunes:' + t.group);
      tune = t; listCard.innerHTML = ''; tuneCard.innerHTML = ''; dropNotes();
      const g = D.GROOVES[t.groove];
      const engine = t.groove === 'swing' ? 'swing' : t.groove === 'bossa' ? 'bossa' : 'pattern';
      let bpm = keptBpm('tuneBpm', t.id, t.bpm, 40, 300), blind = false; // the tempo you left it at
      const bars = t.bars.map(b => b.split(' ').map(parseChord));
      const pref = Object.assign({ who: 'full', comp: 'piano', feel: 'walk', countIn: true }, E.state.settings.band || {});
      if (ctx.params.ear) pref.who = 'bd'; // on the go: bass and drums, to hear the form
      const savePref = patch => { Object.assign(pref, patch); E.setSetting('band', Object.assign({}, pref)); };
      const WHO = { full: ['Full band', { drums: true, comp: true, bass: true }], bd: ['Bass & drums', { drums: true, comp: false, bass: true }], bp: ['Bass & ' + (pref.comp === 'guitar' ? 'guitar' : 'piano'), { drums: false, comp: true, bass: true }], bass: ['Just bass', { drums: false, comp: false, bass: true }] };
      // form sections: [label, bars]; one unlabeled section when the tune has none
      const form = t.form || [['', bars.length]];
      // AABA for letter sections (A1, A2 count as A), the names in turn for longer ones
      const formName = f => { const l = f.map(x => x[0].replace(/^([A-Z])\d+$/, '$1')); return l.join(l.every(x => x.length <= 1) ? '' : ' '); };
      const sectionOf = bi => { let n = 0; for (const [lbl, len] of form) { if (bi < n + len) return lbl; n += len; } return ''; };
      const head = () => ctx.thing('tune', t.id, { all: ['All tunes', () => ctx.toList(showList)] });
      head();
      const chartEl = h('div', { class: 'cform' });
      const barEls = [];
      let check = !!ctx.params.ear, checks = 0, right = 0, askAt = -1, curBar = 0; // ear: start in 'follow the form by ear' (On the go)
      /* Woodshedding: a key for this run, a key change every chorus (all 12 keys), a looped section, tempo up each chorus */
      let keyBase = 0, keyMove = pref.keyMove || 'same', ramp = pref.ramp || 0, range = null, shownCh = 0;
      const STEP = { same: 0, fourth: 5, half: 1 };
      const shiftFor = ch => ((keyBase + STEP[keyMove] * ch) % 12 + 12) % 12;
      const tCache = {};
      const barsIn = k => tCache[k] || (tCache[k] = bars.map(b => b.map(c => transposeChord(c, k))));
      const barsFor = ch => barsIn(shiftFor(ch));
      const shiftName = k => (k === 0 ? 'original key' : (k <= 6 ? 'up ' + k : 'down ' + (12 - k)) + ' semitone' + ((k <= 6 ? k : 12 - k) === 1 ? '' : 's'));
      // Roman numerals under the chords (and the key wherever it changes), once the tune's notes are loaded
      let rnRows = null;
      // the melody under the chart (drawMelody, further down)
      let mel = null, staff = null, staffAt = [];
      const melBox = h('div', { class: 'melbox' }), staffHolder = h('div', { class: 'melstaff' });
      const chordCell = (c, bi, ci) => {
        if (blind) return h('span', { class: 'blind', text: '?' });
        const x = rnRows && pref.rn !== false && rnRows[bi] && rnRows[bi][ci];
        if (!x) return h('span', { text: prettySym(c.sym) });
        return h('span', { class: 'cch' }, h('span', { text: prettySym(c.sym) }),
          h('span', { class: 'crn' }, x.newKey ? h('span', { class: 'ckey', text: keyName(x.key, shiftFor(shownCh)).replace(' major', '').replace(' minor', 'm') + ':' }) : null, prettyNumeral(x.rn)));
      };
      function drawChart() {
        chartEl.innerHTML = ''; barEls.length = 0;
        const B = barsFor(shownCh);
        let bi = 0;
        form.forEach(([lbl, len]) => {
          const grid = h('div', { class: 'cchart' });
          const first = bi;
          for (let k = 0; k < len && bi < B.length; k++, bi++) {
            const b = B[bi], idx = bi;
            const el = h('div', { class: 'cbar' + (range && (idx < range[0] || idx > range[1]) ? ' out' : ''), onclick: ev => guess(idx, ev) }, b.map((c, ci) => chordCell(c, idx, ci)));
            grid.append(el); barEls.push(el);
          }
          const last = bi - 1;
          chartEl.append(lbl ? h('div', { class: 'csection' }, h('button', { class: 'csec', title: 'Loop the ' + lbl + ' section', 'aria-label': 'Loop section ' + lbl, onclick: () => setRange(range && range[0] === first && range[1] === last ? null : [first, last]) }, lbl), grid) : grid);
        });
        chartEl.classList.toggle('checking', check);
        chartEl.classList.toggle('longlabels', form.some(f => f[0].length > 2)); // names such as Verse1 go above their bars
        drawStaff();
      }
      const nowLbl = h('div', { class: 'prompt' });
      const where = h('p', { class: 'mono small muted', text: (t.form ? 'Form ' + formName(t.form) + ' · ' : '') + bars.length + ' bars' });
      const legend = h('p', { class: 'small muted' });
      const fb = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.2) });
      const tempo = h('input', { type: 'range', min: 40, max: 300, value: bpm, id: 'tune-tempo', 'aria-label': 'Tempo' });
      const tempoLbl = h('span', { class: 'mono small' }); tempoText(tempoLbl, bpm);
      const writtenBtn = h('button', { class: 'btn small ghost', style: { justifySelf: 'start' }, onclick: () => { tempo.value = t.bpm; tempo.oninput(); keepBpm(); } }, 'Back to ' + t.bpm + ' bpm, as written');
      const keepBpm = () => { keepBpmOf('tuneBpm', t.id, bpm, t.bpm); writtenBtn.hidden = bpm === t.bpm; };
      writtenBtn.hidden = bpm === t.bpm;
      tempo.onchange = keepBpm;
      const playBtn = h('button', { class: 'btn primary' }, '▶ Play changes');
      const blindBtn = h('button', { class: 'btn small', 'aria-pressed': 'false' }, 'Hide chord names');
      const drillBtn = h('button', { class: 'btn brass' }, 'Drill guide tones');
      const drillHolder = h('div');
      const seg = (opts, cur, on) => h('div', { class: 'seg' }, opts.map(([k, lbl]) => h('button', { 'aria-pressed': k === cur ? 'true' : 'false', onclick: e => { [...e.target.parentNode.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.target))); on(k); } }, lbl)));
      const whoSeg = seg(Object.entries(WHO).map(([k, v]) => [k, v[0]]), pref.who, k => { savePref({ who: k }); if (band) band.set({ parts: WHO[k][1] }); });
      const compSeg = engine === 'pattern' ? null : seg([['piano', 'Piano'], ['guitar', 'Guitar']], pref.comp, k => { savePref({ comp: k }); whoSeg.children[2].textContent = 'Bass & ' + (k === 'guitar' ? 'guitar' : 'piano'); if (band) band.set({ comp: k }); });
      const feelSeg = engine === 'swing' ? seg([['walk', 'Walking'], ['two', 'Two-feel']], pref.feel, k => { savePref({ feel: k }); if (band) band.set({ feel: k }); }) : null;
      const tally = h('span', { class: 'small mono' });
      const checkBox = h('input', { type: 'checkbox', checked: check ? true : null, onchange: e => { check = e.target.checked; checks = 0; right = 0; tally.textContent = ''; askAt = -1; drawChart(); if (band) highlight(curBar); showChord(check ? null : barsFor(shownCh)[curBar][0]); } });
      const band_ = h('div', { class: 'bandbox' },
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Who plays' }), whoSeg),
        compSeg ? h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Comping' }), compSeg) : null,
        feelSeg ? h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Bass' }), feelSeg) : null,
        h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: pref.countIn ? true : null, onchange: e => savePref({ countIn: e.target.checked }) }), 'Two-bar count-in'));
      const fromSel = h('select', { id: 'loop-from', 'aria-label': 'Loop from bar' }), toSel = h('select', { id: 'loop-to', 'aria-label': 'Loop to bar' });
      bars.forEach((b, i) => { fromSel.append(h('option', { value: String(i), text: String(i + 1) })); toSel.append(h('option', { value: String(i), text: String(i + 1) })); });
      toSel.value = String(bars.length - 1);
      const loopAll = h('button', { class: 'btn small ghost', onclick: () => setRange(null) }, 'Whole tune');
      const applyRange = () => { let a = +fromSel.value, b = +toSel.value; if (b < a) [a, b] = [b, a]; setRange(a === 0 && b === bars.length - 1 ? null : [a, b]); };
      fromSel.onchange = applyRange; toSel.onchange = applyRange;
      function setRange(r) {
        range = r;
        fromSel.value = String(r ? r[0] : 0); toSel.value = String(r ? r[1] : bars.length - 1);
        loopAll.hidden = !r;
        drawChart(); highlight(curBar);
        if (band) { stopLoop(); play(); }
      }
      const keySel = h('select', { id: 'tune-key', 'aria-label': 'Key', onchange: () => { keyBase = +keySel.value; shownCh = 0; drawChart(); showChord(check ? null : barsFor(0)[0][0]); if (band) { stopLoop(); play(); } } },
        [0, 1, 2, 3, 4, 5, 6, 11, 10, 9, 8, 7].map(k => h('option', { value: String(k), text: k === 0 ? 'Original key' : shiftName(k)[0].toUpperCase() + shiftName(k).slice(1) })));
      const moveSeg = seg([['same', 'Same key'], ['fourth', 'Up a 4th: all 12 keys'], ['half', 'Up a half step']], keyMove, k => { keyMove = k; savePref({ keyMove: k }); });
      const rampSel = h('select', { id: 'tune-ramp', 'aria-label': 'Tempo change each chorus', onchange: () => { ramp = +rampSel.value; savePref({ ramp }); } },
        [0, 2, 4, 6, 8, 10].map(n => h('option', { value: String(n), selected: n === ramp ? true : null, text: n ? '+' + n + ' bpm each chorus' : 'Steady tempo' })));
      loopAll.hidden = true;
      const shed = h('div', { class: 'bandbox shedbox' },
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Loop' }), h('div', { class: 'row' }, h('span', { class: 'small', text: 'bars' }), fromSel, h('span', { class: 'small', text: 'to' }), toSel, loopAll)),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Key' }), keySel),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Each chorus' }), moveSeg),
        h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Tempo' }), rampSel),
        t.form ? h('p', { class: 'small muted', text: 'Tip: tap a section letter on the chart to loop just that section.' }) : null);
      const checkCard = h('div', { class: 'callout patina formcheck' },
        h('label', { class: 'check' }, checkBox, h('b', { text: 'Follow the form by ear' })),
        h('p', { class: 'small', text: 'The bar marker and chord readout go dark. Keep your place by listening, best with just the bass. When asked, or whenever you like, tap the bar the band is in. Play over it at the same time if you can: soloing without losing the form is the skill.' }),
        tally,
        TOOLS.formgame && !ctx.block && !t.mine && t.form && new Set(t.form.map(f => f[0].replace(/\d+$/, ''))).size > 1
          ? h('button', { class: 'btn small ghost mn-act', onclick: () => { stopLoop(); openTool('formgame', { params: { tune: t.id }, returnTab: 'skills' }); } }, '🎮 Play as a game: Lost in the Form') : null);
      const setUp = h('div', { class: 'card stack' }, h('h3', { text: 'Options' }),
        h('div', { class: 'stack' }, h('span', { class: 'spread' }, h('label', { class: 'eyebrow', for: 'tune-tempo', text: 'Tempo' }), h('span', { class: 'row' }, tapButton(v => { bpm = Math.max(+tempo.min, Math.min(+tempo.max, v)); tempo.value = bpm; tempoText(tempoLbl, bpm); keepBpm(); }, { min: 40, max: 300 }))), tempo, writtenBtn),
        band_);
      const nowRow = h('div', { class: 'spread' }, nowLbl, where);
      const card = h('div', { class: 'card' },
        nowRow, chartEl,
        h('div', { class: 'row' }, blindBtn, drillBtn), fb.el, legend, melBox,
        t.note ? h('p', { class: 'small muted', text: t.note }) : null,
        h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => editTune(t) }, t.mine ? 'Edit this tune' : 'Make your own version'),
          t.song && E.getSong(t.song) ? h('button', { class: 'btn small ghost', onclick: () => openTool('transcribe', { params: { song: t.song }, returnTab: 'library' }) }, 'Open the song in Transcribe') : null));
      const notesHolder = h('div');
      tuneCard.append(stage({ play: [card, drillHolder], side: [h('div', { class: 'card' }, h('h3', { text: 'Practise it' }), shed), checkCard, setUp, notesHolder] }));
      ctx.dock({ play: playBtn, options: setUp, focus: nowRow, tempo: { label: tempoLbl, unit: '', nudge: d => { tempo.value = +tempo.value + d; tempo.dispatchEvent(new Event('input')); tempo.dispatchEvent(new Event('change')); } } });
      if (!t.mine) notesCleanup = drawWhenLoaded(loadTuneNotes, notesHolder, () => { drawMelody(); if (!t.harmony) return; if (tune === t) head(); // its scales are known now
        rnRows = chartNumerals(t.harmony); drawChart(); highlight(curBar); notesHolder.append(harmonyCard(t.harmony)); });
      else drawMelody();
      /* The melody under the changes, as a lead sheet (chord symbols over the staff) that follows the band, and
         heard with it unless muted. The app's own melody for a progression (t.melody), or one Pan added (E.getMelody),
         which wins when there is both. The standards still under copyright have none until Pan adds it. */
      function currentMelody() {
        const own = cleanMelody(E.getMelody(t.id));
        const key = t.harmony && t.harmony.sections[0] ? t.harmony.sections[0].key : null;
        if (own) return { notes: own.notes, key: key || guessKey(own.notes), own, label: own.name };
        if (t.melody) { const p = parseMel(t.melody.mel); return p.notes.length ? { notes: p.notes, key: t.melody.key } : null; }
        return null;
      }
      const melForBand = () => (mel ? { notes: mel.notes, shift: shiftFor, on: pref.melOn !== false } : { notes: [], on: false });
      function drawStaff() {
        staffHolder.innerHTML = ''; staff = null; staffAt = [];
        if (!mel || pref.melShow === false) return;
        const k = shiftFor(shownCh), B = barsFor(shownCh);
        const lay = melodyBars(mel.notes, bars.length, k, B);
        const chords = blind ? null : B.map(b => b.map((c, ci) => ({ text: prettySym(c.sym), at: ci * 4 / b.length })));
        const width = Math.max(220, (chartEl.clientWidth || card.clientWidth || 320) - 4);
        staff = renderStaff({ bars: lay.bars, key: staffKey(mel.key, k), time: '4/4', width, chords, barBands: true, endBar: 'final', label: 'The melody of ' + t.name + ', ' + bars.length + ' bars, with the chords' });
        staffAt = staff.items.map(it => it.bar * 4 + it.onset);
        staffHolder.append(staff.el);
        const notes = [];
        if (lay.up) notes.push('Written an octave above where it sounds, as guitar music is.');
        else notes.push('Written at concert pitch, as on a lead sheet.');
        if (lay.cut) notes.push(lay.cut + ' note' + (lay.cut === 1 ? '' : 's') + ' after bar ' + bars.length + ' left out: the chart ends there.');
        staffHolder.append(h('p', { class: 'small muted', text: notes.join(' ') }));
        if (band) highlight(curBar);
      }
      // where the band is: the bar lit up and a soft cursor on the note sounding
      function followMelody(bi, beat) {
        if (!staff || check) return;
        const at = bi * 4 + beat;
        let i = -1;
        for (let j = 0; j < staffAt.length && staffAt[j] <= at + 1e-6; j++) i = j;
        staff.cursor(i >= 0 && staff.items[i].bar === bi ? i : null);
      }
      function drawMelody() {
        melBox.innerHTML = '';
        mel = currentMelody();
        if (band) band.set({ melody: melForBand() });
        if (!mel) { staffHolder.innerHTML = ''; staff = null; melBox.append(addMelody()); return; }
        const hear = h('button', { class: 'btn small', 'aria-pressed': String(pref.melOn !== false) }, 'Hear the melody');
        hear.onclick = () => { savePref({ melOn: pref.melOn === false }); hear.setAttribute('aria-pressed', String(pref.melOn !== false)); if (band) band.set({ melodyOn: pref.melOn !== false }); };
        const show = h('button', { class: 'btn small ghost', 'aria-pressed': String(pref.melShow !== false) }, pref.melShow !== false ? 'Hide notes' : 'Show notes');
        show.onclick = () => { savePref({ melShow: pref.melShow === false }); show.setAttribute('aria-pressed', String(pref.melShow !== false)); show.textContent = pref.melShow !== false ? 'Hide notes' : 'Show notes'; drawStaff(); };
        const about = mel.own ? 'Your melody' + (mel.label ? ', from ' + mel.label : '') + '.' : 'An original melody written for this app over these changes, since ' + t.name + ' is a progression rather than a song.';
        melBox.append(h('div', { class: 'spread melhead' }, h('h3', { text: 'Melody' }), h('div', { class: 'row' }, hear, show)),
          h('p', { class: 'small muted', text: about + ' Play it, then solo with it in your ear, or mute it and keep the tune in your head.' }),
          staffHolder, melTools());
        drawStaff();
      }
      // your own melody: line it up with bar 1, replace it or remove it; the app's own: swap in yours
      function melTools() {
        const box = h('details', { class: 'sr-tips meltools' }, h('summary', { class: 'small', text: mel.own ? 'Line it up, replace or remove' : 'Use your own melody instead' }));
        if (!mel.own) { box.append(addMelody()); return box; }
        const nudge = (q, lbl) => h('button', { class: 'btn small', onclick: () => {
          const m = E.getMelody(t.id); if (!m) return;
          const moved = shiftNotes(cleanMelody(m).notes, q);
          if (!moved.length) { toast('That would move every note before bar 1'); return; }
          E.saveMelody(t.id, Object.assign({}, m, { notes: packNotes(moved) }));
          mel = currentMelody(); drawStaff(); if (band) band.set({ melody: melForBand() });
        } }, lbl);
        box.append(h('p', { class: 'small', text: 'If it starts early or late, move every note:' }),
          h('div', { class: 'row' }, nudge(-4, '◀ a bar'), nudge(-1, '◀ a beat'), nudge(1, 'a beat ▶'), nudge(4, 'a bar ▶')),
          addMelody(true),
          h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => { E.deleteMelody(t.id); toast('Melody removed'); drawMelody(); } }, 'Remove my melody')));
        return box;
      }
      /* Ways to add a melody: Write by playing (record it now), a draft or score in the Library, a file
         (MusicXML from MuseScore, .mxl, or a Write by playing draft), or the draft open in Write by playing */
      function addMelody(replacing) {
        const box = h('div', { class: replacing ? 'stack' : 'callout melodd' });
        const takeIt = (got, from, name) => {
          const notes = trimLead(got.notes || []);
          if (!notes.length) { toast('No notes found in ' + (name || 'that file')); return; }
          E.saveMelody(t.id, { notes: packNotes(notes), from, name: (name || '').slice(0, 120) });
          toast(got.time && got.time !== '4/4' ? 'Melody added. It is in ' + got.time + ', the band plays 4/4: check it lines up.' : 'Melody added. If it doesn’t line up with bar 1, nudge it.');
          drawMelody();
          melBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        const fileIn = h('input', { type: 'file', hidden: true, accept: '.musicxml,.xml,.mxl,.json,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml' });
        fileIn.addEventListener('change', async () => {
          const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
          if (!f) return;
          try { takeIt(await readMelodyFile(f.name, f), 'file', f.name); } catch (e) { toast('Couldn’t read ' + f.name + ': ' + (e && e.message ? e.message : 'not a score')); }
        });
        if (!replacing) box.append(h('p', { class: 'small', text: t.mine ? 'Add the melody and it shows here under the chords and plays with the band.' : t.players ? 'These are changes in the manner of ' + t.players.map(id => (PLAYERS.find(p => p.id === id) || { name: id }).name).join(' and ') + ', with no melody of their own. Write one by playing and it shows here under the chords and plays with the band.' : 'The melody of ' + t.name + ' is still under copyright, so it isn’t built in. Add it yourself and it shows here under the chords and plays with the band.' }));
        box.append(h('div', { class: 'row' },
          h('button', { class: 'btn small brass', onclick: () => openTool('notate', { params: { forTune: { id: t.id, name: t.name } }, returnTab: 'play' }) }, 'Write it by playing'),
          h('button', { class: 'btn small', onclick: () => fileIn.click() }, 'Open a file'), fileIn));
        // the draft open in Write by playing
        let d = null;
        try { const v = JSON.parse(localStorage.getItem('ww-notate-draft') || 'null'); d = v && v.draft ? cleanDraft(v.draft) : null; } catch (e) { d = null; }
        const from = [];
        if (d && d.notes.length) from.push(h('button', { class: 'btn small ghost', onclick: () => takeIt(d, 'notate', d.title || 'your Write by playing draft') }, 'Your Write by playing draft' + (d.title ? ' “' + d.title + '”' : '') + ' (' + d.notes.length + ' notes)'));
        listEntries().forEach(e => e.files.filter(f => MELODY_FILE.test(f.name)).forEach(f => from.push(h('button', { class: 'btn small ghost', onclick: async () => {
          const got = await getFile(f.id);
          if (!got) { toast('That file is on another device; add it there, or save it to this one'); return; }
          try { takeIt(await readMelodyFile(f.name, got.blob), 'library', e.title); } catch (err) { toast('Couldn’t read ' + f.name + ': ' + (err && err.message ? err.message : 'not a score')); }
        } }, e.title + ' · ' + f.name))));
        if (from.length) box.append(h('span', { class: 'eyebrow', text: 'Or use' }), h('div', { class: 'row melfrom' }, from.slice(0, 12)));
        box.append(h('p', { class: 'small muted', text: 'From MuseScore: File → Export → MusicXML. The first bar of the file goes on bar 1 of the chart; move it a beat or a bar afterwards if it starts with a pickup. It stays with your progress and syncs, but is never shared.' }));
        return box;
      }
      /* How the changes work: the big picture, then each section with its key, what the chords do, the notes to aim for
         and a button that loops just those bars */
      function harmonyCard(hm) {
        const rnBtn = h('button', { class: 'btn small ghost', 'aria-pressed': String(pref.rn !== false) }, pref.rn !== false ? 'Hide numerals' : 'Show numerals');
        rnBtn.onclick = () => { savePref({ rn: pref.rn === false }); rnBtn.setAttribute('aria-pressed', String(pref.rn !== false)); rnBtn.textContent = pref.rn !== false ? 'Hide numerals' : 'Show numerals'; drawChart(); highlight(curBar); };
        const line = (lbl, text) => text ? h('p', { class: 'small' }, h('b', { text: lbl + ': ' }), text) : null;
        return h('div', { class: 'card harmony' },
          h('div', { class: 'spread' }, h('h3', { text: 'How the changes work' }), rnBtn),
          h('p', { text: hm.intro }),
          SoloTips(hm.solo),
          h('h3', { text: 'Section by section' }),
          h('p', { class: 'small muted', text: 'The small numerals under each chord name it by its place in the key (ii, V7, I); a key name marks where the key changes. Notes named below are in the original key; the numerals hold in any key.' }),
          hm.sections.map(sec => h('div', { class: 'hsec' },
            h('div', { class: 'spread' }, h('span', { class: 'eyebrow', text: (sec.bars[0] === sec.bars[1] ? 'Bar ' + sec.bars[0] : 'Bars ' + sec.bars[0] + '–' + sec.bars[1]) + ' · ' + (sec.name || keyName(sec.key)) }),
              h('button', { class: 'btn small ghost', onclick: () => { setRange(sec.bars[0] === 1 && sec.bars[1] === bars.length ? null : [sec.bars[0] - 1, sec.bars[1] - 1]); chartEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 'Loop these bars')),
            h('b', { text: sec.title }), h('p', { class: 'small', text: sec.text }), line('Aim for', sec.aim), line('Scale', sec.scale))),
          D.HARMONY_WORDS ? h('details', { class: 'sr-tips' }, h('summary', { class: 'small', text: 'Words used here' }), h('ul', { class: 'list small' }, D.HARMONY_WORDS.map(([w, m]) => h('li', {}, h('b', { text: w }), ': ' + m)))) : null);
      }
      function showChord(c) {
        if (!c) { nowLbl.textContent = check ? 'Listen…' : ''; fb.clear(); legend.textContent = ''; return; }
        nowLbl.textContent = blind ? 'Listen: what is this chord?' : prettySym(c.sym);
        const tones = [{ p: c.root, kind: 'root' }, { p: (c.root + c.third) % 12, kind: 'g3' }, { p: (c.root + (c.seventh !== null ? c.seventh : c.fifth)) % 12, kind: 'g7' }];
        if (blind) { fb.clear(); return; }
        fb.mark(positionsOfPc(tones.map(x => x.p)).map(m => Object.assign(m, { kind: tones.find(x => x.p === m.p).kind, label: m.p === c.root ? 'R' : m.p === (c.root + c.third) % 12 ? '3' : (c.seventh !== null ? c.label7 : '5') })));
        legend.textContent = 'Gold R = root · filled 3 = third · outlined ' + (c.seventh !== null ? c.label7 : '5') + ' = ' + (c.seventh !== null ? 'seventh' : 'fifth') + '. Connect the 3rds and 7ths by the nearest step.';
      }
      function highlight(bi) { barEls.forEach((el, k) => el.classList.toggle('now', !check && k === bi)); if (staff) staff.bar(check ? null : bi); }
      drawChart(); showChord(bars[0][0]);
      function flash(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 1100); }
      function guess(bi, ev) {
        if (!check || !band) return;
        const at = band.barAt(A.eventToAudioTime(ev));
        if (!at) return;
        const into = (A.eventToAudioTime(ev) - at.t) / band.beatDur();
        const prevBar = (at.bi - 1 + bars.length) % bars.length;
        const ok = bi === at.bi || (bi === prevBar && into < 0.6);
        checks++; if (ok) right++;
        E.record('repertoire', t.id, ok);
        flash(barEls[bi], ok ? 'right' : 'wrong');
        if (!ok) flash(barEls[at.bi], 'truth');
        const sec = sectionOf(at.bi);
        nowLbl.textContent = ok ? '✓ Bar ' + (at.bi + 1) + (sec ? ' · ' + sec : '') : 'The band is in bar ' + (at.bi + 1) + (sec ? ' (' + sec + ')' : '') + '. Find your place.';
        tally.textContent = 'Form check: ' + right + ' of ' + checks;
        askAt = -1;
      }
      function report() {
        // your own tunes are not in the planner's catalogue, so only the presets report to it
        if (!t.mine && checks >= 3 && hooks.signal) hooks.signal('tune:' + t.id, { score: right / checks });
      }
      function play() {
        band = Band({
          bars, barsFor, range, groove: g, grooveId: t.groove, bpm: () => bpm, parts: WHO[pref.who][1], comp: pref.comp, feel: pref.feel, countIn: pref.countIn, melody: melForBand(),
          onCount: n => { nowLbl.textContent = n; },
          onChorus: () => { if (ramp) { bpm = Math.min(+tempo.max, bpm + ramp); setTimeout(() => { tempo.value = bpm; tempoText(tempoLbl, bpm); }, 0); } },
          onBeat: ({ bar: bi, beat, chorus, chord }) => {
            if (beat === 0) {
              curBar = bi;
              if (chorus !== shownCh) { const moved = shiftFor(chorus) !== shiftFor(shownCh); shownCh = chorus; if (moved) drawChart(); }
              highlight(bi);
              const sec = sectionOf(bi), k = shiftFor(chorus);
              where.textContent = 'Chorus ' + (chorus + 1) + ' · ' + (check ? '?' : 'bar ' + (bi + 1)) + ' / ' + bars.length + (sec && !check ? ' · ' + sec : '') + (k ? ' · ' + shiftName(k) : '');
              if (check) {
                if (askAt < 0 && chorus + bi > 0 && Math.random() < 0.18) { askAt = bi; nowLbl.textContent = 'Where are we? Tap the bar.'; }
                else if (askAt >= 0 && bi !== askAt && (bi - askAt + bars.length) % bars.length > 2) { askAt = -1; nowLbl.textContent = 'Listen…'; }
              }
            }
            followMelody(bi, beat);
            if (!check && (beat === 0 || chord !== lastChord)) { if (chord !== lastChord) showChord(chord); lastChord = chord; }
          }
        });
        let lastChord = null;
        shownCh = 0; drawChart();
        band.start();
        playBtn.textContent = '■ Stop'; ctx.setActive(true); ctx.timeSkill = 'repertoire';
      }
      stopTune = () => { report(); checks = 0; right = 0; };
      playBtn.onclick = () => { if (band) { stopLoop(); playBtn.textContent = '▶ Play changes'; } else play(); };
      tempo.oninput = () => { bpm = +tempo.value; tempoText(tempoLbl, bpm); };
      blindBtn.onclick = () => { blind = !blind; blindBtn.setAttribute('aria-pressed', String(blind)); blindBtn.textContent = blind ? 'Show chord names' : 'Hide chord names'; drawChart(); highlight(curBar); showChord(check ? null : barsFor(shownCh)[curBar][0]); };
      drillBtn.onclick = () => { if (drillCleanup) drillCleanup(); drillHolder.innerHTML = ''; drillCleanup = drill(drillHolder, t, bars); drillHolder.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    }
    function drill(holder, t, bars) {
      const all = bars.flat();
      const uniq = []; all.forEach(c => { if (!uniq.some(u => u.sym === c.sym)) uniq.push(c); });
      return Quiz(holder, ctx, () => {
        const c = choice(uniq);
        const want = c.seventh !== null ? [(c.root + c.third) % 12, (c.root + c.seventh) % 12] : [(c.root + c.third) % 12, (c.root + c.fifth) % 12];
        const step2 = c.seventh !== null ? c.label7 : '5th';
        const combos = [];
        // answer choices: correct pair + plausible wrong pairs
        const key = p => flatName(p[0]) + ' & ' + flatName(p[1]);
        const cands = [want, [(c.root + (c.third === 4 ? 3 : 4)) % 12, want[1]], [want[0], (c.root + (c.seventh === 10 ? 11 : 10)) % 12], [(c.root + 7) % 12, c.root], [(want[0] + 1) % 12, (want[1] + 11) % 12]];
        cands.forEach(p => { if (!combos.some(x => key(x) === key(p))) combos.push(p); });
        const opts = shuffle(combos.slice(0, 4));
        const voiceIt = () => A.strum(guitarMidis(c.root, c.iv), A.now() + 0.05, 0.6, 0.02, 1.6);
        return {
          eyebrow: t.name, prompt: prettySym(c.sym) + ': 3rd & ' + (c.seventh !== null ? c.label7 : '5th') + '?',
          sub: 'Pick the guide tones, then find them on the neck above.', play: voiceIt, replayLabel: 'Hear chord', noAutoplay: false,
          choices: opts.map(p => ({ id: key(p), label: key(p) })), answer: key(want),
          onResult: (ok, id, rt) => E.record('repertoire', t.id, ok, { rt }),
          explain: () => '3rd = ' + flatName(want[0]) + ', ' + step2 + ' = ' + flatName(want[1]) + '. Resolve each by step into the next chord.'
        };
      });
    }
    if (ctx.params.draft) editTune(null, ctx.params.draft); else if (tune) openTune(tune); else showList();
    return () => { stopLoop(); if (drillCleanup) drillCleanup(); dropNotes(); };
  }
});

tool('technique', {
  item: ['exercise'], tab: 'play', skill: 'technique', title: 'Technique ladders', eyebrow: 'Play · speed with control',
  desc: 'Play with the click. Clean? It goes up 4 bpm. Two sloppy runs in a row? It drops 8. Your best clean tempo is tracked against a goal.',
  render(body, ctx) {
    const holder = h('div', { class: 'section' }); body.append(holder);
    let loop = null, countTimer = null;
    function stopAll() { if (loop) loop.stop(); loop = null; clearInterval(countTimer); ctx.setActive(false); }
    const dropExtra = () => { if (ctx._cleanupExtra) { ctx._cleanupExtra(); ctx._cleanupExtra = null; } };
    function list() {
      stopAll(); dropExtra(); ctx.dock(null); ctx.head(null); holder.innerHTML = '';
      const tl = h('div', { class: 'tools' });
      D.EXERCISES.forEach(ex => {
        const t = E.state.tech[ex.id];
        tl.append(withStar(h('button', { class: 'tile', onclick: () => open(ex) }, h('span', { class: 't-title', text: ex.name }),
          h('span', { class: 't-desc' }, bar(t && t.best ? 100 * t.best / ex.target : 0, 'brass')),
          h('span', { class: 't-meter', text: (t && t.best ? t.best : '—') + ' / ' + ex.target })), 'tech', ex.id, ex.name));
      });
      holder.append(tl);
    }
    function open(ex) {
      ctx.showItem({ exercise: ex.id });
      stopAll(); dropExtra(); holder.innerHTML = '';
      const t = E.techState(ex.id);
      const card = h('div', { class: 'card' });
      ctx.thing('tech', ex.id, { all: ['All exercises', () => ctx.toList(list)] });
      const guide = D.TECHNIQUES.find(g => g.id === ex.id);
      const VX = ex.vars || {};
      const page = stage({ play: card, read: [h('p', { class: 'small', text: ex.how }),
        VX.cue ? h('p', { class: 'small cue', text: '🎧 ' + VX.cue }) : null,
        VX.burst ? h('p', { class: 'small muted', text: 'Burst: ' + VX.burst }) : null,
        guide ? h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => techniquePage(guide, () => openTool('technique', { params: { exercise: ex.id } })) }, 'Read the full guide: how, why and what to listen for →')) : null] });
      holder.append(page);
      // the variation being played keeps its own tempo and best (E.techVar); an exercise with none, the exercise's
      const VN = ex.mode === 'count' ? 0 : (VX.variations || []).length, vNow = () => (VN ? ((((E.state.settings.techVar || {})[ex.id] || 0) % VN) + VN) % VN : undefined), now = () => (VN ? E.techVar(ex.id, vNow()) : t);
      const best = h('p', { class: 'small muted' });
      const progress = h('div');
      function refreshStats() {
        best.textContent = 'Best clean: ' + (now().best || '—') + (now() !== t && t.best > now().best ? ' in this variation, ' + t.best + ' in any' : '') + ' · Goal: ' + ex.target + (ex.mode === 'count' ? ' changes per minute' : ' bpm');
        progress.innerHTML = ''; progress.append(bar(100 * (t.best || 0) / ex.target, 'brass'));
      }
      if (ex.mode === 'count') {
        let count = 0, left = 60;
        const big = h('div', { class: 'big-number mono', text: '0' });
        const clock = h('div', { class: 'phase', role: 'timer', 'aria-label': 'Time left', text: '60 s' });
        const startBtn = h('button', { class: 'btn primary' }, '▶ Start');
        const add = () => { if (left > 0 && left < 60) { count++; big.textContent = count; paintPair(); } };
        const padObj = TapPad(add, 'Tap once per clean change');
        /* the mic counts for you: two chords picked, and every time the other one sounds is a change (src/chordsym.js) */
        const SYMS = ['C', 'Cadd9', 'A', 'Am', 'Am7', 'A7', 'G', 'G7', 'E', 'Em', 'Em7', 'E7', 'D', 'Dm', 'D7', 'Dsus4', 'F', 'Fmaj7', 'B7', 'Bm', 'Bb', 'F#m', 'C#m', 'Gm', 'Cm', 'Dm7', 'Cmaj7'];
        const saved = E.state.settings.changePair || {}, pair = [SYMS.includes(saved.a) ? saved.a : 'C', SYMS.includes(saved.b) ? saved.b : 'G'], key = () => pair.slice().sort().join(' '), bests = () => E.state.settings.changeBest || {};
        let want = 0, ear = null, off = null;
        const pairEl = h('div', { class: 'chg-pair' }), pairBest = h('p', { class: 'small muted' });
        const save = () => { E.setSetting('changePair', { a: pair[0], b: pair[1] }); want = 0; paintPair(); };
        const pickers = pair.map((_, k) => { const sel = h('select', { 'aria-label': k ? 'Second chord' : 'First chord', onchange: () => { pair[k] = sel.value; save(); } }, SYMS.map(x => h('option', { value: x, text: prettySym(x) }))); sel.value = pair[k]; return sel; });
        const boxes = pair.map(() => h('div', { class: 'chg-box' }));
        pickers.forEach((sel, k) => pairEl.append(h('div', { class: 'stack chg-side' }, sel, boxes[k])));
        function paintPair() {
          card.classList.toggle('chg-on', !!countTimer); card.classList.toggle('chg-mic', mic.on);
          boxes.forEach((el, k) => { const c = parseChord(pair[k]), v = voicing(c.root, c.iv); el.classList.toggle('next', mic.on && left > 0 && left < 60 && want === k); el.replaceChildren(v ? chordBox(v, {}) : h('b', { text: prettySym(pair[k]) })); });
          pairBest.textContent = bests()[key()] ? 'Best for ' + pair.map(prettySym).join(' and ') + ': ' + bests()[key()] + ' a minute.' : 'New pair: any score is your best.';
        }
        const mic = MicToggle({ label: 'Count my changes', onLabel: 'Listening to your chords', hint: 'With the mic on, strum each chord once and it counts the changes. Without it, tap the pad.',
          onOn: () => {
            // the chord wanted now, unless the notes fit the one just played better: C and Am share two of three
            ear = ChordEar(Mic.sampleRate || A.ensure().sampleRate, { onChord: c => { if (left > 0 && left < 60 && pair[0] !== pair[1] && isChord(c.notes, parseSym(pair[want]), parseSym(pair[1 - want]))) { want = 1 - want; if (primed) add(); else { primed = true; paintPair(); } } } });
            const a = Mic.on('block', (buf, t0) => ear && ear.push(buf, t0)), b = Mic.on('onset', ev => { if (!ev.own && ear) ear.strum(ev.t); });
            off = () => { a(); b(); }; paintPair();
          },
          onOff: () => { if (off) off(); off = null; ear = null; paintPair(); } });
        let primed = false; // the first chord starts the count, it isn't a change yet
        card.append(best, progress, pairEl, pairBest, h('div', { class: 'spread' }, big, clock), padObj.el);
        [best, progress, pairBest].forEach(el => el.classList.add('chg-idle')); padObj.el.classList.add('chg-pad');
        ctx.dock({ play: startBtn, mic });
        paintPair();
        startBtn.onclick = () => {
          if (countTimer) { clearInterval(countTimer); countTimer = null; left = 60; clock.textContent = '60 s'; startBtn.textContent = '▶ Start'; ctx.setActive(false); paintPair(); return; }
          want = 0; primed = false;
          count = 0; left = 60; big.textContent = '0'; startBtn.textContent = '■ Stop'; ctx.setActive(true); A.ensure(); A.hit('clickHi', A.now() + 0.05);
          left = 59.9;
          const t0 = Date.now();
          countTimer = setInterval(() => {
            left = Math.max(0, 60 - (Date.now() - t0) / 1000);
            clock.textContent = Math.ceil(left) + ' s';
            if (left <= 0) { clearInterval(countTimer); countTimer = null; A.hit('clickHi', A.now() + 0.02); startBtn.textContent = '▶ Start'; ctx.setActive(false); E.techCount(ex.id, count); if (count > (bests()[key()] || 0)) E.setSetting('changeBest', Object.assign({}, bests(), { [key()]: count })); paintPair(); ctx.tick(1); refreshStats(); toast(count + ' changes in a minute'); }
          }, 100);
          paintPair();
        };
        refreshStats();
        ctx._cleanupExtra = () => { padObj.cleanup(); mic.cleanup(); };
        return;
      }
      const big = h('div', { class: 'big-number mono', text: now().bpm }), setBpm = v => { E.setTechBpm(ex.id, v, vNow()); big.textContent = now().bpm; };
      const sub = { '16ths': 4, '8ths': 2, '8th triplets': 3, '16th triplets': 6, quarters: 1 }[ex.unit] || 2;
      const playBtn = h('button', { class: 'btn primary' }, '▶ Click');
      const cleanBtn = h('button', { class: 'btn brass' }, 'Clean ✓');
      const sloppyBtn = h('button', { class: 'btn' }, 'Not clean');
      const note = h('p', { class: 'small muted mn-aside', 'data-name': 'How to use it', text: 'A bar counts you in, then play 4 bars per attempt. Be honest: clean means even, relaxed and in time. Each variation keeps its own tempo.' });
      // with the mic on, a meter shows where each note lands against the click
      // the grid follows the last click, so a burst does not leave the meter off the beat
      let lastClick = null;
      const meter = TimingMeter(() => (loop && lastClick ? lastClick : null), { idle: 'Start the click and play the exercise.', onClean: true });
      const meterBox = h('div', { hidden: true }, meter.el);
      const mic = MicToggle({ label: 'Check my timing', onLabel: 'Listening to your timing', hint: 'Wear headphones so the mic hears your guitar, not the click.',
        onOn: () => { meterBox.hidden = false; meter.reset(); meter.start('onset'); },
        onOff: () => { meterBox.hidden = true; meter.stop(); } });
      ctx._cleanupExtra = () => { meter.stop(); mic.cleanup(); };
      // Variations rotate (variable practice); each comes with a cue about the sound, not the hand
      const vars = VX.variations || [];
      let vi = (E.state.settings.techVar || {})[ex.id] || 0, rotate = (E.state.settings.techRotate ?? true);
      const varBox = h('div', { class: 'techvar' }), about = page.querySelector('.st-read');
      const vfb = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.1) });
      function drawVar() {
        varBox.innerHTML = '';
        if (!vars.length) return;
        const v = vars[vi % vars.length];
        const neck = v.positions && v.positions.length;
        const parts = panes([['Neck', neck ? vfb.el : null], ['How', h('div', { class: 'stack' }, h('p', { class: 'small', text: v.how }), v.focus ? h('p', { class: 'small muted', text: 'Listen for: ' + v.focus }) : '')]], 'technique');
        if (about) parts.about(about, 'How to play it');
        varBox.append(
          h('div', { class: 'spread tv-head' }, h('div', {}, h('span', { class: 'eyebrow' }, h('span', { class: 'tv-word', text: 'Variation ' }), (vi % vars.length + 1) + ' of ' + vars.length), h('b', { text: v.name })),
            h('div', { class: 'row' }, h('button', { class: 'mbtn', 'aria-label': 'Previous variation', onclick: () => { setVar(vi - 1); restart(); } }, '‹'), h('button', { class: 'mbtn', 'aria-label': 'Next variation', onclick: () => { setVar(vi + 1); restart(); } }, '›'))),
          parts,
          h('label', { class: 'check small mn-aside', 'data-name': 'Change variation' }, h('input', { type: 'checkbox', checked: rotate ? true : null, onchange: e => { rotate = e.target.checked; E.setSetting('techRotate', rotate); } }), 'Change variation after each attempt'));
        if (neck) vfb.mark(v.positions.map(([str, fr], k) => ({ s: 6 - str, f: fr, kind: k === 0 ? 'root' : 'tone', label: String(k + 1) })));
      }
      function setVar(i) { vi = ((i % vars.length) + vars.length) % vars.length; const o = Object.assign({}, E.state.settings.techVar || {}); o[ex.id] = vi; E.setSetting('techVar', o); drawVar(); big.textContent = now().bpm; refreshStats(); }
      const burstBtn = h('button', { class: 'btn small', title: VX.burst || 'One bar at +20% tempo, then back to normal' }, '⚡ Burst');
      card.append(varBox, best, progress, h('div', { class: 'row clean-row' }, cleanBtn, sloppyBtn, burstBtn, tapButton(v => { setBpm(v); restart(); })), mic.el, meterBox, note);
      ctx.dock({ play: playBtn, focus: () => varBox.querySelector('.fretwrap') || varBox, tempo: { label: big, step: 2, nudge: d => { setBpm(now().bpm + d); restart(); } }, mic });
      drawVar();
      let burstNext = false, burstOn = false; // a burst starts on the next downbeat and lasts one bar
      function start(at) {
        A.ensure();
        const stepDur = () => 60 / (now().bpm * (burstOn ? 1.2 : 1)) / sub;
        loop = A.Loop({ steps: 4 * sub, stepDur, onStep: (i, tt, cycle) => {
          // a bar to count you in: the beats only, high, and nothing is timed yet
          if (cycle === 0) { if (i % sub === 0) A.hit('clickHi', tt, 0.9); return; }
          if (cycle === 1 && i === 0) meter.reset();
          if (i === 0) { burstOn = burstNext; burstNext = false; }
          lastClick = { start: tt, step: stepDur() };
          if (i === 0) A.hit('clickHi', tt, 1); else if (i % sub === 0) A.hit('click', tt, 0.85); else A.hit('click', tt, 0.3);
        } });
        loop.start(at); playBtn.textContent = '■ Stop'; ctx.setActive(true);
      }
      burstBtn.onclick = () => { burstNext = true; if (!loop) start(); toast('Burst: one bar at ' + Math.round(now().bpm * 1.2) + ' bpm, then back'); };
      function restart() { lastClick = null; meter.reset(); if (loop) { loop.stop(); loop = null; start(); } }
      playBtn.onclick = () => { if (loop) { stopAll(); playBtn.textContent = '▶ Click'; } else { meter.reset(); start(); } };
      const sig = { clean: 0, notClean: 0 };
      const report = () => { if (hooks.signal) hooks.signal('tech:' + ex.id, sig); };
      const afterAttempt = () => { if (rotate && vars.length > 1) setVar(vi + 1); };
      cleanBtn.onclick = () => { sig.clean++; report(); const before = now().bpm; E.techResult(ex.id, true, vNow()); const up = now().bpm; afterAttempt(); big.textContent = now().bpm; refreshStats(); restart(); toast('Clean at ' + before + (VN > 1 && rotate ? '. This variation goes to ' + up + ' bpm' : '. Next: ' + up + ' bpm')); };
      sloppyBtn.onclick = () => { sig.notClean++; report(); const before = now().bpm; E.techResult(ex.id, false, vNow()); const at = now().bpm; if (at < before) afterAttempt(); big.textContent = now().bpm; refreshStats(); restart(); toast(at < before ? 'Dropped to ' + at + ' bpm. Rebuild it clean.' : 'Stay at ' + at + ' and try again'); };
      refreshStats();
    }
    const wanted = D.EXERCISES.find(e => e.id === ctx.params.exercise);
    if (wanted) open(wanted); else list();
    return () => { stopAll(); ctx._cleanupExtra && ctx._cleanupExtra(); };
  }
});
