/* World Woodshed — the score on Guided score study's page: some bars of it, engraved by alphaTab (MPL-2.0, as in
   scoreview.js, and like it a chunk of its own), with notes painted, a place framed, and the bar being heard shaded.
   It only draws; the tool plays the notes itself, so it can play the melody or the chords alone. */
import * as alphaTab from '@coderline/alphatab';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const COLORS = { ask: [176, 110, 20], good: [31, 122, 77], bad: [178, 58, 44], with: [47, 103, 98] };
const TPQ = 960;

/* mount(el, xml, { staves, all, nums }) → Promise of { show(from, to, scale, line: all on one line, only: one staff by its number) → Promise, paint([{ notes, as }]), frame(bars | null), heard(bar | -1),
   resize(), destroy() }. staves: [{ part, staff }] in the order of the score's staves (src/score.js), the ones to draw; all: every
   staff; nums: the bar numbers as printed. */
export async function mount(el, xml, { staves, all, nums }) {
  const sheet = document.createElement('div'), over = document.createElement('div'), wrap = document.createElement('div');
  wrap.className = 'sv-sheet'; over.className = 'sv-over'; wrap.append(sheet, over); el.replaceChildren(wrap);
  const api = new alphaTab.AlphaTabApi(sheet, {
    core: { fontDirectory: BASE + 'font/', engine: 'svg', useWorkers: false, enableLazyLoading: false },
    display: { scale: 0.9, layoutMode: alphaTab.LayoutMode.Page, staveProfile: alphaTab.StaveProfile.Score, startBar: 1, barCount: 4, padding: [4, 16], barNumberDisplay: alphaTab.model.BarNumberDisplay.Hide, resources: { secondaryGlyphColor: '#000000', barNumberColor: '#00000000' } },
    notation: { elements: new Map([[alphaTab.NotationElement.ScoreTitle, false], [alphaTab.NotationElement.ScoreSubTitle, false], [alphaTab.NotationElement.ScoreArtist, false], [alphaTab.NotationElement.ScoreAlbum, false], [alphaTab.NotationElement.ScoreWords, false], [alphaTab.NotationElement.ScoreMusic, false], [alphaTab.NotationElement.ScoreWordsAndMusic, false], [alphaTab.NotationElement.ScoreCopyright, false], [alphaTab.NotationElement.GuitarTuning, false], [alphaTab.NotationElement.ChordDiagrams, false]]) },
    player: { playerMode: alphaTab.PlayerMode.Disabled, enablePlayer: false }
  });
  let waiting = [], framed = null, styled = [], dead = false, hot = null, hotAt = -1;
  const drawn = () => new Promise(r => { waiting.push(r); });
  api.postRenderFinished.on(() => { const w = waiting; waiting = []; placeFrame(); w.forEach(f => f()); });
  let failed = null;
  api.error.on(e => { failed = e instanceof Error ? e : new Error(String(e && e.message || e)); const w = waiting; waiting = []; w.forEach(f => f()); });
  const parts = [...new Set(staves.map(s => s.part))];
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(xml), api.settings);
  // a guitar part comes in with a tab staff's display; staves not studied are left out
  const tracks = parts.map(p => score.tracks[p]).filter(Boolean);
  const first = drawn();
  api.renderScore(score, tracks.map(t => t.index));
  await first;
  if (failed) throw failed;

  /* the heads of a note of src/score.js on the page: by staff, bar, time in the bar and pitch */
  function headsOf(n) {
    const st = all[n.staff], tr = st && score.tracks[st.part], staff = tr && tr.staves[Math.max(0, (parseInt(st.staff, 10) || 1) - 1)];
    if (!staff) return [];
    return n.at.flatMap(([bar, q]) => {
      const b = staff.bars[bar]; if (!b) return [];
      return b.voices.flatMap(v => v.beats).filter(x => Math.abs(x.playbackStart - q * TPQ) < 30 || Math.abs(x.displayStart - q * TPQ) < 30).flatMap(x => x.notes).filter(x => x.realValue === n.midi || Math.abs(x.realValue - n.midi) % 12 === 0).slice(0, 1);
    });
  }
  const M = alphaTab.model;
  /* A tie into the first bar on show has no note to start from there, which alphaTab can't draw: it is put aside while
     these bars are on show */
  let cut = [];
  function cutTies(from) {
    cut.forEach(([x, o]) => { x.isTieDestination = true; x.tieOrigin = o; }); cut = [];
    if (from) tracks.flatMap(t => t.staves).forEach(st => { const b = st.bars[from]; if (b) b.voices.flatMap(v => v.beats).flatMap(x => x.notes).forEach(x => { if (x.isTieDestination && x.tieOrigin && x.tieOrigin.beat.voice.bar.index < from) { cut.push([x, x.tieOrigin]); x.isTieDestination = false; x.tieOrigin = null; } }); });
  }
  function paint(list) {
    styled.forEach(x => { x.style = undefined; }); styled = [];
    list.forEach(({ notes, as }) => { const c = new M.Color(...COLORS[as], 255); notes.flatMap(headsOf).forEach(x => { x.style = new M.NoteStyle(); x.style.colors.set(M.NoteSubElement.StandardNotationNoteHead, c); x.style.colors.set(M.NoteSubElement.StandardNotationAccidentals, c); styled.push(x); }); });
  }
  let shownOnly = null;
  function boxOf(i) { const l = api.boundsLookup, b = l && l.findMasterBarByIndex(i); return b ? b.visualBounds : null; }
  function place(cls, b) { const d = document.createElement('div'); d.className = cls; Object.assign(d.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' }); over.append(d); return d; }
  function placeFrame() {
    over.replaceChildren(); hot = null;
    // the printed bar numbers (alphaTab counts a pickup as 1)
    const l = api.boundsLookup;
    if (l && nums) l.staffSystems.forEach(s => { const b = s.bars[0]; if (b) { const d = place('sv-num', { x: b.visualBounds.x, y: b.visualBounds.y - 14, w: 40, h: 14 }); d.textContent = nums[b.index] || ''; } });
    if (framed) framed.forEach(i => { const b = boxOf(i); if (b) place('sv-frame', b); });
  }
  return {
    async show(from, to, scale, line, only = null) {
      if (dead) return;
      failed = null; cutTies(from);
      const st = only === null ? null : all[only], mine = st ? score.tracks[st.part] : null, k = st ? Math.max(0, (parseInt(st.staff, 10) || 1) - 1) : 0;
      tracks.forEach(t => t.staves.forEach((x, i) => { x.showStandardNotation = !mine || (t === mine && i === k); }));
      api.settings.display.startBar = from + 1; api.settings.display.barCount = to - from;
      if (scale) api.settings.display.scale = scale;
      api.settings.display.layoutMode = line ? alphaTab.LayoutMode.Horizontal : alphaTab.LayoutMode.Page;
      api.updateSettings();
      const d = drawn(); if (only === shownOnly) api.render(); else { shownOnly = only; api.renderTracks(mine ? [mine] : tracks); } await d;
      if (failed) throw failed;
    },
    paint, frame(bars) { framed = bars; placeFrame(); const f = over.querySelector('.sv-frame'); if (f) el.scrollLeft = Math.max(0, f.offsetLeft - 60); },
    /* shade the bar being heard, and keep it in view */
    heard(i) { if (i === hotAt && hot) return; hotAt = i; if (hot) hot.remove(); hot = null; const b = i >= 0 && boxOf(i); if (b) hot = place('sv-hot', b); },
    destroy() { dead = true; try { api.destroy(); } catch (e) { /* already gone */ } el.replaceChildren(); }
  };
}
