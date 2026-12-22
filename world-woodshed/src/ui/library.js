/* World Woodshed — the Library tab: your scores (PDF, MusicXML, MuseScore, Guitar Pro, MIDI), photos of
   scores taken with the phone, the songs you want to learn, are learning and have learned, and the
   recordings you work on in Transcribe (their setups are E.listSongs(); the tool is src/tools/transcribe.js).
   The data and the files are handled by src/library.js; this draws the list, an entry's page and the photo
   viewer. Each entry's details sync with your progress; its files sync through your GitHub sync repository
   when that is on (src/libsync.js), and download to another device when you open the entry. */
import './library.css';
import * as L from '../library.js';
import { STATUSES, KIND_LABEL, SCORE_KINDS, sizeLabel } from '../library.js';
import { view, h, ui, go, toast, renderTabs, teardown, focusView, PAGES, TOOLS, ICONS, TABS, openTool, tool, remember, upTab, ROUTES, hooks } from './core.js';
import { thing } from '../things.js';
import { addBtn } from './things.js';
import Cur from '../curriculum.js';
import E from '../engine.js';
import { shareBlob, openBlob, isNative } from '../native.js';
import * as LS from '../libsync.js';
import { isAutoRec } from '../recorder.js';
import { isLaptop } from './recorder.js';

ICONS.library = '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><circle cx="10.5" cy="16.5" r="1.8"/><path d="M12.3 16.5V10l3 1"/></svg>';
TABS.push(['library', 'Library']);

const STATUS_NAME = Object.fromEntries(STATUSES);
const dateLabel = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const filter = { kind: 'all', status: 'all', sort: 'recent', q: '' }; // kept while the app is open
const KINDS = [['all', 'All'], ['scores', 'Scores'], ['recordings', 'Recordings']];
const urls = new Set(); // object URLs for thumbnails and the viewer, let go when the page closes
function urlFor(blob) { const u = URL.createObjectURL(blob); urls.add(u); return u; }
function dropUrls() { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); }
let closeViewer = null; // the photo viewer, closed when the page goes (the Android back button, a tab)
function leave() { if (closeViewer) closeViewer(); dropUrls(); }
const AUTO_FETCH_MB = 25; // opening an entry downloads its missing files by itself up to this much
const syncOffNote = 'To sync the files themselves, turn on automatic sync: Settings (the gear on Practice) → Your progress on every device.';
const READ_SUFFIX = ' (notes read).musicxml';
const titleBase = t => String(t || 'Score').slice(0, 120);
const pdfReadName = n => String(n || 'Score').replace(/\.[a-z0-9]{1,8}$/i, '').slice(0, 120) + READ_SUFFIX;
const titleFromFile = name => String(name || '').replace(/\.wwscore\.json$/i, '').replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[_]+/g, ' ').trim();

/* a hidden file input: camera (a photo of a score), the photo gallery, or any file */
function picker(kind, onFiles) {
  const attrs = { type: 'file', hidden: true };
  if (kind === 'camera') { attrs.accept = 'image/*'; attrs.capture = 'environment'; }
  else if (kind === 'photos') { attrs.accept = 'image/*'; attrs.multiple = true; }
  else attrs.multiple = true; // any file: score apps' formats have no type Android knows, so nothing is filtered out
  const fi = h('input', attrs);
  fi.addEventListener('change', () => { const files = [...(fi.files || [])]; fi.value = ''; if (files.length) onFiles(files); });
  return fi;
}
function reportAdd(r) {
  if (r.failed.length) toast(r.failed.map(([n, why]) => n + ': ' + why).join('; '));
  else if (r.added) toast(r.added === 1 ? 'Added' : r.added + ' files added');
}

/* ---------- reading the notes of a PDF or of photos (src/ui/recognize.js, loaded the first time) ---------- */
/* a score the app read from a page or a photo (its notes can be fixed in the score viewer) */
export const isReading = f => !!f && f.kind === 'musicxml' && f.name.endsWith(READ_SUFFIX);
/* the file Sight-reading reads for an entry: its own score (exact) before the notes the app read from a page */
const sightFile = (e, have) => {
  const can = e.files.filter(f => have.has(f.id) && L.READABLE_MELODY.test(f.name));
  return can.find(f => !isReading(f)) || can[0] || null;
};
const loadReader = () => import('./recognize.js');
/* Read one PDF (fileId) or the entry's photos (null) into a playable score, with a toast when done */
async function readNotes(entryId, fileId) {
  try {
    const R = await loadReader();
    const r = await R.readIntoLibrary(entryId, fileId);
    toast(R.short(r));
    return r;
  } catch (e) {
    console.error(e);
    toast('The notes could not be read' + (e && e.message ? ': ' + e.message : ''));
    return null;
  }
}
/* PDFs just added are read by themselves (one at a time, in the background) */
async function readNewPdfs(entryId) {
  const e = L.getEntry(entryId);
  if (!e || !e.files.some(f => f.kind === 'pdf')) return;
  const R = await loadReader();
  const todo = R.unreadPdfs(e, await L.localIds());
  for (const f of todo) await readNotes(entryId, f.id);
}
const writeButton = (cls, params) => (TOOLS.notate
  ? h('button', { class: cls, onclick: () => openTool('notate', { returnTab: 'library', params }) }, params ? 'Edit in Write by playing' : 'Write a score by playing')
  : null);

