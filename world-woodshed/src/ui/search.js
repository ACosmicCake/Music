/* World Woodshed — the search behind the magnifier: every song, tune, scale, chord, rhythm, drill, exercise, lesson,
   style, musician, record, tool, game, routine, page and setting, in one sheet over whatever is open (the matching is
   src/search.js). Its first row names what you are playing, on the stand. / or Ctrl+K opens it on a keyboard. */
import D from '../data.js';
import E from '../engine.js';
import { h, ui, TOOLS, openTool, go, hooks } from './core.js';
import { openThing } from './things.js';
import { toggleStand, standOpen, openStand } from './stand.js';
import { hasSong } from './nameit.js';
import { thing } from '../things.js';
import { find, keyed, chordText, norm } from '../search.js';
import { parseSym, pretty } from '../chordsym.js';
import { GYM } from '../content/gym.js';
import { PLAYERS } from '../taste.js';
import { loadScaleLib } from '../content/lazy.js';
import { libraryCards } from '../scalelib.js';
import { listEntries } from '../library.js';
import { songs, isTake } from './songs.js';
import './search.css';

const KEY = 'ww-search', SHOWN = 4, RECENT = 6;
export const GROUPS = {
  chord: 'Chord', mine: 'Your songs', tune: 'Tunes', scale: 'Scales', rhythm: 'Rhythms', drill: 'Drills', exercise: 'Exercises', setup: 'Reading setups', lesson: 'Lessons',
  style: 'Styles', player: 'Musicians', record: 'Records', tool: 'Tools', game: 'Games', routine: 'Your routines', page: 'Pages', setting: 'Settings'
};
/* Other words a tool goes by: what it is for, and names it had before */
const ALSO = {
  tuner: 'tune tuning strings cents', metronome: 'click beat tempo calibration latency timing', drone: 'tanpura sa pedal note', whatchord: 'finder identify name it magnifier', whatscale: 'finder identify name it magnifier',
  scalefinder: 'identifier find name it', chordbook: 'chord dictionary shapes voicings diagrams chord book', explorer: 'chords in a key scale explorer', circle: 'keys fifths key signatures',
  repertoire: 'backing band play along jam songs standards changes', drill: 'licks patterns', technique: 'tempo ladder speed exercises picking', sightread: 'reading sheet music notation score key signature drill keys sharps flats levels switchboard setups rhythm melody notes', chartread: 'lead sheet real book chords reading',
  notate: 'transcribe write notation tab musicxml midi', transcribe: 'slow down loop recording mp3 youtube pitch', recorder: 'record myself take', commute: 'bus walk hands free headphones car', away: 'no guitar without',
  rhythmtrain: 'smart rhythm trainer coach train pick for me what to work on never more',
  gym: 'polyrhythm tuplets dalcroze feel subdivision', rhythms: 'clave tala grooves drums percussion', degrees: 'solfege functional ear do re mi', intervals: 'anchor songs ear', dictation: 'melody ear write down', constraint: 'improvise rules ideas',
  phrases: 'improvise phrasing space', callresp: 'echo improvise answer', finish: 'target note landing chord tone resolve improvise solo guide tones', spell: 'chord notes names spelling theory 3rd 5th 7th', theoryquiz: 'theory review questions quiz lessons', frets: 'fret spacing microtonal bohlen pierce refret template', notenames: 'note reading staff bass clef treble', study: 'analyze analyse analysis score upload musicxml composing composition harmony guided', changes: 'chord progression minor seventh blues ii v i two five one turnaround tritone substitute', inversions: 'slash chord bass note bottom', singplay: 'voice sing solfege degree', spot: 'name note under finger reverse degree over chord', nearby: 'target guide tones 3rd 7th arpeggio land', rhythmdict: 'write down rhythm transcribe notate dictate sixteenths grid', motiflab: 'compose composing write motif develop inversion retrograde augmentation', answerphrase: 'compose composing write question answer period antecedent consequent', secondline: 'compose composing write counterpoint species bass line two voices', harmonise: 'harmonize compose composing write chords reharmonise reharmonize', borrow: 'compose composing write model contrafact template', eightbars: 'compose composing write miniature weekly challenge', ivnames: 'composing composition analysis interval distance third sixth staff', chordread: 'composing composition analysis harmony arpeggio broken inversion score', notejob: 'composing composition analysis nonchord tone passing suspension appoggiatura neighbour counterpoint', numeral: 'composing composition analysis roman numerals key signature cadence authentic half plagal deceptive secondary dominant', lines: 'composing composition analysis counterpoint voice leading contrary parallel fifths octaves', motif: 'composing composition analysis motive theme inversion retrograde augmentation diminution sequence', phrasemap: 'composing composition analysis form period sentence aaba structure', nokey: 'composing composition analysis atonal twelve tone serial row set modern', club: 'greenhouse cafe jazz bar', island: 'garden trees kelp animals real impact',
  fretboard: 'notes on the neck', pocket: 'chord switching changes portable practice device five 5 frets trainer barre finger exercises spider travel mini guitar', arpwarm: 'arpeggios', arpchanges: 'arpeggios progression', scalewarm: 'scales positions', free: 'just play', myscales: 'custom scale own', listening: 'listen albums records'
};
const HIDDEN = new Set(['lesson', 'scale', 'piece', 'rest']); // these need something to open
/* The settings, by the words on them: [name, section, more words, the words to show when they are not the name] */
const SETTINGS = [
  ['Tuning', 'Your guitar', 'dây lai drop d open g strings'], ['Capo', 'Your guitar', ''], ['Left-handed neck', 'Your guitar', 'lefty', 'Left-handed'], ['Note names', 'Your guitar', 'solfege do re mi letters'],
  ['Favourite players', 'Your music taste', 'musicians'], ['Spotify', 'Your music taste', 'connect listening'],
  ['Layout', 'Display and sounds', 'compact small phone jelly star'], ['Text size', 'Display and sounds', 'bigger font letters'], ['3D scenes', 'Display and sounds', 'battery flat club island'], ['Sound output', 'Display and sounds', 'crackle latency audio'],
  ['Guitar sound', 'Display and sounds', 'nylon steel synth'], ['Sounds', 'Display and sounds', 'download offline samples piano drums'], ['Daily reminder', 'Display and sounds', 'notification'],
  ['Bluetooth earphones', 'Bluetooth earphones', 'headphones earbuds airpods wireless late delay latency lag rhythm timing'], ['Microphone', 'Microphone', 'listen input'], ['Rhythm timing', 'Microphone', 'latency calibrate calibration delay'], ['Sensitivity', 'Microphone', 'mic quiet loud'],
  ['Reminders', 'Reminders', 'sing it posture straight back'],
  ['Sync between devices', 'Your progress on every device', 'github token phone laptop', 'Automatic sync'], ['Link another device', 'Your progress on every device', 'qr code', 'Automatic sync'], ['Backup', 'Your progress on every device', 'export import restore save file', 'Send my progress'],
  ['Real impact', 'Real impact for your practice', 'trees kelp plastic bottles'], ['Check for updates', 'App updates', 'version'], ['Reset progress', 'Reset progress', 'erase delete start over']
];
/* Pages that are not a tool: [id, name, line, words, open] */
const PAGES = [
  ['today', 'Practice', 'Your routines and today’s session', 'today home start session', () => go('today')],
  ['routine', 'Edit your routines', 'Blocks, minutes and order', 'routine new templates', () => go('routine')],
  ['plan', 'Your learning plan', 'Ranked styles, pace and daily goal', 'preferences goal streak smart practice', () => hooks.openPlan && hooks.openPlan()],
  ['progress', 'Progress', 'Goal, skills, weak spots and the journal', 'streak heatmap level', () => hash('progress')],
  ['stats', 'All statistics', 'Minutes and accuracy, week by week', 'charts graphs weekly review', () => hash('stats')],
  ['science', 'Why the plan works', 'The research behind the smart plan', 'science spaced repetition memory', () => hash('science')],
  ['library', 'Songs', 'Everything you are learning', 'library transcribe recordings pdf photos', () => go('library')],
  ['skills', 'Skills', 'Every tool, by what it trains', 'train tools exercises favourites', () => go('skills')],
  ['games', 'Games', 'Games that count as practice, and your club', 'play fun high scores', () => go('skills', 'games')],
  ['scales', 'Scales and chords', 'The scale library, warm-ups and chord lookup', 'learn library modes', () => go('skills', 'scales')],
  ['theory', 'Theory course', 'Every lesson, in order', 'learn lessons', () => go('skills', 'theory')],
  ['techniques', 'Technique guides', 'Why, how and the usual problems', 'learn', () => go('skills', 'techniques')],
  ['world', 'World', 'Every style, its records and its players', 'learn styles atlas traditions listening', () => go('world')],
  ['settings', 'Settings', 'This device and your progress', 'gear options preferences', () => hash('settings')]
];
const hash = x => { location.hash = x; };

