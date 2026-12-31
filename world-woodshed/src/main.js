/* World Woodshed — entry point: styles, fonts, tools, pages, plugins, then boot */
import '@fontsource/bricolage-grotesque/latin-500.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/bricolage-grotesque/latin-800.css';
import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './styles.css';

import E from './engine.js';
import A from './audio.js';
import { phonesDelay } from './phones.js';
import Cur from './curriculum.js';
import './drumkit.js';
import Guitars from './guitars.js';
import { hooks, h, s, tool, openTool, go, Fretboard, positionsOfPc, toast, bar, noteName, TOOLS, PAGES, TABS, ICONS, renderTabs, ui, paintSync, applyDisplay, watchErrors, openRoute, canGoBack } from './ui/core.js';
import './tools/ear.js';
import './tools/dictation.js';
import './tools/rhythm.js';
import './tools/play.js';
import './tools/atlas.js';
import './tools/practice.js';
import './tools/frets.js';
import './tools/whatis.js';
import './tools/chordbook.js';
import './tools/chartread.js';
import './tools/scales.js';
import './tools/arpeggio.js';
import './tools/constraint.js';
import './tools/phrases.js';
import './tools/pocket.js';
import './tools/reading.js';
import './tools/notenames.js';
import './tools/composing.js';
import './tools/composing2.js';
import './tools/compwrite.js';
import './tools/rhythmdict.js';
import './tools/rhythmtrain.js';
import './tools/changes.js';
import './tools/neck.js';
import './tools/singplay.js';
import './tools/respond.js';
import './tools/theory.js';
import './tools/study.js';
import './tools/notate.js';
import './tools/drills.js';
import './tools/rhythmgym.js';
import './tools/tower.js';
import './tools/tightrope.js';
import './tools/twodrums.js';
import './tools/parrot.js';
import './tools/lighthouse.js';
import './tools/firefly.js';
import './tools/formgame.js';
import './tools/opening.js';
import { initClub } from './tools/club.js';
import './tools/learn.js';
import { bootSession } from './ui/session.js';
import './ui/routine.js';
import { settingsPage, offerLink } from './pages.js';
import { decodeLink, isLinkHash } from './linkcode.js';
import './ui/library.js';
import { bootRecorder } from './ui/recorder.js';
import { bootReminders } from './ui/reminders.js';
import { bootStand } from './ui/stand.js';
import { bootDock } from './ui/dock.js';
import { bootSearch } from './ui/search.js';
import { bootSide } from './ui/layout.js';
import { bootMini } from './ui/mini.js';
import { keepLabel } from './ui/keep.js';
import transcribe from './tools/transcribe-lazy.js';
import { registerApp } from './pwa.js';
import { isNative, onBack, backgroundSound } from './native.js';
import { lockScreenSound } from './lockscreen.js';
import { initGitHubSync } from './ghsync.js';
import { initLibSync } from './libsync.js';
import { initGarden } from './ui/garden.js';
import './tools/commute.js';
import { initSaveBanner } from './ui/savebanner.js';
import { initExitReport } from './ui/exitreport.js';
import { initReminder } from './reminder.js';
import { bootSpotify } from './ui/taste.js';

/* ---------- plugins (e.g. Transcribe) ---------- */
const UI = { h, s, tool, openTool, go, Fretboard, positionsOfPc, toast, bar, noteName, TOOLS, PAGES, TABS, ICONS, renderTabs, get ui() { return ui; } };
[transcribe, ...(window.WW_PLUGINS || [])].forEach(fn => { try { fn(UI); } catch (e) { console.error(e); } });

/* ---------- boot ---------- */
watchErrors();
E.init();
applyDisplay();
initSaveBanner();
initExitReport(); // the Android app: why it last closed, if Android closed it unexpectedly
initGitHubSync();
initLibSync();
initGarden();
initClub();
initReminder();
bootRecorder();
bootReminders();
bootDock(); bootSide(); bootSearch(); bootStand(); bootMini();
let resizeT = null;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(applyDisplay, 150); });
E.onChange(applyDisplay);
// which output path the audio asks for (Settings → Display → Sound output), read when the audio first starts
A.setOutput(E.state.settings.audioOutput);
E.onChange(st => A.setOutput(st.settings.audioOutput));
// Bluetooth earphones: how late their sound is (Settings → Bluetooth earphones)
A.setPhones(phonesDelay(E.state.settings));
E.onChange(st => A.setPhones(phonesDelay(st.settings)));
// the recorded guitar the player chose (Settings → Display → Sounds), loaded on the first tap
Guitars.setVoice(E.state.settings.guitarSound);
E.onChange(st => Guitars.setVoice(st.settings.guitarSound));
Cur.migrate();
bootSession();
paintSync();
const startHash = location.hash;
// every screen has an address (#train/rhythm, #tool/intervals, #learn/style/cuba…): a reload or a saved link opens it
if (startHash === '#go' || !openRoute(startHash)) go('today');
if (startHash === '#go') openTool('commute', { returnTab: 'today' }); // the 'On the go' shortcut
// coming back from the Spotify login (Settings → Your music taste): finish it, then show what it found
if (!isNative() && /[?&](code|error)=/.test(location.search)) bootSpotify(settingsPage, () => openTool('transcribe', { returnTab: 'library', params: { fetch: true } }));
// a scanned Link another device code (#link=ww1.…): take the token out of the address bar and history, then ask to join
function takeLink(hash = location.hash) {
  if (!isLinkHash(hash)) return false;
  const cfg = decodeLink(hash);
  history.replaceState(history.state, '', location.pathname + location.search + '#' + (ui.tab || 'today'));
  if (cfg) offerLink(cfg); else toast('That link is broken. Copy it again on the device that syncs.');
  return true;
}
takeLink(startHash); // go() above already put #today in the address bar
// Links and app shortcuts like #transcribe switch tabs without a reload.
// Back and Forward between the app's own screens are handled by popstate in src/ui/core.js (their entries carry ww).
window.addEventListener('hashchange', () => {
  if (history.state && typeof history.state.ww === 'number') return;
  if (takeLink()) return;
  if (location.hash === '#go') { openTool('commute', { returnTab: 'today' }); return; }
  openRoute(location.hash);
});
// The Android app has no service worker (it is already offline); its back button closes tools first.
if (!isNative()) registerApp(toast);
// the Android app: a "playing" notification while a rhythm, the metronome, the band or a drone plays, so
// Android doesn't end the app when it plays in the background; its Stop stops them as their buttons would
// (on an iPhone, src/lockscreen.js does the same for the lock screen). The tool's own Stop is pressed first, so its
// button and its state follow
A.onPlaying(on => {
  const title = keepLabel() || (ui.runner && TOOLS[ui.runner.id] && TOOLS[ui.runner.id].title) || 'Playing';
  const stop = () => { if (hooks.stopPlaying) hooks.stopPlaying(); A.haltLoops(); };
  backgroundSound(on, title, stop); lockScreenSound(on, title, stop);
});
// a full-screen view inside a tool marks its close button with data-back-close: back closes that first
// (the last one: a panel opened over a full-screen view, such as Name it over Transcribe, closes before it)
onBack(() => { const x = [...document.querySelectorAll('[data-back-close]')].pop(); if (x) { x.click(); return true; } if (canGoBack()) { history.back(); return true; } if (ui.runner) { go(ui.tab || 'today'); return true; } if (ui.tab !== 'today') { go('today'); return true; } return false; });
