/* World Woodshed — a song's page and the list of songs: what a song has (recording, score, chords, melody), what is still
   to add, how each section is going and what it uses. Which things belong together is src/songs.js; the files, photos
   and viewers are src/ui/library.js, which hands its functions in with `use`. */
import './songs.css';
import D from '../data.js';
import E from '../engine.js';
import Cur from '../curriculum.js';
import * as L from '../library.js';
import { STATUSES, KIND_LABEL } from '../library.js';
import { listOf, matches, pairKey, weakest, alike } from '../songs.js';
import { h, s, go, toast, openTool, TOOLS, hooks, isMini } from './core.js';
import { thing, extra, turnsUp } from '../things.js';
import { openThing } from './things.js';
import { prettySym } from '../theory.js';
import { loadTuneNotes } from '../content/lazy.js';
import { isAutoRec } from '../recorder.js';
import { isLaptop } from './recorder.js';

let lib = {}; // library.js's own functions: readScore, readPdf, viewer, sightFile, isReading, picker, entryPage, …
export const use = fns => { lib = Object.assign(lib, fns); };

const preset = id => D.TUNES.find(t => t.id === id) || null;
export const isTake = e => isAutoRec(e) || (!!e && e.source === 'recorder');
/* every song but your takes, and the song with this key (an entry's id, 'rec:<id>' or 'tune:<id>') */
export const songs = () => listOf(L.listEntries().filter(e => !isTake(e)), E.listSongs(), E.listTunes(), preset);
export function songOf(key) {
  const e = L.getEntry(key);
  if (e && isTake(e)) return { key, title: e.title, by: e.by, entry: e, recs: [], tune: null, takes: [], t: e.updatedAt };
  const [, kind, id] = /^(rec|tune):(.+)$/.exec(key) || [];
  return songs().find(x => x.key === key) || (kind ? songWith(kind, id) : null); // it may have joined a song since
}
/* the song a recording or a chart is part of */
export const songWith = (kind, id) => songs().find(x => (kind === 'rec' ? x.recs.some(r => r.id === id) : x.tune && x.tune.id === id)) || null;
/* a chart or a recording turns up in its song (the strip under a tune); Transcribe's own link is in the tool */
extra.usedIn = (kind, id) => { if (kind !== 'tune') return []; const x = songWith('tune', id); return x && x.entry ? [thing('piece', x.entry.id)] : []; };

/* A song that is only a recording or a chart gets a Library entry when it needs one: a status, notes, a score */
export async function adopt(song, fields = {}) {
  if (song.entry) return song.entry.id;
  const id = await L.addToLibrary(Object.assign({ title: song.title, status: 'want' }, fields));
  song.recs.forEach(r => L.linkEntry(id, 'rec:' + r.id));
  if (song.tune) L.linkEntry(id, 'tune:' + song.tune.id);
  return id;
}
/* what a tool made for a song joins it: Transcribe's new recording, the Repertoire's new chart */
hooks.joinSong = (entryId, key) => { if (L.getEntry(entryId)) L.linkEntry(entryId, key); };

const apart = () => (Array.isArray(E.state.settings.songsApart) ? E.state.settings.songsApart : []);
const setApart = k => E.setSetting('songsApart', apart().concat([k]).slice(-300));
const clock = t => { t = Math.max(0, Math.round(+t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

/* ---------- a sheet with a few choices ---------- */
function choose(title, line, rows) {
  const opener = document.activeElement;
  const close = () => { back.remove(); document.removeEventListener('keydown', esc, true); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet song-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'spread' }, h('h2', { text: title }), h('button', { class: 'btn small ghost', type: 'button', 'data-back-close': '', onclick: close }, 'Cancel')),
      line ? h('p', { class: 'small muted', text: line }) : null,
      h('div', {}, rows.filter(Boolean).map(r => (r.nodeType ? r : h('button', { class: 'prac-row', type: 'button', onclick: () => { close(); r[2](); } }, h('b', { text: r[0] }), h('span', { class: 'small muted', text: r[1] })))))));
  document.addEventListener('keydown', esc, true);
  document.body.append(back);
  const first = back.querySelector('.prac-row'); if (first) first.focus({ preventScroll: true });
  return close;
}
const pick = (kind, fn) => { const p = lib.picker(kind, fn); document.body.append(p); p.click(); setTimeout(() => p.remove(), 120000); };