/* ---------- everything there is ---------- */
let items = null; // made when the search opens, again once the scale library has loaded
function build() {
  if (items) return items;
  const out = [], region = id => (D.REGIONS.find(r => r.id === id) || {}).name || '';
  const put = (kind, id, name, sub, words, open, boost) => { if (name) out.push({ key: kind + ':' + id, kind, id, name, sub: sub || '', words: [words].flat(3).filter(Boolean).join(' '), open, boost }); };
  const of = (group, kind, id, words, boost) => { const t = thing(kind, id); if (t) put(group, kind + '/' + id, t.name, t.sub, words, () => openThing(kind, id, { returnTab: ui.tab }), boost); };
  songs().forEach(x => put('mine', x.key, x.title, [x.by, x.entry ? '' : x.recs.length ? 'Recording' : 'Your chart'].filter(Boolean).join(' · '),
    ['song score library transcribe', x.entry ? [x.entry.notes, x.entry.files.map(f => f.name)] : '', x.recs.map(r => [r.title, r.link]), x.tune ? x.tune.name : ''], () => hooks.openPiece(x.key), 8));
  listEntries().filter(isTake).forEach(e => put('mine', e.id, e.title, 'My take', 'recording improvisation', () => hooks.openPiece(e.id), 4));
  D.TUNES.forEach(t => of('tune', 'tune', t.id, [t.note, region(t.region), (t.players || []).map(p => (PLAYERS.find(x => x.id === p) || {}).name)], 3));
  const cards = D.SCALE_LIB ? libraryCards(D, E.state.myScales) : D.SCALES;
  cards.forEach(c => put('scale', c.id, c.name, [c.own ? 'Your scale' : '', c.aka, c.region].filter(Boolean).join(' · '), [c.more, c.also, c.note], (tonic) => openThing('scale', c.id, { tonic, returnTab: ui.tab })));
  D.RHYTHMS.forEach(r => of('rhythm', 'rhythm', r.id, [r.note]));
  E.listSetups().forEach(r => put('setup', r.id, r.name, r.ready ? r.about : 'Yours', 'sight-reading setup switches', () => openThing('setup', r.id, { returnTab: ui.tab }), r.ready ? 0 : 6));
  E.listRhythms().forEach(r => of('rhythm', 'rhythm', 'mine:' + r.id, 'own rhythm', 4));
  D.DRILLS.forEach(d => of('drill', 'drill', d.id, [d.goal, d.focus, (d.players || []).map(p => (PLAYERS.find(x => x.id === p) || {}).name)]));
  D.TECHNIQUES.forEach(t => of('exercise', 'tech', t.id, [t.family, t.summary, 'technique guide']));
  D.EXERCISES.forEach(x => { if (!D.TECHNIQUES.some(t => t.id === x.id)) of('exercise', 'tech', x.id, 'technique'); });
  GYM.forEach(g => of('exercise', 'gym', g.id, [g.desc, 'rhythm gym']));
  D.LESSONS.forEach(l => of('lesson', 'lesson', l.id, [l.level, l.summary]));
  D.REGIONS.forEach(r => {
    of('style', 'style', r.id, [(r.substyles || []).map(x => x.name), (r.players || []).map(x => x.name)], 2);
    (r.essential || []).forEach((x, i) => put('record', r.id + '/' + i, x.work, x.artist + ' · ' + x.year + ' · ' + r.name, x.note, () => hooks.openStyle(r.id, 'listen')));
  });
  PLAYERS.forEach(p => put('player', p.id, p.name, region(p.style) + ' · drills, tunes, records and life', p.blurb, () => openTool('drill', { params: { player: p.id }, returnTab: ui.tab }), 12));
  // a style's players that are not one of the favourites above open the style
  const named = new Set(PLAYERS.map(p => norm(p.name)));
  D.REGIONS.forEach(r => (r.players || []).forEach((p, i) => { if (named.has(norm(p.name))) return; put('player', r.id + '/' + i, p.name, [p.inst, r.name].filter(Boolean).join(' · '), p.why, () => openThing('style', r.id)); }));
  Object.values(TOOLS).forEach(t => {
    if (HIDDEN.has(t.id) || !t.title) return;
    put(t.game ? 'game' : 'tool', t.id, t.title, String(t.eyebrow || '').split(' · ').pop(), [ALSO[t.id], t.desc], () => openTool(t.id, { returnTab: t.tab || ui.tab }), 4);
  });
  E.routines().forEach(r => put('routine', r.id, r.name, r.blocks.length + (r.blocks.length === 1 ? ' block' : ' blocks'), 'routine session', () => hooks.editRoutine && hooks.editRoutine(r.id), 6));
  PAGES.forEach(([id, name, sub, words, open]) => put('page', id, name, sub, words, open, 2));
  SETTINGS.forEach(([name, sec, words, at], i) => put('setting', i, name, name === sec ? '' : sec, words, () => hooks.openSetting && hooks.openSetting(sec, at || name)));
  items = out;
  return out;
}