/* ---------- the tab: every entry ---------- */
PAGES.library = function () {
  leave();
  ui.cleanup = leave;
  L.prune().catch(() => {});
  if (ui.section.library) { filter.kind = KINDS.some(k => k[0] === ui.section.library) ? ui.section.library : 'all'; ui.section.library = null; } // old #transcribe links
  view.append(h('div', { class: 'stack' }, h('span', { class: 'eyebrow', text: 'Library' }), h('h1', { text: 'Your scores and songs' }),
    h('p', { class: 'muted', text: 'Score files, photos of scores, recordings to transcribe, and the songs you are learning or have learned, with your notes.' })));

  // adding: a photo of a score, score files, or just a song
  const newFrom = async (files, fields) => {
    const id = await L.addToLibrary(Object.assign({ title: titleFromFile(files[0] && files[0].name) || 'Untitled score' }, fields));
    reportAdd(await L.addFiles(id, files));
    entryPage(id, { rename: true });
    readNewPdfs(id);
  };
  const cam = picker('camera', files => newFrom(files, { title: 'Score photo ' + dateLabel(Date.now()) }));
  const any = picker('files', files => newFrom(files, {}));
  const rec = h('input', { type: 'file', hidden: true, accept: 'audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.mp4,.mov,.webm' });
  rec.addEventListener('change', () => { const f = rec.files && rec.files[0]; rec.value = ''; if (f) openTool('transcribe', { params: { file: f }, returnTab: 'library' }); });
  const songForm = h('form', { class: 'stack lib-songform', hidden: true });
  const tIn = h('input', { type: 'text', id: 'lib-new-title', maxlength: 200, placeholder: 'Blackbird', autocomplete: 'off', required: true });
  const bIn = h('input', { type: 'text', id: 'lib-new-by', maxlength: 200, placeholder: 'The Beatles', autocomplete: 'off' });
  let newStatus = 'learned';
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Status' }, STATUSES.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': id === newStatus ? 'true' : 'false', onclick: e => {
    newStatus = id; seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
  } }, label)));
  songForm.append(
    h('label', { class: 'stack field', for: tIn.id }, h('span', { class: 'eyebrow', text: 'Song' }), tIn),
    h('label', { class: 'stack field', for: bIn.id }, h('span', { class: 'eyebrow', text: 'By (optional)' }), bIn),
    seg,
    h('div', { class: 'row' }, h('button', { class: 'btn brass small', type: 'submit' }, 'Add the song'), h('button', { class: 'btn ghost small', type: 'button', onclick: () => { songForm.hidden = true; } }, 'Cancel')));
  songForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!tIn.value.trim()) { tIn.focus(); return; }
    await L.addToLibrary({ title: tIn.value, by: bIn.value, status: newStatus });
    toast('Added to your library');
    go('library');
  });
  // the song open last in Transcribe on this device (src/tools/transcribe.js keeps it), one tap back to it
  let lastId = null;
  try { lastId = localStorage.getItem('ww-tr-last'); } catch (e) { /* ignore */ }
  const lastSg = TOOLS.transcribe && lastId ? E.getSong(lastId) : null;
  view.append(cam, any, rec, h('div', { class: 'card' },
    lastSg ? h('button', { class: 'btn brass lib-resume', onclick: () => openTool('transcribe', { params: { song: lastSg.id }, returnTab: 'library' }) },
      '▶ Back to "' + (lastSg.title || 'Untitled') + '" in Transcribe') : null,
    h('div', { class: 'row lib-add' },
      h('button', { class: lastSg ? 'btn' : 'btn brass', onclick: () => cam.click() }, 'Photograph a score'),
      h('button', { class: 'btn', onclick: () => any.click() }, 'Add score files'),
      TOOLS.transcribe ? h('button', { class: 'btn', onclick: () => rec.click() }, 'Transcribe a recording') : null,
      TOOLS.transcribe && isLaptop() ? h('button', { class: 'btn', onclick: () => openTool('transcribe', { params: { fetch: true }, returnTab: 'library' }) }, '♫ Load what\'s playing') : null,
      h('button', { class: 'btn', onclick: () => { songForm.hidden = false; tIn.focus(); } }, 'Add a song'),
      writeButton('btn')),
    songForm,
    h('p', { class: 'small muted', text: 'PDF, MusicXML, MuseScore, Guitar Pro, MIDI, photos and audio. ' + (TOOLS.transcribe && isLaptop() ? 'To transcribe, load a recording you have, or the song playing on Spotify or a YouTube link with Load what\'s playing (it needs a small helper on this laptop).' : 'To transcribe, load a recording you have: the app can\'t download from YouTube or other sites.') }), syncLine()));
  if (LS.isOn()) LS.syncFiles();

  // what the laptop's last 20 minutes saved has its own section, out of the scores and songs
  const every = L.listEntries(), impro = every.filter(isAutoRec), all = every.filter(e => !isAutoRec(e)), songs = E.listSongs();
  const heard = songs.length || impro.length;
  if (all.length && heard) {
    view.append(h('div', { class: 'seg lib-kind', role: 'group', 'aria-label': 'Show' }, KINDS.map(([id, label]) =>
      h('button', { 'aria-pressed': filter.kind === id ? 'true' : 'false', onclick: () => { filter.kind = id; go('library'); } }, label))));
  }
  const kind = all.length && heard ? filter.kind : 'all';
  const list = h('div', { class: 'tools lib-list' });
  const section = h('div', { class: 'section' });
  if (kind !== 'recordings') view.append(section);
  if (kind !== 'scores' && impro.length) view.append(improvisations(impro));
  if (kind !== 'scores' && songs.length) view.append(recordings(songs));
  if (!all.length) {
    if (!heard) section.append(h('p', { class: 'muted small', text: 'Nothing here yet. Photograph a page of a score, add a PDF or MusicXML file, open a recording to transcribe, or note a song you have learned.' }));
    else section.remove();
    return;
  }
  if (kind === 'recordings') return;
  const n = L.countBy(all);
  const search = h('input', { type: 'search', class: 'search', placeholder: 'Search titles, composers, notes', 'aria-label': 'Search the library', value: filter.q });
  const statusSeg = h('div', { class: 'seg lib-filter', role: 'group', 'aria-label': 'Show' }, [['all', 'All']].concat(STATUSES).map(([id, label]) =>
    h('button', { 'aria-pressed': filter.status === id ? 'true' : 'false', onclick: () => { filter.status = id; go('library'); } }, label + ' ' + (n[id] || 0))));
  const sortSel = h('select', { 'aria-label': 'Sort by', onchange: e => { filter.sort = e.target.value; drawList(); } },
    [['recent', 'Last changed'], ['title', 'Title'], ['by', 'Composer or artist']].map(([v, l]) => h('option', { value: v, selected: v === filter.sort ? true : null }, l)));
  search.addEventListener('input', () => { filter.q = search.value; drawList(); });
  section.append(h('h2', { text: 'In your library' }), ...(all.length > 4 ? [search] : []), statusSeg, h('label', { class: 'row small muted' }, 'Sort ', sortSel), list);

  let localP = null;
  function drawList() {
    list.innerHTML = '';
    const shown = L.sortEntries(all.filter(e => (filter.status === 'all' || e.status === filter.status) && L.matches(e, filter.q)), filter.sort);
    if (!shown.length) { list.append(h('p', { class: 'muted small', text: 'Nothing matches.' })); return; }
    localP = localP || L.localIds();
    shown.forEach(e => {
      const thumb = h('span', { class: 'lib-thumb', 'aria-hidden': 'true' });
      const kinds = [...new Set(e.files.map(f => KIND_LABEL[f.kind]))];
      const meta = [e.by, STATUS_NAME[e.status] + (e.status === 'learned' && e.learned ? ' ' + dateLabel(e.learned) : ''),
        e.files.length ? (e.files.length === 1 ? kinds[0] : e.files.length + ' files') : ''].filter(Boolean).join(' · ');
      const item = h('div', { class: 'lib-item' }, h('button', { class: 'tile lib-tile', onclick: () => entryPage(e.id) }, thumb,
        h('span', { class: 't-title', text: e.title }), h('span', { class: 't-desc', text: meta })));
      list.append(item);
      // Sight-read it, once a score Sight-reading can read is on this device (a PDF's reading included)
      // and Fix notes, when the app read its notes from a page
      localP.then(have => {
        if (!item.isConnected) return;
        const f = TOOLS.sightread && sightFile(e, have), read = e.files.find(x => isReading(x) && have.has(x.id));
        const btns = [];
        if (f) btns.push(h('button', { class: 'btn small brass', 'aria-label': 'Sight-read ' + e.title,
          onclick: () => openTool('sightread', { returnTab: 'library', params: { mode: 'scores', entry: e.id, file: f.id } }) }, 'Sight-read it'));
        if (read) btns.push(h('button', { class: 'btn small', 'aria-label': 'Fix the notes read from ' + e.title, onclick: () => fixNotes(e.id, read.id) }, 'Fix notes'));
        if (btns.length) item.append(h('div', { class: 'row lib-sr' }, ...btns));
      });
      const img = e.files.find(f => f.kind === 'image');
      if (img) localP.then(have => (have.has(img.id) ? L.getThumb(img.id) : null)).then(b => { if (b && thumb.isConnected) thumb.style.backgroundImage = 'url("' + urlFor(b) + '")'; });
      else thumb.textContent = e.files.length ? (KIND_LABEL[e.files[0].kind] || 'File').slice(0, 4) : '♪';
    });
  }
  drawList();
};

