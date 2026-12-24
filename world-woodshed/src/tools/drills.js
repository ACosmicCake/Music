import D from '../data.js';
import A from '../audio.js';
import E from '../engine.js';
import { h, toast, tool, openTool, Fretboard, hooks, isMini } from '../ui/core.js';
import { playRhythmStep, RhythmGrid } from './rhythm.js';
import { parseChord, prettySym } from '../theory.js';
import { renderStaff } from '../notation.js';
import { MicToggle, TimingMeter } from '../ui/mic.js';
import Cur from '../curriculum.js';
import { favStar, favList } from '../ui/favs.js';
import { Band } from '../band.js';
import { loadDrills, drawWhenLoaded } from '../content/lazy.js';
import { SoloTips } from '../ui/solo.js';
import { phraseGrid, patternGrid, backingRows, offBeat } from '../countgrid.js';
import { placeFrets } from '../notate.js';
import { kyamNames } from '../kyam.js';
import { PLAYERS } from '../taste.js';
import { spotifyWeb, openSpotify } from '../spotify.js';
import { BioFold } from '../ui/bio.js';
import { stage, panes } from '../ui/layout.js';
import { Fold, Folds, openFold } from '../ui/folds.js';

/* ======================================================
   STYLE DRILLS: the exercises a teacher of each tradition would give, with a backing loop,
   variations that rotate (variable practice), notation, a tempo ladder and mic timing
   ====================================================== */
const FOCUS = { rhythm: 'Rhythm', technique: 'Technique', melody: 'Melody', harmony: 'Harmony', ear: 'Ear' };
const regionName = id => (D.REGIONS.find(r => r.id === id) || { name: id }).name;
const yt = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);

/* A backing loop for a drill. Each pass through it is a "round". */
function Backing(d, getBpm, onRound) {
  const b = d.backing || {};
  let loop = null, band = null, anchor = 0; // anchor: the time of a recent step, so a tempo change keeps the timing meter on the grid
  const r = b.rhythm ? D.RHYTHMS.find(x => x.id === b.rhythm) : null;
  const g = b.groove ? D.GROOVES[b.groove] : null;
  const bars = g ? (b.bars && b.bars.length ? b.bars : ['C']).map(x => x.split(' ').map(parseChord).filter(Boolean)) : null;
  const click = !r && !g ? Object.assign({ beats: 4, sub: 2 }, b.click || {}) : null;
  const spec = r ? { steps: r.steps, spb: r.spb } : g ? { steps: g.steps * bars.length, spb: g.spb } : { steps: click.beats * click.sub, spb: click.sub };
  return {
    spec, rhythm: r, bars,
    get loop() { return loop; },
    get anchor() { const x = band && band.barAt(Infinity); return x ? x.t : anchor || (loop && loop.startTime) || 0; },
    start() {
      A.ensure();
      let lastCycle = -1;
      if (g) { // chord backings play on the band: walking or pattern bass, voice-led comping, drums
        band = Band({ bars, groove: g, grooveId: b.groove, bpm: getBpm, parts: { drums: true, comp: true, bass: true }, comp: 'piano', feel: 'walk', countIn: false,
          onBeat: ({ bar, beat, chorus }) => { if (bar === 0 && beat === 0 && chorus !== lastCycle) { lastCycle = chorus; onRound(chorus); } if (this.onStepVisual) this.onStepVisual(bar * g.steps + beat * g.spb); } });
        loop = { startTime: band.start(), stop: () => band.stop() };
        return;
      }
      loop = A.Loop({
        steps: spec.steps, stepDur: () => 60 / getBpm() / spec.spb,
        onStep: (i, t) => {
          anchor = t;
          if (r) playRhythmStep(r, i, t);
          else {
            const beat = i % click.sub === 0;
            A.hit(i === 0 ? 'clickHi' : 'click', t, beat ? 0.85 : 0.3);
          }
        },
        onVisual: (i, cycle) => { if (i === 0 && cycle !== lastCycle) { lastCycle = cycle; onRound(cycle); } if (this.onStepVisual) this.onStepVisual(i); }
      });
      loop.start();
    },
    stop() { if (loop) loop.stop(); loop = null; band = null; anchor = 0; },
    chordAt(i) { if (!g) return null; const bi = Math.floor(i / g.steps), st = i % g.steps, bar = bars[bi]; return bar.length === 1 ? bar[0] : bar[st < g.steps / 2 ? 0 : 1]; }
  };
}