/* ---------- what a song has ---------- */
const recLine = r => {
  const l = r.loop && r.loop.a !== null && r.loop.b ? 'Loop ' + clock(r.loop.a) + ' to ' + clock(r.loop.b) : r.sections && r.sections.length ? count(r.sections.length, 'section') : r.duration ? clock(r.duration) : 'Not opened yet';
  return l + ', ' + Math.round((r.speed || 1) * 100) + '% speed';
};
const openRec = r => openTool('transcribe', { params: { song: r.id }, returnTab: 'library' });
const openTune = t => openTool('repertoire', { params: { tune: t.id }, returnTab: 'library' });
const melodyOf = t => !!t && !!(E.getMelody(t.id) || t.melody);
function scoreLine(e) {
  const imgs = e.files.filter(f => f.kind === 'image').length, rest = e.files.filter(f => f.kind !== 'image' && f.kind !== 'audio');
  const read = rest.some(lib.isReading), kinds = [...new Set(rest.filter(f => !lib.isReading(f) && f.kind !== 'wwscore').map(f => KIND_LABEL[f.kind] || 'File'))];
  return [imgs ? count(imgs, 'page') : '', kinds.join(', '), read ? 'notes read' : ''].filter(Boolean).join(', ');
}
export const scoreFiles = e => (e ? e.files.filter(f => f.kind !== 'audio') : []);
/* the best thing to do with the score on this device: [label, open], or null when its files are elsewhere */
function scoreAction(e, have) {
  const get = f => async fn => { const got = await L.getFile(f.id); if (got) fn(got); else toast('This file is not on this device'); };
  const f = TOOLS.sightread && lib.sightFile(e, have);
  if (f) return ['Sight-read', () => openTool('sightread', { returnTab: 'library', params: { mode: 'scores', entry: e.id, file: f.id } })];
  const here = e.files.filter(x => have.has(x.id)), play = here.find(x => lib.readable(x)), pdf = here.find(x => x.kind === 'pdf'), pages = here.filter(x => x.kind === 'image');
  if (play) return ['Play', () => get(play)(got => lib.readScore(got, play.kind, { entry: e.id, file: play.id }, play))];
  if (pdf) return ['Read', () => get(pdf)(got => lib.readPdf(got))];
  if (pages.length) return ['Look', () => lib.viewer(pages, 0)];
  return null;
}