/* ---------- your improvisations: what the laptop's last 20 minutes saved (src/ui/recorder.js), newest first ---------- */
function improvisations(list) {
  const sec = h('div', { class: 'section' }, h('h2', { text: 'Your improvisations' }),
    h('p', { class: 'muted small', text: 'Saved from the last 20 minutes on your laptop (the ⏺ in the top bar). Listen here, or open one to transcribe it, rename it or download it.' }));
  const rows = h('div', { class: 'tools' });
  list.slice().sort((a, b) => (b.created || 0) - (a.created || 0)).forEach(e => {
    const f = e.files.find(x => x.kind === 'audio');
    const row = h('div', { class: 'songrow lib-impro' });
    const tile = h('button', { class: 'tile lib-tile', onclick: () => entryPage(e.id) },
      h('span', { class: 'lib-thumb', 'aria-hidden': 'true', text: '⏺' }),
      h('span', { class: 't-title', text: e.title }), h('span', { class: 't-desc', text: [e.created ? dateLabel(e.created) : '', f ? sizeLabel(f.size) : 'no audio'].filter(Boolean).join(' · ') }));
    const acts = h('div', { class: 'row' });
    if (f) {
      const listen = h('button', { class: 'btn small brass', 'aria-expanded': 'false', 'aria-label': 'Listen to ' + e.title, onclick: async () => {
        const was = row.querySelector('.lib-audio');
        if (was) { was.remove(); listen.setAttribute('aria-expanded', 'false'); return; }
        const got = await L.getFile(f.id);
        if (!got) { toast('This recording is not on this device'); return; }
        row.append(h('audio', { class: 'lib-audio', controls: true, autoplay: true, src: urlFor(got.blob.type ? got.blob : new Blob([got.blob], { type: got.type })) }));
        listen.setAttribute('aria-expanded', 'true');
      } }, 'Listen');
      acts.append(listen);
    }
    acts.append(h('button', { class: 'btn small ghost', 'aria-label': 'Delete ' + e.title, onclick: () => {
      if (row.querySelector('.confirm')) return;
      const c = h('div', { class: 'confirm' }, h('span', { class: 'small', text: 'Delete "' + e.title + '"? The recording goes for good.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => c.remove() }, 'Keep it'),
          h('button', { class: 'btn small danger', onclick: async () => { await L.deleteEntry(e.id); row.remove(); toast('Deleted'); } }, 'Delete')));
      row.append(c);
    } }, 'Delete'));
    row.append(tile, acts);
    rows.append(row);
  });
  sec.append(rows);
  return sec;
}

/* ---------- the recordings you transcribe: their loops, sections, speed and notes, opened in Transcribe ---------- */
const KEY_MAJ = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const KEY_MIN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
const keyName = k => (k.minor ? KEY_MIN : KEY_MAJ)[k.tonic] + (k.minor ? ' minor' : ' major');
const clock = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), sec = Math.floor(t - m * 60); return m + ':' + (sec < 10 ? '0' : '') + sec; };
/* Transcribe keeps each recording's audio on this device in its own database, by song id */
function deleteAudio(id) {
  try {
    const r = indexedDB.open('world-woodshed-audio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => { try { r.result.transaction('files', 'readwrite').objectStore('files').delete(id); } catch (e) { /* nothing stored */ } };
  } catch (e) { /* no IndexedDB */ }
}
function recordings(songs) {
  const sec = h('div', { class: 'section' }, h('h2', { text: 'Recordings you transcribe' }),
    h('p', { class: 'muted small', text: 'Each keeps its loops, sections, speed, focus and notes. The setups sync to your other devices; the audio stays on the device where you loaded it.' }));
  const list = h('div', { class: 'tools' });
  songs.forEach(sg => {
    const est = sg.est || {}, nSec = sg.sections ? sg.sections.length : 0;
    const meta = [nSec ? nSec + (nSec === 1 ? ' section' : ' sections') : '', Math.round((sg.speed || 1) * 100) + '% speed',
      est.key ? keyName(est.key) : '', sg.bpm ? Math.round(sg.bpm) + ' bpm' : '', sg.lastOpened ? 'opened ' + new Date(sg.lastOpened).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''].filter(Boolean).join(' · ');
    const row = h('div', { class: 'songrow' });
    row.append(h('button', { class: 'tile lib-tile', onclick: () => openTool('transcribe', { params: { song: sg.id }, returnTab: 'library' }) },
      h('span', { class: 'lib-thumb', 'aria-hidden': 'true', text: clock(sg.duration) }),
      h('span', { class: 't-title', text: sg.title || 'Untitled' }), h('span', { class: 't-desc', text: meta })),
    h('button', { class: 'btn small ghost', 'aria-label': 'Delete ' + (sg.title || 'recording'), onclick: () => {
      if (row.querySelector('.confirm')) return;
      const c = h('div', { class: 'confirm' }, h('span', { class: 'small', text: 'Delete "' + (sg.title || 'Untitled') + '" and its loops, sections and notes?' }),
        h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => c.remove() }, 'Keep it'),
          h('button', { class: 'btn small', style: { borderColor: 'var(--bad)', color: 'var(--bad)' }, onclick: () => { E.deleteSong(sg.id); deleteAudio(sg.id); row.remove(); toast('Recording deleted'); } }, 'Delete')));
      row.append(c);
    } }, 'Delete'));
    list.append(row);
  });
  sec.append(list);
  return sec;
}