/* Where each note falls on the counts, bar by bar, with the backing's part above it (src/countgrid.js) */
export function CountGrid(g) {
  const wrap = h('div', { class: 'cgrid' });
  const n = g.labels.length, cols = '--n: ' + n; // the columns are set in styles.css, narrower in the compact layout
  const starts = new Set(g.starts || []), beat = j => starts.has(j);
  g.bars.forEach((bar, bi) => {
    const box = h('div', { class: 'cg-bar' });
    if (g.bars.length > 1) box.append(h('span', { class: 'eyebrow', text: 'Bar ' + (bi + 1) }));
    box.append(h('div', { class: 'crow', style: cols }, h('span', { class: 'rname', text: 'count' }),
      (bar.labels || g.labels).map((l, j) => h('span', { class: 'lab' + (beat(j) ? ' gstart' : '') + (/^\d+$/.test(l) ? ' beat' : ''), text: l }))));
    bar.rows.forEach(r => box.append(h('div', { class: 'crow' + (r.you ? ' you' : ''), style: cols }, h('span', { class: 'rname', text: r.name }),
      r.cells.map((c, j) => h('span', { class: 'cell' + (c.kind ? ' ' + c.kind : '') + (beat(j) ? ' gstart' : ''), text: n <= 8 ? c.text : '' })))));
    if (bar.play) box.append(h('p', { class: 'small cplay', text: bar.play }));
    wrap.append(box);
  });
  return wrap;
}

/* Tab under a drill's staff: the variation's own [string, fret] per struck note when it gives them (string 1 the
   highest, as in positions), else placed on the player's tuning */
function drillTab(v) {
  const flat = v.bars.flat(), out = flat.map(() => null);
  const struck = flat.map((n, i) => (n.m === null || n.m === undefined ? -1 : i)).filter(i => i >= 0);
  if (Array.isArray(v.tab)) struck.forEach((i, k) => { const p = v.tab[k]; if (p) out[i] = { si: 6 - p[0], f: p[1] }; });
  else { const frets = placeFrets(struck.map(i => flat[i].m), E.STRINGS.map(st => st.midi)); struck.forEach((i, k) => { out[i] = frets[k]; }); }
  return out;
}
/* Names under the notes: the variation's own (v.names, '_' for none), or the Vietnamese ký âm when the drill
   gives the pitch of hò (d.ho or v.ho, a MIDI note) */
function names(d, v) {
  if (v.names) return v.names.trim().split(/\s+/).map(x => (x === '_' ? '' : x));
  const ho = v.ho ?? d.ho;
  return ho == null ? null : kyamNames(v.bars.flat(), ho, v.hoi || d.hoi);
}