/* The groups for a query: a chord or a scale in a key first when that is what was typed */
export function results(query) {
  const all = build(), groups = find(all, query);
  const c = parseSym(chordText(query));
  if (c && /^[a-g](?![a-z]*[a-z]{4})/i.test(query.trim())) groups.unshift({ kind: 'chord', items: [{ key: 'chord:' + c.sym, kind: 'chord', id: c.sym, name: pretty(c.sym), sub: c.name + ' · its notes and every way to play it', open: () => openThing('chord', c.sym) }] });
  const k = keyed(query);
  if (k) {
    const g = find(all.filter(x => x.kind === 'scale'), k.rest)[0];
    if (g) {
      const old = groups.findIndex(x => x.kind === 'scale'); if (old >= 0) groups.splice(old, 1);
      groups.unshift({ kind: 'scale', items: g.items.map(x => Object.assign({}, x, { name: D.NOTE_NAMES[k.tonic] + ' ' + x.name, open: () => x.open(k.tonic) })) });
    }
  }
  return groups;
}

/* ---------- the sheet ---------- */
let sheet = null, last = '';
const recent = () => { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; } catch (e) { return []; } };
const remember = it => { if (it.kind === 'chord') return; try { localStorage.setItem(KEY, JSON.stringify([it.key].concat(recent().filter(k => k !== it.key)).slice(0, RECENT))); } catch (e) { /* private mode */ } };