/* where the files are: syncing through the GitHub repository, or on the device each was added on */
function syncLine() {
  const el = h('p', { class: 'small muted', role: 'status' });
  const draw = st => {
    if (!st.on) { el.textContent = 'The details sync to your other devices; the files stay on the device you added them on. ' + syncOffNote; return; }
    el.textContent = 'Files sync through ' + st.repo + ' and download when you open them on another device.' +
      (st.pending ? ' Uploading ' + st.pending + (st.pending === 1 ? ' file' : ' files') + '…' : '') + (st.error ? ' ' + st.error : '');
  };
  draw(LS.status());
  const off = LS.onStatus(st => { if (!el.isConnected) { off(); return; } draw(st); });
  return el;
}

/* ---------- one entry: status, pages and files, details ---------- */
ROUTES.library = ([what, id]) => { if (what !== 'entry') return false; if (id && L.getEntry(id)) entryPage(id); else go('library'); };
hooks.openPiece = id => entryPage(id);
export function entryPage(id, opts = {}) {
  teardown(); ui.runner = { id: 'library-entry', opts: {} }; ui.tab = 'library'; remember('#library/entry/' + encodeURIComponent(id), () => entryPage(id)); renderTabs();
  view.innerHTML = ''; window.scrollTo(0, 0);
  leave();
  ui.cleanup = leave;
  const e = L.getEntry(id);
  if (!e) { go('library'); return; }
  const title = h('h1', { text: e.title }), byLine = h('p', { class: 'muted', text: e.by, hidden: !e.by });
  view.append(h('div', { class: 'hero lib-hero' },
    h('div', { class: 'spread' }, h('button', { class: 'btn ghost small rh-back', onclick: () => upTab('library') }, '← Library'), h('span', { class: 'eyebrow', text: 'Library' })),
    title, byLine));

  // status
  const seg = h('div', { class: 'seg big', role: 'group', 'aria-label': 'Status' }, STATUSES.map(([sid, label]) => h('button', { 'aria-pressed': sid === e.status ? 'true' : 'false', onclick: ev => {
    const saved = L.updateEntry(id, { status: sid });
    seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
    learnedNote.textContent = sid === 'learned' && saved && saved.learned ? 'Learned ' + dateLabel(saved.learned) : '';
    drawPractice();
  } }, label)));
  const learnedNote = h('p', { class: 'small muted', text: e.status === 'learned' && e.learned ? 'Learned ' + dateLabel(e.learned) : '' });
  const practice = h('div');
  const drawPractice = () => { practice.innerHTML = ''; practice.append(practiceCard(id, { onOpen: true })); };
  view.append(h('div', { class: 'stack' }, seg, learnedNote, h('div', { class: 'row' }, addBtn(thing('piece', id)))), practice);
  drawPractice();

  // pages and files
  const filesCard = h('section', { class: 'card' });
  view.append(filesCard);
  const after = r => { reportAdd(r); drawFiles(); if (r.added) readNewPdfs(id); };
  const cam = picker('camera', files => L.addFiles(id, files).then(after));
  const photos = picker('photos', files => L.addFiles(id, files).then(after));
  const any = picker('files', files => L.addFiles(id, files).then(after));
  view.append(cam, photos, any);
  const fetchNote = h('p', { class: 'small', role: 'status' });
  const readNote = h('div', { class: 'lib-reading', role: 'status', hidden: true });
  let offJobs = null;
  loadReader().then(R => {
    const draw = () => {
      if (!view.contains(filesCard)) { if (offJobs) offJobs(); return; }
      const js = R.jobsFor(id);
      const last = R.lastResult(id);
      readNote.hidden = !js.length && !last;
      readNote.innerHTML = '';
      if (!js.length && last) readNote.append(h('p', { class: 'small', text: 'Last reading: ' + R.describe(last) }));
      js.forEach(j => readNote.append(h('div', { class: 'stack' }, h('span', { class: 'small', text: j.text }),
        h('progress', { max: 1, value: j.frac || 0, 'aria-label': 'Reading the notes' }))));
      if (!js.length && view.contains(filesCard)) drawFiles();
    };
    offJobs = R.onJobs(draw);
    draw();
  }).catch(() => {});
  let autoTried = false, fetching = false;
  /* download files added on another device from the sync repository, one by one */
  async function fetchAll(files) {
    if (fetching) return;
    fetching = true;
    let n = 0;
    try {
      for (const f of files) {
        fetchNote.textContent = 'Downloading ' + f.name + (files.length > 1 ? ' (' + (n + 1) + ' of ' + files.length + ')' : '') + '…';
        try { await LS.fetchFile(id, f); n++; } catch (err) { toast(f.name + ': ' + err.message); }
        if (!view.contains(filesCard)) return;
      }
      fetchNote.textContent = '';
    } finally { fetching = false; }
    if (n) drawFiles();
  }
  async function drawFiles() {
    const cur = L.getEntry(id);
    if (!cur) return;
    const have = await L.localIds();
    const missing = cur.files.filter(f => !have.has(f.id) && !LS.tooBig(f));
    if (LS.isOn() && missing.length && !autoTried) {
      autoTried = true;
      if (missing.reduce((a, f) => a + (f.size || 0), 0) <= AUTO_FETCH_MB * 1024 * 1024) fetchAll(missing);
    }
    const fetchOne = f => (LS.isOn() && !LS.tooBig(f) ? () => fetchAll([f]) : null);
    filesCard.innerHTML = '';
    filesCard.append(h('h2', { text: 'Pages and files' }));
    const imgs = cur.files.filter(f => f.kind === 'image'), others = cur.files.filter(f => f.kind !== 'image');
    if (!cur.files.length) filesCard.append(h('p', { class: 'small muted', text: 'No files yet. Photograph each page of the score, or add a PDF, MusicXML, MuseScore or Guitar Pro file.' }));
    if (imgs.length) {
      const strip = h('div', { class: 'lib-pages' });
      const here = imgs.filter(f => have.has(f.id));
      imgs.forEach((f, i) => {
        const local = have.has(f.id);
        const get = local ? null : fetchOne(f);
        const b = h('button', { class: 'lib-page', 'aria-label': 'Page ' + (i + 1) + (local ? '' : get ? ', not downloaded: tap to download' : ', on another device'), disabled: local || get ? null : true,
          onclick: () => (local ? viewer(here, here.indexOf(f)) : get()) },
        h('span', { class: 'lib-pno', text: String(i + 1) }));
        if (local) L.getThumb(f.id).then(t => { if (t) b.style.backgroundImage = 'url("' + urlFor(t) + '")'; });
        else b.append(h('span', { class: 'lib-away small', text: get ? 'Tap to download' : 'On another device' }));
        strip.append(b);
      });
      filesCard.append(strip);
      if (here.length) {
        const done = cur.files.some(f => f.name === titleBase(cur.title) + READ_SUFFIX);
        filesCard.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => viewer(here, 0) }, here.length > 1 ? 'Look at the ' + here.length + ' pages' : 'Open the photo'),
          h('button', { class: 'btn small' + (done ? '' : ' brass'), onclick: () => readNotes(id, null) }, done ? 'Read the notes again' : here.length > 1 ? 'Make the pages playable' : 'Make it playable')),
        h('p', { class: 'small muted', text: 'The app reads the notes from the photos (on this phone, nothing is sent anywhere) and saves a score you can play and open in MuseScore. Printed music reads well; handwriting is much harder and needs checking.' }));
      }
    }
    const rows = others.concat(imgs);
    filesCard.append(fetchNote, readNote);
    if (rows.length) filesCard.append(h('div', { class: 'stack lib-files' }, rows.map(f => fileRow(cur, f, have.has(f.id), drawFiles, have.has(f.id) ? null : fetchOne(f)))));
    filesCard.append(h('div', { class: 'row' },
      h('button', { class: 'btn small brass', onclick: () => cam.click() }, 'Take a photo'),
      h('button', { class: 'btn small', onclick: () => photos.click() }, 'From your photos'),
      h('button', { class: 'btn small', onclick: () => any.click() }, 'Add files'),
      cur.files.some(f => f.kind === 'wwscore' && have.has(f.id)) ? writeButton('btn small', { load: id }) : null));
    if (cur.files.some(f => !have.has(f.id)) && !LS.isOn()) filesCard.append(h('p', { class: 'small muted', text: 'Files marked "on another device" were added there. ' + syncOffNote }));
    if (LS.isOn() && cur.files.some(f => LS.tooBig(f))) filesCard.append(h('p', { class: 'small muted', text: 'Files over ' + LS.MAX_SYNC_MB + ' MB stay on the device they were added on.' }));
  }
  drawFiles();

  // details: saved as you leave each field
  const field = (label, input) => h('label', { class: 'stack field', for: input.id }, h('span', { class: 'eyebrow', text: label }), input);
  const tIn = h('input', { type: 'text', id: 'lib-title', maxlength: 200, value: e.title, autocomplete: 'off' });
  const bIn = h('input', { type: 'text', id: 'lib-by', maxlength: 200, value: e.by, placeholder: 'Composer, artist or band', autocomplete: 'off' });
  const lIn = h('input', { type: 'url', id: 'lib-link', maxlength: 500, value: e.link, placeholder: 'https://', autocomplete: 'off', inputmode: 'url' });
  const nIn = h('textarea', { id: 'lib-notes', rows: 5, maxlength: 8000, placeholder: 'Key, tuning, capo, the hard bars, where you learned it' });
  nIn.value = e.notes;
  const linkBtn = h('a', { class: 'btn small ghost', target: '_blank', rel: 'noopener noreferrer', hidden: !e.link }, 'Open the link');
  if (e.link) linkBtn.href = e.link;
  const save = fields => {
    const saved = L.updateEntry(id, fields);
    if (!saved) return;
    title.textContent = saved.title;
    byLine.textContent = saved.by; byLine.hidden = !saved.by;
    if ('link' in fields) {
      const ok = L.webLink(lIn.value);
      linkBtn.hidden = !ok; if (ok) linkBtn.href = ok; else linkBtn.removeAttribute('href');
      if (lIn.value.trim() && !ok) toast('Links must start with http:// or https://');
    }
  };
  tIn.addEventListener('change', () => save({ title: tIn.value }));
  bIn.addEventListener('change', () => save({ by: bIn.value }));
  lIn.addEventListener('change', () => save({ link: lIn.value }));
  nIn.addEventListener('change', () => save({ notes: nIn.value }));
  view.append(h('section', { class: 'card lib-details' }, h('h2', { text: 'Details' }),
    field('Title', tIn), field('By', bIn), field('Link (a video, a lesson, the recording)', lIn), linkBtn, field('Notes', nIn),
    h('p', { class: 'small muted', text: 'Saved as you go. The details sync to your other devices.' })));

  // delete
  const delWrap = h('div', { class: 'stack' });
  delWrap.append(h('button', { class: 'btn small danger', onclick: () => {
    if (delWrap.querySelector('.confirm')) return;
    const n = (L.getEntry(id) || e).files.length;
    delWrap.append(h('div', { class: 'confirm' }, h('span', { class: 'small', text: 'Delete "' + tIn.value + '"' + (n ? ' and its ' + (n === 1 ? 'file' : n + ' files') : '') + ' from every device?' }),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: ev => ev.currentTarget.closest('.confirm').remove() }, 'Keep it'),
        h('button', { class: 'btn small danger', onclick: async () => { await L.deleteEntry(id); toast('Deleted'); upTab('library'); } }, 'Delete'))));
  } }, 'Delete from the library'));
  view.append(delWrap);

  focusView();
  if (opts.rename) { tIn.focus(); tIn.select(); }
}