/* The four parts of a song, one row each: what there is and one button, or Add. redraw(): after something was joined */
export function partsCard(song, redraw) {
  const e = song.entry, card = h('section', { class: 'card song-parts' });
  const row = (name, line, btn, more) => h('div', { class: 'part' + (line ? '' : ' none') }, h('div', {}, h('b', { text: name }), h('span', { class: 'small muted', text: line || 'None yet' })),
    h('div', { class: 'row' }, more || null, btn));
  const act = (label, fn, cls = '', aria) => h('button', { class: 'btn small ' + cls, type: 'button', 'aria-label': aria || null, onclick: fn }, label);
  const adder = (what, fn) => act('Add', fn, 'ghost', 'Add ' + what);
  const off = (key, name) => act('⋯', () => choose(name, null, [['Take it off this song', 'It stays where it was, on its own', async () => {
    const id = await adopt(song); L.linkEntry(id, key, false); setApart(pairKey(id, key)); toast('Taken off'); if (song.entry) redraw(); else lib.entryPage(id);
  }]]), 'ghost', 'More about ' + name);
  song.recs.forEach(r => card.append(row(song.recs.length > 1 ? 'Recording: ' + (r.title || 'Untitled') : 'Recording', recLine(r), act('Transcribe', () => openRec(r), 'brass'), e ? off('rec:' + r.id, r.title || 'The recording') : null)));
  if (!song.recs.length) card.append(row('Recording', '', adder('a recording', () => addRecording(song, redraw))));
  if (e && scoreFiles(e).length) {
    const slot = act('…', () => {}, 'brass'); slot.disabled = true;
    card.append(row('Score', scoreLine(e), slot));
    L.localIds().then(have => {
      if (!slot.isConnected) return;
      const a = scoreAction(e, have);
      slot.disabled = false; slot.textContent = a ? a[0] : 'Files';
      slot.onclick = a ? a[1] : () => { const f = document.getElementById('song-files'); if (f && isMini()) hooks.openCard(f, 'Pages and files'); else if (f) f.scrollIntoView({ block: 'start' }); };
    });
  } else card.append(row('Score', '', adder('a score', () => addScore(song))));
  const t = song.tune;
  if (t) {
    card.append(row('Chords', count(t.bars.length, 'bar') + ', ' + ((D.GROOVES[t.groove] || {}).name || t.groove).toLowerCase() + ' at ' + t.bpm, act('Band', () => openTune(t), 'brass', 'Play it with the band'), e ? off('tune:' + t.id, t.name) : null));
    const mel = row('Melody', melodyOf(t) ? 'Over the chords, and on the guitar with the band' : '', melodyOf(t) ? act('Show', () => openTune(t)) : adder('the melody', () => choose('Add the melody', song.title, [
      ['Play it in', 'Write by playing hears it and writes it down', () => openTool('notate', { params: { forTune: { id: t.id, name: t.name } }, returnTab: 'library' })],
      ['From a score or a file', 'Under the chords in the Repertoire gym', () => openTune(t)]
    ])));
    card.append(mel);
    if (!melodyOf(t) && !loadTuneNotes.done()) loadTuneNotes().then(() => { if (mel.isConnected && melodyOf(t)) redraw(); }, () => {});
  } else card.append(row('Chords', '', adder('the chords', () => addChords(song))));
  return card;
}
/* joins something to the song and shows its page again */
async function join(song, key, redraw) {
  const id = await adopt(song);
  L.linkEntry(id, key); toast('Joined');
  if (song.entry && redraw) redraw(); else lib.entryPage(id);
}
const audioPick = fn => { const p = h('input', { type: 'file', hidden: true, accept: 'audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.mp4,.mov,.webm' }); p.addEventListener('change', () => { const f = p.files && p.files[0]; p.remove(); if (f) fn(f); }); document.body.append(p); p.click(); };
function addRecording(song, redraw) {
  const free = songs().filter(x => !x.entry && x.recs.length && x.key !== song.key).sort((a, b) => alike(song.title, b.title) - alike(song.title, a.title) || b.t - a.t).slice(0, 5);
  const audio = song.entry ? song.entry.files.filter(f => f.kind === 'audio') : [];
  choose('Add a recording', song.title, [
    isLaptop() ? ['What is playing now', 'From Spotify or a YouTube link', async () => openTool('transcribe', { params: { fetch: true, entry: await adopt(song) }, returnTab: 'library' })] : null,
    ...audio.map(f => [f.name, 'Already in this song’s files', async () => { const got = await L.getFile(f.id); if (got) openTool('transcribe', { params: { file: new File([got.blob], got.name, { type: got.type }), entry: song.entry.id }, returnTab: 'library' }); else toast('This file is not on this device'); }]),
    ['A recording on this device', 'MP3, M4A, WAV or a video', () => audioPick(async f => openTool('transcribe', { params: { file: f, entry: await adopt(song) }, returnTab: 'library' }))],
    ...free.map(x => [x.title, 'Already in Transcribe', () => join(song, 'rec:' + x.recs[0].id, redraw)])
  ]);
}
function addScore(song) {
  const add = async files => { const id = await adopt(song); lib.addedTo(id, await L.addFiles(id, files)); lib.entryPage(id); };
  choose('Add the score', song.title, [
    ['Take a photo', 'Of each page; the app can read the notes', () => pick('camera', add)],
    ['From your photos', 'One picture per page', () => pick('photos', add)],
    ['A file', 'PDF, MusicXML, MuseScore, Guitar Pro or MIDI', () => pick('files', add)]
  ]);
}
function addChords(song) {
  const by = D.TUNES.concat(E.listTunes()).map(t => [alike(song.title, t.name), t]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  choose('Add the chords', song.title, [
    ...by.map(([, t]) => ['Use ' + t.name, (t.group ? 'From the Repertoire gym' : 'Your tune') + ', ' + count(t.bars.length, 'bar'), () => join(song, 'tune:' + t.id)]),
    ['Type them', 'A chart like Dm7 | G7 | Cmaj7, for the band to play', async () => openTool('repertoire', { params: { draft: { name: song.title, chart: '', groove: 'swing', bpm: 120, entry: await adopt(song) } }, returnTab: 'library' })],
    song.recs[0] ? ['From the recording', 'Transcribe guesses a chord for each bar: Make a tune for the band', () => openRec(song.recs[0])] : null
  ]);
}

/* ---------- how each section is going ---------- */
export const sectionsOf = e => (e ? e.files.flatMap(f => L.sectionTempos(e.id, f.id).map(r => Object.assign({ file: f }, r))) : []);
const openSection = (e, r) => L.getFile(r.file.id).then(got => (got ? lib.readScore(got, r.file.kind, { entry: e.id, file: r.file.id }, r.file, { at: [r.from, r.to] }) : toast('This score is on another device')));
export function sectionsCard(e) {
  const l = sectionsOf(e); if (!l.length) return null;
  return h('section', { class: 'card song-secs' }, h('h2', { text: 'How each section is going' }), l.map(r => {
    const of = r.of || r.best, done = r.best >= of;
    return h('button', { class: 'sec-row' + (done ? ' done' : ''), type: 'button', 'aria-label': 'Bars ' + r.from + ' to ' + r.to + ': clean at ' + r.best + ' of ' + of + '. Practise them', onclick: () => openSection(e, r) },
      h('b', { text: r.from === r.to ? 'Bar ' + r.from : 'Bars ' + r.from + ' to ' + r.to }),
      h('span', { class: 'sec-bar', 'aria-hidden': 'true' }, h('i', { style: { width: Math.min(100, Math.round(r.best / of * 100)) + '%' } })), h('span', { class: 'mono small', text: done ? 'up to speed' : r.best + ' of ' + of }));
  }));
}
/* Practice → Pick up where you left off: the songs you worked on last (up to two, from the last month), each one tap
   from where you were in it. The one open last in Transcribe on this device comes first. */
export function resumeCard() {
  let last = null; try { last = localStorage.getItem('ww-tr-last'); } catch (e) { /* private window */ }
  const items = (E.state.cur && E.state.cur.items) || {}, since = Date.now() - 30 * 86400000;
  const when = x => Math.max(x.t || 0, (items['piece:' + x.key] || {}).last || 0) + (x.recs.some(r => r.id === last) ? 1e13 : 0);
  const xs = songs().filter(x => x.recs.length || x.tune || (x.entry && x.entry.status !== 'want')).map(x => [x, when(x)]).filter(([, t]) => t > since).sort((a, b) => b[1] - a[1]).slice(0, 2).map(p => p[0]);
  if (!xs.length) return null;
  return h('section', { class: 'card stack resume-card' }, h('div', { class: 'spread' }, h('h2', { text: 'Pick up where you left off' }), h('button', { class: 'btn small ghost', onclick: () => goSongs() }, 'All songs')),
    xs.map(x => {
      const rec = x.recs.find(r => r.id === last), weak = !rec && weakest(sectionsOf(x.entry));
      const [line, open] = rec ? [recLine(rec), () => openRec(rec)] : weak ? ['Bars ' + weak.from + ' to ' + weak.to + ', clean at ' + weak.best + ' of ' + (weak.of || weak.best), () => openSection(x.entry, weak)]
        : x.tune ? ['With the band', () => openTune(x.tune)] : x.recs[0] ? [recLine(x.recs[0]), () => openRec(x.recs[0])] : [x.by || 'Its page', () => lib.entryPage(x.key)];
      return h('div', { class: 'part' }, h('button', { class: 'resume-name', type: 'button', onclick: () => lib.entryPage(x.key) }, h('b', { text: x.title }), h('span', { class: 'small muted', text: line })),
        h('button', { class: 'btn small', type: 'button', 'aria-label': 'Pick up ' + x.title, onclick: open }, '▶ Pick up'));
    }));
}
/* The one thing to practise: the section furthest from its tempo, or the best way to play the song */
export function practiseBtn(song) {
  const weak = weakest(sectionsOf(song.entry)), b = (label, fn) => h('button', { class: 'btn primary', type: 'button', onclick: fn }, label);
  if (weak) return b('Practise: bars ' + weak.from + ' to ' + weak.to, () => openSection(song.entry, weak));
  if (song.tune) return b('Play it with the band', () => openTune(song.tune));
  if (song.entry && song.entry.status !== 'want' && scoreFiles(song.entry).length) return b('Practise it', () => openTool('piece', { returnTab: 'library', params: { entry: song.key } }));
  if (song.recs[0]) return b('Work on the recording', () => openRec(song.recs[0]));
  return null;
}

/* ---------- what it uses: its chords, and the scales, lessons and styles of its changes ---------- */
export function usesCard(song) {
  const t = song.tune; if (!t) return null;
  const card = h('section', { class: 'card song-uses' }), draw = () => {
    card.innerHTML = '';
    const syms = [...new Set(t.bars.join(' ').split(/\s+/).filter(x => x && x !== '%'))].slice(0, 12);
    card.append(h('h2', { text: 'What this song uses' }), h('div', { class: 'chips' }, syms.map(x => h('button', { class: 'chip', type: 'button', onclick: () => openThing('chord', x) }, prettySym(x))),
      turnsUp('tune', t.id).filter(x => x.kind !== 'piece' && x.kind !== 'tune').slice(0, 8).map(x => h('button', { class: 'chip', type: 'button', onclick: () => openThing(x.kind, x.id, Object.assign({ returnTab: 'library' }, x.params)) }, x.name + (x.kind === 'lesson' ? ' (lesson)' : '')))));
  };
  draw();
  if (!loadTuneNotes.done()) loadTuneNotes().then(() => { if (card.isConnected) draw(); }, () => {});
  return card;
}

/* ---------- songs that look like one ---------- */
/* One question at a time: a recording and a score with the same name, or a song the band already knows.
   only: the song whose page is open. */
export function matchCard(redraw, only) {
  const m = matches(songs(), D.TUNES, apart()).find(x => !only || x.a.key === only || (x.b && x.b.key === only)); if (!m) return null;
  const { a, b, preset: t } = m, what = x => (x.recs.length ? 'recording' : 'chart');
  const yes = async () => {
    const id = await adopt(a);
    if (t) L.linkEntry(id, 'tune:' + t.id);
    else { b.recs.forEach(r => L.linkEntry(id, 'rec:' + r.id)); if (b.tune) L.linkEntry(id, 'tune:' + b.tune.id); }
    toast('Joined: ' + a.title);
    if (only) lib.entryPage(id); else redraw();
  };
  return h('section', { class: 'card song-match' }, h('b', { text: t ? 'Use the band’s chords for “' + a.title + '”?' : 'Is this the same song?' }),
    h('p', { class: 'small', text: t ? 'The Repertoire gym has ' + t.name + ': its chart, its changes explained and a band to play it with.' : 'Your ' + what(b) + ' “' + b.title + '” and “' + a.title + '”' + (a.entry && a.by ? ' (' + a.by + ')' : '') + '. Joined, they are on one page; nothing is moved or deleted.' }),
    h('div', { class: 'row' }, h('button', { class: 'btn small brass', type: 'button', onclick: yes }, t ? 'Add the chords' : 'Join them'),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => { setApart(pairKey(a.key, t ? 'tune:' + t.id : b.key)); redraw(); } }, t ? 'No' : 'They are different')));
}