export function closeSearch() { if (sheet) sheet.close(); }
export function openSearch(query) {
  if (sheet) { sheet.input.focus(); return; }
  items = null;
  const opener = document.activeElement, wide = new Set(); // the groups shown whole
  const input = h('input', { type: 'search', class: 'search', placeholder: 'Search everything', 'aria-label': 'Search everything', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', value: query === undefined ? last : query });
  const list = h('div', { class: 'se-list' });
  const close = focus => { back.remove(); sheet = null; document.removeEventListener('keydown', keys, true); if (focus !== false && opener && opener.isConnected) opener.focus({ preventScroll: true }); };
  const row = (it, sub = it.sub) => h('button', { class: 'se-row', type: 'button', onclick: () => { remember(it); close(false); it.open(); } }, h('b', { text: it.name }), sub ? h('span', { class: 'small muted', text: sub }) : null);
  const group = (name, n, rows, more) => h('section', { class: 'se-group' }, h('div', { class: 'spread' }, h('h2', { class: 'eyebrow', text: name }), n > SHOWN ? h('span', { class: 'small muted mono', text: n }) : null), rows, more);
  // names what you play, or what the open recording plays, on the stand over this same page
  const nameRow = () => h('button', { class: 'se-row se-name', type: 'button', onclick: () => { close(false); if (hasSong()) { if (!standOpen('name')) toggleStand('name', { fromSong: true }); } else openStand('name'); } },
    h('b', { text: hasSong() ? 'What is this chord?' : 'What am I playing?' }), h('span', { class: 'small muted', text: hasSong() ? 'Names what the recording plays, or what you play' : 'Play or tap notes to name a chord or a scale' }));
  function draw() {
    const q = input.value.trim(); last = q;
    list.innerHTML = '';
    if (!q) {
      const all = build(), rows = recent().map(k => all.find(x => x.key === k)).filter(Boolean);
      list.append(nameRow());
      if (rows.length) list.append(group('Found before', 0, rows.map(it => row(it, [GROUPS[it.kind], it.sub].filter(Boolean).join(' · ')))));
      list.append(h('section', { class: 'se-group' }, h('h2', { class: 'eyebrow', text: 'Try' }),
        h('div', { class: 'chips' }, ['clave', 'Dm7', 'E♭ Dorian', 'tuner', 'Monk', 'text size'].map(x => h('button', { class: 'chip', type: 'button', onclick: () => { input.value = x; wide.clear(); draw(); input.focus(); } }, x)))));
      return;
    }
    const found = results(q);
    list.append(nameRow());
    found.forEach(g => {
      const show = wide.has(g.kind) ? g.items : g.items.slice(0, SHOWN);
      list.append(group(GROUPS[g.kind], g.items.length, show.map(it => row(it)), g.items.length > show.length
        ? h('button', { class: 'btn small ghost', type: 'button', onclick: () => { wide.add(g.kind); draw(); } }, 'Show all ' + g.items.length) : null));
    });
    if (!found.length) list.append(h('p', { class: 'muted', role: 'status', text: 'Nothing is called “' + q + '”. Try one word of it, or what it is for.' }));
  }
  let t = null;
  const rows = () => [...list.querySelectorAll('.se-row')];
  const keys = ev => {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); close(); return; }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      const l = rows(), i = l.indexOf(document.activeElement), to = i + (ev.key === 'ArrowDown' ? 1 : -1);
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (to < 0) input.focus(); else if (l[to]) l[to].focus();
      return;
    }
    if (ev.key === 'Enter' && ev.target === input) { // the best answer
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (input.value.trim() !== last) { clearTimeout(t); wide.clear(); draw(); } // Enter came before the list caught up
      const b = input.value.trim() ? rows()[1] : null; if (b) b.click();
      return;
    }
    if (back.contains(ev.target)) ev.stopPropagation(); // typing here is not for the tool under it
  };
  const back = h('div', { class: 'sheet-back se-back', onclick: ev => { if (ev.target === back) close(); } },
    h('div', { class: 'sheet se-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search everything' },
      h('div', { class: 'se-top' }, input, h('button', { class: 'btn small ghost', type: 'button', 'data-back-close': '', onclick: () => close() }, 'Close')), list));
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { wide.clear(); draw(); list.parentNode.scrollTop = 0; }, 60); });
  document.addEventListener('keydown', keys, true);
  document.body.append(back);
  sheet = { close: () => close(false), input };
  draw(); input.focus(); input.select();
  if (!D.SCALE_LIB) loadScaleLib().then(() => { if (sheet && sheet.input === input) { items = null; draw(); } }, () => { /* offline and never loaded: the app's own scales */ });
}

export function bootSearch() {
  const btn = document.getElementById('search-btn');
  if (btn) btn.addEventListener('click', () => openSearch());
  document.addEventListener('keydown', ev => {
    const cmd = (ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'k';
    const el = ev.target, typing = el && el.closest && el.closest('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable]');
    if (!cmd && (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey || typing || ev.defaultPrevented)) return;
    if (document.querySelector('.sheet-back') || document.body.classList.contains('in-session')) return;
    ev.preventDefault(); openSearch();
  });
}