/* Sight-reading for a PDF or photos: the notes the app read from them (read now when it hasn't yet) */
async function sightReadPage(entry, f, btn) {
  const want = f.kind === 'pdf' ? pdfReadName(f.name) : titleBase(entry.title) + READ_SUFFIX;
  btn.disabled = true;
  try {
    const have = await L.localIds();
    let e = L.getEntry(entry.id), r = e && e.files.find(x => x.name === want && have.has(x.id));
    if (!r) {
      toast('Reading the notes first…');
      const res = await readNotes(entry.id, f.kind === 'pdf' ? f.id : null);
      if (!res || res.empty) return;
      e = L.getEntry(entry.id);
      r = e && e.files.find(x => x.name === (res.name || want));
    }
    if (r) openTool('sightread', { returnTab: 'library', params: { mode: 'scores', entry: entry.id, file: r.id } });
  } finally { btn.disabled = false; }
}

/* one file: what it is, and what can be done with it here */
function fileRow(entry, f, local, redraw, fetch) {
  const pages = entry.files.filter(x => x.kind === 'image'), i = pages.indexOf(f); // photos are the pages, read in this order
  const row = h('div', { class: 'lib-file' });
  const info = h('div', { class: 'lib-finfo' }, h('span', { class: 'badge', text: f.kind === 'image' && pages.length > 1 ? 'Page ' + (i + 1) : KIND_LABEL[f.kind] || 'File' }),
    h('span', { class: 'lib-fname', text: f.name }), h('span', { class: 'small muted', text: sizeLabel(f.size) + (local ? '' : fetch ? ' · not downloaded' : ' · on another device') }));
  const acts = h('div', { class: 'row' });
  const withFile = fn => async () => {
    const got = await L.getFile(f.id);
    if (!got) { toast('This file is not on this device'); return; }
    try { await fn(got); } catch (e) { console.error(e); toast('Could not hand the file over' + (e && e.message ? ': ' + e.message : '')); }
  };
  const typed = got => (got.blob.type ? got.blob : new Blob([got.blob], { type: got.type }));
  const said = what => r => { if (r === 'downloaded') toast('Saved to your downloads' + (what ? ': open it in ' + what : '')); };
  const share = (got, what) => shareBlob(got.name, typed(got), got.name).then(said(what));
  if (local) {
    if (READABLE.has(f.kind)) acts.append(h('button', { class: 'btn small brass', onclick: withFile(got => readScore(got, f.kind, { entry: entry.id, file: f.id, onSaved: redraw }, f)) }, 'Read and play'));
    if (SCORE_KINDS.has(f.kind)) acts.append(h('button', { class: 'btn small' + (READABLE.has(f.kind) ? ' ghost' : ' brass'), onclick: withFile(got => openBlob(got.name, typed(got), got.name).then(said('MuseScore'))) }, 'Open in MuseScore'));
    else if (f.kind === 'pdf') {
      acts.append(h('button', { class: 'btn small brass', onclick: withFile(got => readPdf(got)) }, 'Read'));
      const done = entry.files.some(x => x.name === pdfReadName(f.name));
      acts.append(h('button', { class: 'btn small', onclick: () => readNotes(entry.id, f.id) }, done ? 'Read the notes again' : 'Make it playable'));
    }
    // a PDF or the photos of a page: Sight-read the notes the app read from it, reading them first if it hasn't
    if (TOOLS.sightread && (f.kind === 'pdf' || (f.kind === 'image' && i <= 0))) acts.append(h('button', { class: 'btn small', onclick: ev => sightReadPage(entry, f, ev.currentTarget) }, 'Sight-read it'));
    if (L.READABLE_MELODY.test(f.name) && TOOLS.sightread) acts.append(h('button', { class: 'btn small', onclick: () => openTool('sightread', { returnTab: 'library', params: { mode: 'scores', entry: entry.id, file: f.id } }) }, 'Sight-read it'));
    if (f.kind === 'audio') acts.append(h('button', { class: 'btn small brass', 'aria-expanded': 'false', onclick: withFile(got => {
      // listen here: a player under the file, opened and closed by the same button
      const was = row.querySelector('.lib-audio'), btn = acts.firstChild;
      if (was) { was.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
      row.append(h('audio', { class: 'lib-audio', controls: true, autoplay: true, src: urlFor(typed(got)) }));
      btn.setAttribute('aria-expanded', 'true');
    }) }, 'Listen'));
    if (f.kind === 'audio' && TOOLS.transcribe) acts.append(h('button', { class: 'btn small', onclick: withFile(got => openTool('transcribe', { returnTab: 'library', params: { file: got.blob instanceof File ? got.blob : new File([got.blob], got.name, { type: got.type }) } })) }, 'Transcribe'));
    acts.append(h('button', { class: 'btn small', onclick: withFile(got => share(got, '')) }, isNative() ? 'Share' : 'Share or save'));
  }
  if (!local && fetch) acts.append(h('button', { class: 'btn small brass', onclick: fetch }, 'Download'));
  if (f.kind === 'image' && pages.length > 1) {
    acts.append(h('button', { class: 'btn small ghost', 'aria-label': 'Move ' + f.name + ' a page earlier', disabled: i <= 0 ? true : null, onclick: () => { L.moveFile(entry.id, f.id, -1); redraw(); } }, '↑'),
      h('button', { class: 'btn small ghost', 'aria-label': 'Move ' + f.name + ' a page later', disabled: i >= pages.length - 1 ? true : null, onclick: () => { L.moveFile(entry.id, f.id, 1); redraw(); } }, '↓'));
  }
  acts.append(h('button', { class: 'btn small ghost', 'aria-label': 'Remove ' + f.name, onclick: () => {
    if (row.querySelector('.confirm')) return;
    row.append(h('div', { class: 'confirm' }, h('span', { class: 'small', text: 'Remove ' + f.name + (local ? '' : ' (it is on another device)') + '?' }),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: ev => ev.currentTarget.closest('.confirm').remove() }, 'Keep it'),
        h('button', { class: 'btn small danger', onclick: async () => { await L.removeFile(entry.id, f.id); toast('Removed'); redraw(); } }, 'Remove'))));
  } }, 'Remove'));
  row.append(info, acts);
  if (isReading(f)) row.append(h('p', { class: 'small muted', text: 'Read from the page by the app. Play it to check it against the original, and use Fix notes in the player to correct what it got wrong.' }));
  return row;
}