/* ---------- the list ---------- */
const MARKS = { // a waveform, a page, a chart
  rec: 'M4 10v4M8 6v12M12 8v8M16 4v16M20 10v4', score: 'M6 3h8l4 4v14H6zM9 12h6M9 16h6', chords: 'M4 5h16v14H4zM12 5v14M4 12h16'
};
function mark(kind, on, label, go) {
  const icon = s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: MARKS[kind] }));
  return on ? h('button', { class: 'song-mark on', type: 'button', 'aria-label': label, title: label, onclick: go }, icon) : h('span', { class: 'song-mark', title: label }, icon);
}
const ago = t => { const d = Math.floor((Date.now() - t) / 864e5); return !t ? '' : d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? d + ' days ago' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
const NAME = Object.fromEntries(STATUSES);
export function songRow(x, haveP) {
  const e = x.entry, sub = [x.by, e ? NAME[e.status] : x.recs.length ? 'Recording' : 'Your chart', ago(x.t)].filter(Boolean).join(' · ');
  const score = scoreFiles(e).length > 0;
  const m = [mark('rec', !!x.recs.length, x.recs.length ? 'Transcribe ' + x.title : 'No recording yet', () => openRec(x.recs[0])),
    mark('score', score, score ? 'Read ' + x.title : 'No score yet', async () => { const a = scoreAction(L.getEntry(e.id) || e, await haveP()); if (a) a[1](); else lib.entryPage(e.id); }),
    mark('chords', !!x.tune, x.tune ? 'Play ' + x.title + ' with the band' : 'No chords yet', () => openTune(x.tune))];
  return h('div', { class: 'song-row' }, h('button', { class: 'song-name', type: 'button', onclick: () => lib.entryPage(x.key) }, h('b', { text: x.title }), h('span', { class: 'small muted', text: sub })), h('div', { class: 'song-marks' }, m));
}
/* Learned songs that are fading: play one through before it goes */
export function dueCard() {
  const due = Cur.pieces().filter(p => p.status === 'learned').map(p => ({ p, it: Cur.itemState(p.id) })).filter(x => x.it && Cur.dueInDays(x.it) <= 0.5).sort((a, b) => a.it.last - b.it.last).slice(0, 3);
  if (!due.length) return null;
  return h('section', { class: 'card song-due' }, h('h2', { text: 'Due for a play-through' }), due.map(({ p, it }) => {
    const x = songOf(p.ref);
    return h('div', { class: 'part' }, h('div', {}, h('b', { text: p.name }), h('span', { class: 'small muted', text: 'Played ' + ago(it.last) + ', starting to fade' })),
      h('button', { class: 'btn small brass', type: 'button', onclick: () => (x && x.tune ? openTune(x.tune) : openTool('piece', { returnTab: 'library', params: { entry: p.ref } })) }, x && x.tune ? 'With the band' : 'Play it'));
  }));
}
/* ＋ Add: every way a song comes in */
export function addSong(newFrom, nameForm) {
  choose('Add a song', null, [
    isLaptop() ? ['What is playing now', 'From Spotify or a YouTube link, to slow down and loop', () => openTool('transcribe', { params: { fetch: true }, returnTab: 'library' })] : null,
    ['A recording', 'Slow it down, loop it, find its notes', () => audioPick(f => openTool('transcribe', { params: { file: f }, returnTab: 'library' }))],
    ['A photo of a score', 'The app reads the notes', () => pick('camera', files => newFrom(files, true))],
    ['A score file', 'PDF, MusicXML, MuseScore, Guitar Pro or MIDI', () => pick('files', files => newFrom(files))],
    ['Chords', 'Type a chart and the band plays it', () => openTool('repertoire', { params: { draft: { name: '', chart: '', groove: 'swing', bpm: 120, own: true } }, returnTab: 'library' })],
    TOOLS.notate ? ['Play it in', 'Write by playing hears it and writes the score', () => openTool('notate', { returnTab: 'library' })] : null,
    ['Just the name', 'A song you know, or want to', nameForm]
  ]);
}
export const goSongs = () => go('library');