tool('drill', {
  item: ['drill'], tab: 'skills', skill: null, title: 'Style drills', eyebrow: 'Play · exercises from each tradition',
  desc: 'Concrete exercises for every style, with a backing loop, notation, variations that change as you go, and a tempo that climbs when you play clean.',
  render(body, ctx) {
    const holder = h('div', { class: 'section' }); body.append(holder);
    let back = null, cleanupExtra = null;
    const stopAll = () => { if (back) back.stop(); back = null; if (cleanupExtra) { cleanupExtra(); cleanupExtra = null; } ctx.setActive(false); };
    /* Favourite drills: settings.favDrills, a list of drill ids, starred on a tile or on the drill's own page. */
    const favs = () => favList().filter(f => f.kind === 'drill').map(f => f.id);
    const starBtn = (d, onChange) => favStar('drill', d.id, d.name, onChange);
    let relist = null;
    const drillTile = d => {
      const best = (E.state.settings.drillBest || {})[d.id];
      return h('div', { class: 'dtile' }, h('button', { class: 'tile', onclick: () => open(d) }, h('span', { class: 't-title', text: d.name }), h('span', { class: 't-desc', text: FOCUS[d.focus] + ' · level ' + d.level + ' · ' + d.goal }), h('span', { class: 't-meter', text: best ? best + ' bpm' : '' })),
        starBtn(d, () => { if (relist) relist(); }));
    };
    /* The drills listed by style (the regions, your ranked styles first) or by musician (PLAYERS, your favourites
       first, each with their drills, tunes and records) or only your favourites. The choice is kept in settings.drillsBy. */
    function list(filter = 'all', scrollTo) {
      ctx.dock(null); ctx.head(null);
      stopAll(); holder.innerHTML = ''; relist = null;
      const by = ['musician', 'favourites'].includes(E.state.settings.drillsBy) ? E.state.settings.drillsBy : 'style';
      relist = by === 'favourites' ? () => list(filter) : null;
      holder.append(h('div', { class: 'seg' }, [['style', 'By style'], ['musician', 'By musician'], ['favourites', '★ Favourites']].map(([k, t]) =>
        h('button', { 'aria-pressed': by === k ? 'true' : 'false', onclick: () => { E.setSetting('drillsBy', k); list(filter); } }, t))));
      holder.append(h('div', { class: 'chips' }, [['all', 'All']].concat(Object.entries(FOCUS)).map(([k, t]) => h('button', { class: 'chip', 'aria-pressed': k === filter ? 'true' : 'false', onclick: () => list(k) }, t))));
      if (by === 'musician') { byMusician(filter, scrollTo); return; }
      if (by === 'favourites') {
        const ds = favs().map(id => D.DRILLS.find(d => d.id === id)).filter(d => d && (filter === 'all' || d.focus === filter));
        holder.append(ds.length ? h('div', { class: 'tools' }, ds.map(drillTile))
          : h('p', { class: 'muted', text: favs().length ? 'None of your favourites is a ' + FOCUS[filter].toLowerCase() + ' drill.' : 'No favourite drills yet. Tap ☆ beside any drill, or on its page, to keep it here.' }));
        return;
      }
      const pri = (Cur.prefs().styles || []);
      const styles = [...new Set(D.DRILLS.map(d => d.style))].sort((a, b) => (pri.indexOf(a) < 0 ? 99 : pri.indexOf(a)) - (pri.indexOf(b) < 0 ? 99 : pri.indexOf(b)));
      const folds = [];
      styles.forEach(st => {
        const ds = D.DRILLS.filter(d => d.style === st && (filter === 'all' || d.focus === filter));
        if (!ds.length) return;
        const played = ds.filter(d => (E.state.settings.drillBest || {})[d.id]).length;
        folds.push(Fold('drill:' + st, regionName(st), ds.length + (ds.length === 1 ? ' drill' : ' drills') + (played ? ', ' + played + ' played' : '') + (pri.includes(st) ? ' · your focus' : ''),
          () => h('div', { class: 'tools' }, ds.map(drillTile))));
      });
      holder.append(Folds(folds));
    }
    function byMusician(filter, scrollTo) {
      const fav = Cur.prefs().players || [];
      const order = PLAYERS.slice().sort((a, b) => fav.includes(b.id) - fav.includes(a.id));
      if (scrollTo) openFold('player:' + scrollTo);
      holder.append(Folds(order.map(pl => {
        const on = fav.includes(pl.id);
        const ds = D.DRILLS.filter(d => (d.players || []).includes(pl.id) && (filter === 'all' || d.focus === filter)).sort((a, b) => a.level - b.level);
        const ts = D.TUNES.filter(t => (t.players || []).includes(pl.id));
        const star = h('button', { class: 'chip', 'aria-pressed': String(on), onclick: () => {
          Cur.setPrefs({ players: on ? fav.filter(x => x !== pl.id) : fav.concat([pl.id]) }); list(filter, pl.id);
        } }, on ? '★ Favourite' : '☆ Favourite');
        const f = Fold('player:' + pl.id, (on ? '★ ' : '') + pl.name, regionName(pl.style) + ' · ' + ds.length + (ds.length === 1 ? ' drill' : ' drills'), () => [
          h('div', { class: 'row' }, star),
          h('p', { class: 'small muted', text: pl.blurb }),
          BioFold(pl.id, pl.name),
          ds.length ? h('div', { class: 'tools' }, ds.map(drillTile)) : h('p', { class: 'small muted', text: 'No ' + FOCUS[filter].toLowerCase() + ' drills for ' + pl.name + ' yet.' }),
          ts.length ? h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Tunes for the band' }),
            h('div', { class: 'chips' }, ts.map(t => h('button', { class: 'chip', onclick: () => openTool('repertoire', { params: { tune: t.id } }) }, t.name)))) : '',
          (pl.records || []).length ? h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Records to hear' }),
            h('ul', { class: 'list small player-records' }, pl.records.map(([work, when, note]) => {
              const q = pl.name + ' ' + work;
              return h('li', {}, h('a', { href: spotifyWeb(q), target: '_blank', rel: 'noopener', onclick: ev => openSpotify(ev, q) }, work + ' ↗'),
                ' · ' + when + (note ? ', ' + note : ''));
            }))) : null]);
        f.id = 'pl-' + pl.id; f.classList.add('player-hub');
        return f;
      })));
      if (scrollTo) { const el = document.getElementById('pl-' + scrollTo); if (el) el.scrollIntoView({ block: 'start' }); }
    }
    function open(d) {
      ctx.showItem({ drill: d.id }); openFold('drill:' + d.style);
      ctx.thing('drill', d.id, { all: ['All drills', () => ctx.toList(() => list())] });
      stopAll(); holder.innerHTML = '';
      const vars = d.variations || [];
      const saved = E.state.settings.drillBpm || {};
      let bpm = saved[d.id] || d.tempo[0], vi = (E.state.settings.drillVar || {})[d.id] || 0, // where you left it
         rotateEvery = E.state.settings.drillRotate ?? 2;
      const sig = { clean: 0, notClean: 0 };
      const report = () => { if (hooks.signal) hooks.signal('drill:' + d.id, sig); };
      const card = h('div', { class: 'card' });
      const bpmLbl = h('div', { class: 'big-number mono', text: bpm });
      const playBtn = h('button', { class: 'btn primary' }, '▶ Play');
      const roundLbl = h('span', { class: 'mono small muted' });
      const varBox = h('div', { class: 'techvar' }), gridHome = h('div');
      let parts = null, about = null;
      const fb = Fretboard({ onTap: (si, f) => A.note(E.STRINGS[si].midi + f, A.now() + 0.01, 0.8, 1.1) });
      const chordLbl = h('div', { class: 'prompt' });
      back = Backing(d, () => bpm, cycle => {
        roundLbl.textContent = 'Round ' + (cycle + 1);
        if (cycle > 0 && rotateEvery && cycle % rotateEvery === 0 && vars.length > 1) setVar(vi + 1);
      });
      const grid = back.rhythm ? RhythmGrid(back.rhythm) : null;
      back.onStepVisual = i => { if (grid) grid.setNow(i); const c = back.chordAt(i); if (c) chordLbl.textContent = prettySym(c.sym); };
      function setTempo(v) { bpm = Math.max(30, Math.min(400, Math.round(v))); bpmLbl.textContent = bpm; const o = Object.assign({}, E.state.settings.drillBpm || {}); o[d.id] = bpm; E.setSetting('drillBpm', o); }
      function setVar(i) { if (!vars.length) return; vi = ((i % vars.length) + vars.length) % vars.length; E.setSetting('drillVar', Object.assign({}, E.state.settings.drillVar || {}, { [d.id]: vi })); drawVar(); }
      function drawVar() {
        varBox.innerHTML = '';
        if (!vars.length) { if (grid) gridHome.append(grid.el); return; }
        const v = vars[vi] || vars[vi = 0], notes = h('div', { class: 'stack' });
        varBox.append(h('div', { class: 'spread tv-head' }, h('div', {}, h('span', { class: 'eyebrow' }, h('span', { class: 'tv-word', text: 'Variation ' }), (vi + 1) + ' of ' + vars.length), h('b', { text: v.name })),
          h('div', { class: 'row' }, h('button', { class: 'mbtn', 'aria-label': 'Previous variation', onclick: () => setVar(vi - 1) }, '‹'), h('button', { class: 'mbtn', 'aria-label': 'Next variation', onclick: () => setVar(vi + 1) }, '›'))));
        const how = h('p', { class: 'small', text: v.how }); // under what you play from
        if (v.bars && v.bars.length) {
          try {
            // n.ch: every pitch of a double stop or chord on one stem (src/content/drills-montunos.js), n.m its top note
            const staff = renderStaff({ bars: v.bars.map(bar => bar.map(n => ({ midi: n.m === null || n.m === undefined ? null : n.m + 12, chord: n.ch ? n.ch.map(m => m + 12) : undefined, dur: n.d, dot: !!n.dot, spell: n.sp || v.spell }))), key: v.key || 'C', time: v.time || '4/4', width: Math.min(720, card.clientWidth || 680),
              tab: d.tab || v.tab ? drillTab(v) : null, lyrics: names(d, v) });
            notes.append(h('div', { class: 'drill-staff' }, staff.el));
          } catch (e) { console.error(e); }
          const play = h('button', { class: 'btn small ghost', onclick: () => {
            A.ensure(); A.fresh(); let t = A.now() + 0.05; const [tn, td] = (v.time || '4/4').split('/').map(Number);
            // ♪ rhythms count eighths; in 6/8, 9/8 and 12/8 the beat is a dotted quarter
            const q = 60 / bpm * (back && back.rhythm && back.rhythm.unit === '♪' ? 2 : td === 8 && tn % 3 === 0 && tn > 3 ? 2 / 3 : 1);
            v.bars.flat().forEach(n => { const len = { w: 4, h: 2, q: 1, 8: 0.5, 16: 0.25 }[n.d] * (n.dot ? 1.5 : 1) * q; if (n.m !== null && n.m !== undefined) (n.ch || [n.m]).forEach((m, k) => A.note(m + (n.up || 0), t + k * 0.012, n.ch ? 0.6 : 0.75, len * 0.95)); t += len; }); // n.up: a pressed note (nhấn), in semitones
          } }, '▶ Hear the phrase');
          notes.append(play);
        } else notes.append(how);
        const dg = d.grid || {}, backRows = backingRows(d.backing, D);
        const cg = v.grid ? patternGrid(Object.assign({}, dg, v.grid), { backing: backRows })
          : v.bars && v.bars.length ? phraseGrid(v.bars, { time: v.time, key: v.key, spell: v.spell, count: v.count || dg.count, backing: backRows }) : null;
        // a phrase whose notes all fall on the beat needs no grid, unless counting is the point of the drill
        const count = cg && (v.grid || d.grid || d.focus === 'rhythm' || offBeat(cg)) ? h('div', { class: 'stack', style: { gap: '4px' } }, h('span', { class: 'eyebrow', text: 'Count it' }), CountGrid(cg)) : null;
        const neck = v.positions && v.positions.length;
        if (neck) fb.mark(v.positions.map(([str, fr], k) => ({ s: 6 - str, f: fr, kind: k === 0 ? 'root' : 'tone', label: String(k + 1) })));
        // the backing's own grid has its place under the drill; on the smallest phones it is the count when the phrase has none
        const own = isMini() && !count && grid;
        if (grid && !own) gridHome.append(grid.el);
        parts = panes([[how.parentNode ? 'How' : 'Notes', notes], ['Count', count || (own ? grid.el : null)], ['Neck', neck ? fb.el : null], ['How', how.parentNode ? null : how]], 'drill');
        if (about) parts.about(about, 'How to play it');
        varBox.append(parts);
      }
      const meter = TimingMeter(() => (back && back.loop ? { start: back.anchor, step: 60 / bpm / back.spec.spb } : null), { idle: 'Press Play and play along.' });
      const meterBox = h('div', { hidden: true }, meter.el);
      const mic = MicToggle({ label: 'Check my timing', onLabel: 'Listening to your timing', hint: 'Headphones help: the mic should hear your guitar, not the backing.',
        onOn: () => { meterBox.hidden = false; meter.reset(); meter.start('onset'); }, onOff: () => { meterBox.hidden = true; meter.stop(); } });
      cleanupExtra = () => { meter.stop(); mic.cleanup(); };
      const b = d.backing || {};
      const backingName = b.rhythm ? (back.rhythm ? back.rhythm.name : b.rhythm) : b.groove ? D.GROOVES[b.groove].name + (b.bars ? ': ' + b.bars.map(prettySym).join(' · ') : '') : 'Click';
      const unit = back.rhythm && back.rhythm.unit ? back.rhythm.unit + '/min' : 'bpm';
      const listen = d.listen ? h('p', { class: 'small' }, 'Hear it: ', h('a', { href: yt(d.listen.artist + ' ' + d.listen.work), target: '_blank', rel: 'noopener' }, d.listen.artist + ', ' + d.listen.work + ' ↗')) : null;
      const page = stage({ play: card, read: [
        h('p', { class: 'lede', text: d.goal }),
        h('p', { class: 'small muted', text: d.why }),
        h('ol', { class: 'list steps' }, d.steps.map(x => h('li', { text: x }))),
        SoloTips(d.solo, 'How to solo or make up your own'), listen] });
      about = page.querySelector('.st-read');
      holder.append(page);
      card.append(
        tuningNote(d),
        varBox,
        h('div', { class: 'spread mn-aside', 'data-name': 'Backing' }, h('p', { class: 'small muted', text: 'Backing: ' + backingName + ' · goal ' + d.tempo[1] + ' ' + unit }), roundLbl),
        back.bars ? chordLbl : '', gridHome,
        h('div', { class: 'row clean-row' },
          h('button', { class: 'btn brass', onclick: () => { sig.clean++; report(); const best = Object.assign({}, E.state.settings.drillBest || {}); best[d.id] = Math.max(best[d.id] || 0, bpm); E.setSetting('drillBest', best); const was = bpm; setTempo(Math.max(bpm, Math.min(d.tempo[1] + 20, bpm + 4))); setVar(vi + 1); toast(bpm > was ? 'Clean. Up to ' + bpm : 'Clean at ' + bpm + ', well past the goal.'); } }, 'Clean ✓ +4'),
          h('button', { class: 'btn', onclick: () => { sig.notClean++; report(); setTempo(Math.max(30, bpm - 6)); toast('Back to ' + bpm + '. Rebuild it clean.'); } }, 'Not clean')),
        h('div', { class: 'row mn-aside', 'data-name': 'Change variation' }, h('span', { class: 'small muted', text: 'Change variation every' }),
          (() => { const s2 = h('select', { 'aria-label': 'Rounds per variation' }); [[0, 'never (stay)'], [1, 'round'], [2, '2 rounds'], [4, '4 rounds']].forEach(([v, t]) => s2.append(h('option', { value: String(v), selected: v === rotateEvery ? true : null, text: t }))); s2.onchange = () => { rotateEvery = +s2.value; E.setSetting('drillRotate', rotateEvery); }; return s2; })()),
        mic.el, meterBox);
      function tuningNote(d) {
        const t = d.tuning && E.TUNINGS.find(x => x.id === d.tuning);
        if (!t || E.guitar().tuning === t.id) return '';
        const cur = (E.TUNINGS.find(x => x.id === E.guitar().tuning) || E.TUNINGS[0]).name;
        return h('div', { class: 'callout' }, h('p', { class: 'small', text: 'This drill is written for ' + t.name + ' tuning (' + t.midi.map(m => D.NOTE_NAMES[m % 12]).join(' ') + ', low to high); the app is set to ' + cur + ', so the fretboard and tab would show other frets.' }),
          h('div', { class: 'row' }, h('button', { class: 'btn small brass', onclick: () => { E.setGuitar({ tuning: t.id }); toast('The whole app now uses ' + t.name + '. Settings → Your guitar changes it back.'); open(d); } }, 'Use ' + t.name), h('button', { class: 'btn small ghost', onclick: () => openTool('tuner', { returnTab: 'skills' }) }, 'Reference tones')));
      }
      ctx.dock({ play: playBtn, tempo: { label: bpmLbl, unit, nudge: x => setTempo(bpm + x) }, mic, focus: () => varBox.querySelector('.drill-staff, .fretwrap, .cgrid') || varBox });
      drawVar();
      playBtn.onclick = () => { if (back.loop) { back.stop(); playBtn.textContent = '▶ Play'; ctx.setActive(false); } else { meter.reset(); back.start(); playBtn.textContent = '■ Stop'; ctx.setActive(true); } };
    }
    // the drill texts, phrases and variations load on first use (src/content/lazy.js)
    const stopLoad = drawWhenLoaded(loadDrills, holder, () => {
      const p = ctx.params || {}, start = D.DRILLS.find(d => d.id === p.drill);
      if (p.player && PLAYERS.some(x => x.id === p.player)) E.setSetting('drillsBy', 'musician');
      if (start) open(start); else list('all', p.player);
    });
    return () => { stopLoad(); stopAll(); };
  }
});