/* ---------- reading and playing MusicXML, Guitar Pro and MIDI in the app (alphaTab, loaded the first time) ---------- */
const READABLE = new Set(['musicxml', 'guitarpro', 'midi']);
/* the section tempos of one score file in an entry, for the score viewer */
const temposOf = where => (where.entry && where.file ? { list: () => L.sectionTempos(where.entry, where.file), mark: (a, b, bpm, written) => L.markClean(where.entry, where.file, a, b, bpm, written) } : null);
/* a score the app read from a page can have its notes fixed in the viewer; the fixed file replaces it */
const editOf = (where, f) => (where.entry && f && isReading(f) ? { save: async xml => {
  const id = await L.replaceFile(where.entry, where.file, new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }));
  if (!id) throw new Error('this device would not store it');
  where.file = id;
  if (where.onSaved) where.onSaved();
} } : null);
/* a score whose melody Sight-reading can read: a button in the viewer to practise it there (the file id is
   read when pressed, as saving fixes gives the file a new one) */
const readOf = (where, got) => (where.entry && where.file && TOOLS.sightread && L.READABLE_MELODY.test(got.name)
  ? () => openTool('sightread', { returnTab: 'library', params: { mode: 'scores', entry: where.entry, file: where.file } }) : null);
/* Open the notes the app read from a page with Fix notes on. onSaved(fileId) after each save: saving gives the
   file a new id. */
