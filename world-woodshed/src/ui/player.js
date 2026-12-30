/* World Woodshed — playing back a recording: one button that says ▶ Play or ❚❚ Pause and always does what it says,
   and a line with the time and a slider. Used for a take just made (src/ui/recorder.js), Songs → My takes, a take's
   own page and an audio file's row (src/ui/library.js), in place of the browser's own player, which opened under the
   button, on a small phone out of sight behind the tabs, with nothing on the screen to stop it.
   Player({ load, name, open }) → { btn, bar }: put both on the page. load() gives the Blob (or null, having said
   why), asked for at the first tap; open: the bar shows before that. Only one plays at a time, and taking the bar off
   the page stops it. */
import { h, toast } from './core.js';
import A from '../audio.js';
import { clock } from '../recorder.js';
import './player.css';

let playing = null; // the audio element sounding now
export function Player({ load, name = 'the recording', open = false, cls = 'btn brass' }) {
  const audio = h('audio', { preload: 'metadata' });
  const time = h('span', { class: 'mono small', text: '0:00' });
  const seek = h('input', { type: 'range', min: '0', max: '1000', step: '1', value: '0', 'aria-label': 'Place in ' + name });
  const bar = h('div', { class: 'ply-bar', hidden: !open }, seek, time, audio);
  const btn = h('button', { class: cls + ' ply-btn', type: 'button', onclick: () => toggle() });
  let url = '', busy = false, held = false; // held: the slider is under a finger
  const len = () => (Number.isFinite(audio.duration) ? audio.duration : 0);
  function paint() {
    const on = !audio.paused && !audio.ended;
    btn.textContent = busy ? 'Opening…' : on ? '❚❚ Pause' : '▶ Play';
    btn.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + name);
    if (!held) seek.value = len() ? String(Math.round(audio.currentTime / len() * 1000)) : '0';
    time.textContent = clock(audio.currentTime) + (len() ? ' / ' + clock(len()) : '');
  }
  const failed = e => { console.error(e); toast('Could not play ' + name + (e && e.message ? ': ' + e.message : '')); };
  async function ready() {
    if (url) return true;
    const blob = await load();
    if (!blob) return false;
    url = URL.createObjectURL(blob); audio.src = url;
    return true;
  }
  async function toggle() {
    if (busy) return;
    if (!audio.paused && !audio.ended) { audio.pause(); return; }
    busy = true; paint();
    try {
      if (!await ready() || !bar.isConnected) return; // nothing to play, or the page closed meanwhile
      busy = false; bar.hidden = false; // from here a tap pauses, even before the sound has begun
      if (playing && playing !== audio) playing.pause();
      playing = audio;
      await audio.play();
    } catch (e) {
      if (!e || e.name !== 'AbortError') { failed(e); letGo(); } // AbortError: paused before it had started
    } finally { busy = false; paint(); }
  }
  // a file that would not play is read again at the next tap
  function letGo() { if (url) { URL.revokeObjectURL(url); url = ''; audio.removeAttribute('src'); } }
  ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach(t => audio.addEventListener(t, paint));
  // a recording plays on with the screen locked
  ['play', 'pause', 'ended', 'emptied'].forEach(t => audio.addEventListener(t, () => A.hold(audio, !audio.paused && !audio.ended, () => audio.pause())));
  seek.addEventListener('input', () => { held = true; if (len()) audio.currentTime = seek.value / 1000 * len(); });
  seek.addEventListener('change', () => { held = false; paint(); });
  if (open) ready().catch(failed); // its length shows before the first tap
  paint();
  return { btn, bar, stop() { audio.pause(); letGo(); } };
}