export async function fixNotes(entryId, fileId, onSaved) {
  const e = L.getEntry(entryId), f = e && e.files.find(x => x.id === fileId);
  if (!isReading(f)) return;
  const got = await L.getFile(f.id);
  if (!got) { toast('This file is not on this device'); return; }
  const where = { entry: entryId, file: f.id };
  if (onSaved) where.onSaved = () => onSaved(where.file);
  await readScore(got, f.kind, where, f, { fix: true });
}
async function readScore(got, kind, where = {}, f = null, more = {}) {
  const note = h('div', { class: 'toast', role: 'status', text: 'Opening ' + got.name + '…' });
  document.body.append(note);
  try {
    const { openScore } = await import('./scoreview.js');
    if (closeViewer) closeViewer();
    const close = await openScore(got.blob, { title: got.name, kind, tempos: temposOf(where), edit: editOf(where, f), sightread: readOf(where, got), fix: !!more.fix }, () => { if (closeViewer === close) closeViewer = null; if (where.onClose) where.onClose(); });
    closeViewer = close;
  } catch (e) {
    console.error(e);
    toast('This score could not be shown here' + (e && e.message ? ' (' + e.message + ')' : '') + '. Open it in MuseScore instead.');
  } finally { note.remove(); }
}

/* ---------- reading a PDF score in the app (pdf.js, loaded the first time) ---------- */
async function readPdf(got) {
  const note = h('div', { class: 'toast', role: 'status', text: 'Opening ' + got.name + '…' });
  document.body.append(note);
  try {
    const { openPdf } = await import('./pdfviewer.js');
    if (closeViewer) closeViewer();
    const close = await openPdf(got.blob, got.name, () => { if (closeViewer === close) closeViewer = null; });
    closeViewer = close;
  } catch (e) {
    console.error(e);
    toast('This PDF could not be shown here' + (e && e.message ? ' (' + e.message + ')' : '') + '. Use Share to open it in another app.');
  } finally { note.remove(); }
}

/* ---------- reading photos of a score, page by page, zoomed to fit the width or closer ---------- */
function viewer(pages, start) {
  if (!pages.length) return;
  let at = Math.max(0, start), zoom = 1;
  const back = document.activeElement;
  const img = h('img', { class: 'lib-vimg', alt: '' });
  const pane = h('div', { class: 'lib-vpane' }, img);
  const count = h('span', { class: 'mono small' });
  const prev = h('button', { class: 'btn small', 'aria-label': 'Previous page', onclick: () => show(at - 1) }, '‹');
  const next = h('button', { class: 'btn small', 'aria-label': 'Next page', onclick: () => show(at + 1) }, '›');
  const zoomBtn = h('button', { class: 'btn small', onclick: () => { zoom = zoom >= 3 ? 1 : zoom + 1; setZoom(); } });
  const close = () => {
    box.remove(); document.removeEventListener('keydown', key); closeViewer = null;
    if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
  };
  if (closeViewer) closeViewer();
  closeViewer = close;
  const closeBtn = h('button', { class: 'btn small', 'aria-label': 'Close', onclick: close }, '✕');
  const box = h('div', { class: 'lib-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Score pages' },
    h('div', { class: 'lib-vbar' }, closeBtn, prev, count, next, zoomBtn), pane);
  function setZoom() { img.style.width = (zoom * 100) + '%'; zoomBtn.textContent = zoom === 1 ? 'Zoom' : zoom + '×'; zoomBtn.setAttribute('aria-label', 'Zoom: ' + (zoom === 1 ? 'fit width' : zoom + ' times')); }
  async function show(i) {
    if (i < 0 || i >= pages.length) return;
    at = i;
    count.textContent = (i + 1) + ' / ' + pages.length;
    prev.disabled = i === 0; next.disabled = i === pages.length - 1;
    img.alt = 'Page ' + (i + 1) + ': ' + pages[i].name;
    const got = await L.getFile(pages[i].id);
    if (got && at === i) { img.src = urlFor(got.blob); pane.scrollTo(0, 0); }
  }
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') show(at + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') show(at - 1);
  };
  document.addEventListener('keydown', key);
  document.body.append(box);
  if (pages.length === 1) [prev, count, next].forEach(el => { el.hidden = true; });
  setZoom(); show(at);
  closeBtn.focus();
}


/* ---------- practising a piece: in the daily plan like everything else ----------
   A piece you are learning (or have learned) is an item of the smart plan (src/curriculum.js, 'piece:<entry id>'):
   rated after you practise it, it comes back when it is due. */
const dueLabel = days => (days <= 0.5 ? 'due now' : days < 1.5 ? 'due tomorrow' : 'due in ' + Math.round(days) + ' days');
const agoLabel = t => { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
export function practiceLine(entryId) {
  const it = Cur.itemState('piece:' + entryId);
  return it ? 'Practised ' + agoLabel(it.last) + ' · ' + dueLabel(Cur.dueInDays(it)) : 'Not practised yet';
}
/* The practice card: when you last practised it, when it is due, and a one-tap rating for practice done
   outside a session. opts.onOpen adds a "Practise now" button (the Library entry page). */
function practiceCard(entryId, opts = {}) {
  const e = L.getEntry(entryId);
  const card = h('section', { class: 'card lib-practice' });
  if (!e) return card;
  card.append(h('h2', { text: 'Practice' }));
  if (e.status === 'want') {
    card.append(h('p', { class: 'small muted', text: 'Mark it Learning and it joins your daily plan: it comes up in your sessions and comes back for review when it is due.' }));
    return card;
  }
  const line = h('p', { class: 'small', role: 'status', text: practiceLine(entryId) });
  card.append(line);
  if (opts.onOpen) card.append(h('div', { class: 'row' }, h('button', { class: 'btn small brass', onclick: () => openTool('piece', { returnTab: 'library', params: { entry: entryId } }) }, 'Practise now')));
  if (!opts.inSession) {
    const rate = h('div', { class: 'row', role: 'group', 'aria-label': 'Practised it today' }, ['again', 'hard', 'good', 'easy'].map(g => h('button', { class: 'btn small rate-' + g, onclick: () => {
      Cur.review('piece:' + entryId, g);
      line.textContent = practiceLine(entryId);
      toast(e.title + ': logged as ' + Cur.GRADE_LABEL[g].toLowerCase());
    } }, Cur.GRADE_LABEL[g])));
    card.append(h('p', { class: 'small muted', text: 'Practised it today? Say how it went, and it comes back when it is due:' }), rate);
  }
  return card;
}

tool('piece', {
  tab: 'library', skill: 'pieces', title: 'Library piece', eyebrow: 'Your repertoire · from the Library',
  desc: 'A piece you are learning: open its score, PDF or pages, play through it, and say how it went.',
  render(body, ctx) {
    const id = ctx.params.entry, e = id && L.getEntry(id);
    ctx.setActive(true); // you are playing, not tapping: the time counts while the piece is open
    if (!e) {
      body.append(h('div', { class: 'card' }, h('p', { text: id ? 'This piece is no longer in your Library.' : 'No piece to practise yet: mark a Library entry as Learning and it comes up here.' }), h('button', { class: 'btn small', onclick: () => go('library') }, 'Open the Library')));
      return leave;
    }
    const card = h('section', { class: 'card stack' }, h('h2', { text: e.title }), e.by ? h('p', { class: 'muted', text: e.by }) : '');
    if (e.notes) card.append(h('p', { class: 'small lib-pnotes', text: e.notes }));
    const files = h('div', { class: 'stack' });
    card.append(files);
    body.append(card, practiceCard(id, { inSession: !!ctx.block }));
    card.append(h('div', { class: 'row' }, h('button', { class: 'btn small ghost', onclick: () => entryPage(id) }, 'Open in the Library')));
    L.localIds().then(have => {
      if (!files.isConnected) return;
      const get = f => async fn => { const got = await L.getFile(f.id); if (got) fn(got); else toast('This file is not on this device'); };
      const local = e.files.filter(f => have.has(f.id));
      // the playable reading first: it is what you practise with (tempo, loop, speed up)
      const order = f => (READABLE.has(f.kind) ? (isReading(f) ? 1 : 0) : f.kind === 'pdf' ? 2 : 3);
      local.filter(f => READABLE.has(f.kind) || f.kind === 'pdf').sort((a, b) => order(a) - order(b)).forEach(f => {
        const recs = h('p', { class: 'small muted' });
        const where = { entry: id, file: f.id };
        const drawRecs = () => { const rs = L.sectionTempos(id, where.file); recs.textContent = rs.length ? 'Clean so far: ' + rs.map(r => 'bars ' + r.from + '–' + r.to + ' at ♩' + r.best + (r.of ? ' of ' + r.of : '')).join(', ') : ''; recs.hidden = !rs.length; };
        drawRecs();
        files.append(h('div', { class: 'stack' }, h('div', { class: 'spread lib-file' },
          h('span', { class: 'lib-fname', text: f.name }),
          h('button', { class: 'btn small brass', onclick: () => get(Object.assign({}, f, { id: where.file }))(got => (f.kind === 'pdf' ? readPdf(got) : readScore(got, f.kind, Object.assign(where, { onClose: drawRecs }), f))) }, f.kind === 'pdf' ? 'Read' : 'Read and play')), recs));
      });
      const pages = local.filter(f => f.kind === 'image');
      if (pages.length) files.append(h('button', { class: 'btn small', onclick: () => viewer(pages, 0) }, pages.length > 1 ? 'Look at the ' + pages.length + ' pages' : 'Open the photo'));
      if (!files.children.length) files.append(h('p', { class: 'small muted', text: e.files.length ? 'Its files are on another device: open it in the Library to download them.' : 'No score yet: add a PDF, a photo or a MusicXML file in the Library, or just play it from memory.' }));
    });
    return leave;
  }
});
